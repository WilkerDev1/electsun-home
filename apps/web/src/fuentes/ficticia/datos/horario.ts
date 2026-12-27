/** La misma puerta que `src/datos/horario.ts`, en memoria. */
import type * as Real from '../../../datos/horario.ts'

export type { Horario, Turno } from '../../../datos/horario.ts'
export const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
const EMPRESA: Real.Turno[] = [null, ...Array.from({ length: 5 }, () => ({ desde: 480, hasta: 1020 })), { desde: 480, hasta: 720 }]
const suyos = new Map<string, Real.Horario>()
export const horarioDe: typeof Real.horarioDe = (t) => ({ falta: null, v: suyos.get(t) ?? suyos.set(t, { base: null, semana: null, empresa: EMPRESA }).get(t)! })
export const guardaHorario: typeof Real.guardaHorario = async (t, h) => { suyos.set(t, { ...horarioDe(t).v!, ...h }); return null }
