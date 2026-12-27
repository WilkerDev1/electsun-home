/**
 * La agenda de la oficina (`/agenda`): siete días de todo el equipo, lo que está por agendar y lo que pide una decisión.
 * Todo llega calculado del servidor. Aquí solo se junta lo de cada visita, los minutos pasan a horas y los días, a enteros contados desde hoy.
 * Una opción se manda tal como llegó; lo que se decide se deshace mandando lo que contesta el servidor.
 */
import type { Api } from '@electsun/contratos'
import { deTs, diaDe, fechaDe, partes } from '../fuentes/real/adaptar/tiempo.ts'
import { ErrorDatos } from '../fuentes/real/fuente.ts'
import { caduca, falloDe, hora, leer, mandar } from '../fuentes/real/tienda.ts'
import { uuid } from '../fuentes/real/uuid.ts'
import { alrededor, enPalabras, MANANA, TARDE, type Tramo } from './dicho.ts'
import { cuando, itemDe } from './negocio.ts'

const CADA = 60_000
const enDia = (f: string) => diaDe(f) - hora.dia, aFecha = (d: number) => fechaDe(hora.dia + d)
const enHoras = (t: Api.TramoDelDia | null): Tramo | null => t && { desde: t.desde / 60, hasta: t.hasta / 60 }

export type EstadoS = 'puesta' | 'en_camino' | 'en_curso' | 'terminada'
export interface MotivoS { id: string; texto: string; grave: boolean; minutos: number }
export interface AvisoS { visita: string; texto: string; que: string; tecnico: string; dia: number; casa: string }
export interface CasaS { id: string; nombre: string; cliente: string; telefono: string | null; sector: string; provincia: string | null }
export interface VisitaS {
  id: string; casa: CasaS; tecnico: string; dia: number; estado: EstadoS
  /** Horas del día. Lo que marcó el técnico o, si aún no, lo estimado. */
  llega: number; termina: number; real: { llega: boolean; termina: boolean }
  /** Nulo: no se sabe de dónde sale. */
  km: number | null
  /** Lo que se le dijo al cliente además del día. */
  dicho: Tramo | null; confirmo: { quien: string; dia: number } | null
  motivos: MotivoS[]; /** Aparecieron después de decidirla. */ sumados: MotivoS[]; /** Se dejaron para después. */ luego: MotivoS[]
  avisos: string[]; con: string[]; correctiva: boolean; /** Todavía se puede mover. */ mueve: boolean
}
export interface FilaS { casa: CasaS; visita: string | null; motivos: MotivoS[]; grave: boolean; /** Días que lleva esperando; negativo, los que faltan. */ espera: number; minutos: number; vuelve: string | null }
export interface AusenciaS { id: string; tecnico: string; de: number; a: number; nota: string | null }
export interface DiaS { d: number; feriado: string | null }
export interface CeldaS { /** Ese día trabaja. */ turno: boolean; ausencia: AusenciaS | null; V: VisitaS[]; /** Horas en casas y en carretera. */ horas: number }
export interface TecnicoS { id: string; nombre: string; horas: number; celdas: CeldaS[] }
export interface DescarteS { id: string; casa: string; nombre: string; texto: string; nota: string; quien: string }
export interface SemanaS { dias: DiaS[]; tecnicos: TecnicoS[]; filas: FilaS[]; avisos: AvisoS[]; ausencias: AusenciaS[]; descartes: DescarteS[] }

/** Días desde hoy hasta el lunes de esa semana. */
export const lunesDe = (d: number) => d - ((partes(hora.dia + d).semana + 6) % 7)
const peticion = (k: number) => (k === 0 ? {} : { consulta: { desde: aFecha(lunesDe(0) + k * 7) } })
const casaDe = (id: string, C?: Api.CasaDeAgenda): CasaS => { if (C) return { id, nombre: C.nombre, cliente: C.cliente, telefono: C.telefono, sector: C.sector, provincia: C.provincia }; const x = itemDe(id); return { id, nombre: x.nombre, cliente: x.cliente, telefono: null, sector: x.sector, provincia: x.provincia } }
const motivo = (m: Api.MotivoDeVisita): MotivoS => ({ id: m.id, texto: m.texto, grave: m.grave, minutos: m.minutos })
const PORQUE = { no_se_hizo: 'No se hizo', nadie: 'No había nadie', a_medias: 'Quedó a medias', cancelada: 'Se canceló' } as const
const ausencia = (x: Api.Ausencia): AusenciaS => ({ id: x.id, tecnico: x.tecnico, de: enDia(x.desde), a: enDia(x.hasta), nota: x.nota ?? null })

