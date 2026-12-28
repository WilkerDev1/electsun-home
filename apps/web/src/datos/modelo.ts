/** El día de un sistema en 144 tramos de 10 minutos, con las cuentas y los formatos que usan todas las pantallas. */
import { faseLuna, irradianciaClara, posicionSol, salidaYPuesta } from '@electsun/sol'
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
const suSol = new Map<string, [number, number]>()
/** Cuándo salió y se puso el sol hace `k` días, en horas de ese día. */
export function salePone(k = 0): [number, number] {
  if (!k) return [SALE, PONE]
  const c = `${hora.dia - k}|${hora.lat}|${hora.lon}|${hora.zona}`, ya = suSol.get(c); if (ya) return ya
  const m = medianoche(hora.dia - k, hora.zona), s = salidaYPuesta(m, hora.lat, hora.lon), r: [number, number] = s.sale !== null && s.pone !== null ? [(s.sale - m) / 36e5, (s.pone - m) / 36e5] : [SALE, PONE]
  if (suSol.size > 800) suSol.clear(); suSol.set(c, r); return r
}
const sitio = (h: number, dia: number) => posicionSol(msDe(dia, h, hora.zona), hora.lat, hora.lon)
export function sol(h: number, dia = hora.dia) { return { altura: sitio(h, dia).altura, sale: SALE, pone: PONE } }
/** Cómo está la luna hoy a esa hora. */
export const luna = (h: number) => faseLuna(msDe(hora.dia, h, hora.zona))
/** 0 al salir, 1 al ponerse; la noche se estira a los lados. Es la `d` de las escenas. */
export const fraccionDia = (h: number) => { const d = (h - SALE) / (PONE - SALE); return d <= 1.5 ? d : d - 24 / (PONE - SALE) }
/** W/m² sobre un techo inclinado 15° al sur, con cielo limpio. */
export const irradianciaLimpia = (h: number, dia = hora.dia) => irradianciaClara(sitio(h, dia), 180, 15)

