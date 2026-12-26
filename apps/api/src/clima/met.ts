/**
 * MET Norway, Locationforecast 2.0 (datos CC BY 4.0 y NLOD 2.0, con atribución). Sus condiciones, en
 * docs/investigacion/licencias.md: identificarse, no repetir antes de `Expires` ni, fuera de Escandinavia, antes de
 * tres horas, y preguntar con `If-Modified-Since`. Solo se pregunta por una casilla de 0,1°, nunca por un cliente.
 */
import { and, asc, eq, gt, gte, lt } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { climaHoras, climaZonas } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { sensacion, type FuenteClima, type Tiempo, type Tramo, type Zona } from './comun.ts'

const HORA = 3_600_000
/** Cada cuánto como mucho se repite la misma pregunta fuera de Escandinavia. */
const MINIMO_MS = 3 * HORA
/** Tras un fallo se espera antes de volver a intentar. */
const REINTENTO_MS = 10 * 60_000
/** Pasado esto sin respuesta buena, lo que se enseña se da por viejo. */
const VIEJO_MS = 6 * HORA
export const ATRIBUCION = 'Datos de MET Norway (CC BY 4.0)'

const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null)

/** `partlycloudy_day` → parcialmente_nublado. */
export function condicionMet(codigo: unknown): Api.Condicion | null {
  if (typeof codigo !== 'string') return null
  const c = codigo.replace(/_(day|night|polartwilight)$/, '')
  if (c.includes('thunder')) return 'tormenta'
  if (c.includes('showers')) return 'aguaceros'
  if (c.startsWith('light') && (c.includes('rain') || c.includes('sleet') || c.includes('drizzle'))) return 'llovizna'
  if (c.includes('rain') || c.includes('sleet') || c.includes('snow')) return 'lluvia'
  return ({ clearsky: 'despejado', fair: 'poco_nublado', partlycloudy: 'parcialmente_nublado', cloudy: 'nublado', fog: 'niebla' } as const)[c as 'fair'] ?? null
}

interface Periodo { summary?: { symbol_code?: unknown }; details?: { precipitation_amount?: unknown } }
interface Entrada { time?: string; data?: { instant?: { details?: Record<string, unknown> }; next_1_hours?: Periodo; next_6_hours?: Periodo } }

/** Lo que interesa de la respuesta. Una entrada sin periodo (la última) no dice cuánto cubre y se deja fuera. */
export function leerMet(cuerpo: unknown): Tramo[] {
  const serie = (cuerpo as { properties?: { timeseries?: Entrada[] } })?.properties?.timeseries
  if (!Array.isArray(serie)) return []
  return serie.flatMap((e): Tramo[] => {
    const d = e.data?.instant?.details, ts = Date.parse(e.time ?? '')
    const periodo = e.data?.next_1_hours ?? e.data?.next_6_hours
    if (!d || !periodo || !Number.isFinite(ts)) return []
    const temperatura = num(d.air_temperature), humedad = num(d.relative_humidity), viento = num(d.wind_speed), nubes = num(d.cloud_area_fraction)
    return [{
      ts, horas: e.data!.next_1_hours ? 1 : 6,
      condicion: condicionMet(periodo.summary?.symbol_code),
      temperaturaC: temperatura,
      sensacionC: num(d.apparent_air_temperature) ?? (temperatura === null || humedad === null || viento === null ? null : sensacion(temperatura, humedad, viento)),
      humedadPct: humedad === null ? null : Math.round(humedad),
      vientoKmh: viento === null ? null : Math.round(viento * 36) / 10,
      vientoDesdeGrados: num(d.wind_from_direction),
      nubes: nubes === null ? null : Math.min(1, Math.max(0, Math.round(nubes) / 100)),
      lluviaMm: num(periodo.details?.precipitation_amount),
      uvDespejado: num(d.ultraviolet_index_clear_sky),
    }]
  })
}

export const claveZona = (z: Zona) => `${z.latitud.toFixed(1)},${z.longitud.toFixed(1)}`
const enCurso = new WeakMap<Ctx, Map<string, Promise<void>>>()