function visitasDe(J: Api.Jornada, A: Api.SemanaDeAgenda, V: Map<string, Api.VisitaDeAgenda>, C: Map<string, Api.CasaDeAgenda>): VisitaS[] {
  return J.paradas.filter((p) => p.estado !== 'cancelada' && p.estado !== 'por_agendar').map((p): VisitaS => {
    const v = V.get(p.visita)
    return {
      id: p.visita, casa: casaDe(p.casa, C.get(p.casa)), tecnico: J.tecnico, dia: enDia(J.dia), estado: p.estado as EstadoS, llega: p.llega / 60, termina: p.termina / 60, real: p.real, km: p.km, dicho: enHoras(p.dicho),
      confirmo: v?.confirmada ? { quien: v.confirmada.quien, dia: deTs(new Date(v.confirmada.cuando).toISOString(), hora.zona).dia - hora.dia } : null,
      motivos: p.motivos.map(motivo), sumados: p.sumados.map(motivo), luego: p.luego.map(motivo), avisos: J.avisos.filter((a) => a.visita === p.visita).map((a) => a.texto),
      con: (v?.acompanan ?? []).map((t) => A.tecnicos.find((q) => q.id === t)?.nombre ?? '').filter(Boolean), correctiva: v?.tipo === 'correctiva', mueve: p.estado === 'puesta',
    }
  })
}
const hechas = new WeakMap<Api.SemanaDeAgenda, { dia: number; S: SemanaS }>()
/** La semana `k` contada desde esta. `null`: aún no ha llegado. */
export function semanaDe(k: number): SemanaS | null {
  const A = leer('semana', peticion(k), CADA); if (!A) return null
  const h = hechas.get(A); if (h?.dia === hora.dia) return h.S
  const V = new Map(A.visitas.map((v) => [v.id, v])), C = new Map(A.casas.map((c) => [c.id, c])), au = A.ausencias.map(ausencia), dias = A.dias.map((x) => ({ d: enDia(x.dia), feriado: x.feriado })), J = new Map(A.jornadas.map((j) => [`${j.tecnico}|${j.dia}`, j]))
  const tecnicos = A.tecnicos.map((t): TecnicoS => { const celdas = A.dias.map((x, i): CeldaS => { const j = J.get(`${t.id}|${x.dia}`), d = dias[i]!.d; return { turno: !!j?.turno, ausencia: au.find((q) => q.tecnico === t.id && q.de <= d && d <= q.a) ?? null, V: j ? visitasDe(j, A, V, C) : [], horas: j ? (j.camino + j.trabajo) / 60 : 0 } }); return { id: t.id, nombre: t.nombre, horas: celdas.reduce((a, c) => a + c.horas, 0), celdas } })
  const filas = A.porAgendar.map((f): FilaS => { const v = f.visita ? V.get(f.visita) : undefined, vuelve = f.vuelve && `${PORQUE[f.vuelve.porque]} ${cuando(enDia(f.vuelve.dia)).toLowerCase().replace(/^(?!hoy|ayer|mañana)/, 'el ')}${f.vuelve.nota ? `: ${f.vuelve.nota}` : ''}`; return { casa: casaDe(f.casa, C.get(f.casa)), visita: f.visita, motivos: f.motivos.map(motivo), grave: f.grave, espera: hora.dia - deTs(new Date(f.desde).toISOString(), hora.zona).dia, minutos: f.minutos, vuelve: v?.soltada ? `${v.soltada.quien}: ${v.soltada.motivo}` : vuelve } })
  const S: SemanaS = { dias, tecnicos, filas, avisos: A.avisos.map((a) => ({ visita: a.visita, texto: a.texto, que: a.que, tecnico: a.tecnico, dia: enDia(a.dia), casa: V.has(a.visita) ? casaDe(V.get(a.visita)!.casa, C.get(V.get(a.visita)!.casa)).nombre : '' })), ausencias: au, descartes: A.descartes.map((x) => ({ id: x.id, casa: x.casa, nombre: casaDe(x.casa, C.get(x.casa)).nombre, texto: x.texto, nota: x.nota, quien: x.quien })) }
  hechas.set(A, { dia: hora.dia, S }); return S
}
export const falloSemana = (k: number) => falloDe('semana', peticion(k))?.message ?? null
export const visitaEn = (S: SemanaS, id: string) => { for (const t of S.tecnicos) for (const c of t.celdas) { const v = c.V.find((q) => q.id === id); if (v) return v } return null }

