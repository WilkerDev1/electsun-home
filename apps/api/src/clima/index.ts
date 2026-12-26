/** Qué fuente le toca a cada sistema y desde dónde se mira. */
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import type { Api } from '@electsun/contratos'
import type { Ctx } from '../contexto.ts'
import { and, gte, inArray, lt } from 'drizzle-orm'
import { climaHoras } from '../bd/esquema.ts'
import { diaLocal, horaDelDia, inicioDia, rangoDias, sumarDias, ZONA } from '../dominio/tiempo.ts'
import { zonaDe, type FuenteClima, type Lugar } from './comun.ts'
import { estadoDePlanta, fuenteEmulador, horaEmulada } from './emulador.ts'
import { claveZona, fuenteMet } from './met.ts'

export * from './comun.ts'
export { estadoDePlanta }

export interface SitioDelSistema { latitud: number; longitud: number; plantaEmulada: string | null }

const Plantas = z.array(z.object({ nombre: z.string(), semilla: z.number() }))
let plantas: z.infer<typeof Plantas> | undefined
function semillas() {
  try {
    return plantas ??= Plantas.parse(JSON.parse(readFileSync(new URL('../../../emulador/plantas.json', import.meta.url), 'utf8')))
  } catch { return [] }
}

/** Sin planta, una semilla por casilla: dos vecinos de la demostración tienen el mismo cielo. */
const semillaDeZona = (z: { latitud: number; longitud: number }) => Math.abs(Math.round(z.latitud * 10) * 4099 + Math.round(z.longitud * 10)) % 100_000

export function lugarDe(s: SitioDelSistema): Lugar {
  const zona = zonaDe(s.latitud, s.longitud)
  const p = s.plantaEmulada ? semillas().find((x) => x.nombre === s.plantaEmulada) : undefined
  return { zona, planta: { nombre: p ? p.nombre : null, semilla: p?.semilla ?? semillaDeZona(zona) } }
}

/**
 * Lo emulado y la demostración usan el clima simulado; lo real, MET Norway, y solo si hay con qué identificarse
 * (`CLIMA_AGENTE`). Sin eso un sistema real no tiene clima: uno simulado junto a lecturas de verdad parecería medido.
 * `CLIMA_FUENTE` lo fuerza; forzado el simulado, la respuesta lo dice en `fuente`.
 *
 * `origen` es el de las lecturas del sistema: con lecturas reales es real aunque el servidor esté en demostración.
 */
function cualDe(ctx: Ctx, s: SitioDelSistema, origen: Api.Lectura['origen'] | null): 'emulador' | 'met' {
  const emulado = origen === 'emulado' || (origen === null && (!!s.plantaEmulada || ctx.config.modoDemo))
  return ctx.config.climaFuente ?? (emulado ? 'emulador' : 'met')
}
export function fuenteDe(ctx: Ctx, s: SitioDelSistema, origen: Api.Lectura['origen'] | null): FuenteClima | null {
  if (cualDe(ctx, s, origen) === 'emulador') return fuenteEmulador(ctx)
  return ctx.config.climaAgente ? fuenteMet(ctx) : null
}

/** En un tejado, a partir de aquí se deja para otro día: milímetros entre las 7 de la mañana y las 7 de la tarde. */
const FUERTE_MM = 10
const simulados = new Map<string, number>()
/**
 * Los días con lluvia fuerte en horas de trabajo. De lo real, lo último que se guardó: la agenda no espera a un servicio de
 * fuera, y de lo que no se sabe no se dice nada.
 */
export async function lluviaFuerte(ctx: Ctx, sitios: (SitioDelSistema & { id: string; origen: Api.Lectura['origen'] | null })[], hoy: string, dias: number): Promise<{ id: string; dia: string }[]> {
  const fechas = rangoDias(hoy, sumarDias(hoy, dias - 1)), deTrabajo = (ts: number) => { const h = horaDelDia(new Date(ts), ZONA); return h >= 7 && h < 19 }
  const reales = sitios.filter((s) => cualDe(ctx, s, s.origen) === 'met'), zonas = [...new Set(reales.map((s) => claveZona(zonaDe(s.latitud, s.longitud))))], mm = new Map<string, number>()
  if (zonas.length) {
    const filas = await ctx.bd.select().from(climaHoras).where(and(inArray(climaHoras.zona, zonas), gte(climaHoras.ts, inicioDia(hoy, ZONA)), lt(climaHoras.ts, inicioDia(sumarDias(hoy, dias), ZONA))))
    for (const f of filas) {
      const mitad = f.ts.getTime() + f.horas * 1_800_000, clave = `${f.zona}|${diaLocal(new Date(mitad), ZONA)}`
      if (deTrabajo(mitad)) mm.set(clave, (mm.get(clave) ?? 0) + (f.datos.lluviaMm ?? 0))
    }
  }
  const caen = (s: (typeof sitios)[number], dia: string): number => {
    if (reales.includes(s)) return mm.get(`${claveZona(zonaDe(s.latitud, s.longitud))}|${dia}`) ?? 0
    const lugar = lugarDe(s), clave = `${lugar.planta.semilla}|${dia}`
    let total = simulados.get(clave)
    if (total === undefined) {
      const desde = inicioDia(dia, ZONA).getTime()
      total = 0
      for (let h = 7; h < 19; h++) total += horaEmulada(lugar, desde + h * 3_600_000).lluviaMm ?? 0
      simulados.set(clave, total)
    }
    return total
  }
  return sitios.flatMap((s) => fechas.filter((dia) => caen(s, dia) >= FUERTE_MM).map((dia) => ({ id: s.id, dia })))
}
