import type { Detalle } from '../datos'

/** De dónde viene la energía de una corriente: sol, batería y calle. Suman 1, o todo cero si no corre nada. */
export type Mezcla = readonly [sol: number, bateria: number, calle: number]
export interface Corrientes {
  strings: { w: number; perdido: number }[]
  /** Positiva al descargar. */
  bateria: { w: number; mezcla: Mezcla }
  /** Positiva hacia la casa; negativa al cargar la batería con la calle. */
  inversor: { w: number; mezcla: Mezcla }
  /** Positiva al comprar. */
  calle: { w: number; mezcla: Mezcla }
  casa: { w: number; mezcla: Mezcla }
  aparatos: number[]
  calor: number
}
/** Lo que se pierde dentro del inversor, sin lo que se queda en las celdas de la batería. */
export const perdidasDe = (d: Detalle) => ({ ...d.inversor.perdidas, bateria: Math.max(0, d.inversor.perdidas.bateria - (d.bateria?.calor ?? 0)) })
export const calorDe = (d: Detalle) => Object.values(perdidasDe(d)).reduce((a, b) => a + b, 0)
const SOL: Mezcla = [1, 0, 0], BATERIA: Mezcla = [0, 1, 0], CALLE: Mezcla = [0, 0, 1]
const partir = (a: number, b: number, c: number): Mezcla | null => { const t = a + b + c; return t > 0.5 ? [a / t, b / t, c / t] : null }

/** Reparte lo que mide el modelo entre los cauces de la sala. No calcula física: solo dice qué parte de cada corriente es de quién. */
export const corrientesDe = (d: Detalle): Corrientes => mezclar({
  strings: d.strings.map((s) => ({ w: s.potencia, perdido: Math.max(0, s.ideal - s.potencia) })), bat: d.bateria?.potencia ?? 0, red: d.red.potencia, recibe: d.casa.recibe,
  // Por el nudo de la casa y no por lo que dice el inversor: lo que él gasta en espera sale de la calle y también se ve.
  ac: d.casa.recibe - d.red.potencia, aparatos: d.casa.aparatos.map((a) => (d.casa.pide > 0 ? (a.w * d.casa.recibe) / d.casa.pide : 0)), calor: calorDe(d),
})
export function mezclar({ strings, bat, red, recibe, ac, aparatos, calor }: { strings: Corrientes['strings']; bat: number; red: number; recibe: number; ac: number; aparatos: number[]; calor: number }): Corrientes {
  const pv = strings.reduce((s, x) => s + x.w, 0), entraRed = Math.max(0, -ac), entra = partir(pv, Math.max(0, bat), 0) ?? SOL, delInversor = Math.min(recibe, Math.max(0, ac)), deCalle = recibe - delInversor
  return {
    strings, bateria: { w: bat, mezcla: bat > 0 ? BATERIA : partir(pv, 0, entraRed) ?? SOL }, inversor: { w: ac, mezcla: ac < 0 ? CALLE : entra }, calle: { w: red, mezcla: red < 0 ? entra : CALLE },
    casa: { w: recibe, mezcla: partir(delInversor * entra[0], delInversor * entra[1], deCalle) ?? CALLE }, aparatos, calor,
  }
}
/** Lo más grande que corre ahora, para elegir la escala. */
export const mayorDe = (c: Corrientes) => {
  const sol = c.strings.reduce((s, x) => s + x.w, 0)
  return Math.max(sol + Math.max(0, c.bateria.w), c.casa.w + Math.max(0, -c.calle.w), Math.max(0, -c.inversor.w))
}
/** Píxeles por vatio. Dentro de un instante todo guarda proporción; entre la noche y el mediodía la escala se estira para que siempre se vea. */
export const escalaDe = (mayor: number, tope: number) => (tope / 10_000 ** 0.4) / Math.max(1500, mayor) ** 0.6

/** Mueve todas las cifras hacia su sitio a la vez, para que el río crezca y baje sin saltos. */
export function acercar(a: Corrientes, b: Corrientes, k: number): { c: Corrientes; quieto: boolean } {
  let quieto = true
  const n = (x: number, y: number, fin = 1.5) => { if (Math.abs(y - x) < fin) return y; quieto = false; return x + (y - x) * k }
  const m = (x: Mezcla, y: Mezcla): Mezcla => [n(x[0], y[0], 0.004), n(x[1], y[1], 0.004), n(x[2], y[2], 0.004)]
  const par = (x: { w: number; mezcla: Mezcla }, y: { w: number; mezcla: Mezcla }) => ({ w: n(x.w, y.w), mezcla: m(x.mezcla, y.mezcla) })
  const c: Corrientes = {
    strings: b.strings.map((s, i) => ({ w: n(a.strings[i]?.w ?? 0, s.w), perdido: n(a.strings[i]?.perdido ?? 0, s.perdido) })),
    bateria: par(a.bateria, b.bateria), inversor: par(a.inversor, b.inversor), calle: par(a.calle, b.calle), casa: par(a.casa, b.casa),
    aparatos: b.aparatos.map((w, i) => n(a.aparatos[i] ?? 0, w)), calor: n(a.calor, b.calor),
  }
  return { c, quieto }
}
export const nada = (d: { strings: number; aparatos: number }): Corrientes => ({
  strings: Array.from({ length: d.strings }, () => ({ w: 0, perdido: 0 })), bateria: { w: 0, mezcla: SOL }, inversor: { w: 0, mezcla: SOL }, calle: { w: 0, mezcla: CALLE }, casa: { w: 0, mezcla: SOL }, aparatos: Array(d.aparatos).fill(0) as number[], calor: 0,
})