// ── Lo que se ofrece ──
export interface OpcionS { razon: string; /** Qué trae aceptarla, dicho por el servidor. */ trae: string; /** Clientes que ya habían dicho que sí y a los que hay que volver a preguntar. */ pierden: string[]; avisos: string[]; /** Ni se le quita el sí a nadie ni deja nada mal. */ limpia: boolean; visita: string | null; cruda: Api.Opcion }
const opcion = (o: Api.Opcion): OpcionS => {
  const pierden = o.decision.visitas.filter((c) => c.antes?.confirmada && !c.despues?.confirmada).map((c) => casaDe(c.antes!.casa).nombre), avisos = [...new Set(o.consecuencia.avisos.map((a) => { const c = o.decision.visitas.find((q) => q.despues?.id === a.visita)?.despues?.casa; return c && o.consecuencia.avisos.length > 1 ? `${casaDe(c).nombre}: ${a.texto}` : a.texto }))]
  return { razon: o.razon, trae: o.consecuencia.texto, pierden, avisos, limpia: !pierden.length && !avisos.length, visita: o.visita, cruda: o }
}
const porque = (e: unknown) => (e instanceof ErrorDatos && e.estado === 0 ? 'Hace falta señal para esto.' : e instanceof Error ? e.message : 'No se pudo. Prueba otra vez.')
const intenta = async <T,>(f: () => Promise<T>): Promise<T | string> => { try { return await f() } catch (e) { return porque(e) } }
const opciones = (p: Promise<Api.Opcion[]>) => intenta(async () => (await p).map(opcion))

/** Hasta tres sitios donde cabe esa casa, esté o no agendada. */
export const propuestasDe = (casa: string) => opciones(mandar('propuestas', { entrada: { casa } }))
/** Qué se puede hacer con una visita que tiene un aviso. */
export const arreglosDe = (visita: string) => opciones(mandar('remedios', { entrada: { que: 'aviso', visita } }))
/** Quién llega antes hoy. */
export const urgenciaDe = (casa: string) => opciones(mandar('remedios', { entrada: { que: 'urgencia', casa } }))
export const cancelarDe = (visita: string, por: string) => opciones(mandar('remedios', { entrada: { que: 'cancela', visita, porque: por.trim() } }))
export const noViene = (tecnico: string, de: number, a: number, nota: string) => opciones(mandar('remedios', { entrada: { que: 'no_viene', ausencia: { id: uuid(), tecnico, desde: aFecha(de), hasta: aFecha(a), ...(nota.trim() ? { nota: nota.trim() } : {}) } } }))
export const descartarDe = (casa: string, motivos: string[], nota: string) => intenta(async () => opcion(await mandar('descartarMotivos', { entrada: { casa, motivos, nota: nota.trim() } })))
export interface SitioS { tecnico: string; dia: number; /** Delante de cuál. Nulo: la última. */ antesDe: string | null }
export interface PruebaS { o: OpcionS; /** El día como quedaría. */ V: { id: string; nombre: string; llega: number; termina: number; km: number | null; mueve: boolean }[]; acaba: number | null }
/** Cómo quedaría puesta ahí, quepa o no. No guarda nada. */
export const probar = (casa: string, s: SitioS) => intenta(async (): Promise<PruebaS> => {
  const r = await mandar('ponerVisita', { entrada: { casa, tecnico: s.tecnico, dia: aFecha(s.dia), antesDe: s.antesDe } }), P = r.jornada.paradas.filter((p) => p.estado !== 'cancelada')
  return { o: opcion(r.opcion), V: P.map((p) => ({ id: p.visita, nombre: casaDe(p.casa).nombre, llega: p.llega / 60, termina: p.termina / 60, km: p.km, mueve: p.estado === 'puesta' })), acaba: P.length ? P.at(-1)!.termina / 60 : null }
})

