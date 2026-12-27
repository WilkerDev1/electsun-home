import { jornada, type Agenda, type Estado } from '@electsun/agenda'
import type { Tramo } from './dicho.ts'
import type { Item, Parada } from './flota.ts'
import { reloj } from './modelo.ts'

/**
 * El día de un técnico, con las reglas de `packages/agenda`: se guarda el orden y lo que se le dijo al cliente; la hora de cada parada se calcula.
 * Lo que marca el técnico (salgo, llegué, terminé) sustituye a la estimación y todo lo de detrás se corre solo. Aquí solo se pasa a horas y a las palabras de las pantallas.
 */
export type CasoProblema = 'nadie' | 'pieza' | 'tiempo' | 'no_puedo'
export interface VisitaDia { id: string; item: Item; tipo: Parada['tipo']; motivo: string; dura: number; /** Lo que se le dijo al cliente además del día. Nulo, que es lo normal: solo el día. */ dicho: Tramo | null; confirmada: boolean; /** Quién más va. Casi nunca hay nadie. */ con?: string[]; lleva: Parada['lleva'] }
export type EstadoParada = 'hecha' | 'camino' | 'sitio' | 'falta' | 'no'
export interface ParadaDia extends VisitaDia {
  estado: EstadoParada; /** Nulo: no se sabe de dónde sale. */ km: number | null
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
export const horaParada = (h: number, real?: boolean, conAmPm = true) => (!Number.isFinite(h) ? '—' : real ? reloj(h, conAmPm) : `≈ ${reloj(aprox(h), conAmPm)}`)

const COMO: Record<Estado, EstadoParada> = { puesta: 'falta', por_agendar: 'falta', en_camino: 'camino', en_curso: 'sitio', terminada: 'hecha', cancelada: 'no' }
/**
 * El día de `tecnico`. `de`: lo que la agenda no sabe de cada visita. `dejadas`: las que se dejaron ese día, con su hora; la agenda las devuelve a la oficina
 * y aquí se siguen viendo, tachadas, porque el técnico estuvo.
 */
export function jornadaDe(a: Agenda, tecnico: string, dia: string, de: (visita: string, casa: string) => Omit<VisitaDia, 'dura' | 'dicho'>, dejadas: { visita: string; casa: string; h: number }[] = []): ParadaDia[] {
  const j = jornada(a, tecnico, dia), fuera = new Set(j.avisos.filter((q) => q.que === 'no_cabe').map((q) => q.visita)), horas = (t: { desde: number; hasta: number } | null) => t && { desde: t.desde / 60, hasta: t.hasta / 60 }, no = new Set(dejadas.map((q) => q.visita))
  // El motivo es todo a lo que va hoy, también lo que se sumó después de ponerla.
  const texto = (v: string, casa: string, M: { texto: string }[]) => { const d = de(v, casa); return { ...d, motivo: M.map((m) => m.texto).join('. ') || d.motivo } }
  const L = j.paradas.map((p): ParadaDia => ({ ...texto(p.visita, p.casa, p.motivos), dura: (p.termina - p.llega) / 60, dicho: horas(p.dicho), estado: no.has(p.visita) ? 'no' : COMO[p.estado], km: p.km === null ? null : Math.round(p.km), h: p.llega / 60, fin: p.termina / 60, real: p.real.llega, tarde: p.tarde / 60, noCabe: fuera.has(p.visita) }))
  for (const q of dejadas) if (!L.some((p) => p.id === q.visita)) L.push({ ...de(q.visita, q.casa), dura: 0, dicho: null, estado: 'no', km: null, h: q.h, fin: q.h, real: true, tarde: 0, noCabe: false })
  const pasada = (p: ParadaDia) => p.estado === 'no' || p.estado === 'hecha'
  return L.map((p, i) => ({ p, i })).sort((x, y) => +pasada(y.p) - +pasada(x.p) || (pasada(x.p) ? x.p.fin - y.p.fin : 0) || x.i - y.i).map((q) => q.p)
}
/** Cuál toca: la que está abierta o, si no hay, la primera que falta. */
export const tocaDe = (D: ParadaDia[]) => D.find((p) => p.estado === 'sitio') ?? D.find((p) => p.estado === 'camino') ?? D.find((p) => p.estado === 'falta') ?? null
/** Qué paradas cambian de hora, o dejan de caber, entre un día y otro. Es lo que se enseña antes de aceptar un remedio. */
export interface Efecto { p: ParadaDia; antes: number; ahora: number | null; rompe: boolean }
export const efectos = (antes: ParadaDia[], despues: ParadaDia[]): Efecto[] => antes.filter((p) => p.estado === 'falta').flatMap((p): Efecto[] => { const q = despues.find((x) => x.id === p.id); if (!q || q.estado === 'no') return [{ p, antes: p.h, ahora: null, rompe: true }]; return Math.abs(aprox(q.h) - aprox(p.h)) < 0.01 && !q.tarde && !q.noCabe ? [] : [{ p: q, antes: p.h, ahora: q.h, rompe: q.tarde > 0 || q.noCabe }] })

/** Lo que se pisa en la regla del día va lado a lado, cada cosa en su columna: así ninguna tapa a otra ni deja de poder pulsarse. */
export function enColumnas(L: { h: number; fin: number }[]): { col: number; de: number }[] {
  const r = L.map(() => ({ col: 0, de: 1 })), orden = L.map((_, i) => i).sort((a, b) => L[a]!.h - L[b]!.h); let grupo: number[] = [], hasta = -Infinity
  const cierra = () => { const de = Math.max(1, ...grupo.map((i) => r[i]!.col + 1)); for (const i of grupo) r[i]!.de = de; grupo = [] }
  for (const i of orden) { if (L[i]!.h >= hasta - 1e-6) { cierra(); hasta = -Infinity } let c = 0; while (grupo.some((g) => r[g]!.col === c && L[g]!.fin > L[i]!.h + 1e-6)) c++; r[i]!.col = c; grupo.push(i); hasta = Math.max(hasta, L[i]!.fin) }
  cierra(); return r
}
/** La regla del día: dónde empieza cada tarjeta y en qué columna va. `min` es lo que ocupa la tarjeta más corta, en horas.
 *  Dos visitas cortas y seguidas no se pisan de verdad: la segunda baja hasta que cabe. Solo si coinciden a la vez van en columnas. */
export function enRegla(L: { h: number; fin: number }[], min: number): { h: number; col: number; de: number }[] {
  const C = enColumnas(L), orden = L.map((_, i) => i).sort((a, b) => L[a]!.h - L[b]!.h), r = L.map((q, i) => ({ h: q.h, ...C[i]! })), fondo: number[] = []
  for (const i of orden) { const x = r[i]!, sobre = x.de > 1 ? fondo[x.col] ?? -Infinity : Math.max(-Infinity, ...fondo.filter((v) => v !== undefined)); x.h = Math.max(x.h, sobre); const abajo = x.h + Math.max(min, L[i]!.fin - L[i]!.h); if (x.de > 1) fondo[x.col] = abajo; else { fondo.length = 0; fondo[0] = abajo } }
  return r
}
