/**
 * Cómo queda lo que se sabía del servidor cuando algo de la cola acaba de entrar en él. Con la app abierta se aplica a lo que hay en memoria
 * (`datos/trabajos.ts`, `datos/instalacion.ts`); con ella cerrada, a las copias del teléfono (`fondo.ts`). `r`: lo que contestó.
 */
import type { Api } from '@electsun/contratos'
import { fechaDe, local, ZONA } from './adaptar/tiempo.ts'
import { conNombres, junta, sinClaves } from './campo.ts'
import { conPendientes, type Pendiente } from './cola.ts'

type De<T extends Pendiente['tipo']> = Extract<Pendiente, { tipo: T }>
/** De qué casa es una visita nueva: la agenda la enseña con su nombre y su sitio. */
export interface Casa { nombre: string; sector: string; lat: number; lon: number }

export function enVisita(v: Api.Visita, p: Pendiente, r: unknown): Api.Visita {
  switch (p.tipo) {
    case 'foto': { const f = r as Api.Foto; return { ...v, fotos: [...v.fotos.filter((q) => q.id !== f.id), f] } }
    case 'quitarFoto': return { ...v, fotos: v.fotos.filter((q) => q.id !== p.id) }
    case 'hallazgo': case 'editarHallazgo': { const h = r as Api.Hallazgo; return { ...v, hallazgos: v.hallazgos.some((q) => q.id === h.id) ? v.hallazgos.map((q) => (q.id === h.id ? h : q)) : [...v.hallazgos, h] } }
    case 'quitarHallazgo': return { ...v, hallazgos: v.hallazgos.filter((h) => h.id !== p.id) }
    case 'mover': return r ? { ...v, ...(r as Api.VisitaResumen), id: v.id } : v
    // Contestan la visita entera. Sin ella (ya estaba enviada), lo que se mandó.
    case 'respuestas': case 'cambios': case 'cambio': case 'quitarCambio': case 'empezar': case 'preparar': case 'enviar': return r ? r as Api.Visita : conPendientes(v, [p], '', p.visitaId)
    default: return v
  }
}

/** `alli`: cómo se llama en el servidor una foto hecha en este aparato. Lo que no aceptó, porque otro aparato lo cambió después, no se da por guardado. */
export function enCampo(c: Api.CampoVisita, p: De<'campo'>, r: unknown, alli: (id: string) => string): Api.CampoVisita {
  const no = new Set((r as Api.GuardadoCampo).atrasadas), si = sinClaves(conNombres(p.datos, alli), (k) => no.has(k)); return si ? junta(c, si, p.hecho) : c
}

