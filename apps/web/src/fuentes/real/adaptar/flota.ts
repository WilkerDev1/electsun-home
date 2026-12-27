/** `/flota` → los sistemas, la agenda y la actividad del inicio. Puro. */
import type { Api } from '@electsun/contratos'
import { HAY, type Curva } from '../../../datos/modelo.ts'
import { deHoras, kw, valor } from './dia.ts'
import { VIA } from './sistema.ts'
import { deTs, diaDe, local, partes, corta } from './tiempo.ts'

export type EstadoFlota = 'bien' | 'aviso' | 'falla' | 'sinluz' | 'sindatos'
export type Fuente = 'sol' | 'bateria' | 'calle'
type S = Api.SistemaFlota
/** Un número fijo por sistema, para que cada miniatura tenga siempre el mismo encuadre. */
export const semillaDe = (id: string) => { let n = 0; for (let i = 0; i < id.length; i++) n = (n * 31 + id.charCodeAt(i)) % 9973; return n }
/** Sin luz manda sobre los avisos; no saber nada, también. */
export const estadoFlota = (s: S): EstadoFlota => (s.estado === 'falla' ? 'falla' : s.situacion.calle === 'sin_luz' ? 'sinluz' : s.estado === 'sin_conexion' || s.estado === 'sin_datos' ? 'sindatos' : s.estado === 'aviso' ? 'aviso' : 'bien')

/** El problema en pocas palabras. En una falla del equipo, lo que dice el fabricante, que es lo que el técnico busca. */
export function corto(a: Pick<Api.Alerta, 'asunto' | 'titulo' | 'tecnico'>): string {
  if (a.asunto === 'apagon') return 'Sin red eléctrica'
  if (a.asunto === 'sin_conexion') return 'Sin conexión'
  if (a.asunto === 'suelto_de_calle') return 'Desconectado de la red'
  if ((a.asunto === 'falla_equipo' || a.asunto === 'aviso_equipo') && a.tecnico) { const t = a.tecnico.replace(/^[^:]{1,40}:\s*/, '').trim(); if (t) return t[0]!.toUpperCase() + t.slice(1) }
  return a.titulo
}
const PESO = { critica: 0, aviso: 1, info: 2 } as const
export const alertaDe = (f: Api.Flota, id: string) => { const L = f.alertas.filter((q) => q.sistemaId === id && q.alerta.asunto !== 'garantia' && q.alerta.asunto !== 'contrato').map((q) => q.alerta); const s = f.sistemas.find((q) => q.id === id); return L.find((a) => a.id === s?.situacion.alertaId) ?? L.sort((a, b) => PESO[a.gravedad] - PESO[b.gravedad])[0] ?? null }
export const asuntoDe = (f: Api.Flota, s: S): string | undefined => avisoFlota(f, s).asunto
/** Lo que le pasa y desde cuándo. `desde`: el momento, o nulo si no se sabe; siempre es el de ese mismo asunto, nunca el de otro aviso. */
export function avisoFlota(f: Api.Flota, s: S): { asunto?: string; desde: string | null } {
  const e = estadoFlota(s); if (e === 'bien') return { desde: null }
  // «Aún» es no haber leído nunca. Si leyó y calló, lo dice su aviso.
  if (s.estado === 'sin_datos' && !s.ultimaLectura) return { asunto: 'Aún sin conectar', desde: null }
  const a = alertaDe(f, s.id), marcado = 'Marcado como averiado'; if (s.averiado && a?.gravedad !== 'critica') return { asunto: marcado, desde: s.averiado.desde }
  if (a && !(e === 'sinluz' && a.asunto !== 'apagon')) return { asunto: corto(a), desde: a.desde }
  if (e === 'sinluz') return { asunto: 'Sin red eléctrica', desde: f.alertas.find((q) => q.sistemaId === s.id && q.alerta.asunto === 'apagon' && !q.alerta.hasta)?.alerta.desde ?? null }
  if (e === 'sindatos') return { asunto: 'Sin conexión', desde: s.ultimaLectura }
  return { asunto: e !== 'falla' ? undefined : s.averiado === null ? s.situacion.fraseCampo : marcado, desde: null }
}
/** Con qué corre la casa: lo que más pone. Nulo si no se sabe. */
export const fuenteFlota = (s: S): Fuente | null => s.situacion.fuentes.find((x): x is Fuente => x !== 'generador') ?? null
/** Medias horas desde la medianoche, en kW → tramos de 10 minutos. `ya`: lo de ahora, a las `h`; después no hay nada. */
export function deMedias(V: readonly (number | null)[], h: number, ya: number | null): Curva {
  const P = V.slice(0, Math.floor(h * 2)).map((v, i) => ({ h: (i + 0.5) / 2, w: v === null ? null : v * 1000 })); if (ya !== null) P.push({ h, w: ya * 1000 })
  return deHoras(P, Math.round((ya !== null ? h : Math.min(h, (P.findLastIndex((p) => p.w !== null) + 1) / 2)) * 6))
}
/** Un día normal de esta época, entero. */
export const normalDe = (V: readonly (number | null)[]): Curva => deHoras(V.map((v, i) => ({ h: (i + 0.5) / 2, w: v === null ? null : v * 1000 })), 143)
/** La producción de hoy en tramos de 10 minutos, hasta la última lectura. */
export function serieHoy(s: S, ts: string, zona: string, h: number): Curva {
  if (s.dia) return deMedias(s.dia.pvKw, h, kw(valor(s.produccionW)))
  const HORA = 3_600_000, ultima = Math.floor(Date.parse(ts) / HORA), hoy = local(Date.parse(ts), zona).dia, fin = s.ultimaLectura ? deTs(s.ultimaLectura, zona) : null
  const P = s.chispa.map((w, i) => { const ini = (ultima - 23 + i) * HORA, q = local(ini + HORA / 2, zona); return { h: q.h + (q.dia - hoy) * 24, w } }), ya = s.produccionW.valor
  // La hora en curso es media hora de media: su punto es la lectura de ahora.
  if (P.length) P.pop()
  if (ya !== null) P.push({ h: local(Date.parse(ts), zona).h, w: ya })
  return deHoras(P, Math.round(Math.min(h, fin && fin.dia === hoy ? fin.h : fin ? 0 : 0) * 6))
}
export const bateriaDe = (s: S) => (s.situacion.bateria === 'no_tiene' ? 0 : HAY)

