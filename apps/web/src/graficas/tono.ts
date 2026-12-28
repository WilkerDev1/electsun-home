import type { Tono } from '../datos/ficha.ts'
/** El color de una alerta es el de su gravedad, en todas partes. El rojo es solo de lo crítico. */
export const TONO_SUCESO: Record<Tono, string> = { critica: 'var(--fallaViva)', aviso: 'var(--aviso)', info: 'var(--calle)', bien: 'var(--bien)' }
export const NOMBRE_TONO: Record<Exclude<Tono, 'bien'>, string> = { critica: 'Crítica', aviso: 'Aviso', info: 'Informativa' }
export const PESO_TONO: Record<Tono, number> = { critica: 0, aviso: 1, info: 2, bien: 3 }
