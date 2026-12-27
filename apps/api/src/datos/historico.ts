/**
 * Importa la historia de `apps/emulador historico`: JSONL, una línea por objeto.
 *   {"tipo":"punto","ts":"…Z","valores":{"pv.potencia":1200,…}}                 punto de 5 minutos
 *   {"tipo":"dia","fecha":"AAAA-MM-DD","valores":{"energia.hoy.pv":41.2,…}}     totales del día
 */
import { createReadStream } from 'node:fs'
import { createInterface } from 'node:readline'
import { and, eq, sql } from 'drizzle-orm'
import { metricaDe, vecesTope, type Api } from '@electsun/contratos'
import { crudo, cubos, cubosInversor, diarios, sistemas, ultimos, ultimosInversor } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { CANTIDADES, columnasDe, CUBO_MS, esContador, origenDe, REGLA, type Cantidad, type Totales } from '../dominio/energia.ts'
import { inicioDia, sumarDias } from '../dominio/tiempo.ts'
import { COLUMNAS } from '../dominio/tramo.ts'
import { consolidar, cubosEntre, marcarDia, zonaDe } from '../consultas/historia.ts'
import { deLaPlanta, plantaDe, ponerUltimo, tramoDeTodos, tramoDeUno } from '../consultas/planta.ts'
import { filtrarValores } from '../ingesta.ts'

export async function* leerJsonl(archivo: string): AsyncGenerator<unknown> {
  for await (const linea of createInterface({ input: createReadStream(archivo), crlfDelay: Infinity })) {
    if (linea.trim()) yield JSON.parse(linea)
  }
}

export type Linea = { tipo?: 'punto' | 'dia'; ts?: string; fecha?: string; origen?: Api.Lectura['origen']; valores?: Record<string, number | string> }

export async function importarHistoria(ctx: Ctx, sistemaId: string, lineas: AsyncIterable<unknown> | Iterable<unknown>, kw: number | null = null) {
  const lote: (typeof cubos.$inferInsert)[] = []
  const totales = new Map<string, Partial<Totales> & { origen: Api.Lectura['origen'] }>()
  let puntos = 0

  const volcar = async () => {
    if (!lote.length) return
    await ctx.bd.insert(cubos).values(lote).onConflictDoUpdate({
      target: [cubos.sistemaId, cubos.ts],
      set: {
        origen: sql`excluded.origen`, pv: sql`excluded.pv`, carga: sql`excluded.carga`, red: sql`excluded.red`, bateria: sql`excluded.bateria`, soc: sql`excluded.soc`,
        tension: sql`excluded.tension`, generador: sql`excluded.generador`, contadores: sql`excluded.contadores`, medidas: sql`excluded.medidas`,
      },
    })
    for (const c of lote) marcarDia(ctx, sistemaId, c.ts)
    lote.length = 0
  }

  for await (const cruda of lineas) {
    const l = cruda as Linea
    if (l.ts && !Number.isNaN(Date.parse(l.ts))) {
      const v = filtrarValores(l.valores ?? {}, { suyo: vecesTope(kw), sitio: vecesTope(kw) })
      const n = (k: string) => (typeof v[k] === 'number' ? (v[k] as number) : null)
      const contadores = Object.fromEntries(Object.entries(v).filter(([k, x]) => esContador(k) && typeof x === 'number')) as Record<string, number>
      lote.push({
        sistemaId, ts: new Date(Math.floor(Date.parse(l.ts) / CUBO_MS) * CUBO_MS), origen: l.origen ?? 'emulado', contadores,
        pv: n('pv.potencia'), carga: n('carga.potencia'), red: n('red.potencia'), bateria: n('bateria.potencia'), soc: n('bateria.soc'),
        tension: n('red.tension'), generador: n('generador.potencia'),
        medidas: Object.fromEntries(Object.entries(v).filter(([k, x]) => typeof x === 'number' && !k.startsWith('energia.') && !!metricaDe(k) && !(k in COLUMNAS))) as Record<string, number>,
      })
      puntos++
      // Dos líneas en el mismo cubo romperían la inserción conjunta.
      if (lote.length > 1 && lote.at(-2)!.ts.getTime() === lote.at(-1)!.ts.getTime()) lote.splice(-2, 1)
      if (lote.length >= 500) await volcar()
    } else if (l.fecha) {
      const t: Partial<Totales> & { origen: Api.Lectura['origen'] } = { origen: l.origen ?? 'emulado' }
      for (const c of CANTIDADES) {
        const x = l.valores?.[`energia.hoy.${c}`]
        if (typeof x === 'number' && x >= 0 && x <= 2000) t[c as Cantidad] = x
      }
      totales.set(l.fecha, t)
    }
  }
  await volcar()
  await consolidar(ctx)

  // Los totales del archivo mandan sobre lo que salga de los puntos; el reparto del consumo se rehace con ellos.
  const zona = await zonaDe(ctx, sistemaId)
  for (const [dia, t] of totales) {
    const filas = await cubosEntre(ctx, sistemaId, inicioDia(dia, zona), inicioDia(sumarDias(dia, 1), zona))
    const [previo] = await ctx.bd.select().from(diarios).where(and(eq(diarios.sistemaId, sistemaId), eq(diarios.dia, dia)))
    const vacio = Object.fromEntries(CANTIDADES.map((c) => [c, null])) as Totales
    const { origen: de, ...leidos } = t
    const suma: Totales = { ...vacio, ...(previo ? Object.fromEntries(CANTIDADES.map((c) => [c, previo[c]])) : {}), ...leidos }
    const origen = origenDe(filas, { ...suma, generador: previo?.generador ?? null }, true, previo?.bateriaDeCalle ?? null)
    const fila = {
      sistemaId, dia, origen: de, ...suma,
      ...columnasDe(origen, previo?.generador ?? null), regla: REGLA,
      cobertura: previo?.cobertura ?? 1,
      cargaCalculada: leidos.carga !== undefined ? false : previo?.cargaCalculada ?? null,
    }
    await ctx.bd.insert(diarios).values(fila).onConflictDoUpdate({ target: [diarios.sistemaId, diarios.dia], set: fila })
  }
  return { puntos, dias: totales.size }
}