export const azar = (s: number) => { const x = Math.sin(s * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }

/** `NaN`: no se sabe. `HAY` en `bateriaKwh`: tiene batería, pero no se sabe de cuánto. */
export interface Planta { kwp: number; inversorKw: number; bateriaKwh: number; tipo: Tipo; consumo: number; semilla: number; negocio?: boolean; nubes?: number; /** Lo que la batería guarda en un apagón, en %. Sale del ajuste del inversor o de quien instaló. Sin dato no se supone. */ reserva?: number }
export const HAY = 1e-9
/** La energía de cada origen a cada destino, en kWh. `resto`: entró y no aparece. `sinOrigen`: salió más de lo que entró, y no se sabe de dónde. */
interface Reparto { sol: { casa: number; bateria: number; calle: number; resto: number }; calle: { casa: number; bateria: number; resto: number }; bateria: { casa: number; calle: number; resto: number }; /** La planta eléctrica, si el equipo la mide. */ generador?: { casa: number; bateria: number; resto: number }; sinOrigen: { casa: number; bateria: number; calle: number } }
/** Con varios inversores y alguno sin saberse: lo que suman los demás. No es el total: donde se enseñe va siempre con su «4 de 5». `v` nulo: ni eso se puede dar. */
export interface Van { v: number | null; leidos: number; de: number }
/** Lo que dicen los contadores del equipo, en kWh. */
export interface Contador { sol: number | null; /** Falta lo de algún inversor: `sol` va nulo. */ vanSol?: Van | null; casa: number | null; entregada: number | null; comprada: number | null; carga: number | null; descarga: number | null; /** Lo que gastó la casa lo contó el equipo. Si no, sale de los demás totales, y restarla de ellos da cero pérdidas siempre. */ casaMedida?: boolean; /** Qué parte de lo que gastó la casa no se compró, según el servidor. */ independencia?: number | null; /** Lo que los paneles metieron en la batería, según el servidor. */ solABateria?: number | null; /** De dónde vino y adónde fue todo, según el servidor. */ reparto?: Reparto | null; /** De dónde salió lo que gastó la casa. `sinOrigen`: lo que nadie midió. */ origen: { solar: number; bateria: number; red: number; generador?: number; sinOrigen?: number } | null }
export interface Dia { pv: Curva; casa: Curva; bateria: Curva; calle: Curva; soc: Curva; esperado: Curva; margen: Curva; sinLuz: boolean[]; /** Con luz en la calle y el inversor suelto de ella. Falta si no se sabe tramo a tramo. */ suelto?: boolean[]; /** Hasta el tramo `hasta`, los kWh son los del contador, no la suma de la curva. */ contador?: Contador; hasta?: number; /** Lo esperado no viene de un pronóstico: es un día normal de la época. */ normal?: boolean; /** Los tramos a los que les falta algún inversor: ahí la curva va nula. `ahora`: la lectura que está llegando. */ van?: { pv: (Van | null)[]; bateria: (Van | null)[]; ahora: ({ h: number } & VanAhora) | null } }
/** Lo que falta en una lectura, por lo que falte de algún inversor. */
export interface VanAhora { pv?: Van; bateria?: Van; casa?: Van }
/** Lo que falta a esa hora. Nulo: nada. */
export function vanEn(d: Dia, h: number): VanAhora | null {
  const V = d.van; if (!V) return null; if (V.ahora && Math.abs(V.ahora.h - h) < 0.02) return V.ahora
  const x = Math.min(N - 1, Math.max(0, h * 6)), de = (L: (Van | null)[]) => L[Math.round(x)] ?? L[Math.floor(x)] ?? undefined, pv = de(V.pv), bateria = de(V.bateria); return pv || bateria ? { pv, bateria, casa: { ...(pv ?? bateria)!, v: null } } : null
}
export interface Apagon { dia: number; desde: number; hasta: number }
/**
 * Rendimiento del inversor al pasar de continua a alterna. Aquí no se usa para inventar nada: lo que entra y lo que sale están medidos.
 * Sirve para estimar cuánto aguanta una batería.
 */
export const ETA = 0.975

/** El total solo si no falta ningún paso: una suma con huecos se compararía con un total entero. */
export const sumaEntera = (v: Curva): number | null => (v.every((x) => x !== null) ? suma(v) : null)
export const suma = (v: Curva, hasta = N, f = (x: number) => x) => { let s = 0; for (let i = 0; i < Math.min(hasta, v.length); i++) s += f(v[i] ?? 0); return (s * PASO) / 60 }
const pos = (x: number) => Math.max(0, x), neg = (x: number) => Math.max(0, -x)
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
  const r = cuentaDe(d, hasta), q = d.contador?.vanSol
  return q && hasta >= (d.hasta ?? N) - 1 ? { ...r, sol: q.v, van: q as Van | null } : { ...r, van: null as Van | null }
}
function cuentaDe(d: Dia, hasta: number) {
  const c = d.contador, i = Math.min(hasta, N)
  if (c && hasta >= (d.hasta ?? N) - 1) {
    const o = c.origen, casa = c.casa, sol = c.sol, entra = sol === null ? null : sol + (c.descarga ?? 0) + (c.comprada ?? 0), sale = casa === null ? null : casa + (c.carga ?? 0) + (c.entregada ?? 0), p = entra === null || sale === null ? null : entra - sale
    const aparte = c.comprada !== null && o ? Math.max(0, c.comprada - o.red) : 0, poco = Math.max(0.3, (c.carga ?? 0) * 0.05), sola = aparte < 0.3, cuadra = c.solABateria != null && c.carga !== null && Math.abs(c.carga - c.solABateria - aparte) <= poco
    const R = c.reparto, falta = R ? R.sinOrigen.casa : o ? (o.sinOrigen ?? 0) + (sol !== null ? Math.max(0, o.solar - sol) : 0) : 0, G = R?.generador, planta = G ? G.casa + G.bateria + G.resto : o?.generador ?? 0
    // Lo que nadie midió no se le apunta al sol. Si es mucho de lo que gastó la casa, no se sabe cuánto vino sin la calle. Con reparto también vale la del servidor: sabe qué de la batería se había cargado de la calle.
    const independencia = falta > Math.max(0.3, (casa ?? 0) * 0.05) ? null : c.independencia !== undefined ? c.independencia : casa && c.comprada !== null ? Math.max(0, 1 - c.comprada / casa) : null
    if (R) {
      const resto = R.sol.resto + R.calle.resto + R.bateria.resto + (G?.resto ?? 0), sin = R.sinOrigen.casa + R.sinOrigen.bateria + R.sinOrigen.calle
      return { sol, casa, solCasa: R.sol.casa, bateriaCasa: R.bateria.casa, calleCasa: R.calle.casa, solBateria: c.carga, solABateria: R.sol.bateria, calleABateria: R.calle.bateria, solCalle: c.entregada, bateriaSale: c.descarga, comprada: c.comprada, perdida: c.casaMedida || resto >= 0.05 ? resto : null, independencia, autoconsumo: sol && c.entregada !== null ? Math.max(0, 1 - R.sol.calle / sol) : null, reparto: R as Reparto | null, sinOrigen: sin >= 0.05 ? sin : null, planta: planta >= 0.05 ? planta : null, plantaCasa: G?.casa ?? null }
    }
    return { sol, casa, solCasa: o ? (sol === null ? o.solar : Math.min(o.solar, sol)) : null, bateriaCasa: o?.bateria ?? null, calleCasa: o?.red ?? null, solBateria: c.carga, solABateria: sola ? c.carga : cuadra ? c.solABateria! : null, calleABateria: sola ? 0 : cuadra ? aparte : null, solCalle: c.entregada, bateriaSale: c.descarga, comprada: c.comprada, /* Con la planta sin repartir no se sabe qué se perdió. */ perdida: c.casaMedida && p !== null && p >= 0 && !planta ? p : null, independencia, autoconsumo: sol && c.entregada !== null ? Math.max(0, 1 - c.entregada / sol) : null, reparto: null as Reparto | null, sinOrigen: falta >= 0.05 ? falta : null, planta: planta >= 0.05 ? planta : null, plantaCasa: o?.generador ?? null }
  }
  const s = (v: Curva, f: (x: number) => number = (x) => x) => (v.slice(0, i).some((x) => x !== null) ? suma(v, i, f) : null)
  const sol = s(d.pv), casa = s(d.casa), carga = s(d.bateria, neg), descarga = s(d.bateria, pos), entregada = s(d.calle, neg), comprada = s(d.calle, pos)
  // Más de la calle de lo que gastaba la casa: el resto iba a la batería, y no hay cómo repartirlo.
  const mezcla = d.calle.slice(0, i).some((v, j) => v !== null && d.casa[j] != null && v > d.casa[j]! + 0.15)
  return { sol, casa, solCasa: null, bateriaCasa: null, calleCasa: null, solBateria: carga, solABateria: null, calleABateria: null, solCalle: entregada, bateriaSale: descarga, comprada, perdida: null, independencia: casa && comprada !== null && !mezcla ? Math.max(0, 1 - comprada / casa) : null, autoconsumo: sol && entregada !== null ? Math.max(0, 1 - entregada / sol) : null, reparto: null as Reparto | null, sinOrigen: null as number | null, planta: null as number | null, plantaCasa: null as number | null }
}

