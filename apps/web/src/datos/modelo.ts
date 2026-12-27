/** El día de un sistema en 144 tramos de 10 minutos, con las cuentas y los formatos que usan todas las pantallas. */
import { irradianciaClara, posicionSol, salidaYPuesta } from '@electsun/sol'
import { medianoche, msDe, reloj } from '../fuentes/real/adaptar/tiempo.ts'
import { alPublicar, hora } from '../fuentes/real/tienda.ts'

export const PASO = 10
export const N = 144
export const horaDe = (i: number) => (i * PASO) / 60
export type Tipo = 'hibrido' | 'inyeccion' | 'aislado'
export type EscenaId = 'casa' | 'villa' | 'edificio' | 'comercio' | 'fabrica' | 'finca'
/** Lo que no se sabe es `null`, y se dibuja como hueco. Un kW es potencia media del tramo; `soc`, la carga en %. */
export type Curva = (number | null)[]

// ── Sol, donde está el sistema ──
/** Hora de salida y de puesta de hoy. */
export let SALE = 6.9, PONE = 18.1
let deSol = ''
alPublicar(() => {
  const k = `${hora.dia}|${hora.lat}|${hora.lon}`; if (k === deSol) return
  deSol = k; const m = medianoche(hora.dia, hora.zona), s = salidaYPuesta(m, hora.lat, hora.lon); if (s.sale !== null && s.pone !== null) { SALE = (s.sale - m) / 36e5; PONE = (s.pone - m) / 36e5 }
})
const sitio = (h: number, dia: number) => posicionSol(msDe(dia, h, hora.zona), hora.lat, hora.lon)
export function sol(h: number, dia = hora.dia) { return { altura: sitio(h, dia).altura, sale: SALE, pone: PONE } }
/** 0 al salir, 1 al ponerse; la noche se estira a los lados. Es la `d` de las escenas. */
export const fraccionDia = (h: number) => { const d = (h - SALE) / (PONE - SALE); return d <= 1.5 ? d : d - 24 / (PONE - SALE) }
/** W/m² sobre un techo inclinado 15° al sur, con cielo limpio. */
export const irradianciaLimpia = (h: number, dia = hora.dia) => irradianciaClara(sitio(h, dia), 180, 15)

