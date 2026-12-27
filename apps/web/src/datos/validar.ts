/** Las visitas que el técnico ya envió y la oficina tiene que mirar antes de que le lleguen al cliente. */
import type { Api } from '@electsun/contratos'
import { deTs } from '../fuentes/real/adaptar/tiempo.ts'
import { caduca, hora, leer, mandar, quien } from '../fuentes/real/tienda.ts'
import type { Item } from './flota.ts'
import { itemDe } from './negocio.ts'
import type { HallazgoV } from './visita.ts'

export interface PorValidar { id: string; x: Item; tecnico: string; /** Días desde hoy y hora a la que empezó. */ dia: number; hora: number; /** Se trabajó sin que ya fuera suya. */ tarde: 'cancelada' | 'reasignada' | null }
const AL_DIA = 60_000, FILTRO = { consulta: { estado: 'pendiente_validacion' as const, porPagina: 100 } }
export function porValidar(): PorValidar[] {
  if (quien.yo?.rol !== 'administrador') return []
  return (leer('listaVisitas', FILTRO, AL_DIA)?.filas ?? []).map((v) => { const t = deTs(v.programada, hora.zona); return { id: v.id, x: itemDe(v.sistemaId), tecnico: v.tecnico ?? 'Sin asignar', dia: t.dia - hora.dia, hora: t.h, tarde: v.llego?.porque ?? null } })
}
export interface Validacion {
  /** Lo que no quedó, y por qué, según el técnico. */
  pendientes: { id: string; texto: string }[]; resueltos: { id: string; texto: string }[]; nota: string | null
  /** Falso: el técnico no dijo qué quedó, y se da todo por resuelto. Nulo: no consta. */
  dicho: boolean | null
  /** Lo que dijo cada uno de los demás que fueron, si no terminaron a la vez. */ otros: { quien: string; /** A qué hora terminó. */ hora: number; resueltos: { id: string; texto: string }[]; pendientes: { id: string; texto: string }[]; nota: string | null }[]
  /** Quién dijo lo de arriba. Solo si fueron varios. */ quien: string | null
  /** Lo que pasó con la visita mientras la hacía, en una frase. */
  tarde: string | null; faltan: string[]
  averias: Pick<HallazgoV, 'id' | 'titulo' | 'severidad' | 'nota' | 'queda'>[]; fotos: { id: string; url: string; rotulo: string }[]
  /** Lo que leerá el cliente si no se cambia. */
  resumen: string; salud: number | null
}
function tardeDe(v: Api.Visita): string | null {
  const q = v.llego; if (!q) return null
  const suyo = v.tecnico ?? 'El técnico', otro = v.aparte?.find((x) => x.tecnico && x.tecnico !== v.tecnico)?.tecnico
  return q.porque === 'cancelada' ? `${suyo} la hizo sin señal, después de cancelarla${q.motivo ? ` (${q.motivo})` : ''}.` : `${suyo} la hizo sin señal cuando ya era ${otro ? `de ${otro}` : 'de otro técnico'}.`
}
/** Nula mientras no llega. */
export function validacionDe(id: string): Validacion | null {
  const v = leer('visita', { id }, AL_DIA); if (!v || v.id !== id) return null
  return {
    pendientes: v.cierre?.pendientes ?? [], resueltos: v.cierre?.resueltos ?? [], nota: v.cierre?.nota ?? null, dicho: v.cierre?.dicho ?? null, quien: v.cierre?.otros?.length ? v.cierre.quien : null, otros: (v.cierre?.otros ?? []).map((o) => ({ quien: o.quien ?? 'Otro técnico', hora: deTs(o.cuando, hora.zona).h, resueltos: o.resueltos, pendientes: o.pendientes, nota: o.nota })), tarde: tardeDe(v), faltan: v.faltan ?? [],
    averias: v.hallazgos.filter((h) => h.estado !== 'descartado').map((h) => ({ id: h.id, titulo: h.titulo, severidad: h.severidad, nota: h.descripcion, queda: h.queda ?? (h.estado === 'resuelto' ? 'aqui' : 'pendiente') })),
    fotos: v.fotos.map((f) => ({ id: f.id, url: f.url, rotulo: f.rotulo })), resumen: v.propuesta?.resumen ?? v.resumen ?? '', salud: v.propuesta?.salud ?? v.salud,
  }
}
/** Le llega al cliente. `motivo`: por qué la salud no es la calculada, que el servidor exige. `resueltos`: solo si la oficina cambió lo que dijo el técnico. Nulo: publicada; si no, por qué no se pudo. */
export async function publicaVisita(id: string, o: { resumen: string; salud: number | null; motivo?: string; resueltos?: string[] }): Promise<string | null> {
  try { await mandar('cerrarVisita', { id, entrada: { resumen: o.resumen.trim(), salud: o.salud, motivo: o.motivo?.trim() || null, ...(o.resueltos ? { resueltos: o.resueltos } : {}) } }) } catch (e) { return e instanceof Error ? e.message : 'No se pudo publicar.' }
  for (const n of ['listaVisitas', 'flota', 'fichaSistema', 'historial', 'listaSolicitudes'] as const) caduca(n); caduca('visita', id); return null
}
