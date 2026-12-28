/** Qué enseña la tarjeta de un sistema según la hora y lo que se sabe de él. Puro: la pinta `TarjetaSistema`. */
import type { Vivo } from '../datos/flota.ts'
import type { Van } from '../datos/modelo.ts'

export interface Dado { v: number | null; van?: Van | null; /** Deducido, no medido: con «≈». */ aprox?: boolean }
export interface Ensena {
  /** La cifra grande: lo que da el sol, lo que gasta la casa o, si de noche no se sabe lo que gasta, lo que hizo el sol en el día. */
  manda: Dado & { que: 'sol' | 'casa' | 'dia' }
  /** Lo que gasta la casa, cuando la cifra grande es otra. */
  casa?: Dado
  /** Va con la red. Solo se dice cuando manda la casa: de día, lo que manda es el sol. */
  red?: boolean
  /** Falta si no tiene batería. `usa`: la casa va con ella. `dura`: para cuántas horas alcanza, estimado. */
  bateria?: { soc: number | null; usa: boolean; dura: number | null }
  /** Los kWh de hoy, si no son ya la cifra grande. */
  hoy?: Dado
}
type Sis = { sinLink?: boolean; estado: string; bateria: boolean }

/** De noche, o con el sol tan bajo que ya no da nada, un cero no dice nada: manda la casa. Un cero con el sol alto sí importa. */
export const mandaCasa = (pv: number | null, altura: number) => altura < -0.6 || (altura < 8 && pv !== null && pv < 0.05)

/** Nulo: sin Electsun Link no hay cifras ni las va a haber. */
export function queEnsena(x: Sis, v: Vivo, altura: number): Ensena | null {
  if (x.sinLink) return null
  const deCasa = mandaCasa(v.pv, altura), sol: Dado = { v: v.pv, van: v.van }, casa: Dado = { v: v.casa ?? v.vanCasa?.v ?? null, van: v.casa === null ? v.vanCasa : null, ...(v.casa !== null && v.casaCalculada && { aprox: true }) }
  // Callado, o con la lista vieja: ni lo de antes ni una fila de rayas.
  if (x.estado === 'sindatos' || (v.pv === null && v.soc === null && v.fuente === null && casa.v === null)) return { manda: { que: deCasa ? 'casa' : 'sol', v: null } }
  const usa = deCasa && v.fuente === 'bateria', bateria = x.bateria ? { bateria: { soc: v.soc, usa, dura: usa ? v.dura : null } } : {}, hoy: Dado | null = v.hoy === null ? null : { v: v.hoy, van: v.vanHoy }
  if (!deCasa) return { manda: { que: 'sol', ...sol }, casa, ...bateria, ...(hoy && { hoy }) }
  const red = v.fuente === 'calle'
  if (casa.v === null && hoy) return { manda: { que: 'dia', ...hoy }, casa, red, ...bateria }
  return { manda: { que: 'casa', ...casa }, red, ...bateria, ...(hoy && { hoy }) }
}

/** Cifras de una mirada: sin decimal cuando ya sobra, y con dos cuando uno solo daría un cero que no es. */
export const decimales = (v: number | null) => (v === null ? 1 : Math.abs(v) >= 99.95 ? 0 : v !== 0 && Math.abs(v) < 0.05 ? 2 : 1)
/** Cuánto hace, en horas: «8 min», «3 h», «2 días». */
export const cuantoHace = (h: number) => (Math.round(h * 60) < 60 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} días`)
