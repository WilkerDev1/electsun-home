/**
 * El sol que hubo de verdad, de NASA POWER (CC BY 4.0, sin cuenta; docs/investigacion/licencias.md). Una petición trae
 * la rejilla del país entero: la caja es siempre la misma y no dice nada de nadie. Los días salen con unos cinco de
 * atraso y los recientes se corrigen solos, así que se vuelven a pedir.
 */
import { between, max, sql } from 'drizzle-orm'
import { solDias } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { bilineal, CAJA, LATITUDES, LONGITUDES } from '../dominio/irradiancia.ts'
import type { SolReal } from '../dominio/produccion.ts'
import { diaLocal, sumarDias, ZONA } from '../dominio/tiempo.ts'

/** Lo que se pide cada vez; con la tabla vacía, lo de más de un año. */
const RECIENTES = 45
const PRIMERA_VEZ = 400
/** Más en una sola petición no lo admite. */
const POR_PETICION = 366

type Fila = typeof solDias.$inferInsert

interface Punto { geometry?: { coordinates?: unknown[] }; properties?: { parameter?: { ALLSKY_SFC_SW_DWN?: unknown } } }

/**
 * Lo que sirve de una respuesta, entre `desde` y `hasta`. Lo que no es un número de sol posible (también el `-999` con
 * que dicen «no se sabe») no se guarda. Si no trae la rejilla, es que no es la respuesta.
 */
export function leerSol(cuerpo: unknown, desde: string, hasta: string): Fila[] {
  const puntos = (cuerpo as { features?: Punto[] } | null)?.features
  if (!Array.isArray(puntos)) throw new Error('la respuesta no trae puntos')
  const filas = new Map<string, Fila>()
  let buenos = 0
  for (const p of puntos) {
    const [longitud, latitud] = p?.geometry?.coordinates ?? [], serie = p?.properties?.parameter?.ALLSKY_SFC_SW_DWN
    if (typeof latitud !== 'number' || typeof longitud !== 'number' || !LATITUDES.includes(latitud) || !LONGITUDES.includes(longitud)) continue
    if (!serie || typeof serie !== 'object') continue
    buenos++
    for (const [clave, kwhM2] of Object.entries(serie)) {
      const dia = /^\d{8}$/.test(clave) ? `${clave.slice(0, 4)}-${clave.slice(4, 6)}-${clave.slice(6)}` : ''
      // Un día sin nada de sol no existe.
      if (dia < desde || dia > hasta || typeof kwhM2 !== 'number' || !(kwhM2 > 0 && kwhM2 <= 10)) continue
      filas.set(`${dia}|${latitud}|${longitud}`, { dia, latitud, longitud, kwh: kwhM2 })
    }
  }
  if (!buenos) throw new Error('la respuesta no trae la rejilla pedida')
  return [...filas.values()]
}

async function pedir(ctx: Ctx, desde: string, hasta: string, corte?: AbortSignal): Promise<Fila[]> {
  const url = new URL(ctx.config.solUrl)
  for (const [k, v] of Object.entries({ parameters: 'ALLSKY_SFC_SW_DWN', community: 'RE', ...CAJA, start: desde.replaceAll('-', ''), end: hasta.replaceAll('-', ''), format: 'JSON' })) url.searchParams.set(k, v)
  const tiempo = AbortSignal.timeout(ctx.config.solEsperaMs)
  // Un agente de cualquiera: nada dice quién pregunta.
  const respuesta = await fetch(url, { headers: { 'user-agent': 'node' }, signal: corte ? AbortSignal.any([corte, tiempo]) : tiempo })
  if (!respuesta.ok) throw new Error(`respondió ${respuesta.status}`)
  return leerSol(await respuesta.json(), desde, hasta)
}

/** Trae y guarda lo que falte o se haya podido corregir. Devuelve cuántos puntos y días quedaron escritos. */
export async function traerSol(ctx: Ctx, corte?: AbortSignal): Promise<number> {
  if (!ctx.config.solTraer) return 0
  const hoy = diaLocal(ctx.ahora(), ZONA)
  const [u] = await ctx.bd.select({ dia: max(solDias.dia) }).from(solDias)
  const tope = sumarDias(hoy, 1 - PRIMERA_VEZ)
  // Si estuvo apagado más que eso, desde donde se quedó.
  let desde = !u?.dia ? tope : [tope, [u.dia, sumarDias(hoy, -RECIENTES)].sort()[0]!].sort()[1]!
  let escritos = 0
  while (desde <= hoy) {
    const hasta = [sumarDias(desde, POR_PETICION - 1), hoy].sort()[0]!
    const filas = await pedir(ctx, desde, hasta, corte)
    for (let i = 0; i < filas.length; i += 1000) {
      await ctx.bd.insert(solDias).values(filas.slice(i, i + 1000))
        .onConflictDoUpdate({ target: [solDias.dia, solDias.latitud, solDias.longitud], set: { kwh: sql`excluded.kwh` } })
    }
    escritos += filas.length
    desde = sumarDias(hasta, 1)
  }
  return escritos
}

/**
 * El sol de los días pasados entre `desde` y `hasta`, leído de una vez para todos los sitios que se vayan a mirar. De
 * hoy en adelante no hay: eso se sigue esperando como un día normal. Solo vale para lecturas reales: lo emulado tiene
 * su propio cielo.
 */
export async function solReal(ctx: Ctx, desde: string, hasta: string): Promise<SolReal> {
  const ayer = sumarDias(diaLocal(ctx.ahora(), ZONA), -1)
  const filas = await ctx.bd.select().from(solDias).where(between(solDias.dia, desde, [hasta, ayer].sort()[0]!))
  const hay = new Map(filas.map((f) => [`${f.dia}|${f.latitud}|${f.longitud}`, f.kwh]))
  return (latitud, longitud, dia) => bilineal(latitud, longitud, (a, o) => hay.get(`${dia}|${a}|${o}`) ?? null)
}
