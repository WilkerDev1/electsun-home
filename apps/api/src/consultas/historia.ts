/** Consolidación diaria, series por periodo y limpieza de lo viejo. */
import { and, asc, between, desc, eq, gte, lt } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { crudo, cubos, diarios, sistemas } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { CUBO_MS, resumirDia, sumarTotales, type DiaGuardado } from '../dominio/energia.ts'
import { diaLocal, inicioDia, rangoDias, sumarDias, sumarMeses } from '../dominio/tiempo.ts'

const zonas = new Map<string, string>()
export async function zonaDe(ctx: Ctx, sistemaId: string): Promise<string> {
  let z = zonas.get(sistemaId)
  if (!z) {
    const [s] = await ctx.bd.select({ z: sistemas.zonaHoraria }).from(sistemas).where(eq(sistemas.id, sistemaId))
    zonas.set(sistemaId, (z = s!.z))
  }
  return z
}

/** Días con cubos nuevos que aún no se han vuelto a sumar. */
const pendientes = new WeakMap<Ctx, Set<string>>()

export async function marcarDia(ctx: Ctx, sistemaId: string, ts: Date): Promise<void> {
  const s = pendientes.get(ctx) ?? new Set()
  pendientes.set(ctx, s.add(`${sistemaId}|${diaLocal(ts, await zonaDe(ctx, sistemaId))}`))
}

const turnos = new WeakMap<Ctx, Promise<void>>()

/** En fila: quien pide historia no lee a medias lo que otro está sumando. */
export function consolidar(ctx: Ctx): Promise<void> {
  const tanda = (turnos.get(ctx) ?? Promise.resolve()).then(async () => {
    const s = pendientes.get(ctx)
    for (const clave of s ? [...s] : []) {
      s!.delete(clave)
      const [sistemaId, dia] = clave.split('|')
      await consolidarDia(ctx, sistemaId!, dia!)
    }
  })
  turnos.set(ctx, tanda.catch(() => {}))
  return tanda
}

export async function cubosEntre(ctx: Ctx, sistemaId: string, desde: Date, hasta: Date) {
  return ctx.bd.select().from(cubos).where(and(eq(cubos.sistemaId, sistemaId), gte(cubos.ts, desde), lt(cubos.ts, hasta))).orderBy(asc(cubos.ts))
}

/** Sin cubos no toca el día: puede venir de una importación o ser anterior a la retención. */
export async function consolidarDia(ctx: Ctx, sistemaId: string, dia: string): Promise<void> {
  const zona = await zonaDe(ctx, sistemaId)
  const desde = inicioDia(dia, zona), hasta = inicioDia(sumarDias(dia, 1), zona)
  const filas = await cubosEntre(ctx, sistemaId, desde, hasta)
  if (!filas.length) return
  const [previo] = await ctx.bd.select().from(cubos)
    .where(and(eq(cubos.sistemaId, sistemaId), lt(cubos.ts, desde), gte(cubos.ts, new Date(desde.getTime() - 86_400_000))))
    .orderBy(desc(cubos.ts)).limit(1)
  const esperados = Math.floor((Math.min(hasta.getTime(), ctx.ahora().getTime()) - desde.getTime()) / CUBO_MS)
  const r = resumirDia(filas, desde, Math.max(esperados, 1), previo)
  const fila = {
    sistemaId, dia, pv: r.pv, carga: r.carga, importada: r.importada, exportada: r.exportada,
    cargaBateria: r.cargaBateria, descargaBateria: r.descargaBateria,
    origenSolar: r.origen?.solar ?? null, origenBateria: r.origen?.bateria ?? null, origenRed: r.origen?.red ?? null,
    cobertura: r.cobertura,
  }
  await ctx.bd.insert(diarios).values(fila).onConflictDoUpdate({ target: [diarios.sistemaId, diarios.dia], set: fila })
}