/**
 * Lo mismo para un sistema con varios inversores: las lecturas de cada uno, de cinco en cinco minutos y sin las que faltan. Lo que
 * hubiera antes de la primera se queda como lo de la planta. `ahora`: con qué hora queda lo último de los que siguen contestando.
 */
export async function importarVarios(ctx: Ctx, s: typeof sistemas.$inferSelect, suyos: { inversorId: string; lineas: { ts: number; valores: Record<string, number | string> }[]; callado: boolean }[], ahora: Date) {
  const p = await plantaDe(ctx, s.id), origen = 'emulado' as const, porTramo = new Map<number, (typeof cubosInversor.$inferSelect)[]>()
  for (const { inversorId, lineas, callado } of suyos) {
    const { puesto, entradas } = p.inversores.find((i) => i.id === inversorId)!, ultima = lineas.at(-1)
    for (const l of lineas) {
      const c = { sistemaId: s.id, puesto, ts: new Date(l.ts), tarde: false, ...tramoDeUno([{ origen, valores: l.valores }], entradas) }
      porTramo.get(l.ts)?.push(c) ?? porTramo.set(l.ts, [c])
    }
    if (!ultima) continue
    const ts = callado ? new Date(ultima.ts) : ahora
    await ctx.bd.insert(ultimosInversor).values({ sistemaId: s.id, puesto, ts, origen, ritmo: 10, fallidas: [], valores: Object.fromEntries(Object.entries(ultima.valores).map(([k, v]) => [k, [v, ts.getTime()] as [number | string, number]])) })
  }
  const tramos = [...porTramo].sort(([a], [b]) => a - b), U = await deLaPlanta(ctx, s.id, p)
  if (!tramos.length) return
  await ctx.bd.update(sistemas).set({ variosDesde: new Date(tramos[0]![0]), historiaDe: null }).where(eq(sistemas.id, s.id))
  const filas = tramos.flatMap(([, x]) => x), total = tramos.map(([ts, x]) => tramoDeTodos(s, p, U, new Date(ts), x, false))
  for (let i = 0; i < filas.length; i += 500) await ctx.bd.insert(cubosInversor).values(filas.slice(i, i + 500))
  for (let i = 0; i < total.length; i += 500) await ctx.bd.insert(cubos).values(total.slice(i, i + 500))
  for (const c of total) marcarDia(ctx, s.id, c.ts)
  await ponerUltimo(ctx, s, p)
  await consolidar(ctx, s.id)
}

/** Deja como «último visto» el punto más reciente importado, para que la app sepa desde cuándo no hay datos. */
export async function fijarUltimo(ctx: Ctx, sistemaId: string, ts: Date, crudos: Record<string, number | string>) {
  const valores = filtrarValores(crudos)
  const acumulado = Object.fromEntries(Object.entries(valores).map(([k, v]) => [k, [v, ts.getTime()] as [number | string, number]]))
  const fila = { sistemaId, ts, origen: 'emulado' as const, ritmo: 10, fallidas: [], valores: acumulado }
  await ctx.bd.insert(ultimos).values(fila).onConflictDoUpdate({ target: ultimos.sistemaId, set: fila })
  await ctx.bd.insert(crudo).values({ sistemaId, ts, origen: 'emulado', valores, fallidas: [] }).onConflictDoNothing()
}
