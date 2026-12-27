import { createContext, useContext } from 'react'
import type { Fase } from '@electsun/tokens'
import type { Jornada, Lugar } from '@/sol'
import type { SharedValue } from './animado'

/** El reloj que leen el cielo y la casa (`src/casa`). */
export interface Reloj {
  lugar: Lugar; jornada: Jornada; minuto: number; vista: SharedValue<number>; luz: SharedValue<number>
  explorando: boolean; modo: 'auto' | 'dia' | 'noche'; fase: Fase; ahora: () => number
  ponerModo: (m: 'auto' | 'dia' | 'noche') => void; ponerLugar: (l: Lugar) => void; explorar: (minuto: number) => void; soltar: () => void
}
/** El hueco donde `src/reloj.tsx` pone la hora de la planta. */
export const CtxReloj = createContext<Reloj | null>(null)
export const useReloj = () => useContext(CtxReloj)!