export const diasEntre = (ctx: Ctx, sistemaId: string, desde: string, hasta: string) =>
  ctx.bd.select().from(diarios).where(and(eq(diarios.sistemaId, sistemaId), between(diarios.dia, desde, hasta))).orderBy(asc(diarios.dia))

function rango(periodo: Api.Periodo, fecha: string): [string, string] {
  if (periodo === 'dia') return [fecha, fecha]
  if (periodo === 'semana') {
    const lunes = sumarDias(fecha, -((new Date(`${fecha}T00:00:00Z`).getUTCDay() + 6) % 7))
    return [lunes, sumarDias(lunes, 6)]
  }
  if (periodo === 'mes') {
    const uno = `${fecha.slice(0, 7)}-01`
    return [uno, sumarDias(sumarMeses(uno, 1), -1)]
  }
  return [`${fecha.slice(0, 4)}-01-01`, `${fecha.slice(0, 4)}-12-31`]
}

const neto = (a: number | null, b: number | null) => (a === null && b === null ? null : Math.round(((a ?? 0) - (b ?? 0)) * 1000) / 1000)

export async function historia(
  ctx: Ctx, s: { id: string; zonaHoraria: string; tarifaKwh: number | null }, periodo: Api.Periodo, fecha?: string,
): Promise<Api.Historia> {
  const zona = s.zonaHoraria
  const hoy = diaLocal(ctx.ahora(), zona)
  const [primero, ultimo] = rango(periodo, fecha ?? hoy)
  await consolidar(ctx)
  // La cobertura de hoy depende de la hora.
  if (primero <= hoy && hoy <= ultimo) await consolidarDia(ctx, s.id, hoy)
  const filas: DiaGuardado[] = await diasEntre(ctx, s.id, primero, ultimo)
  const desde = inicioDia(primero, zona), hasta = inicioDia(sumarDias(ultimo, 1), zona)
  const transcurridos = rangoDias(primero, ultimo < hoy ? ultimo : hoy).length
  const cobertura = transcurridos ? Math.min(1, filas.reduce((a, f) => a + f.cobertura, 0) / transcurridos) : 0

  let puntos: Api.Punto[]
  if (periodo === 'dia') {
    const porTs = new Map((await cubosEntre(ctx, s.id, desde, hasta)).map((c) => [c.ts.getTime(), c]))
    puntos = []
    for (let t = desde.getTime(); t < hasta.getTime(); t += CUBO_MS) {
      const c = porTs.get(t)
      puntos.push({ ts: new Date(t).toISOString(), pv: c?.pv ?? null, carga: c?.carga ?? null, red: c?.red ?? null, bateria: c?.bateria ?? null, soc: c?.soc ?? null })
    }
  } else {
    const claves = periodo === 'anio' ? Array.from({ length: 12 }, (_, i) => sumarMeses(primero, i)) : rangoDias(primero, ultimo)
    puntos = claves.map((d) => {
      const t = sumarTotales(filas.filter((f) => (periodo === 'anio' ? f.dia.startsWith(d.slice(0, 7)) : f.dia === d)), null).totales
      return {
        ts: inicioDia(d, zona).toISOString(), pv: t.pv, carga: t.carga,
        red: neto(t.importada, t.exportada), bateria: neto(t.descargaBateria, t.cargaBateria), soc: null,
      }
    })
  }
  return {
    periodo, desde: desde.toISOString(), hasta: hasta.toISOString(), unidad: periodo === 'dia' ? 'W' : 'kWh',
    puntos, ...sumarTotales(filas, s.tarifaKwh), cobertura: Math.round(cobertura * 1000) / 1000,
  }
}

export async function purgar(ctx: Ctx): Promise<void> {
  await consolidar(ctx)
  const antes = (dias: number) => new Date(ctx.ahora().getTime() - dias * 86_400_000)
  await ctx.bd.delete(crudo).where(lt(crudo.ts, antes(ctx.config.retencionCrudoDias)))
  await ctx.bd.delete(cubos).where(lt(cubos.ts, antes(ctx.config.retencionCubosDias)))
}
