/**
 * Azar sin estado: el valor depende solo de (semilla, canal, índice). Así el tiempo, el consumo y los apagones
 * de una fecha son siempre los mismos, se llegue a ella en vivo, acelerando o generando historia.
 */
export function azar(semilla: number, canal: number, i: number): number {
  let h = Math.imul(semilla ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(canal + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul(i | 0, 0x27d4eb2f)
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 13), 0x297a2d39)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Normal estándar (Box-Muller). */
export const normal = (semilla: number, canal: number, i: number) =>
  Math.sqrt(-2 * Math.log(1 - azar(semilla, canal, i))) * Math.cos(2 * Math.PI * azar(semilla, canal + 5000, i))

/** Ruido suave entre -1 y 1 que cambia de rumbo cada `periodo` segundos. */
export function ruido(semilla: number, canal: number, t: number, periodo: number): number {
  const x = t / periodo
  const i = Math.floor(x)
  const f = x - i
  const s = f * f * (3 - 2 * f)
  const a = azar(semilla, canal, i)
  return 2 * (a + (azar(semilla, canal, i + 1) - a) * s) - 1
}

export const acotar = (x: number, min: number, max: number) => (x < min ? min : x > max ? max : x)
export const suave = (x: number) => { const v = acotar(x, 0, 1); return v * v * (3 - 2 * v) }
