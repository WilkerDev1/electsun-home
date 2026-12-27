/** Cada entrada del inversor en el tiempo, y lo que da frente a las que son iguales. */
import { posicionSol } from '@electsun/sol'
import type { Api } from '@electsun/contratos'
import type { Ctx } from '../contexto.ts'
import { calculado, falta, mediana, redondo } from '../dominio/dato.ts'
import { entradasDe, type Entrada } from '../dominio/entradas.ts'
import { diaLocal, inicioDia, rangoDias, sumarDias } from '../dominio/tiempo.ts'
import { perfilDe } from './equipos.ts'
import { cubosEntre, origenActual } from './historia.ts'
import { noEsDeAqui, plantaDe, tramosDeUno } from './planta.ts'
import type { Sistema } from './sistemas.ts'

const HORA = 3_600_000
/** Con el sol más bajo, las diferencias son sombras del horizonte y no dicen nada. */
const ALTURA = 10

type Punto = { v: number | null; a: number | null; w: number | null }

const media = (x: (number | null)[], decimales: number) => {
  const hay = x.filter((v): v is number => v !== null)
  return hay.length ? redondo(hay.reduce((a, b) => a + b, 0) / hay.length, decimales) : null
}

/** Lo que marcó una entrada en esos tramos, de media. Nulo lo que no se leyó. */
export function punto(filas: Record<string, number>[], e: Entrada): Punto {
  const de = (k: string) => filas.map((f) => f[`pv.${e.mppt}.${k}`] ?? null)
  const potencia = filas.map((f) => {
    const p = f[`pv.${e.mppt}.potencia`], v = f[`pv.${e.mppt}.tension`], a = f[`pv.${e.mppt}.corriente`]
    return p ?? (v === undefined || a === undefined ? null : v * a)
  })
  return { v: media(de('tension'), 1), a: media(de('corriente'), 2), w: media(potencia, 0) }
}

/** `inversorId`: solo los suyos, que se comparan igual con los de todos. */
export async function cadenas(ctx: Ctx, s: Sistema, periodo: 'dia' | 'mes', fecha?: string, inversorId?: string): Promise<Api.StringsSistema> {
  const zona = s.zonaHoraria, hoy = diaLocal(ctx.ahora(), zona)
  const hasta = fecha && fecha < hoy ? fecha : hoy
  const desde = periodo === 'dia' ? hasta : sumarDias(hasta, -29)
  const inicio = inicioDia(desde, zona), fin = inicioDia(sumarDias(hasta, 1), zona)
  const p = await plantaDe(ctx, s.id), varios = p.inversores.length > 1, entradas = entradasDe(await perfilDe(ctx, s.id))
  if (inversorId && !p.inversores.some((i) => i.id === inversorId)) throw noEsDeAqui()
  const origen = await origenActual(ctx, s.id)
  // Con varios, de cada entrada se miran los tramos de su inversor.
  const de = [...new Set(entradas.map((e) => e.inversorId))].map((id) => ({ id, puesto: p.inversores.find((i) => i.id === id)?.puesto }))
  const cubos = origen === null || !entradas.length ? [] : (await Promise.all(de.map(async ({ id, puesto }) => (varios && !puesto ? [] : await (puesto && varios ? tramosDeUno(ctx, s.id, puesto, inicio, fin) : cubosEntre(ctx, s.id, inicio, fin))).map((c) => ({ ...c, inversorId: id })))))
    .flat().filter((c) => c.origen === origen && (periodo === 'dia' || posicionSol(c.ts.getTime(), s.latitud, s.longitud).altura >= ALTURA))

  const instantes = periodo === 'dia'
    ? Array.from({ length: Math.round((fin.getTime() - inicio.getTime()) / HORA) }, (_, i) => new Date(inicio.getTime() + i * HORA))
    : rangoDias(desde, hasta).map((d) => inicioDia(d, zona))
  const cubetas = new Map(de.map((x) => [x.id, instantes.map((): Record<string, number>[] => [])]))
  const dias = periodo === 'mes' ? new Map(rangoDias(desde, hasta).map((d, i) => [d, i])) : null
  for (const c of cubos) cubetas.get(c.inversorId)![dias ? dias.get(diaLocal(c.ts, zona))! : Math.floor((c.ts.getTime() - inicio.getTime()) / HORA)]!.push(c.medidas)

  const puntos = entradas.map((e) => cubetas.get(e.inversorId)!.map((f) => punto(f, e)))
  return {
    periodo, desde, hasta, origen: cubos.length ? origen : null, ts: instantes.map((t) => t.toISOString()),
    entradas: entradas.flatMap((e, i) => {
      if (inversorId && varios && e.inversorId !== inversorId) return []
      let dado = 0, debido = 0
      const diferencia = puntos[i]!.map((p, k) => {
        const otras = entradas.flatMap((o, j) => (j !== i && o.grupo === e.grupo && puntos[j]![k]!.w !== null ? [puntos[j]![k]!.w!] : []))
        if (p.w === null || !otras.length) return null
        const m = mediana(otras)
        // Con menos del 5 % de su potencia no hay sol que comparar.
        if (m < e.wp * 0.05) return null
        dado += p.w
        debido += m
        return redondo((p.w - m) / m, 3)
      })
      return [{
        mppt: e.mppt, ...(varios && { inversorId: e.inversorId }), stringIds: e.ids, nombre: e.nombre, paneles: e.paneles, grupo: e.grupo,
        tensionV: puntos[i]!.map((p) => p.v), corrienteA: puntos[i]!.map((p) => p.a), potenciaW: puntos[i]!.map((p) => p.w),
        diferencia, diferenciaPeriodo: debido ? calculado((dado - debido) / debido, 'sin_datos', 3) : falta('sin_datos'),
      }]
    }),
  }
}
