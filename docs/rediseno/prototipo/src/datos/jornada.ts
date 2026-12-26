import { kmEntre, type Item, type Parada } from './flota.ts'
import type { Trabajo } from './visita.ts'
import { reloj } from './modelo.ts'
import type { Tramo } from './dicho.ts'

/**
 * El día de un técnico según `docs/agenda.md`: se guarda el orden y lo que se le dijo al cliente; la hora de cada parada se calcula.
 * Sin reloj propio ni red. Lo que marca el técnico (salgo, llegué, terminé) sustituye a la estimación y todo lo de detrás se corre solo.
 * Al cliente se le da el día y, si acaso, un tramo («≈ 10 am» es de 9 a 11). Eso no cambia solo: si la estimación se sale, se avisa y la oficina decide.
 * En la app, esto se cambia por `jornada` de `packages/agenda`: mismas reglas, con las horas en minutos.
 */
/** Media de carretera, igual que en la oficina. No hay servicio de rutas: siempre con «≈». */
export const KMH = 45, FIN_JORNADA = 18

export type CasoProblema = 'nadie' | 'pieza' | 'tiempo' | 'no_puedo'
export type Hechos = Pick<Trabajo, 'salio' | 'llego' | 'termino' | 'extra' | 'problema'>
export interface VisitaDia { id: string; item: Item; tipo: Parada['tipo']; motivo: string; dura: number; /** Lo que se le dijo al cliente además del día. Nulo, que es lo normal: solo el día. */ dicho: Tramo | null; confirmada: boolean; /** Quién más va. Casi nunca hay nadie. */ con?: string[]; lleva: Parada['lleva'] }
export type EstadoParada = 'hecha' | 'camino' | 'sitio' | 'falta' | 'no'
export interface ParadaDia extends VisitaDia {
  estado: EstadoParada; km: number
  /** Llegada: la marcada o, con «≈», la estimada. */
  h: number; fin: number; real: boolean
  /** Horas pasadas del final de lo que se le dijo al cliente. Cero mientras se llegue dentro. */
  tarde: number
  /** Terminaría fuera de la jornada. */
  noCabe: boolean
}
/** De cinco en cinco minutos: es una estimación y no finge más precisión de la que tiene. */
export const aprox = (h: number) => Math.round(h * 12) / 12
/** Lo marcado se dice tal cual; lo estimado, siempre con «≈». */
export const horaParada = (h: number, real?: boolean, conAmPm = true) => (real ? reloj(h, conAmPm) : `≈ ${reloj(aprox(h), conAmPm)}`)
export function jornadaDe(V: VisitaDia[], H: Record<string, Hechos | undefined>, ahora: number, base: { lat: number; lon: number }): ParadaDia[] {
  const hecho = (v: VisitaDia) => { const q = H[v.id]; return q?.termino ?? q?.problema?.h }, orden = (v: VisitaDia) => { const q = H[v.id], t = hecho(v); return t !== undefined ? [0, t] : q?.llego !== undefined ? [1, q.llego] : q?.salio !== undefined ? [2, q.salio] : [3, V.indexOf(v)] }
  const L = [...V].sort((a, b) => { const p = orden(a), q = orden(b); return p[0]! - q[0]! || p[1]! - q[1]! })
  let libre = -Infinity, sitio = base
  return L.map((v) => {
    const q = H[v.id] ?? {}, km = kmEntre(sitio, v.item), viaje = km / KMH, pon = (estado: EstadoParada, h: number, fin: number, real: boolean): ParadaDia => { if (estado !== 'no') { sitio = v.item } libre = fin; return { ...v, estado, km, h, fin, real, tarde: real || estado === 'no' || !v.dicho || h <= v.dicho.hasta + 1e-6 ? 0 : +(h - v.dicho.hasta).toFixed(3), noCabe: estado !== 'hecha' && estado !== 'no' && fin > FIN_JORNADA + 0.01 } }
    if (q.termino !== undefined) return pon('hecha', q.llego ?? q.termino - v.dura, q.termino, true)
    if (q.problema) return pon('no', q.llego ?? q.problema.h, q.problema.h, true)
    if (q.llego !== undefined) return pon('sitio', q.llego, Math.max(q.llego + v.dura + (q.extra ?? 0), ahora + 1 / 6), true)
    if (q.salio !== undefined) { const h = Math.max(q.salio + viaje, ahora + 1 / 12); return pon('camino', h, h + v.dura, false) }
    const h = Math.max(Math.max(libre, ahora) + viaje, v.dicho?.desde ?? 0); return pon('falta', h, h + v.dura, false)
  })
}
/** Cuál toca: la que está abierta o, si no hay, la primera que falta. */
export const tocaDe = (D: ParadaDia[]) => D.find((p) => p.estado === 'sitio') ?? D.find((p) => p.estado === 'camino') ?? D.find((p) => p.estado === 'falta') ?? null
/** Qué paradas cambian de hora, o dejan de caber, entre un día y otro. Es lo que se enseña antes de aceptar un remedio. */
export interface Efecto { p: ParadaDia; antes: number; ahora: number | null; rompe: boolean }
export const efectos = (antes: ParadaDia[], despues: ParadaDia[]): Efecto[] => antes.filter((p) => p.estado === 'falta').flatMap((p): Efecto[] => { const q = despues.find((x) => x.id === p.id); if (!q || q.estado === 'no') return [{ p, antes: p.h, ahora: null, rompe: true }]; return Math.abs(aprox(q.h) - aprox(p.h)) < 0.01 && !q.tarde && !q.noCabe ? [] : [{ p: q, antes: p.h, ahora: q.h, rompe: q.tarde > 0 || q.noCabe }] })
