/** El gemelo ficticio de `src/datos/vencer.ts`. */
import type { QueVence, Vence } from '../../../datos/vencer.ts'
import { fechaEn } from './app.ts'
import { FLOTA } from './flota.ts'
const NOMBRE: Record<QueVence, string> = { garantia: 'Garantía', plan: 'Plan', mantenimiento: 'Mantenimiento' }
export const nombreVence = (q: QueVence) => NOMBRE[q]
export function porVencer(): Vence[] | null {
  const una = (que: QueVence, x: (typeof FLOTA)[number], dias: number, t: string): Vence => ({ id: `${que}-${x.id}`, que, x: x as Vence['x'], sistema: x.id, nombre: x.nombre, t, dias, fecha: fechaEn(dias), tecnico: null, visita: null, pide: dias <= 30 })
  return [...FLOTA.filter((x) => x.garantia <= 90).map((x) => una('garantia', x, x.garantia, 'Inversor, fabricante')), ...FLOTA.filter((x) => x.proxima <= 30).map((x) => una('mantenimiento', x, x.proxima, 'Preventivo'))].sort((a, b) => a.dias - b.dias)
}
export const cuantoVence = (que?: QueVence) => porVencer()!.filter((v) => v.pide && (!que || v.que === que)).length
export const preciosPorVencer = (): { t: string; dias: number; fecha: string }[] => []
