/** De dónde sale cada técnico y qué horas trabaja. La oficina lo pone; la agenda calcula con ello. */
import type { Api } from '@electsun/contratos'
import { ErrorDatos } from '../fuentes/real/fuente.ts'
import { caduca, falloDe, leer, mandar, quien, retocar } from '../fuentes/real/tienda.ts'
import { sinEllo, type Falta } from './secciones.ts'

/** Minutos desde medianoche. Nulo: ese día no trabaja. */
export type Turno = { desde: number; hasta: number } | null
export interface Horario { base: { lat: number; lon: number } | null; /** De domingo a sábado. Nulo: el de la empresa. */ semana: Turno[] | null; empresa: Turno[] }
export const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
export function horarioDe(tecnico: string): { v: Horario | null; falta: Falta } {
  if (quien.yo?.rol !== 'administrador') return { v: null, falta: 'nada' }
  const A = leer('semana', {}, 60_000); if (!A) return { v: null, falta: sinEllo(falloDe('semana')) }
  const t = A.tecnicos.find((q) => q.id === tecnico); if (!t) return { v: null, falta: 'nada' }
  return { falta: null, v: { base: t.base ? { lat: t.base.latitud, lon: t.base.longitud } : null, semana: t.semana, empresa: A.semana } }
}
/** Devuelve el motivo si no se pudo. */
export function guardaHorario(tecnico: string, h: { base?: { lat: number; lon: number } | null; semana?: Turno[] | null }): Promise<string | null> {
  const entrada: Api.EntradaTecnicoAgenda = { ...(h.base !== undefined && { base: h.base && { latitud: h.base.lat, longitud: h.base.lon } }), ...(h.semana !== undefined && { semana: h.semana }) }
  return mandar('ajustarTecnico', { id: tecnico, entrada }).then((r) => { retocar('semana', {}, (A) => ({ ...A, tecnicos: A.tecnicos.map((q) => (q.id === tecnico ? r : q)) })); caduca('semana'); caduca('huecos'); return null }, (e: unknown) => (e instanceof ErrorDatos && e.estado === 0 ? 'Hace falta señal para esto.' : e instanceof Error ? e.message : 'No se pudo guardar.'))
}
