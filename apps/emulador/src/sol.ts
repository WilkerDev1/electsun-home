import { acotar } from './azar.ts'

const G = Math.PI / 180
export interface Sol { elevacion: number; azimut: number; cosZ: number; extra: number }
export interface Irradiancia { ghi: number; dni: number; dhi: number }

/** Posición aparente (grados; azimut desde el norte, hacia el este). Meeus, precisión reducida: error menor de 0,02°. */
export function posicionSolar(t: number, lat: number, lon: number): Sol {
  const jd = t / 86400 + 2440587.5
  const T = (jd + 69 / 86400 - 2451545) / 36525
  const L = 280.46646 + T * (36000.76983 + T * 0.0003032)
  const M = (357.52911 + T * (35999.05029 - 0.0001537 * T)) * G
  const e = 0.016708634 - T * 0.000042037
  const C = Math.sin(M) * (1.914602 - T * 0.004817) + Math.sin(2 * M) * 0.019993 + Math.sin(3 * M) * 0.000289
  const omega = (125.04 - 1934.136 * T) * G
  const lambda = (L + C - 0.00569 - 0.00478 * Math.sin(omega)) * G
  const eps = (23.439291 - 0.0130042 * T + 0.00256 * Math.cos(omega)) * G
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda))
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda))
  const gmst = 280.46061837 + 360.98564736629 * (jd - 2451545)
  const H = (gmst + lon) * G - ra
  const cosZ = Math.sin(lat * G) * Math.sin(dec) + Math.cos(lat * G) * Math.cos(dec) * Math.cos(H)
  const el = Math.asin(acotar(cosZ, -1, 1)) / G
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(lat * G) - Math.sin(lat * G) * Math.cos(H)) / G
  const refraccion = el > -1 ? 0.0167 / Math.tan((el + 10.3 / (el + 5.11)) * G) : 0
  const elevacion = el + refraccion
  const r = (1.000001018 * (1 - e * e)) / (1 + e * Math.cos(M + C * G))
  return { elevacion, azimut: (az + 360) % 360, cosZ: Math.sin(elevacion * G), extra: 1366.1 / (r * r) }
}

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
