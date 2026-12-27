/** Lo de quien está dentro: sus solicitudes, si es cliente, y su horario, si es técnico. */
import type { Api } from '@electsun/contratos'
import { conHora, deTs, diaDe } from '../fuentes/real/adaptar/tiempo.ts'
import { falloDe, hora, leer, quien } from '../fuentes/real/tienda.ts'
import { reloj } from './modelo.ts'
import { NOMBRE_SOLICITUD } from './negocio.ts'
import { elDia } from './papeles.ts'
import { SISTEMAS } from './sistemas.ts'

export interface MiSolicitud { id: string; /** El id de su sistema, y su nombre si tiene varios. */ de: string; sistema: string | null; que: string; detalle: string; cuando: string; estado: 'enviada' | 'condia' | 'atendida'; /** «Enviada», «Vamos el 4 ene», «Atendida». */ dice: string; visita: string | null }
/** Las de todos sus sistemas, las abiertas primero. Nulo mientras no llega; si no va a llegar, por qué. */
export function misSolicitudes(): MiSolicitud[] | string | null {
  const S = SISTEMAS.filter((s) => s.id), R: (Api.Solicitud & { de: string; nombre: string })[] = []; if (!S.length) return null
  for (const s of S) { const q = leer('solicitudes', { id: s.id }, 60_000); if (!q) return falloDe('solicitudes', { id: s.id })?.message ?? null; R.push(...q.map((x) => ({ ...x, de: s.id, nombre: s.nombre }))) }
  return R.sort((a, b) => +(a.estado === 'cerrada') - +(b.estado === 'cerrada') || b.creada.localeCompare(a.creada)).map((q) => {
    const v = q.visitaId ? leer('visitas', { id: q.de }, 5 * 60_000)?.find((z) => z.id === q.visitaId && z.estado !== 'cancelada') : undefined, abierta = q.estado !== 'cerrada', dia = v?.dia && !v.porConfirmar ? diaDe(v.dia) - hora.dia : null, van = v?.estado === 'en_curso'
    return { id: q.id, de: q.de, sistema: S.length > 1 ? q.nombre : null, que: NOMBRE_SOLICITUD[q.tipo], detalle: q.detalle, cuando: conHora(deTs(q.creada, hora.zona), hora.dia), visita: v?.id ?? null, estado: !abierta ? 'atendida' as const : van || dia !== null ? 'condia' as const : 'enviada' as const,
      dice: !abierta ? 'Atendida' : van ? 'En curso' : dia !== null && dia >= 0 ? `Vamos ${elDia(dia)}` : 'Enviada' }
  })
}
export interface DiaMio { t: string; /** Nulo: ese día no trabaja. */ de: string | null }
/** Su semana, y si es la suya o la de la empresa. Nulo: el servidor no se la da. */
export function miHorario(): { dias: DiaMio[]; propio: boolean } | null {
  const m = leer('miAgenda', {}, 5 * 60_000), yo = quien.yo?.id; if (!m) return null
  const t = m.agenda.tecnicos.find((q) => q.id === yo), S = t?.semana ?? m.agenda.semana
  return { propio: !!t?.semana, dias: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'].map((d, i) => { /* La semana empieza en domingo. */ const q = S[(i + 1) % 7]; return { t: d, de: q ? `${reloj(q.desde / 60, false)} a ${reloj(q.hasta / 60, false)}` : null } }) }
}
