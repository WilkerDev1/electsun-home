/** Lo que piden las tarjetas que cada quien se hace: qué se puede medir en ese sistema y su mejor día. */
import type { Cual } from '../graficas/EntraSale'
import { corta, diaDe, fechaDe, partes } from '../fuentes/real/adaptar/tiempo.ts'
import { hora, leer } from '../fuentes/real/tienda.ts'
import { claveFina } from './finas.ts'
import { parametrosDe, type Param } from './parametros.ts'
import type { Estado, Sistema } from './sistemas.ts'

/** Una medida para una gráfica propia. `clave`: la del diccionario, que es lo que se guarda. `energia`: también se cuenta en kWh, y de ella salen barras. */
export interface MedidaP extends Param { clave: string; energiaDe: Cual | null }
const EN_KWH: Record<string, Cual> = { pv: 'sol', casa: 'casa', bat: 'bateria', calle: 'red' }
/** Las que ese sistema tiene. Las que se calculan de varias no se guardan en el tiempo: no están. */
export const medidasDe = (s: Sistema, estado: Estado): MedidaP[] => parametrosDe(s, estado).flatMap((p) => { const c = claveFina(s, p.id); return c ? [{ ...p, clave: c.clave, energiaDe: EN_KWH[p.id] ?? null }] : [] })
/** El día que más se ha producido desde que se lee. Nulo: no ha llegado o aún no hay. */
export function mejorDia(s: Sistema): { kwh: number; cuando: string } | null {
  const r = s.id ? leer('rendimiento', { id: s.id, consulta: { periodo: 'dia', fecha: fechaDe(hora.dia) } }, 30 * 60_000)?.record : null; if (!r) return null
  const dia = diaDe(r.fecha); return { kwh: r.kwh, cuando: corta(dia, partes(dia).anio !== partes(hora.dia).anio) }
}