// ── Formato dominicano ──
/** Uno por cantidad de decimales: hacerlo cuesta más que usarlo, y al llevar la hora se escriben cientos de cifras. */
const FORMATOS: Intl.NumberFormat[] = [], formato = (dec: number) => (FORMATOS[dec] ??= new Intl.NumberFormat('es-DO', { minimumFractionDigits: dec, maximumFractionDigits: dec }))
export const num = (x: number | null | undefined, dec = 1) => (x === null || x === undefined || !Number.isFinite(x) || (x !== 0 && Math.abs(x) <= HAY) ? '—' : formato(dec).format(Object.is(+x.toFixed(dec), -0) ? 0 : +x.toFixed(dec)).replace('-', '−'))
/** Lo de la red que no llega a la décima no es un cero: hay inversores que escriben 0 por debajo de 100 W. */
export const roza = (v: number | null | undefined): v is number => typeof v === 'number' && +Math.abs(v).toFixed(1) === 0
/** Una cifra de una curva, con lo de la red que roza el cero. Sin luz sí es cero. */
export const numDe = (id: string, v: number | null | undefined, dec = 1, sinLuz = false) => (id === 'calle' && !sinLuz && roza(v) ? `<${num(0.1)}` : num(v, dec))
export { reloj }
/** «35 min», «2 h 10» o, desde dos días, «3 días». */
export const duracion = (h: number) => { if (!Number.isFinite(h)) return '—'; const m = Math.round(h * 60); return m < 60 ? `${m} min` : h >= 48 ? `${Math.round(h / 24)} días` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ''}` }