async function preguntar(ctx: Ctx, zona: Zona, previo: typeof climaZonas.$inferSelect | undefined): Promise<void> {
  const id = claveZona(zona), ahora = ctx.ahora()
  const anotar = (x: Partial<typeof climaZonas.$inferInsert>) =>
    ctx.bd.insert(climaZonas).values({ zona: id, intento: ahora, ...x }).onConflictDoUpdate({ target: climaZonas.zona, set: { intento: ahora, ...x } })
  try {
    const url = new URL(ctx.config.climaUrl)
    url.searchParams.set('lat', zona.latitud.toFixed(1))
    url.searchParams.set('lon', zona.longitud.toFixed(1))
    const respuesta = await fetch(url, {
      headers: { 'user-agent': ctx.config.climaAgente, ...(previo?.modificado ? { 'if-modified-since': previo.modificado } : {}) },
      signal: AbortSignal.timeout(ctx.config.climaEsperaMs),
    })
    const vence = Date.parse(respuesta.headers.get('expires') ?? '')
    const expira = new Date(Math.max(Number.isFinite(vence) ? vence : 0, ahora.getTime() + MINIMO_MS))
    if (respuesta.status === 304) return void (await anotar({ expira, obtenido: ahora }))
    // 203: la versión de la API que usamos se retira pronto.
    if (respuesta.status === 203) console.warn('MET Norway avisa de que esta versión de su API se va a retirar.')
    if (respuesta.status !== 200 && respuesta.status !== 203) throw new Error(`respondió ${respuesta.status}`)
    const tramos = leerMet(await respuesta.json())
    if (!tramos.length) throw new Error('la respuesta no trae pronóstico')
    await ctx.bd.transaction(async (tx) => {
      // Lo nuevo manda desde su primera hora; lo anterior queda como se supo.
      await tx.delete(climaHoras).where(and(eq(climaHoras.zona, id), gte(climaHoras.ts, new Date(tramos[0]!.ts))))
      await tx.insert(climaHoras).values(tramos.map(({ ts, horas, ...datos }) => ({ zona: id, ts: new Date(ts), horas, datos: datos satisfies Tiempo })))
    })
    await anotar({ expira, obtenido: ahora, modificado: respuesta.headers.get('last-modified') })
  } catch (e) {
    console.warn(`Clima de la zona ${id}: ${(e as Error).message}`)
    await anotar({})
  }
}

export const fuenteMet = (ctx: Ctx): FuenteClima => ({
  nombre: 'met',
  async tramos({ zona }, desde, hasta) {
    const id = claveZona(zona), ahora = ctx.ahora().getTime()
    const leer = async () => (await ctx.bd.select().from(climaZonas).where(eq(climaZonas.zona, id)))[0]
    let estado = await leer()
    const fallo = !!estado?.intento && (!estado.obtenido || estado.intento > estado.obtenido)
    const toca = !estado || (fallo ? ahora - estado.intento!.getTime() >= REINTENTO_MS : !estado.expira || ahora >= estado.expira.getTime())
    if (toca) {
      const mapa = enCurso.get(ctx) ?? new Map<string, Promise<void>>()
      enCurso.set(ctx, mapa)
      // Una sola pregunta por zona a la vez, la pidan cien.
      let pregunta = mapa.get(id)
      if (!pregunta) mapa.set(id, pregunta = preguntar(ctx, zona, estado).finally(() => mapa.delete(id)))
      await pregunta
      estado = await leer()
    }
    // El tramo que empezó antes de `desde` y aún lo cubre también cuenta.
    const filas = await ctx.bd.select().from(climaHoras)
      .where(and(eq(climaHoras.zona, id), gt(climaHoras.ts, new Date(desde - 6 * HORA)), lt(climaHoras.ts, new Date(hasta)))).orderBy(asc(climaHoras.ts))
    const obtenido = estado?.obtenido?.getTime() ?? null
    return {
      fuente: 'met', obtenido, atribucion: ATRIBUCION,
      atrasado: obtenido !== null && (ahora - obtenido > VIEJO_MS || (!!estado!.intento && estado!.intento.getTime() > obtenido)),
      tramos: filas.map((f) => ({ ...f.datos, ts: f.ts.getTime(), horas: f.horas })).filter((t) => t.ts + t.horas * HORA > desde),
    }
  },
})
