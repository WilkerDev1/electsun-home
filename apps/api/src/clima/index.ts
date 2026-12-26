/** Qué fuente le toca a cada sistema y desde dónde se mira. */
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import type { Ctx } from '../contexto.ts'
import { zonaDe, type FuenteClima, type Lugar } from './comun.ts'
import { estadoDePlanta, fuenteEmulador } from './emulador.ts'
import { fuenteMet } from './met.ts'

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
 * Lo emulado y la demostración usan el clima del emulador; lo demás, MET Norway. `CLIMA_FUENTE` lo fuerza.
 */
export function fuenteDe(ctx: Ctx, s: SitioDelSistema): FuenteClima {
  const cual = ctx.config.climaFuente ?? (s.plantaEmulada || ctx.config.modoDemo ? 'emulador' : 'met')
  return cual === 'met' ? fuenteMet(ctx) : fuenteEmulador(ctx)
}
