/** La versión de muestra no tiene cuotas: no enseña nada. */
import type { CambioCuota, Condiciones, CuotaC, MiCuotaC, PeriodoC, AceptadaC, PlanNuevo } from '../../../datos/plan.ts'
export type * from '../../../datos/plan.ts'
export const cuotaDe = (_s: string): CuotaC | null => null
export const porApuntar = (): PeriodoC[] => []
export const guardaCuota = async (_s: string, _x: CambioCuota): Promise<string | null> => null
export const condicionesDe = (_s: string): Condiciones | null => null
export const apuntadosDe = (_s: string): number | null => null
export const guardaCondiciones = async (_s: string, _x: Condiciones | null): Promise<string | null> => null
export const apuntaCuota = async (_p: PeriodoC): Promise<string | null> => null
export const fechasDePlan = () => ({ desde: '', vence: '' })
export const creaPlan = async (_s: string, _x: PlanNuevo): Promise<string | null> => 'La versión de muestra no guarda planes.'
export const miCuotaDe = (_s: string): MiCuotaC | null => null
export const paraCobros = async (_s: string): Promise<string | null> => null
export const aceptadasSinCobro = (): AceptadaC[] => []
export const apuntaAceptada = async (_q: AceptadaC): Promise<string | null> => null
