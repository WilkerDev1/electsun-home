/** La demostración no guarda visitas enviadas: no hay nada que volver a ver. */
import type { Cerrada, DatosCerrada } from '../../../datos/cerrada.ts'

export type { DatosCerrada }
export const useCerrada = (_id: string): Cerrada => ({ mal: 'La demostración no guarda visitas enviadas.' })
