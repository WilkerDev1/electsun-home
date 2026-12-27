/** Las cuentas de la composición de un día o de un mes. Puro. */
import type { balance } from '../datos/modelo.ts'

type Bal = ReturnType<typeof balance>
/** Lo dado contra lo esperado. Sin leer del todo, o sin algún inversor, no se compara: saldría que rindió poco. */
export function compara({ pv, esperado, leido, van }: { pv: number | null; esperado: number | null; leido: number | null; van: boolean }): { esperado: number | null; parte: number | null } {
  return pv === null || esperado === null || esperado < 0.05 || leido !== null || van ? { esperado: null, parte: null } : { esperado, parte: pv / esperado }
}
export interface ParteCasa { id: 'sol' | 'bateria' | 'calle' | 'planta' | 'sin'; t: string; v: number | null }
/** De dónde salió lo que gastó la casa. Lo que ese sistema no tiene no sale; lo que nadie midió, aparte y solo si cuenta. */
export function repartoCasa(b: Bal, tiene: { bateria: boolean; calle: boolean }): ParteCasa[] {
  if (b.casa === null) return []
  const sin = b.reparto ? b.reparto.sinOrigen.casa : b.sinOrigen, cuenta = (v: number | null) => v !== null && v >= Math.max(0.05, b.casa! * 0.005)
  return [{ id: 'sol', t: 'Del sol', v: b.solCasa }, ...(tiene.bateria ? [{ id: 'bateria' as const, t: 'De la batería', v: b.bateriaCasa }] : []), ...(tiene.calle ? [{ id: 'calle' as const, t: 'De la calle', v: b.calleCasa }] : []), ...(cuenta(b.plantaCasa) ? [{ id: 'planta' as const, t: 'De la planta', v: b.plantaCasa }] : []), ...(cuenta(sin) ? [{ id: 'sin' as const, t: 'Sin saber', v: sin }] : [])]
}
