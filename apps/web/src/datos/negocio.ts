/**
 * El negocio con los datos del servidor. Las cuentas son las del prototipo; las visitas salen de la agenda de `/flota`.
 * Los días son enteros contados desde hoy: 0 es hoy, −1 ayer. Las horas, decimales y del sistema.
 * Solicitudes, cotizaciones, facturas y contratos llegan con las pantallas del administrador (entrega 2): aquí van vacíos.
 */
import type { Api } from '@electsun/contratos'
import { alertaDe, citasDe, TIPO, vence } from '../fuentes/real/adaptar/flota.ts'
import { corta, larga, msDe, nombreDia, nombreMes, partes } from '../fuentes/real/adaptar/tiempo.ts'
import { uuid } from '../fuentes/real/uuid.ts'
import { alPublicar, caduca, cambiar, hora, mandar, quien } from '../fuentes/real/tienda.ts'
import { DATOS, diaFlota, FLOTA, itemPor, kmEntre, SIN_ITEM, vivoDe, type Item, type Parada } from './flota.ts'

// ── Fechas ──
export const fecha = (d: number) => corta(hora.dia + d, partes(hora.dia + d).anio !== partes(hora.dia).anio && d <= -120)
export const diaMes = (d: number) => partes(hora.dia + d).n, sem = (d: number) => nombreDia(hora.dia + d).slice(0, 3).toLowerCase(), semana = (d: number) => nombreDia(hora.dia + d), mesDe = (d: number) => nombreMes(partes(hora.dia + d).mes)
export const cuando = (d: number) => (d === 0 ? 'Hoy' : d === 1 ? 'Mañana' : d === -1 ? 'Ayer' : d > 1 && d < 7 ? larga(hora.dia + d) : fecha(d))
export const domingo = (d: number) => partes(hora.dia + d).semana === 0
/** Meses atrás desde este. */
const mesesAtras = (d: number) => { const a = partes(hora.dia), b = partes(hora.dia + d); return (a.anio - b.anio) * 12 + a.mes - b.mes }
export const NOMBRE_MES = (k: number) => nombreMes(partes(hora.dia).mes - k)

// ── Técnicos ──
const FORMAS_T = ['galleta9', 'galleta6', 'pentagono', 'gema'] as const
/** `base` y `provincias`: la API aún no las da. */
export interface Tecnico { id: string; nombre: string; ini: string; zona: string; forma: (typeof FORMAS_T)[number]; base: { lat: number; lon: number } | null; provincias: string[] }
export const iniciales = (n: string) => n.split(/\s+/).filter((p) => /^[A-ZÁÉÍÓÚÑ]/i.test(p)).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('')
/** Los que se conocen: los de la oficina o, para un técnico, quienes salen en su agenda. */
export let TECNICOS: Tecnico[] = []
const NADIE: Tecnico = { id: '', nombre: 'Sin asignar', ini: '—', zona: '', forma: 'galleta9', base: null, provincias: [] }
export const tecnico = (id: string) => TECNICOS.find((t) => t.id === id) ?? NADIE
export const itemDe = (id: string): Item => itemPor(id) ?? { ...SIN_ITEM, id }