// ── El día ──
/** El minuto del día de una hora universal, allí. */
export const minutoDe = (ts: string, zona = ZONA) => Math.round(local(Date.parse(ts), zona).h * 60)
export const conHecho = (m: Api.MiAgenda, h: Api.EntradaHecho, yo: string | null): Api.MiAgenda => ({ ...m, agenda: { ...m.agenda, hechos: [...m.agenda.hechos.filter((q) => q.id !== h.id), { ...h, tecnico: yo ?? h.tecnico ?? '', cuando: Date.parse(h.cuando) }] } })
export const conPreparado = (m: Api.MiAgenda, id: string, e: Api.EntradaPreparacion): Api.MiAgenda => (e.duracionMin === undefined ? m : { ...m, agenda: { ...m.agenda, visitas: m.agenda.visitas.map((v) => (v.id === id ? { ...v, minutos: e.duracionMin! } : v)) } })
/** Lo que no ha empezado de esos días vuelve a la oficina. */
export const dejadoElDia = (m: Api.MiAgenda, x: Api.EntradaNoPuedo): Api.MiAgenda => ({ ...m, agenda: { ...m.agenda, visitas: m.agenda.visitas.map((v) => (v.dia && v.dia >= x.desde && v.dia <= x.hasta && !m.agenda.hechos.some((h) => h.visita === v.id && h.que !== 'salgo') ? { ...v, dia: null, tecnico: null } : v)) } })
/** Solo esas vuelven a la oficina. */
export const sinEsas = (m: Api.MiAgenda, ids: readonly string[]): Api.MiAgenda => ({ ...m, agenda: { ...m.agenda, visitas: m.agenda.visitas.map((v) => (ids.includes(v.id) ? { ...v, dia: null, tecnico: null } : v)) } })
/** Otro día: lo que se le había dicho al cliente del anterior ya no vale, y hay que volver a preguntarle. */
export const conOtroDia = (m: Api.MiAgenda, id: string, dia: string | null, orden: number): Api.MiAgenda => ({ ...m, visitas: m.visitas.map((v) => (v.id === id ? { ...v, confirmada: false } : v)), agenda: { ...m.agenda, visitas: m.agenda.visitas.map((v) => (v.id === id && v.dia !== dia ? { ...v, dia, orden, dicho: null, confirmada: null } : v)) } })
/** La visita que se acaba de poner, en mi día antes de que el servidor la sepa. */
export function conNueva(m: Api.MiAgenda, p: De<'agendar'>, id: string, yo: string | null, x: Casa, zona = ZONA): Api.MiAgenda {
  if (m.agenda.visitas.some((v) => v.id === id)) return m
  const casa = m.agenda.casas.some((c) => c.id === p.sistema)
  return { ...m, visitas: [...m.visitas, { id, tipo: p.entrada.tipo, informe: 'programada', avance: 0, sistema: x.nombre, sector: x.sector, contacto: null, con: [], confirmada: false, llevar: [] }],
    agenda: { ...m.agenda, casas: casa ? m.agenda.casas : [...m.agenda.casas, { id: p.sistema, nombre: x.nombre, lugar: { latitud: x.lat, longitud: x.lon }, instalo: null }],
      visitas: [...m.agenda.visitas, { id, casa: p.sistema, tecnico: yo, dia: p.dia, orden: minutoDe(p.entrada.programada, zona), dicho: null, confirmada: null, cancelada: null, motivos: [], minutos: p.entrada.duracionMin ?? null, sigue: null }] } }
}
/** `casaDe`: la de una visita nueva. */
export function enAgenda(m: Api.MiAgenda, p: Pendiente, r: unknown, yo: string | null, casaDe: (sistema: string) => Casa, zona = ZONA): Api.MiAgenda {
  switch (p.tipo) {
    case 'hecho': return conHecho(m, p.hecho, yo)
    case 'enviar': return conHecho(m, p.termine, yo)
    case 'desmarcar': return { ...m, agenda: { ...m.agenda, hechos: m.agenda.hechos.filter((h) => h.id !== p.id) } }
    case 'soltar': return sinEsas(m, [p.visitaId])
    case 'noPuedo': return dejadoElDia(m, p.ausencia)
    case 'mover': { const v = r as Api.VisitaResumen | null; return v ? conOtroDia(m, p.visitaId, v.dia ?? null, minutoDe(v.programada, zona)) : m }
    case 'agendar': return conNueva(m, p, (r as Api.VisitaResumen).id, yo, casaDe(p.sistema), zona)
    case 'preparar': { const v = r as Api.Visita | null; return conPreparado(v ? { ...m, visitas: m.visitas.map((q) => (q.id === p.visitaId ? { ...q, llevar: v.llevar ?? q.llevar } : q)) } : m, p.visitaId, p.entrada) }
    default: return m
  }
}

// ── La instalación, que no es de ninguna visita: `visitaId` es el sistema ──
export function enInstalacion(i: Api.InstalacionSistema, p: Pendiente, r: unknown): Api.InstalacionSistema {
  switch (p.tipo) {
    case 'instalacion': return (r as Api.RespuestaCambios).instalacion ?? i
    case 'dibujo': return { ...i, dibujo: r as Api.Dibujo }
    case 'lectura': return { ...i, medidor: r as Api.Medidor }
    case 'fotoPieza': { const f = r as Api.FotoPieza; return { ...i, fotos: [f, ...i.fotos.filter((q) => q.id !== f.id)] } }
    default: return i
  }
}
/** La serie y desde cuándo está puesto un equipo van en la ficha del sistema. */
export const tocaFicha = (p: Pendiente) => p.tipo === 'instalacion' && p.cambios.some((c) => c.que === 'equipo' && (c.datos.serie !== undefined || c.datos.instalado !== undefined))
export function enFicha(f: Api.FichaSistema, p: Pendiente): Api.FichaSistema {
  if (p.tipo !== 'instalacion') return f
  const S = new Map<string, { serie?: string | null; instalado?: string | null }>()
  for (const c of p.cambios) if (c.que === 'equipo') S.set(c.equipo, { ...S.get(c.equipo), ...(c.datos.serie !== undefined && { serie: c.datos.serie || null }), ...(c.datos.instalado !== undefined && { instalado: c.datos.instalado }) })
  return { ...f, sistema: { ...f.sistema, equipos: f.sistema.equipos.map((e) => (S.has(e.id) ? { ...e, ...S.get(e.id) } : e)) } }
}
