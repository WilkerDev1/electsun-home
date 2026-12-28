import type { Sol } from '@electsun/sol'
import { acotar } from './azar.ts'

const G = Math.PI / 180
export interface Irradiancia { ghi: number; dni: number; dhi: number }

/** Turbidez de Linke de Santo Domingo por mes (tabla SoDa a través de pvlib 0.16.2; ver docs/investigacion/firmware-y-emuladores.md). */
const LINKE = [3.85, 3.6, 4.2, 4.3, 4.75, 4.6, 4.65, 5.15, 4.65, 4.4, 4.0, 3.65]
export function porMes(tabla: readonly number[], mes: number): number {
  const x = (mes - 0.5 + 12) % 12
  const i = Math.floor(x)
  return tabla[i]! + (tabla[(i + 1) % 12]! - tabla[i]!) * (x - i)
}
export const turbidez = (mes: number) => porMes(LINKE, mes)

/** Cielo despejado de Ineichen y Perez (2002), al nivel del mar. */
export function cieloClaro(sol: Sol, linke: number, altitud = 20): Irradiancia {
  if (sol.elevacion <= 0) return { ghi: 0, dni: 0, dhi: 0 }
  const z = 90 - sol.elevacion
  const am = 1 / (sol.cosZ + 0.50572 * (96.07995 - z) ** -1.6364)
  const amAbs = am * Math.exp(-altitud / 8434)
  const fh1 = Math.exp(-altitud / 8000)
  const fh2 = Math.exp(-altitud / 1250)
  const ghi = (5.09e-5 * altitud + 0.868) * sol.extra * sol.cosZ *
    Math.exp(-(3.92e-5 * altitud + 0.0387) * amAbs * (fh1 + fh2 * (linke - 1)))
  const b1 = sol.extra * (0.664 + 0.163 / fh1) * Math.exp(-0.09 * amAbs * (linke - 1))
  const b2 = ghi * (1 - (0.1 - 0.2 * Math.exp(-linke)) / (0.1 + 0.882 / fh1)) / sol.cosZ
  const dni = Math.min(b1, b2)
  return { ghi, dni, dhi: ghi - dni * sol.cosZ }
}

export interface Plano { azimut: number; inclinacion: number }
/** Irradiancia sobre el plano del panel (Hay-Davies). `directa` ya descuenta la reflexión del vidrio. */
export function enPlano(sol: Sol, irr: Irradiancia, p: Plano, albedo = 0.2): { directa: number; difusa: number } {
  if (irr.ghi <= 0) return { directa: 0, difusa: 0 }
  const b = p.inclinacion * G
  const cosI = sol.cosZ * Math.cos(b) + Math.cos(sol.elevacion * G) * Math.sin(b) * Math.cos((sol.azimut - p.azimut) * G)
  const c = Math.max(0, cosI)
  const reflejo = c > 0.05 ? acotar(1 - 0.04 * (1 / c - 1), 0, 1) : 0
  const ai = irr.dni / sol.extra
  const rb = c / Math.max(sol.cosZ, 0.0175)
  return {
    directa: (irr.dni * c + irr.dhi * ai * rb) * reflejo,
    difusa: (irr.dhi * (1 - ai) * (1 + Math.cos(b)) + irr.ghi * albedo * (1 - Math.cos(b))) / 2 * 0.95,
  }
}
