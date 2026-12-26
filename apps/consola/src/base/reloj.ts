import { createContext, useContext } from 'react'
import type { Fase } from '@electsun/tokens'
import type { Jornada, Lugar } from '@/reloj/sol'
import type { SharedValue } from './animado'

/** El reloj que esperan el cielo y la casa de la app (`apps/app/src/reloj/Reloj.tsx`), sin traerse su módulo. */
export interface Reloj {
  lugar: Lugar; jornada: Jornada; minuto: number; vista: SharedValue<number>; luz: SharedValue<number>
  explorando: boolean; modo: 'auto' | 'dia' | 'noche'; fase: Fase; ahora: () => number
  ponerModo: (m: 'auto' | 'dia' | 'noche') => void; ponerLugar: (l: Lugar) => void; explorar: (minuto: number) => void; soltar: () => void
}
/** El hueco donde la app pone su reloj. Aquí va el de la planta: el cielo y la casa no notan la diferencia. */
export const CtxReloj = createContext<Reloj | null>(null)
export const useReloj = () => useContext(CtxReloj)!