// ── Lo que se decide ──
const alDia = () => { caduca('semana'); caduca('flota'); caduca('fichaCliente'); caduca('fichaSistema') }
export type Hecho = { deshacer: () => Promise<string | null> } | { mal: string }
async function decide(d: Api.Decision): Promise<Hecho> {
  const r = await intenta(() => mandar('decidir', { entrada: d })); alDia()
  return typeof r === 'string' ? { mal: r } : { deshacer: async () => { const b = await decide(r.deshacer); return 'mal' in b ? b.mal : null } }
}
export const acepta = (o: OpcionS) => decide(o.cruda.decision)
/** Lo que guarda la agenda de una visita, sin lo que el servidor le añade para enseñarla. */
const fila = ({ tipo: _t, informe: _i, soltada: _s, llego: _l, ...v }: Api.VisitaDeAgenda): Api.VisitaPuesta => v
const cruda = (id: string, k: number) => leer('semana', peticion(k), CADA)?.visitas.find((v) => v.id === id)
/** Le quita el día: vuelve a «por agendar» con todo lo anotado. */
export async function sinDia(id: string, k: number): Promise<Hecho> {
  const v = cruda(id, k); if (!v) return { mal: 'Un momento, aún se carga.' }
  const antes = fila(v); return decide({ visitas: [{ antes, despues: { ...antes, tecnico: null, dia: null, orden: 0, dicho: null, confirmada: null } }], ausencias: [], descartes: [], visto: {} })
}
export async function quitaAusencia(id: string, k: number): Promise<Hecho> { const antes = leer('semana', peticion(k), CADA)?.ausencias.find((x) => x.id === id); return antes ? decide({ visitas: [], ausencias: [{ antes, despues: null }], descartes: [], visto: {} }) : { mal: 'Esa ausencia ya no está.' } }
/** Hacía falta ir, después de todo. */
export async function recupera(id: string, k: number): Promise<Hecho> { const x = leer('semana', peticion(k), CADA)?.descartes.find((q) => q.id === id); if (!x) return { mal: 'Ya no está.' }; const { texto: _t, ...antes } = x; return decide({ visitas: [], ausencias: [], descartes: [{ antes, despues: null }], visto: {} }) }
export type Dicho = 'dia' | 'manana' | 'tarde' | 'hora'
export const tramoDe = (q: Dicho, llega: number): Tramo | null => (q === 'dia' ? null : q === 'manana' ? MANANA : q === 'tarde' ? TARDE : alrededor(llega))
export const dichoDe = (t: Tramo | null): Dicho => (!t ? 'dia' : t.desde === MANANA.desde && t.hasta === MANANA.hasta ? 'manana' : t.desde === TARDE.desde && t.hasta === TARDE.hasta ? 'tarde' : 'hora')
export { enPalabras }
async function detalla(id: string, entrada: Api.EntradaDetalleVisita): Promise<Hecho> { const r = await intenta(() => mandar('detallarVisita', { id, entrada })); alDia(); return typeof r === 'string' ? { mal: r } : { deshacer: async () => { const b = await decide(r.deshacer); return 'mal' in b ? b.mal : null } } }
/** Lo que se le dijo al cliente. Si había confirmado, hay que volver a preguntarle: lo quita el servidor. */
export const diceAl = (id: string, t: Tramo | null) => detalla(id, { dicho: t && { desde: Math.round(t.desde * 60), hasta: Math.round(t.hasta * 60) } })
export const confirma = (id: string, si: boolean) => detalla(id, { confirmada: si })
export const tardara = (id: string, minutos: number | null) => detalla(id, { minutos })

// ── Para mandar por WhatsApp: lo redacta el servidor y lo manda una persona ──
export interface Mensaje { texto: string; abrir: string }
export const paraCliente = (visita: string) => intenta(async (): Promise<Mensaje> => { const r = await mandar('textoCliente', { consulta: { visita } }); return { texto: r.texto, abrir: r.whatsapp } })
export const paraTecnico = (tecnico: string, d: number) => intenta(async (): Promise<Mensaje> => { const r = await mandar('textoTecnico', { consulta: { tecnico, dia: aFecha(d) } }); return { texto: r.texto, abrir: r.whatsapp } })