// ── Visitas ──
export type TipoVisita = 'Preventiva' | 'Correctiva' | 'Puesta en marcha'
export type EstadoVisita = 'programada' | 'en_curso' | 'cerrada' | 'cancelada'
export interface Visita { id: string; sistema: string; tecnico: string; dia: number; hora: number; dura: number; tipo: TipoVisita; estado?: EstadoVisita; motivo: string; /** El cliente aún no ha dicho que sí. */ porConfirmar?: boolean; cancelada?: string; /** La puso quien está dentro, desde esta pantalla. */ nueva?: boolean; lleva?: Parada['lleva'] }
export const ABRE = 8, CIERRA = 18, SEMANA_H = 44
const P: TipoVisita = 'Preventiva', C: TipoVisita = 'Correctiva', MANT = 'Mantenimiento periódico'
/** Lo que supone el servidor si nadie dijo cuánto dura. */
const DURA = 2
export const estadoVisita = (v: Visita, _ahora: number): EstadoVisita => (v.cancelada ? 'cancelada' : v.estado ?? 'programada')
export const activas = (L: Visita[]) => L.filter((v) => !v.cancelada)
export const deTecnico = (L: Visita[], t: string, d: number) => activas(L).filter((v) => v.tecnico === t && v.dia === d).sort((a, b) => a.hora - b.hora)
/** Horas puestas en una semana. `s`: 0 es esta, 1 la que viene. */
export const horasDe = (L: Visita[], t: string, s = 0) => activas(L).filter((v) => v.tecnico === t && v.dia >= -1 + s * 7 && v.dia <= 4 + s * 7).reduce((a, v) => a + v.dura, 0)
/** Horas de carretera de una semana, a 45 km/h. Estimadas: no hay servicio de rutas. */
export const caminoDe = (L: Visita[], t: string, s = 0) => activas(L).filter((v) => v.tecnico === t && v.dia >= -1 + s * 7 && v.dia <= 4 + s * 7).reduce((a, v) => a + (kmHasta(L, v).km ?? 0) / 45, 0)
const MEDIA = 0.5
const libre = (O: { hora: number; dura: number }[], h: number, dura: number) => O.every((v) => h + dura <= v.hora + 1e-6 || h >= v.hora + v.dura - 1e-6)
/**
 * El hueco más cercano a la hora pedida en el día de un técnico, en pasos de media hora. Nulo si ese día no cabe o ya pasó.
 * Es la única puerta por la que una visita cambia de sitio: por eso dos visitas del mismo técnico no pueden pisarse.
 */
export function hueco(L: Visita[], t: string, d: number, hora: number, dura: number, ahora: number, menos?: string): number | null {
  if (d < 0 || domingo(d)) return null
  const O = deTecnico(L, t, d).filter((v) => v.id !== menos), desde = d === 0 ? Math.max(ABRE, Math.ceil((ahora + 0.25) / MEDIA) * MEDIA) : ABRE; let mejor: number | null = null
  // Las medias horas y, además, justo al terminar o antes de empezar otra: así caben también junto a las que duran 1 h 15.
  const H = [...Array.from({ length: 21 }, (_, i) => ABRE + i * MEDIA), ...O.flatMap((v) => [v.hora + v.dura, v.hora - dura])]
  for (const h of H) if (h >= desde - 1e-6 && h + dura <= CIERRA + 1e-6 && libre(O, h, dura) && (mejor === null || Math.abs(h - hora) < Math.abs(mejor - hora) - 1e-6)) mejor = h
  return mejor
}
/** Cuántos kilómetros hay hasta esa visita desde la anterior de su día. Nulo si es la primera y no se sabe de dónde sale. En línea recta por 1,3. */
export function kmHasta(L: Visita[], v: Pick<Visita, 'tecnico' | 'dia' | 'hora' | 'sistema'> & { id?: string }): { km: number | null; de: Visita | null } { const A = deTecnico(L, v.tecnico, v.dia).filter((q) => q.id !== v.id && q.hora < v.hora).at(-1), b = A ? itemDe(A.sistema) : tecnico(v.tecnico).base; return { km: b ? kmEntre(b, itemDe(v.sistema)) : null, de: A ?? null } }
/** A 45 km/h de media no le da tiempo a llegar desde la anterior. */
export const aprieta = (L: Visita[], v: Visita) => { const { km, de } = kmHasta(L, v); return !!de && km !== null && km / 45 > v.hora - de.hora - de.dura }
export interface Hueco { tecnico: string; dia: number; hora: number; km: number | null }
/** Los mejores huecos para un sistema: cerca, pronto y con quien va menos cargado. Uno por técnico y día. */
export function huecosPara(L: Visita[], sistema: string, dura: number, ahora: number, n = 3, menos?: string, /** Solo los de esta persona. */ solo?: string): Hueco[] {
  const r: (Hueco & { c: number })[] = []
  for (const t of TECNICOS) if (!solo || t.id === solo) for (let d = 0; d <= 9; d++) for (const h0 of [8.5, 11, 14, 16]) { const h = hueco(L, t.id, d, h0, dura, ahora, menos); if (h === null) continue; const q = { sistema, tecnico: t.id, dia: d, hora: h, dura, id: menos ?? 'x', tipo: C, motivo: '' }, { km } = kmHasta(L, q); if (aprieta(L.filter((v) => v.id !== menos), q)) continue; r.push({ tecnico: t.id, dia: d, hora: h, km, c: (km ?? 0) + d * 9 + horasDe(L, t.id) * 0.6 + (h % 1 ? 0.5 : 0) }) }
  r.sort((a, b) => a.c - b.c); const S: Hueco[] = []; for (const q of r) if (!S.some((s) => s.dia === q.dia && s.tecnico === q.tecnico)) S.push({ tecnico: q.tecnico, dia: q.dia, hora: q.hora, km: q.km })
  return S.slice(0, n)
}