export const azar = (s: number) => { const x = Math.sin(s * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
export const ruido = (x: number, s = 0) => { const i = Math.floor(x), f = x - i, k = f * f * (3 - 2 * f); return azar(i + s * 57) * (1 - k) + azar(i + 1 + s * 57) * k }

/** `NaN`: no se sabe. `HAY` en `bateriaKwh`: tiene batería, pero no se sabe de cuánto. */
export interface Planta { kwp: number; inversorKw: number; bateriaKwh: number; tipo: Tipo; consumo: number; semilla: number; negocio?: boolean; nubes?: number; /** Lo que la batería guarda en un apagón, en %. Sale del ajuste del inversor o de quien instaló. Sin dato no se supone. */ reserva?: number }
export const HAY = 1e-9
/** Lo que dicen los contadores del equipo, en kWh. */
export interface Contador { sol: number | null; casa: number | null; entregada: number | null; comprada: number | null; carga: number | null; descarga: number | null; /** Lo que gastó la casa lo contó el equipo. Si no, sale de los demás totales, y restarla de ellos da cero pérdidas siempre. */ casaMedida?: boolean; /** Qué parte de lo que gastó la casa no se compró, según el servidor. */ independencia?: number | null; /** Lo que los paneles metieron en la batería, según el servidor. */ solABateria?: number | null; /** De dónde salió lo que gastó la casa. */ origen: { solar: number; bateria: number; red: number } | null }
export interface Dia { pv: Curva; casa: Curva; bateria: Curva; calle: Curva; soc: Curva; esperado: Curva; margen: Curva; sinLuz: boolean[]; /** Con luz en la calle y el inversor suelto de ella. Falta si no se sabe tramo a tramo. */ suelto?: boolean[]; /** Hasta el tramo `hasta`, los kWh son los del contador, no la suma de la curva. */ contador?: Contador; hasta?: number }
export interface Apagon { dia: number; desde: number; hasta: number }
/**
 * Rendimiento del inversor al pasar de continua a alterna. Aquí no se usa para inventar nada: lo que entra y lo que sale están medidos.
 * Sirve para estimar cuánto aguanta una batería.
 */
export const ETA = 0.975

export const suma = (v: Curva, hasta = N, f = (x: number) => x) => { let s = 0; for (let i = 0; i < Math.min(hasta, v.length); i++) s += f(v[i] ?? 0); return (s * PASO) / 60 }
export const pos = (x: number) => Math.max(0, x), neg = (x: number) => Math.max(0, -x)
/** La lectura que está llegando, para que «ahora» sea esa cifra y no la media del tramo. */
const VIVA = new WeakMap<Curva, { h: number; v: number | null }>()
export const vivaDe = (c: Curva) => VIVA.get(c)
export const ponerViva = (c: Curva, h: number, v: number | null) => { VIVA.set(c, { h, v }) }
export const en = (v: Curva, h: number): number | null => {
  const l = VIVA.get(v); if (l && Math.abs(l.h - h) < 0.02) return l.v
  const x = Math.min(N - 1, Math.max(0, (h * 60) / PASO)), i = Math.floor(x), a = v[i] ?? null, b = v[Math.min(N - 1, i + 1)] ?? null
  if (x - i < 1e-6) return a
  // Al borde de un hueco vale el tramo que sí se leyó, si es el que cae más cerca.
  if (a === null || b === null) return x - i < 0.5 ? a : b
  return a + (b - a) * (x - i)
}

/**
 * De dónde salió y adónde fue la energía hasta `hasta`, en kWh. Del contador del equipo si lo hay; si no, de la curva.
 * `perdida` es lo que entra menos lo que sale; nula si no cuadra, si no se sabe, o si la casa no la contó el equipo.
 * Lo comprado puede haber ido también a la batería: si las dos cuentas del servidor no coinciden en cuánto, no se dice quién la cargó.
 */
export function balance(d: Dia, hasta = N) {
  const c = d.contador, i = Math.min(hasta, N)
  if (c && hasta >= (d.hasta ?? N) - 1) {
    const o = c.origen, casa = c.casa, sol = c.sol, entra = sol === null ? null : sol + (c.descarga ?? 0) + (c.comprada ?? 0), sale = casa === null ? null : casa + (c.carga ?? 0) + (c.entregada ?? 0), p = entra === null || sale === null ? null : entra - sale
    const aparte = c.comprada !== null && o ? Math.max(0, c.comprada - o.red) : 0, poco = Math.max(0.3, (c.carga ?? 0) * 0.05), sola = aparte < 0.3, cuadra = c.solABateria != null && c.carga !== null && Math.abs(c.carga - c.solABateria - aparte) <= poco
    return { sol, casa, solCasa: o?.solar ?? null, bateriaCasa: o?.bateria ?? null, calleCasa: o?.red ?? null, solBateria: c.carga, solABateria: sola ? c.carga : cuadra ? c.solABateria! : null, calleABateria: sola ? 0 : cuadra ? aparte : null, solCalle: c.entregada, bateriaSale: c.descarga, comprada: c.comprada, perdida: c.casaMedida && p !== null && p >= 0 ? p : null, independencia: c.independencia !== undefined ? c.independencia : casa && c.comprada !== null ? Math.max(0, 1 - c.comprada / casa) : null, autoconsumo: sol && c.entregada !== null ? Math.max(0, 1 - c.entregada / sol) : null }
  }
  const s = (v: Curva, f: (x: number) => number = (x) => x) => (v.slice(0, i).some((x) => x !== null) ? suma(v, i, f) : null)
  const sol = s(d.pv), casa = s(d.casa), carga = s(d.bateria, neg), descarga = s(d.bateria, pos), entregada = s(d.calle, neg), comprada = s(d.calle, pos)
  // Más de la calle de lo que gastaba la casa: el resto iba a la batería, y no hay cómo repartirlo.
  const mezcla = d.calle.slice(0, i).some((v, j) => v !== null && d.casa[j] != null && v > d.casa[j]! + 0.15)
  return { sol, casa, solCasa: null, bateriaCasa: null, calleCasa: null, solBateria: carga, solABateria: null, calleABateria: null, solCalle: entregada, bateriaSale: descarga, comprada, perdida: null, independencia: casa && comprada !== null && !mezcla ? Math.max(0, 1 - comprada / casa) : null, autoconsumo: sol && entregada !== null ? Math.max(0, 1 - entregada / sol) : null }
}

// ── Formato dominicano ──
export const num = (x: number | null | undefined, dec = 1) => (x === null || x === undefined || !Number.isFinite(x) || (x !== 0 && Math.abs(x) <= HAY) ? '—' : (Object.is(+x.toFixed(dec), -0) ? 0 : +x.toFixed(dec)).toLocaleString('es-DO', { minimumFractionDigits: dec, maximumFractionDigits: dec }).replace('-', '−'))
export { reloj }
/** «35 min», «2 h 10» o, desde dos días, «3 días». */
export const duracion = (h: number) => { if (!Number.isFinite(h)) return '—'; const m = Math.round(h * 60); return m < 60 ? `${m} min` : h >= 48 ? `${Math.round(h / 24)} días` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ''}` }
