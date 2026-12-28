/** El gemelo ficticio de `src/datos/capas.ts`: del técnico t1, o de todos si mira la oficina. */
import type { ApagonMapa, RutaEquipo, VisitaMapa, VisitasMapa } from '../../../datos/capas.ts'
import { avisoHace, FLOTA } from './flota.ts'
import { activas, deTecnico, diaMes, estadoVisita, lee, porAgendar, TECNICOS } from './negocio.ts'
import { diaDe } from './trabajos.ts'

export type * from '../../../datos/capas.ts'
export const CERCA = 7
const con = (sistema: string, dia: number | null): VisitaMapa => ({ sistema, dia, n: dia === null ? null : diaMes(dia) })
export const rutasDelEquipo = (ahora: number, papel: string): RutaEquipo[] | null => (papel !== 'admin' ? [] : TECNICOS.flatMap((t) => { const V = deTecnico(lee().visitas, t.id, 0); return V.length ? [{ id: t.id, nombre: t.nombre, paradas: V.map((v) => ({ sistema: v.sistema, hecha: estadoVisita(v, ahora) === 'cerrada', curso: estadoVisita(v, ahora) === 'en_curso' })) }] : [] }))
export function visitasDelMapa(ahora: number, papel: string): VisitasMapa | null {
  if (papel !== 'admin') return { L: Array.from({ length: CERCA }, (_, d) => diaDe(d, ahora).filter((p) => p.estado !== 'hecha' && p.estado !== 'no').map((p) => con(p.item.id, d))).flat(), falta: false }
  return { L: [...activas(lee().visitas).filter((v) => v.dia >= 0 && v.dia < CERCA && estadoVisita(v, ahora) !== 'cerrada').map((v) => con(v.sistema, v.dia)), ...porAgendar(lee()).map((q) => con(q.sistema, null))], falta: false }
}
export const sinLuzAhora = (ahora: number): ApagonMapa[] | null => FLOTA.filter((x) => x.estado === 'sinluz').map((x) => ({ sistema: x.id, horas: avisoHace(x, ahora) }))