// ── Solicitudes ──
export type TipoSolicitud = 'problema' | 'revision' | 'mantenimiento' | 'expansion' | 'garantia' | 'otro'
export interface Solicitud { id: string; sistema: string; tipo: TipoSolicitud; detalle: string; /** Horas que lleva esperando a las 11:36 de hoy. */ espera: number; estado: 'enviada' | 'en_proceso' | 'cerrada'; visita?: string; nota?: string }
export const NOMBRE_SOLICITUD: Record<TipoSolicitud, string> = { problema: 'Problema', revision: 'Revisión', mantenimiento: 'Mantenimiento', expansion: 'Ampliación', garantia: 'Garantía', otro: 'Otro' }
export const llevaEsperando = (q: Solicitud, _ahora: number) => Math.max(0.1, q.espera)
export const duraDe: Record<TipoSolicitud, number> = { problema: 1.5, revision: 1, mantenimiento: 2, expansion: 1.5, garantia: 1, otro: 1 }

// ── Cotizaciones ──
export type EstadoCotizacion = 'borrador' | 'enviada' | 'aceptada' | 'rechazada' | 'vencida'
export interface Linea { concepto: string; cantidad: number; precio: number }
export interface Cotizacion { id: string; numero: string; sistema: string; motivo: string; estado: EstadoCotizacion; /** Nula en un borrador. */ enviada: number | null; vence: number; lineas: Linea[]; total: number; visita?: string; dura: number }
const ITBIS = 0.18, redondo = (v: number) => Math.round(v * 100) / 100
export const subtotalDe = (L: Linea[]) => redondo(L.reduce((a, l) => a + l.cantidad * l.precio, 0)), impuestoDe = (L: Linea[]) => redondo(subtotalDe(L) * ITBIS), totalDe = (L: Linea[]) => redondo(subtotalDe(L) + impuestoDe(L))
export const NOMBRE_COTIZACION: Record<EstadoCotizacion, string> = { borrador: 'Borrador', enviada: 'Enviada', aceptada: 'Aceptada', rechazada: 'Rechazada', vencida: 'Vencida' }

// ── Contratos ──
export interface Contrato { sistema: string; nombre: string; /** Días hasta que vence; negativo si ya venció. */ vence: number; /** RD$ al mes, con ITBIS. */ cuota: number }

// ── Facturas ──
export type Forma = 'transferencia' | 'efectivo' | 'tarjeta' | 'cheque' | 'otro'
export interface Factura { id: string; numero: string; sistema: string; concepto: string; total: number; emitida: number; pagada: number | null; forma: Forma | null }
export const FORMAS: [Forma, string][] = [['transferencia', 'Transferencia'], ['efectivo', 'Efectivo'], ['tarjeta', 'Tarjeta'], ['cheque', 'Cheque'], ['otro', 'Otro']]
export const TRAMOS = [{ id: 'nueva', nombre: '30 días o menos', hasta: 30 }, { id: 'mes', nombre: '31 a 60', hasta: 60 }, { id: 'dos', nombre: 'más de 60', hasta: 1e9 }] as const
export const tramoDe = (f: Factura) => TRAMOS.findIndex((t) => -f.emitida <= t.hasta)
/** Lo facturado y lo cobrado de cada uno de los últimos 12 meses. `cobrado` va por el mes en que entró el dinero; `pendiente`, por el mes de la factura. */
export function mesesDinero(F: Factura[]) { return Array.from({ length: 12 }, (_, i) => { const k = 11 - i, suyas = F.filter((f) => mesesAtras(f.emitida) === k); return { k, mes: NOMBRE_MES(k), facturado: suyas.reduce((a, f) => a + f.total, 0), cobrado: F.filter((f) => f.pagada !== null && mesesAtras(f.pagada) === k).reduce((a, f) => a + f.total, 0), pendiente: suyas.filter((f) => f.pagada === null).reduce((a, f) => a + f.total, 0) } }) }
export const porCobrar = (F: Factura[]) => F.filter((f) => f.pagada === null)
export const sumaDe = (L: { total: number }[]) => L.reduce((a, q) => a + q.total, 0)

