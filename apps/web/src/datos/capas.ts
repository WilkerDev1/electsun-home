/**
 * Lo que enseñan las capas del mapa grande además de los sistemas. Sale de lo que ya llega a cada papel: `/flota`, la agenda del técnico
 * (`/agenda/mia`, solo la suya) y la de la oficina (`/agenda`). Nulo: aún no se sabe, que no es lo mismo que ninguna.
 */
import { diaDe as numeroDe, partes } from '../fuentes/real/adaptar/tiempo.ts'
import { ahoraMs, hora, quien } from '../fuentes/real/tienda.ts'
import { DATOS, visitasDe } from './flota.ts'
import { porHacer } from './misvisitas.ts'
import { semanaDe } from './semana.ts'
import { diaDe, hayAgenda } from './trabajos.ts'

/** Hasta cuándo una visita con fecha es cercana, en días contando hoy. */
export const CERCA = 7
export interface RutaEquipo { id: string; nombre: string; paradas: { sistema: string; hecha: boolean; curso: boolean }[] }
/** El recorrido de hoy de cada técnico que tiene alguno, en su orden. Solo a la oficina, y eso lo dice la cuenta, no la pantalla. */
export function rutasDelEquipo(_ahora: number, _papel: string): RutaEquipo[] | null {
  if (quien.yo?.rol !== 'administrador') return []
  const S = semanaDe(0); if (!S) return null
  const hoy = S.dias.findIndex((d) => d.d === 0)
  return S.tecnicos.flatMap((t) => { const V = t.celdas[hoy]?.V ?? []; return V.length ? [{ id: t.id, nombre: t.nombre, paradas: V.map((v) => ({ sistema: v.casa.id, hecha: v.estado === 'terminada', curso: v.estado === 'en_curso' })) }] : [] })
}

export interface VisitaMapa { sistema: string; /** Días desde hoy. Nulo: espera fecha. */ dia: number | null; /** El día del mes. */ n: number | null }
/** `falta`: aún no se sabe cuáles esperan fecha. */
export interface VisitasMapa { L: VisitaMapa[]; falta: boolean }
const con = (sistema: string, dia: number | null): VisitaMapa => ({ sistema, dia, n: dia === null ? null : partes(hora.dia + dia).n })
/** Las casas con visita hoy o en los próximos días y las que esperan fecha. Al técnico, solo las suyas; lo ya hecho no cuenta. */
export function visitasDelMapa(_ahora: number, _papel: string): VisitasMapa | null {
  const rol = quien.yo?.rol; if (!DATOS || (rol !== 'tecnico' && rol !== 'administrador')) return null
  if (rol === 'tecnico') {
    const M = porHacer() ?? [], cerca = hayAgenda() ? Array.from({ length: CERCA }, (_, d) => diaDe(d).filter((p) => p.estado !== 'hecha' && p.estado !== 'no').map((p) => con(p.item.id, d))).flat() : M.filter((v) => v.dia !== null && v.dia >= 0 && v.dia < CERCA).map((v) => con(v.sistema, v.dia))
    return { L: [...cerca, ...M.filter((v) => v.dia === null).map((v) => con(v.sistema, null))], falta: false }
  }
  const S = semanaDe(0), hechas = new Set(S?.tecnicos.flatMap((t) => t.celdas.flatMap((c) => c.V.filter((v) => v.estado === 'terminada').map((v) => v.id))))
  const puestas = visitasDe(DATOS).flatMap((v) => { const d = hechas.has(v.id) ? null : v.estado === 'en_curso' ? 0 : v.estado === 'programada' && v.dia ? numeroDe(v.dia) - hora.dia : null; return d !== null && d >= 0 && d < CERCA ? [con(v.sistemaId, d)] : [] })
  return { L: [...puestas, ...(S?.filas ?? []).map((f) => con(f.casa.id, null))], falta: !S }
}

export interface ApagonMapa { sistema: string; /** Horas que lleva. Nulo: no se sabe. */ horas: number | null }
/**
 * Dónde falta la luz de la calle ahora mismo. Solo cuenta quien lo está diciendo: con su Link en línea y medido, no deducido de la última lectura.
 * Si lo que hay ya es viejo (sin señal), no se sabe: se mira con el reloj que sigue andando, que `hora` se para al perderla.
 */
export function sinLuzAhora(_ahora: number): ApagonMapa[] | null {
  const f = DATOS; if (!f || ahoraMs() - Date.parse(f.ts) >= 15 * 60_000) return null
  return f.sistemas.filter((s) => s.situacion.calle === 'sin_luz' && !s.situacion.deducida && s.situacion.tono !== 'sin_datos' && s.monitoreo?.enLinea).map((s) => { const d = f.alertas.find((q) => q.sistemaId === s.id && q.alerta.asunto === 'apagon' && !q.alerta.hasta)?.alerta.desde; return { sistema: s.id, horas: d ? Math.max(0, (hora.ms - Date.parse(d)) / 36e5) : null } })
}
