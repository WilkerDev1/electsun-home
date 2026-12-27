/** La versión de muestra no tiene cuotas: no enseña nada. */
import type { CambioCuota, CuotaC, MiCuotaC, PeriodoC } from '../../../datos/plan.ts'
export type * from '../../../datos/plan.ts'
export const cuotaDe = (_s: string): CuotaC | null => null
export const porApuntar = (): PeriodoC[] => []
export const guardaCuota = async (_s: string, _x: CambioCuota): Promise<string | null> => null
export const apuntaCuota = async (_p: PeriodoC): Promise<string | null> => null
export const miCuotaDe = (_s: string): MiCuotaC | null => null
export const paraCobros = async (_s: string): Promise<string | null> => null
