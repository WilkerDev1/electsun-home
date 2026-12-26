import type { Bateria } from '../../datos/bateria.ts'
import { duracion, reloj } from '../../datos/modelo.ts'

/** Las horas que son una cuenta: sin minutos sueltos cuando faltan muchas. */
export const cuanto = (h: number) => (h >= 47 ? duracion(h) : duracion(h >= 3 ? Math.round(h * 4) / 4 : Math.round(h * 12) / 12))
/** Lo que falta o lo que dura, ya escrito. Si se está vaciando hacia la casa las dos cuentas son la misma: queda una. */
export function plazos(B: Pick<Bateria, 'dura' | 'rumbo'>): [string, string][] {
  const r = B.rumbo, igual = r?.que === 'minimo' && B.dura !== null && Math.abs(B.dura - r.falta) < 0.15 * B.dura
  return [...(r ? [[`≈ ${cuanto(r.falta)}`, `${r.que === 'llena' ? 'para llenarse' : 'para el mínimo'}${r.falta < 24 ? `, ${reloj(r.a)}` : ''}`] as [string, string]] : []), ...(B.dura === null || igual ? [] : [[`≈ ${cuanto(B.dura)}`, 'dura con este consumo'] as [string, string]])]
}