// ── Agenda ──
export const TIPO = { preventiva: 'Preventiva', correctiva: 'Correctiva', puesta_en_marcha: 'Puesta en marcha' } as const
export type TipoVisita = (typeof TIPO)[keyof typeof TIPO]
/** Lo que dura una visita si nadie lo dijo: lo mismo que supone el servidor. */
export interface Cita { v: Api.VisitaResumen; dia: number; hora: number; dura: number | null; hecha: boolean; enCurso: boolean }
/** Las de esa persona, por fecha. Una empezada que quedó abierta sigue siendo de hoy; una sin día no está en la agenda: está por agendar. */
export function citasDe(L: readonly Api.VisitaResumen[], zona: string | ((sistema: string) => string), hoy: number, yo?: string | null): Cita[] {
  return L.filter((v) => v.estado !== 'cancelada' && !(v.dia === null && v.estado === 'programada') && (!yo || !v.tecnicoId || v.tecnicoId === yo)).map((v) => { const t = deTs(v.programada, typeof zona === 'string' ? zona : zona(v.sistemaId)), enCurso = v.estado === 'en_curso'; return { v, dia: enCurso ? hoy : t.dia, hora: t.h, dura: v.duracionMin === undefined ? null : v.duracionMin / 60, enCurso, hecha: v.estado === 'cerrada' || v.estado === 'pendiente_validacion' } }).sort((a, b) => a.dia - b.dia || a.hora - b.hora)
}
/** El día que toca enseñar: hoy si queda algo por hacer; si no, el siguiente con visitas. */
export function jornadaDe(C: Cita[], hoy: number): { dia: number; citas: Cita[]; k: number } | null {
  const D = [...new Set(C.filter((c) => c.dia >= hoy && !c.hecha).map((c) => c.dia))].sort((a, b) => a - b)[0]; if (D === undefined) return null
  const citas = C.filter((c) => c.dia === D), curso = citas.findIndex((c) => c.enCurso); return { dia: D, citas, k: curso >= 0 ? curso : citas.findIndex((c) => !c.hecha) }
}
/** «hoy», «mañana», «el lunes» o «el 5 ene». */
export const cuandoEs = (dia: number, hoy: number) => { const d = dia - hoy; return d === 0 ? 'hoy' : d === 1 ? 'mañana' : d > 1 && d < 7 ? `el ${['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'][partes(dia).semana]}` : `el ${corta(dia, false)}` }

export const vence = (L: readonly { sistemaId: string; vence: string }[], id: string, hoy: number) => { const D = L.filter((q) => q.sistemaId === id).map((q) => diaDe(q.vence) - hoy).sort((a, b) => a - b); return D[0] ?? null }
export const viva = (s: S) => ({ pv: kw(valor(s.produccionW)), casa: kw(valor(s.consumoW)), soc: valor(s.socPct), hoy: valor(s.hoyKwh), rinde: valor(s.rendimiento) })
export { VIA }