// ── Rendimiento de la flota ──
/** El rendimiento día a día de cada sistema llega con la entrega 2; de momento, solo el de la semana. */
export const rindeDe = (x: Item, ahora: number): (number | null)[] => [...Array<null>(14).fill(null), vivoDe(x, ahora).rinde]
export const perdidoHoy = (_x: Item, _ahora: number) => 0

// ── Estado y lo que se puede hacer ──
export interface Negocio { visitas: Visita[]; solicitudes: Solicitud[]; cotizaciones: Cotizacion[]; facturas: Factura[]; contratos: Contrato[] }
export const inicial = (): Negocio => ({ visitas: [], solicitudes: [], cotizaciones: [], facturas: [], contratos: [] })
let E = inicial(); const oyen = new Set<() => void>()
export const lee = () => E
export const oye = (f: () => void) => { oyen.add(f); return () => { oyen.delete(f) } }
/** Las puestas desde aquí, para señalarlas. */
const puestas = new Set<string>()
const deApi = (f: Api.Flota): Visita[] => citasDe(f.agenda, hora.zona, hora.dia).map((c) => ({ id: c.v.id, sistema: c.v.sistemaId, tecnico: c.v.tecnicoId ?? '', dia: c.dia - hora.dia, hora: c.hora, dura: c.dura ?? DURA, tipo: TIPO[c.v.tipo], motivo: c.v.motivo ?? (c.v.tipo === 'preventiva' ? MANT : TIPO[c.v.tipo]), estado: c.enCurso ? 'en_curso' : c.hecha ? 'cerrada' : 'programada', nueva: puestas.has(c.v.id) || undefined }))
let de: unknown = null, delDia = -1
alPublicar(() => {
  if (de === DATOS && delDia === hora.dia) return
  de = DATOS; delDia = hora.dia
  const T = new Map<string, string>(); if (quien.yo?.rol === 'tecnico') T.set(quien.yo.id, quien.yo.nombre); for (const t of DATOS?.tecnicos ?? []) T.set(t.id, t.nombre); for (const v of DATOS?.agenda ?? []) if (v.tecnicoId && v.tecnico) T.set(v.tecnicoId, v.tecnico)
  TECNICOS = [...T].map(([id, nombre], i) => ({ id, nombre, ini: iniciales(nombre), zona: '', forma: FORMAS_T[i % FORMAS_T.length]!, base: null, provincias: [] }))
  E = { ...inicial(), visitas: DATOS ? deApi(DATOS) : [] }; oyen.forEach((f) => f())
})
/** Lo que no entró en el servidor, para decirlo. */
let queja: (t: string) => void = () => {}
export const alFallar = (f: (t: string) => void) => { queja = f }
/** Lo que hay que decir desde fuera de una pantalla. */
export const decir = (t: string) => queja(t)
const falla = (e: unknown) => queja(e instanceof Error ? e.message : 'No se pudo guardar.')
/** Mover, cancelar, confirmar, cobrar y cotizar: entrega 2. Nulo es «no se pudo». */
export function mover(_id: string, _a: { tecnico: string; dia: number; hora: number }, _ahora: number): { hora: number; deshacer: () => void } | null { return null }
export function cancelar(_id: string, _motivo: string, _ahora: number): (() => void) | null { return null }
const nada = () => {}
export const confirmar = (_id: string) => nada, atender = (_id: string, _nota: string) => nada, renovar = (_sistema: string) => nada
export const pagar = (_id: string, _dia: number, _forma: Forma): (() => void) | null => null, enviar = (_id: string): (() => void) | null => null, reinicia = () => nada
/** Lo que espera fecha: solicitudes y cotizaciones aceptadas que aún no tienen visita. */
export interface PorAgendar { id: string; de: 'solicitud' | 'cotizacion'; sistema: string; motivo: string; dura: number; tipo: TipoVisita }
export const porAgendar = (S: Negocio): PorAgendar[] => [
  ...S.cotizaciones.filter((c) => c.estado === 'aceptada' && !vigente(S, c.visita)).map((c) => ({ id: c.id, de: 'cotizacion' as const, sistema: c.sistema, motivo: c.motivo, dura: c.dura, tipo: C })),
  ...S.solicitudes.filter((q) => q.estado === 'enviada' && !vigente(S, q.visita)).map((q) => ({ id: q.id, de: 'solicitud' as const, sistema: q.sistema, motivo: NOMBRE_SOLICITUD[q.tipo], dura: duraDe[q.tipo], tipo: q.tipo === 'mantenimiento' ? P : C })),
]
/** Lo que se va a agendar: algo de la cola o, con el id de un sistema, una visita suelta por lo que le pase a ese sistema. */
export function cosaDe(S: Negocio, id: string): (Omit<PorAgendar, 'de'> & { de: PorAgendar['de'] | 'sistema' }) | null {
  const q = porAgendar(S).find((x) => x.id === id); if (q) return q
  const x = FLOTA.find((y) => y.id === id); return x ? { id, de: 'sistema', sistema: id, motivo: x.asunto ?? MANT, dura: x.estado === 'bien' ? 2 : 1.5, tipo: x.estado === 'bien' ? P : C } : null
}
/** La próxima visita sin cerrar de un sistema; una que se pasó de fecha, si no hay otra. */
export const visitaAbierta = (S: Negocio, sistema: string, ahora: number) => activas(S.visitas).filter((v) => v.sistema === sistema && estadoVisita(v, ahora) !== 'cerrada').sort((a, b) => +(a.dia < 0) - +(b.dia < 0) || a.dia - b.dia || a.hora - b.hora)[0] ?? null
const vigente = (S: Negocio, id?: string) => !!id && S.visitas.some((v) => v.id === id && !v.cancelada)
/** Pone la visita. Se ve ya en la agenda; si el servidor no la acepta, se quita y se dice por qué. */
export function agendar(id: string, a: { tecnico: string; dia: number; hora: number }, ahora: number) {
  const q = cosaDe(E, id), f = DATOS; if (!q || !f) return null
  const h = hueco(E.visitas, a.tecnico, a.dia, a.hora, q.dura, ahora); if (h === null) return null
  const x = itemDe(q.sistema), programada = new Date(msDe(hora.dia + a.dia, h, hora.zona)).toISOString(), tipo = q.tipo === C ? 'correctiva' as const : q.tipo === P ? 'preventiva' as const : 'puesta_en_marcha' as const, provisional = uuid(), alerta = tipo === 'correctiva' ? alertaDe(f, q.sistema)?.id : undefined
  const v: Api.VisitaResumen = { id: provisional, sistemaId: q.sistema, sistema: x.nombre, sector: x.sector, tipo, estado: 'programada', programada, cerrada: null, tecnico: tecnico(a.tecnico).nombre, resumen: null, salud: null, portada: null, contacto: null, motivo: q.motivo, alertaId: alerta ?? null, solicitudId: null, hallazgoId: null, avance: 0, tecnicoId: a.tecnico, duracionMin: Math.round(q.dura * 60) }
  puestas.add(provisional)
  const atras = cambiar('flota', {}, (F) => ({ ...F, agenda: [...F.agenda, v] })), al = () => { caduca('flota'); caduca('fichaSistema', q.sistema) }
  // Con la cuenta de administrador se elige quién va; un técnico solo se la pone a sí mismo.
  const va = mandar('crearVisita', { id: q.sistema, entrada: { tipo, programada, motivo: q.motivo, duracionMin: v.duracionMin, alertaId: alerta, tecnicoId: quien.yo?.rol === 'administrador' ? a.tecnico || undefined : undefined } }).then((r) => { puestas.add(r.id); al(); return r }, (e: unknown) => { atras(); falla(e); return null })
  return { hora: h, visita: provisional, deshacer: () => { atras(); void va.then((r) => r && mandar('cancelarVisita', { id: r.id, entrada: { motivo: 'Se deshizo al agendarla' } })).catch(falla).finally(al) } }
}
/** Cuándo le toca el mantenimiento, en días. */
export const tocaDe = (x: Item) => (DATOS ? vence(DATOS.vencimientos.mantenimientos, x.id, hora.dia) : null)
export { diaFlota }
export type { Parada }
