/** Cómo se dice que a una suma le falta algún inversor. La cifra nunca va sin esto. */
import type { Van } from '../datos/modelo.ts'

/** «4 de 5»: de cuántos inversores es una cifra. Nulo si es de todos. */
export const deCuantos = (v: Van | null | undefined): string | null => (v ? `${v.leidos} de ${v.de}` : null)
/** En la suma de muchos sistemas: a cuántos les falta algún inversor. */
export const sinEnteros = (n: number) => `${n}\u00a0${n === 1 ? 'incompleto' : 'incompletos'}`
/** En la suma de muchos días: en cuántos faltó alguno. */
export const diasFaltan = (n: number) => `${n}\u00a0${n === 1 ? 'día incompleto' : 'días incompletos'}`
/** «1 panel», «12 paneles», «1,240 paneles». */
export const tantosPaneles = (n: number) => `${Number.isFinite(n) ? n.toLocaleString('en-US') : '—'}\u00a0${n === 1 ? 'panel' : 'paneles'}`
