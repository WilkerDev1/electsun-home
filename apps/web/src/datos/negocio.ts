/**
 * El negocio con los datos del servidor. Las cuentas son las del prototipo; las visitas salen de la agenda de `/flota`.
 * Los días son enteros contados desde hoy: 0 es hoy, −1 ayer. Las horas, decimales y del sistema.
 * Solicitudes, cotizaciones, facturas y contratos se piden solo con la cuenta de administrador: a nadie más se le mandan.
 */
import type { Api } from '@electsun/contratos'
import { alertaDe, citasDe, TIPO, vence } from '../fuentes/real/adaptar/flota.ts'
import { corta, cuandoFue, deTs, diaDe, fechaDe, larga, msDe, nombreDia, nombreMes, partes } from '../fuentes/real/adaptar/tiempo.ts'
import type { Tramo } from './dicho.ts'
import { ErrorDatos } from '../fuentes/real/fuente.ts'
import { num } from './modelo.ts'
import { uuid } from '../fuentes/real/uuid.ts'
import { alPublicar, caduca, cambiar, enLinea, falloDe, hora, leer, mandar, quien } from '../fuentes/real/tienda.ts'
import { apuntaVisita, huecosSinRed } from './trabajos.ts'
import { DATOS, diaFlota, FLOTA, itemPor, kmEntre, SIN_ITEM, visitasDe, vivoDe, zonaDe, type Item, type Parada } from './flota.ts'

// ── Fechas ──
/** Con el año solo si hace falta: de otro y a meses vista, hacia atrás o hacia delante. */
export const fecha = (d: number) => corta(hora.dia + d, partes(hora.dia + d).anio !== partes(hora.dia).anio && (d <= -120 || d >= 180))
export const diaMes = (d: number) => partes(hora.dia + d).n, sem = (d: number) => nombreDia(hora.dia + d).slice(0, 3).toLowerCase(), semana = (d: number) => nombreDia(hora.dia + d), mesDe = (d: number) => nombreMes(partes(hora.dia + d).mes)
export const cuando = (d: number) => (d === 0 ? 'Hoy' : d === 1 ? 'Mañana' : d === -1 ? 'Ayer' : d > 1 && d < 7 ? larga(hora.dia + d) : fecha(d))
export const domingo = (d: number) => partes(hora.dia + d).semana === 0
/** Meses atrás desde este. */
const mesesAtras = (d: number) => { const a = partes(hora.dia), b = partes(hora.dia + d); return (a.anio - b.anio) * 12 + a.mes - b.mes }
export const NOMBRE_MES = (k: number) => nombreMes(partes(hora.dia).mes - k)
/** El lunes de esta semana, contado desde hoy: 0 si hoy es lunes. */
export const lunes = () => -((partes(hora.dia).semana + 6) % 7) || 0
const enSemana = (d: number, s: number) => { const l = lunes() + s * 7; return d >= l && d <= l + 5 }

// ── Técnicos ──
const FORMAS_T = ['galleta9', 'galleta6', 'pentagono', 'gema'] as const
/** `base`: la API aún no la da. `provincias`: las de los sistemas que lleva, la que más tiene primero. */
export interface Tecnico { id: string; nombre: string; ini: string; zona: string; forma: (typeof FORMAS_T)[number]; base: { lat: number; lon: number } | null; provincias: string[] }
export const iniciales = (n: string) => n.split(/\s+/).filter((p) => /^[A-ZÁÉÍÓÚÑ]/i.test(p)).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('')
/** Los que se pueden asignar: para la oficina, los que tienen acceso; para un técnico, él y quienes salen en su agenda. */
export let TECNICOS: Tecnico[] = []
/** Quienes salen en la agenda pero ya no se asignan (sin acceso, o pasaron a la oficina): solo para ponerles nombre. */
let FUERA: Tecnico[] = []
const NADIE: Tecnico = { id: '', nombre: 'Sin asignar', ini: '—', zona: '', forma: 'galleta9', base: null, provincias: [] }
export const tecnico = (id: string) => TECNICOS.find((t) => t.id === id) ?? FUERA.find((t) => t.id === id) ?? NADIE
export const itemDe = (id: string): Item => itemPor(id) ?? { ...SIN_ITEM, id }

// ── Visitas ──
export type TipoVisita = 'Preventiva' | 'Correctiva' | 'Puesta en marcha'
export type EstadoVisita = 'programada' | 'en_curso' | 'cerrada' | 'cancelada'
export interface Visita { id: string; sistema: string; tecnico: string; dia: number; hora: number; dura: number; tipo: TipoVisita; estado?: EstadoVisita; motivo: string; /** Lo que se le dijo al cliente además del día. Sin nada, que es lo normal: solo el día. */ dicho?: Tramo; /** El cliente aún no ha dicho que sí. */ porConfirmar?: boolean; cancelada?: string; /** La puso quien está dentro, desde esta pantalla. */ nueva?: boolean; lleva?: Parada['lleva'] }
export const ABRE = 8, CIERRA = 18, SEMANA_H = 44
const P: TipoVisita = 'Preventiva', C: TipoVisita = 'Correctiva', MANT = 'Mantenimiento periódico'
/** Lo que supone el servidor si nadie dijo cuánto dura. */
const DURA = 2
export const estadoVisita = (v: Visita, _ahora: number): EstadoVisita => (v.cancelada ? 'cancelada' : v.estado ?? 'programada')
export const activas = (L: Visita[]) => L.filter((v) => !v.cancelada)
export const deTecnico = (L: Visita[], t: string, d: number) => activas(L).filter((v) => v.tecnico === t && v.dia === d).sort((a, b) => a.hora - b.hora)
/** Horas puestas en una semana. `s`: 0 es esta, 1 la que viene. */
export const horasDe = (L: Visita[], t: string, s = 0) => activas(L).filter((v) => v.tecnico === t && enSemana(v.dia, s)).reduce((a, v) => a + v.dura, 0)
/** Horas de carretera de una semana, a 45 km/h. Estimadas: no hay servicio de rutas. `NaN` si no se sabe la distancia de ninguna. */
export const caminoDe = (L: Visita[], t: string, s = 0) => activas(L).filter((v) => v.tecnico === t && enSemana(v.dia, s)).map((v) => kmHasta(L, v).km).reduce((a: number, km, _i, K) => (K.every((q) => q === null) ? NaN : a + (km ?? 0) / 45), 0)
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
export interface Hueco { tecnico: string; dia: number; hora: number; km: number | null; /** La hora es la que queda: no se vuelve a buscar sitio al ponerla. */ firme?: boolean }
/**
 * Dónde cabe una visita a esta casa, uno por técnico y día: cerca, pronto y con quien va menos cargado. Los da el servidor, con la cuenta de la
 * agenda, y ahí se llega a esa hora. Sin señal, el técnico ve los suyos, calculados en el aparato con las mismas reglas. Nulo: aún no han llegado.
 * `solo`: el técnico, que el servidor ya filtra. `menos`: la visita que se mueve, que el servidor reconoce sola.
 */
export function huecosPara(L: Visita[], sistema: string, dura: number, _ahora: number, n = 3, _menos?: string, solo?: string): Hueco[] | null {
  const p = { id: sistema, consulta: { minutos: Math.round(Math.min(720, Math.max(15, dura * 60))) } }, H = leer('huecos', p, 30_000), e = falloDe('huecos', p)
  if (!enLinea() || e?.estado === 0) return solo ? huecosSinRed(sistema, dura).slice(0, n).map((q) => ({ ...q, tecnico: solo, km: null, firme: true })) : []
  if (!H) return e ? [] : null
  const coste = (q: Hueco) => (q.km ?? 0) + q.dia * 9 + horasDe(L, q.tecnico) * 0.6
  return H.map((q): Hueco => ({ tecnico: q.tecnico, dia: enDia(q.dia), hora: q.llega / 60, km: q.km, firme: true })).sort((a, b) => coste(a) - coste(b)).slice(0, n)
}

// ── Solicitudes ──
export type TipoSolicitud = 'problema' | 'revision' | 'mantenimiento' | 'expansion' | 'garantia' | 'otro'
export interface Solicitud { id: string; sistema: string; tipo: TipoSolicitud; detalle: string; /** Horas que lleva esperando. */ espera: number; estado: 'enviada' | 'en_proceso' | 'cerrada'; visita?: string; nota?: string; /** Recién atendida: hasta cuándo se puede volver a abrir, en hora universal. */ deshacerHasta?: number }
export const NOMBRE_SOLICITUD: Record<TipoSolicitud, string> = { problema: 'Problema', revision: 'Revisión', mantenimiento: 'Mantenimiento', expansion: 'Ampliación', garantia: 'Garantía', otro: 'Otro' }
export const llevaEsperando = (q: Solicitud, _ahora: number) => Math.max(0, q.espera)
export const duraDe: Record<TipoSolicitud, number> = { problema: 1.5, revision: 1, mantenimiento: 2, expansion: 1.5, garantia: 1, otro: 1 }

// ── Cotizaciones ──
export type EstadoCotizacion = 'borrador' | 'enviada' | 'aceptada' | 'rechazada' | 'vencida'
export type Moneda = 'DOP' | 'USD'
export interface Linea { concepto: string; cantidad: number; precio: number }
export type Via = 'whatsapp' | 'telefono' | 'persona'
export const VIAS: [Via, string][] = [['whatsapp', 'WhatsApp'], ['telefono', 'Teléfono'], ['persona', 'En persona']]
export interface Cotizacion { /** La lee el cliente. */ nota?: string; /** Un borrador que ya se llegó a enviar. */ salio?: boolean; /** Por qué la respuesta anotada ya no se deshace, según el servidor; nulo: se deshace. */ noSeDeshace?: NoSeDeshace | null; /** La contestó la oficina por él: quién, qué día y por dónde lo dijo. */ anotada?: { quien: string; dia: number; via: Via | null; /** El momento, en ms: solo se deshace durante 24 h. */ ms: number }; /** Quién paga, si no es el cliente. */ cubierto?: 'contrato' | 'garantia'; /** Lo anotado; `dura` pone dos horas si no hay nada. */ duracionMin?: number; id: string; numero: string; sistema: string; motivo: string; estado: EstadoCotizacion; /** Nula en un borrador. */ enviada: number | null; vence: number; lineas: Linea[]; total: number; visita?: string; dura: number; moneda?: Moneda; /** Las cuentas del servidor. */ subtotal?: number; impuesto?: number; /** Llegaron sus líneas y si ya tiene visita. */ entera?: boolean; hallazgo?: string; /** Si ya le llegó al cliente y si la abrió, en palabras. */ seguida?: string; /** De quién es. Sin sistema (`sistema` vacío), su nombre va en `quien`. */ clienteId?: string; quien?: string }
/** Con qué nombre se ve: su sistema y, si aún no tiene, el cliente. */
export const deQuien = (c: Cotizacion) => (c.sistema ? itemDe(c.sistema).nombre : c.quien ?? '')
const ITBIS = 0.18, redondo = (v: number) => Math.round(v * 100) / 100
export const subtotalDe = (L: Linea[]) => redondo(L.reduce((a, l) => a + l.cantidad * l.precio, 0)), impuestoDe = (L: Linea[]) => redondo(subtotalDe(L) * ITBIS), totalDe = (L: Linea[]) => redondo(subtotalDe(L) + impuestoDe(L))
export const NOMBRE_COTIZACION: Record<EstadoCotizacion, string> = { borrador: 'Borrador', enviada: 'Enviada', aceptada: 'Aceptada', rechazada: 'Rechazada', vencida: 'Vencida' }

// ── Contratos ──
export interface Contrato { sistema: string; nombre: string; /** Días hasta que vence; negativo si ya venció. */ vence: number; /** Al mes, con ITBIS. `NaN`: la API aún no la da. */ cuota: number; moneda?: Moneda }

// ── Facturas ──
export type Forma = 'transferencia' | 'efectivo' | 'tarjeta' | 'cheque' | 'otro'
export interface Factura { /** De un cobro reciente: hasta cuándo se puede deshacer, en hora universal. */ deshacerHasta?: number; id: string; numero: string; sistema: string; concepto: string; total: number; emitida: number; pagada: number | null; forma: Forma | null; moneda?: Moneda; /** Solo en los cobros del plan: el período que se cobra y el día en que se apuntó. */ periodo?: string; apuntada?: number; /** El comprobante fiscal que alguien anotó: la app no lo emite. */ comprobante?: string | null; /** No se cobra ni suma, y solo se ve pidiéndola. */ anulada?: { dia: number; motivo: string } }
export const FORMAS: [Forma, string][] = [['transferencia', 'Transferencia'], ['efectivo', 'Efectivo'], ['tarjeta', 'Tarjeta'], ['cheque', 'Cheque'], ['otro', 'Otro']]
export const TRAMOS = [{ id: 'nueva', nombre: '30 días o menos', hasta: 30 }, { id: 'mes', nombre: '31 a 60', hasta: 60 }, { id: 'dos', nombre: 'más de 60', hasta: 1e9 }] as const
export const tramoDe = (f: Factura) => TRAMOS.findIndex((t) => -f.emitida <= t.hasta)
/** Lo facturado y lo cobrado de cada uno de los últimos 12 meses. `cobrado` va por el mes en que entró el dinero; `pendiente`, por el mes de la factura. */
export function mesesDinero(F: Factura[]) { return Array.from({ length: 12 }, (_, i) => { const k = 11 - i, suyas = F.filter((f) => !f.anulada && mesesAtras(f.emitida) === k); return { k, mes: NOMBRE_MES(k), facturado: suyas.reduce((a, f) => a + f.total, 0), cobrado: F.filter((f) => f.pagada !== null && mesesAtras(f.pagada) === k).reduce((a, f) => a + f.total, 0), pendiente: suyas.filter((f) => f.pagada === null).reduce((a, f) => a + f.total, 0) } }) }
export const porCobrar = (F: Factura[]) => F.filter((f) => f.pagada === null && !f.anulada)
/** Lo que pide hacer algo hoy. Es lo único que cuenta el menú, y en cada pantalla va primero y aparte: el número de fuera es el de dentro. */
export const pideHoy = {
  solicitud: (q: Solicitud) => q.estado === 'enviada',
  cotizacion: (c: Cotizacion) => c.estado === 'borrador' || (c.estado === 'enviada' && c.vence <= 5),
  factura: (f: Factura) => f.pagada === null && !f.anulada && -f.emitida > 30,
  contrato: (c: Contrato) => c.vence <= 30,
}
export const sumaDe = (L: { total: number }[]) => L.reduce((a, q) => a + q.total, 0)

// ── Rendimiento de la flota ──
const FLOTA14 = { consulta: { dias: 14 } }, deFlota = (x: Item) => { const q = leer('rendimientoFlota', FLOTA14, 3_600_000); return q ? { dias: q.dias, s: q.sistemas.find((z) => z.sistemaId === x.id) } : null }
/** Los últimos 14 días y hoy, contra un día normal de esa época, como lo juzga el servidor. Nulo: ese día no se midió (`sinRinde` dice por qué); `NaN`: aún no ha llegado, o hoy no se puede decir. */
export function rindeDe(x: Item, _ahora: number): (number | null)[] {
  const q = deFlota(x), va = !q && !falloDe('rendimientoFlota', FLOTA14), M = new Map((q?.dias ?? []).map((d, i) => [d, q!.s?.rinde[i] ?? null]))
  return Array.from({ length: 15 }, (_, i) => (i === 14 ? rindeHoy(x) : va ? NaN : M.get(fechaDe(hora.dia - 14 + i)) ?? null))
}
/** Media de los últimos siete días: el número que se enseña y el que ordena. Con menos de tres días de lecturas no hay media. */
export const mediaRinde = (r: (number | null)[]) => { const n = r.slice(-7).filter((v): v is number => v !== null && !Number.isNaN(v)); return n.length > 2 ? n.reduce((a, b) => a + b, 0) / n.length : null }
/** Lo de hoy hasta ahora, solo con las medias horas que tienen lectura. A primera hora aún no dice nada. */
export function rindeHoy(x: Item): number | null {
  const q = DATOS?.sistemas.find((s) => s.id === x.id), D = q?.dia; if (!D || !hayLectura(D)) return null
  if (llenoDe(q)) return NaN
  let a = 0, b = 0, todo = 0; D.esperadoKw.forEach((e, i) => { const v = D.pvKw[i]; todo += e ?? 0; if (e !== null && v !== null && v !== undefined) { a += v; b += e } }); return todo > 0 && b > todo * 0.12 ? a / b : NaN
}
const hayLectura = (D: { pvKw: readonly (number | null)[] }) => D.pvKw.some((v) => v !== null)
/** Un aislado con la batería llena no tiene dónde meter la energía: no rinde menos. */
const llenoDe = (q: Api.SistemaFlota) => q.tipo === 'aislado' && (q.socPct.valor ?? 0) > 95
const SIN_MEDIR: Record<Api.SinMedir, string> = { sin_datos: 'faltan lecturas', bateria_llena: 'batería llena', averia: 'averiado', sin_potencia: 'sin paneles anotados' }
/** Por qué va vacía una celda. `antes`: aún no estaba conectado, no le falta nada. `medias`: llegó una parte del día, que no se compara con uno entero. */
export function huecoDe(x: Item, i: number): 'antes' | 'medias' | 'sin' {
  const q = deFlota(x), f = fechaDe(hora.dia - 14 + i), k = q?.dias.indexOf(f) ?? -1; if (!q?.s) return 'sin'
  if (i < 14 && (q.s.desde === null || f < q.s.desde)) return 'antes'
  return q.s.sinMedir[k] === 'sin_datos' && q.s.kwh[k] !== null ? 'medias' : 'sin'
}
/** Se conectó hace menos de lo que enseña la tabla: todavía no tiene media. */
export const esNuevo = (x: Item) => { const d = deFlota(x)?.s?.desde; return !!d && d > fechaDe(hora.dia - 14) }
/** Lo que se lee en una celda sin porcentaje. `i`: 14 es hoy. */
export function sinRinde(x: Item, i: number, v: number | null | undefined): string {
  if (v === null || v === undefined) { const q = i < 14 ? deFlota(x) : null, k = q?.dias.indexOf(fechaDe(hora.dia - 14 + i)) ?? -1, m = q?.s?.sinMedir[k], h = huecoDe(x, i); return h === 'antes' ? 'aún sin conectar' : h === 'medias' ? `${num(q!.s!.kwh[k]!, 0)} kWh, faltan lecturas` : m && m !== 'sin_datos' ? SIN_MEDIR[m] : 'sin lecturas' }
  const q = DATOS?.sistemas.find((s) => s.id === x.id); return i < 14 ? 'cargando' : q && llenoDe(q) ? 'batería llena' : 'aún es temprano'
}
/** Lo que faltó hoy no se sabe: lo esperado es un día normal, y un día nublado no es una falla. */
export const perdidoHoy = (_x: Item, _ahora: number) => 0

// ── Estado y lo que se puede hacer ──
/** Una que perdió el día: la soltó su técnico, no pudo seguir o no había nadie. `nota`: quién y por qué, si se sabe. */
export interface SinDia { id: string; sistema: string; motivo: string; dura: number; tipo: TipoVisita; nota: string | null }
export interface Negocio { visitas: Visita[]; solicitudes: Solicitud[]; cotizaciones: Cotizacion[]; facturas: Factura[]; contratos: Contrato[]; /** Visitas que se quedaron sin día. */ sinDia: SinDia[] }
export const inicial = (): Negocio => ({ sinDia: [], visitas: [], solicitudes: [], cotizaciones: [], facturas: [], contratos: [] })
let E = inicial(); const oyen = new Set<() => void>()
export const lee = () => E
export const oye = (f: () => void) => { oyen.add(f); return () => { oyen.delete(f) } }
/** Las puestas desde aquí, para señalarlas. */
const puestas = new Set<string>()
/** Lo dicho al cliente viene en minutos de ese día. */
const tramoEn = (t: { desde: number; hasta: number } | null | undefined): Tramo | undefined => (t ? { desde: t.desde / 60, hasta: t.hasta / 60 } : undefined)
const deApi = (f: Api.Flota): Visita[] => citasDe(visitasDe(f), zonaDe, hora.dia).map((c) => ({ id: c.v.id, sistema: c.v.sistemaId, tecnico: c.v.tecnicoId ?? '', dia: c.dia - hora.dia, hora: c.hora, dura: c.dura ?? DURA, dicho: tramoEn(c.v.dicho), porConfirmar: (c.v.estado === 'programada' && c.v.confirmada === false) || undefined, tipo: TIPO[c.v.tipo], motivo: c.v.motivo ?? (c.v.tipo === 'preventiva' ? MANT : TIPO[c.v.tipo]), estado: c.enCurso ? 'en_curso' : c.hecha ? 'cerrada' : 'programada', nueva: puestas.has(c.v.id) || undefined }))
const sinDiaDe = (f: Api.Flota): SinDia[] => f.agenda.filter((v) => v.estado === 'programada' && v.dia === null).map((v) => ({ id: v.id, sistema: v.sistemaId, motivo: v.motivo ?? TIPO[v.tipo], dura: v.duracionMin ? v.duracionMin / 60 : DURA, tipo: TIPO[v.tipo], nota: v.soltada ? `${v.soltada.quien}: ${v.soltada.motivo}` : null }))
let de: unknown[] = []
const admin = () => quien.yo?.rol === 'administrador', dias = (ts: string, id: string) => deTs(ts, zonaDe(id)).dia - hora.dia, enDia = (d: string) => diaDe(d) - hora.dia
/** Se está mirando algo de este sistema. Las listas ya traen sus líneas y sus conceptos: aquí no hay nada que pedir. */
export const abre = (_sistema: string) => {}
/** Una lista entera, página a página. Nulo hasta que llegue la primera. */
function entera<F>(pagina: (n: number) => { filas: F[]; totalFilas: number } | undefined): F[] | null {
  const a = pagina(1); if (!a) return null
  const L = [...a.filas]; for (let n = 2; n <= Math.min(20, Math.ceil(a.totalFilas / 200)); n++) L.push(...(pagina(n)?.filas ?? [])); return L
}
const CADA = 5 * 60_000
const LISTA = (pagina: number) => ({ consulta: { pagina, porPagina: 200 } })
/** Que le llegara no dice que la abriera. Las que se enviaron antes de llevar la cuenta no lo saben, y se dice. */
export const seguidaDe = (s: Api.Seguimiento | null | undefined, sistema: string): string => { const cuando = (ts: string) => cuandoFue(deTs(ts, zonaDe(sistema)), hora.dia); return !s ? 'Sin dato de entrega' : s.vista ? `Vista ${cuando(s.vista)}` : s.entregada ? `Entregada ${cuando(s.entregada)}` : 'Aún no le ha llegado' }
/** Con las de quien todavía no tiene sistema. */
const cotizacionesDe = (): Cotizacion[] => (entera((n) => leer('listaCotizacionesTodas', LISTA(n), CADA)) ?? []).map((c) => ({
  id: c.id, numero: c.numero, sistema: c.sistemaId ?? '', clienteId: c.clienteId, quien: c.cliente ?? '', motivo: c.motivo, estado: c.estado, enviada: c.enviada ? dias(c.enviada, c.sistemaId ?? '') : null, vence: enDia(c.vence), lineas: c.lineas ?? [], total: c.total,
  subtotal: c.subtotal, impuesto: c.impuesto, visita: c.visita?.id, dura: c.duracionMin ? c.duracionMin / 60 : DURA, moneda: c.moneda, entera: !!c.lineas, salio: c.salio, noSeDeshace: c.noSeDeshace, hallazgo: c.hallazgoId ?? undefined, nota: c.nota, cubierto: c.cubierto ?? undefined, duracionMin: c.duracionMin ?? undefined, anotada: c.anotada ? { quien: c.anotada.quien, dia: dias(c.anotada.cuando, c.sistemaId ?? ''), via: c.anotada.via, ms: Date.parse(c.anotada.cuando) } : undefined, seguida: c.estado === 'borrador' || !c.sistemaId ? undefined : seguidaDe(c.seguimiento, c.sistemaId),
}))
/** Las que cubre el contrato no se cobran: no son dinero. Las anuladas vienen en su propia lista. */
const NULAS = (pagina: number) => ({ consulta: { pagina, porPagina: 200, anuladas: 'true' } })
const facturasDe = (): Factura[] => [...(entera((n) => leer('listaFacturas', LISTA(n), CADA)) ?? []), ...(entera((n) => leer('listaFacturas', NULAS(n), CADA)) ?? [])].filter((f) => f.estado !== 'cubierta').map((f) => ({
  id: f.id, numero: f.numero, sistema: f.sistemaId, concepto: f.concepto ?? '', total: f.total, emitida: enDia(f.emitida), pagada: f.pagada ? enDia(f.pagada) : null, forma: f.formaPago ?? null, moneda: f.moneda, comprobante: f.comprobante, ...(f.periodo && { periodo: f.concepto?.split(', ').pop() ?? '' }), ...(f.apuntada && { apuntada: dias(f.apuntada, f.sistemaId) }), ...(f.deshacerHasta && { deshacerHasta: Date.parse(f.deshacerHasta) }), anulada: f.anulada ? { dia: dias(f.anulada.ts, f.sistemaId), motivo: f.anulada.motivo } : undefined,
})).sort((a, b) => a.emitida - b.emitida)
const MESES = { mes: 1, trimestre: 3, semestre: 6, anio: 12 } as const
/** Mientras la lista de la flota no los traiga, cada contrato sale de su sistema. La cuota se cobra cada período; aquí va lo que toca al mes. */
const contratoDe = (s: Api.SistemaFlota) => (s.contrato !== undefined ? s.contrato : leer('sistema', { id: s.id }, 3_600_000)?.contrato)
const contratosDe = (f: Api.Flota): Contrato[] => f.sistemas.flatMap((s) => { const c = contratoDe(s), q = c?.cuota; return c ? [{ sistema: s.id, nombre: c.nombre, vence: enDia(c.vence), cuota: q ? Math.round((q.total / MESES[q.cada]) * 100) / 100 : NaN, moneda: q?.moneda }] : [] })
/** Las que esperan las dice la flota, que llega al momento; las demás, la lista. */
const solicitudesDe = (f: Api.Flota): Solicitud[] => {
  const pide = (q: { id: string; tipo: TipoSolicitud; detalle: string; creada: string; estado: Solicitud['estado']; nota?: string | null; deshacerHasta?: string }, sistema: string, visita?: string | null): Solicitud => ({ id: q.id, sistema, tipo: q.tipo, detalle: q.detalle || NOMBRE_SOLICITUD[q.tipo], espera: Math.floor((hora.ms - Date.parse(q.creada)) / 6e4) / 60, estado: q.estado, visita: visita ?? undefined, nota: q.nota ?? undefined, ...(q.deshacerHasta && { deshacerHasta: Date.parse(q.deshacerHasta) }) })
  const esperan = (f.solicitudes ?? []).map(({ sistemaId, solicitud: q }) => pide(q, sistemaId, q.visitaId)), ya = new Set(esperan.map((q) => q.id))
  return [...esperan, ...(entera((n) => leer('listaSolicitudes', LISTA(n), CADA)) ?? []).filter((q) => q.estado !== 'enviada' && !ya.has(q.id)).map((q) => pide(q, q.sistemaId, q.visita?.id))]
}
/** Cambia una solicitud en las listas ya bajadas. */
const enSolicitud = (id: string, e: Partial<Api.FilaSolicitud>) => { const L = [...Array(20).keys()].map((n) => cambiar('listaSolicitudes', LISTA(n + 1), (P) => ({ ...P, filas: P.filas.map((q) => (q.id === id ? { ...q, ...e } : q)) }))); return () => L.reverse().forEach((g) => g()) }
/** ¿Llegó ya esta lista? Mientras no, una vacía no quiere decir «ninguna». */
export const llego = (que: 'cotizaciones' | 'facturas' | 'contratos' | 'solicitudes') => { const p = { consulta: { pagina: 1, porPagina: 200 } }; return que === 'cotizaciones' ? !!leer('listaCotizacionesTodas', p, CADA) : que === 'facturas' ? !!leer('listaFacturas', p, CADA) : que === 'solicitudes' ? !!DATOS : !!DATOS && DATOS.sistemas.every((s) => s.contrato !== undefined || leer('sistema', { id: s.id }, 3_600_000)) }
const mismo = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
alPublicar(() => {
  const f = DATOS, soy = admin()
  const gente = soy ? leer('tecnicos', {}, CADA) : undefined
  if (de[0] !== f || de[1] !== hora.dia || de[2] !== gente || de[3] !== quien.yo) {
    de = [f, hora.dia, gente, quien.yo]
    const T = new Map<string, string>(); if (quien.yo?.rol === 'tecnico') T.set(quien.yo.id, quien.yo.nombre); for (const t of gente ?? f?.tecnicos ?? []) T.set(t.id, t.nombre)
    const otros = new Map<string, string>(); for (const v of [...(f?.agenda ?? []), ...(f?.hechas ?? [])]) if (v.tecnicoId && v.tecnico && !T.has(v.tecnicoId)) (soy ? otros : T).set(v.tecnicoId, v.tecnico)
    const suyo = (id: string, nombre: string, i: number, dichas: string[] = []): Tecnico => {
      const n = new Map<string, number>(); for (const s of f?.sistemas ?? []) if (s.tecnico?.id === id && s.provincia) n.set(s.provincia, (n.get(s.provincia) ?? 0) + 1)
      // Mandan las que se anotaron en su cuenta: si la oficina las cambia, cambia su zona. Sin anotar, las de sus sistemas.
      const provincias = (dichas.length ? dichas : [...n.keys()]).toSorted((a, b) => (n.get(b) ?? 0) - (n.get(a) ?? 0) || a.localeCompare(b, 'es')); return { id, nombre, ini: iniciales(nombre), zona: provincias.slice(0, 2).join(' y '), forma: FORMAS_T[i % FORMAS_T.length]!, base: null, provincias }
    }
    TECNICOS = [...T].map(([id, nombre], i) => suyo(id, nombre, i, gente?.find((q) => q.id === id)?.provincias))
    FUERA = [...otros].map(([id, nombre], i) => suyo(id, nombre, i))
  }
  const N: Negocio = { visitas: f ? deApi(f) : [], ...(f && soy ? { solicitudes: solicitudesDe(f), cotizaciones: cotizacionesDe(), facturas: facturasDe(), contratos: contratosDe(f), sinDia: sinDiaDe(f) } : { sinDia: [], solicitudes: [], cotizaciones: [], facturas: [], contratos: [] }) }
  // Lo que no cambió conserva su identidad: así no se repinta todo en cada latido.
  let cambio = false; const n = { ...E }; for (const k of Object.keys(N) as (keyof Negocio)[]) if (!mismo(N[k], E[k])) { (n as Record<string, unknown>)[k] = N[k]; cambio = true }
  if (cambio) { E = n; oyen.forEach((g) => g()) }
})
/** Lo que no entró en el servidor, para decirlo. */
let queja: (t: string) => void = () => {}
export const alFallar = (f: (t: string) => void) => { queja = f }
/** Lo que hay que decir desde fuera de una pantalla. */
export const decir = (t: string) => queja(t)
const falla = (e: unknown) => queja(e instanceof Error ? e.message : 'No se pudo guardar.')
/** Lo que el servidor aún no sabe deshacer. Quien lo recibe no ofrece «Deshacer». */
export const fijo = () => {}
/** Lo que esta entrega de la API sabe hacer. */
export const PUEDE = { todasLasSolicitudes: true }
const manda = (p: Promise<unknown>, atras: () => void, listo: () => void) => void p.then(listo, (e: unknown) => { atras(); falla(e); listo() })
const conVisita = (id: string, f: (v: Api.VisitaResumen) => Api.VisitaResumen | null) => cambiar('flota', {}, (F) => ({ ...F, agenda: F.agenda.flatMap((v) => { if (v.id !== id) return [v]; const n = f(v); return n ? [n] : [] }) }))
/** Mueve una visita que no ha empezado. Nulo es «no cabe» o «ya no se puede». */
export function mover(id: string, a: { tecnico: string; dia: number; hora: number }, ahora: number): { hora: number; deshacer: () => void } | null {
  const v = E.visitas.find((q) => q.id === id); if (!v || estadoVisita(v, ahora) !== 'programada') return null
  const h = hueco(E.visitas, a.tecnico, a.dia, a.hora, v.dura, ahora, id); if (h === null) return null
  const pon = (q: { tecnico: string; dia: number; hora: number }) => {
    const otro = q.tecnico !== E.visitas.find((x) => x.id === id)?.tecnico, programada = new Date(msDe(hora.dia + q.dia, q.hora, zonaDe(v.sistema))).toISOString(), atras = conVisita(id, (x) => ({ ...x, programada, tecnicoId: q.tecnico || null, tecnico: q.tecnico ? tecnico(q.tecnico).nombre : null }))
    manda(mandar('moverVisita', { id, entrada: { programada, ...(otro ? { tecnicoId: q.tecnico || null } : {}) } }), atras, () => { caduca('flota'); caduca('huecos'); caduca('fichaSistema', v.sistema) })
  }
  pon({ ...a, hora: h }); return { hora: h, deshacer: () => pon(v) }
}
export function cancelar(id: string, motivo: string, ahora: number): (() => void) | null {
  const v = E.visitas.find((q) => q.id === id); if (!v || motivo.trim().length < 3 || estadoVisita(v, ahora) !== 'programada') return null
  manda(mandar('cancelarVisita', { id, entrada: { motivo: motivo.trim() } }), conVisita(id, () => null), () => { caduca('flota'); caduca('huecos'); caduca('fichaSistema', v.sistema) }); return fijo
}
/** El cliente dijo que sí a ese día. Si luego cambia el día o lo que se le dijo, el servidor quita la confirmación. */
export function confirmar(id: string): () => void {
  const pon = (confirmada: boolean) => manda(mandar('detallarVisita', { id, entrada: { confirmada } }), conVisita(id, (v) => ({ ...v, confirmada })), () => caduca('flota'))
  pon(true); return () => pon(false)
}
/** ¿Aún está a tiempo de deshacerse? Con la hora del servidor. */
export const enPlazo = (hasta: number | undefined) => hasta !== undefined && hasta > hora.ms
/** El plazo dice cuál se deshace: si después otro la reabrió y la cerró, el servidor no se lleva lo suyo. */
const loVisto = (hasta: number) => ({ consulta: { hasta: new Date(hasta).toISOString() } })
/** Lo atendido por error vuelve a esperar. El servidor lo deja durante un día. */
export function deshacerAtender(id: string, hasta: number): Promise<boolean> {
  const hecho = () => { caduca('flota'); caduca('solicitudes'); caduca('listaSolicitudes') }
  return mandar('deshacerAtender', { id, ...loVisto(hasta) }).then(() => { hecho(); return true }, (e: unknown) => { falla(e); hecho(); return false })
}
export function atender(id: string, nota: string): () => void {
  const fuera = cambiar('flota', {}, (F) => ({ ...F, solicitudes: F.solicitudes?.filter((q) => q.solicitud.id !== id) ?? null })), cierra = enSolicitud(id, { estado: 'cerrada', nota: nota.trim() || null })
  const va = mandar('atenderSolicitud', { id, entrada: nota.trim() ? { nota: nota.trim() } : {} })
  manda(va, () => { cierra(); fuera() }, () => { caduca('flota'); caduca('solicitudes'); caduca('listaSolicitudes') })
  void va.then((r) => { if (!r.deshacerHasta) queja(nota.trim() ? 'Ya estaba atendida: tu nota no se guardó.' : 'Ya estaba atendida.') }, () => {})
  // Deshacer espera a que haya entrado: antes no hay nada que deshacer.
  return () => void va.then((r) => { if (r.deshacerHasta) void deshacerAtender(id, Date.parse(r.deshacerHasta)) }, () => {})
}
/** Un año más desde que vence, o desde hoy si ya venció. */
export function renovar(sistema: string): () => void {
  const suyo = DATOS?.sistemas.find((q) => q.id === sistema), c = suyo ? contratoDe(suyo) : leer('sistema', { id: sistema }, 3_600_000)?.contrato; if (!c) return fijo
  const { visitas, ...resto } = c, antes = { ...resto, ...(visitas ? { visitasIncluidas: visitas.incluidas } : {}) }, d = Math.max(hora.dia, diaDe(c.vence)), p = partes(d), vence = fechaDe(Math.round(Date.UTC(p.anio + 1, p.mes, p.n) / 864e5))
  const enF = (x: typeof antes) => cambiar('flota', {}, (F) => ({ ...F, sistemas: F.sistemas.map((q) => (q.id === sistema && q.contrato ? { ...q, contrato: { ...q.contrato, desde: x.desde ?? null, vence: x.vence } } : q)) }))
  const pon = (contrato: typeof antes) => { const a = cambiar('sistema', { id: sistema }, (s) => ({ ...s, contrato: { ...contrato, visitas: c.visitas } })), b = enF(contrato); manda(mandar('editarContrato', { id: sistema, entrada: { contrato } }), () => { b(); a() }, () => { caduca('sistema', sistema); caduca('flota'); caduca('fichaSistema', sistema) }) }
  pon({ ...antes, ...(antes.desde ? { desde: fechaDe(d) } : {}), vence }); return () => pon(antes)
}
export function pagar(id: string, dia: number, forma: Forma): (() => void) | null {
  const f = E.facturas.find((q) => q.id === id); if (!f || f.pagada !== null || f.anulada || dia > 0 || dia < f.emitida) return null
  const fecha = fechaDe(hora.dia + dia), marca = [...Array(20).keys()].map((n) => cambiar('listaFacturas', { consulta: { pagina: n + 1, porPagina: 200 } }, (L) => ({ ...L, filas: L.filas.map((q) => (q.id === id ? { ...q, estado: 'pagada' as const, pagada: fecha, formaPago: forma } : q)) })))
  const va = mandar('pagarFactura', { id, entrada: { fecha, forma } })
  manda(va, () => marca.reverse().forEach((g) => g()), () => { caduca('listaFacturas'); caduca('facturas'); caduca('flota') })
  return () => void va.then((r) => { if (r.deshacerHasta) void deshacerPago(id, Date.parse(r.deshacerHasta)) }, () => {})
}
/** Un cobro apuntado por error vuelve a quedar pendiente. El servidor lo deja durante un día. */
export function deshacerPago(id: string, hasta: number): Promise<boolean> {
  const hecho = () => { caduca('listaFacturas'); caduca('facturas'); caduca('flota') }
  return mandar('deshacerPago', { id, ...loVisto(hasta) }).then(() => { hecho(); return true }, (e: unknown) => { falla(e); hecho(); return false })
}
type FilaF = Api.PaginaFacturas['filas'][number]
/** Cambia una factura en todas las listas que la tengan. Devuelve cómo dejarla igual que antes. */
const enFactura = (id: string, f: (q: FilaF) => FilaF) => { const M = [LISTA, NULAS].flatMap((L) => [...Array(20).keys()].map((n) => cambiar('listaFacturas', L(n + 1), (P) => ({ ...P, filas: P.filas.map((q) => (q.id === id ? f(q) : q)) })))); return () => M.reverse().forEach((g) => g()) }
/** Solo se anula lo pendiente. No tiene vuelta atrás en el servidor: por eso no ofrece «Deshacer». */
export function anular(id: string, motivo: string): (() => void) | null {
  const f = E.facturas.find((q) => q.id === id), m = motivo.trim(); if (!f || f.pagada !== null || f.anulada || m.length < 3) return null
  manda(mandar('anularFactura', { id, entrada: { motivo: m } }), enFactura(id, (q) => ({ ...q, anulada: { ts: new Date(hora.ms).toISOString(), motivo: m } })), () => { caduca('listaFacturas'); caduca('facturas'); caduca('flota') }); return fijo
}
export function ponerComprobante(id: string, v: string): (() => void) | null {
  const f = E.facturas.find((q) => q.id === id); if (!f) return null
  const pon = (comprobante: string | null) => manda(mandar('anotarComprobante', { id, entrada: { comprobante } }), enFactura(id, (q) => ({ ...q, comprobante })), () => { caduca('listaFacturas'); caduca('facturas') }), antes = f.comprobante ?? null
  pon(v.trim() || null); return () => pon(antes)
}
export const reinicia = () => {}

// ── Cotizar ──
/** Lo que se manda al crear una. `sistema` vacío: el cliente aún no tiene. */
export interface EntradaCotizacion {
  cliente: string; sistema: string; motivo: string; moneda: Moneda; lineas: Linea[]; /** Día en ISO. */ vence: string; duracionMin: number | null
  /** La lee el cliente. */ nota: string; /** Se guarda sin enviarla. */ borrador: boolean
  /** El mismo en cada intento (`nuevoIntento`): repetir un envío que falló no crea otra. */ intento: string
  /** La avería que se cotiza. Su motivo es el título de ella. */ hallazgo?: string
}
export const nuevoIntento = () => uuid()
/** El día de aquí a `d`, como lo pide un campo de fecha. */
export const isoDe = (d: number) => fechaDe(hora.dia + d)
const porque = (e: unknown) => (e instanceof ErrorDatos && e.estado === 0 ? 'Hace falta señal para esto.' : e instanceof Error ? e.message : 'No se pudo. Prueba otra vez.')
/** Lo que hay que volver a pedir cuando cambia una cotización. */
function cotizado(cliente: string | undefined, sistema: string) {
  caduca('listaCotizacionesTodas'); caduca('flota'); caduca('semana'); caduca('visita'); if (cliente) caduca('fichaCliente', cliente); if (sistema) { caduca('cotizaciones', sistema); caduca('fichaSistema', sistema); caduca('historial', sistema) }
}
const deAqui = (id: string) => E.cotizaciones.find((c) => c.id === id)
/** Cambia las listas ya bajadas, para que la siguiente vez que se abra diga lo de ahora. */
const enListas = (f: (filas: Api.PaginaCotizacionesTodas['filas']) => Api.PaginaCotizacionesTodas['filas']) => { for (let n = 1; n <= 20; n++) cambiar('listaCotizacionesTodas', LISTA(n), (P) => ({ ...P, filas: f(P.filas) })) }
/** Lo que devuelve el servidor de una, con o sin sistema. */
type Guardada = Omit<Api.Cotizacion, 'sistemaId'>
const ponFila = (r: Guardada) => enListas((F) => F.map((q) => (q.id === r.id ? { ...q, motivo: r.motivo, moneda: r.moneda, lineas: r.lineas, subtotal: r.subtotal, impuesto: r.impuesto, total: r.total, vence: r.vence, nota: r.nota, duracionMin: r.duracionMin } : q)))
type Escrita = Pick<EntradaCotizacion, 'motivo' | 'moneda' | 'lineas' | 'vence' | 'nota' | 'duracionMin'>
const cambios = (q: Escrita) => ({ motivo: q.motivo.trim(), moneda: q.moneda, lineas: q.lineas, vence: q.vence, nota: q.nota.trim() || null, duracionMin: q.duracionMin })
/** ¿La guardada dice lo escrito? Las líneas, campo a campo: el servidor no guarda el orden de sus claves. */
const dice = (r: Guardada, q: EntradaCotizacion) => r.moneda === q.moneda && (r.nota ?? '') === q.nota.trim() && (r.duracionMin ?? null) === q.duracionMin && (!!q.hallazgo || r.motivo === q.motivo.trim()) && r.vence === q.vence &&
  r.lineas.length === q.lineas.length && r.lineas.every((l, i) => { const z = q.lineas[i]!; return l.concepto === z.concepto && l.cantidad === z.cantidad && l.precio === z.precio })
/** La crea y, si no es un borrador, la envía. Devuelve su id, o por qué no (y el id, si algo llegó a quedar). */
export async function cotizar(q: EntradaCotizacion): Promise<{ id: string; deshacer?: () => void } | { mal: string; id?: string }> {
  const { cliente, sistema, hallazgo, moneda, lineas, vence, borrador, duracionMin } = q, nota = q.nota.trim()
  const comun = { moneda, lineas, vence, clienteId: q.intento, ...(nota ? { nota } : {}), ...(duracionMin ? { duracionMin } : {}) }
  let id: string | undefined
  try {
    const r = hallazgo ? await mandar('cotizarHallazgo', { id: hallazgo, entrada: { ...comun, borrador } })
      : await mandar('cotizarCliente', { id: cliente, entrada: { ...comun, borrador, sistemaId: sistema || null, motivo: q.motivo.trim() } })
    id = r.id
    // Al repetir un envío que se cortó, vuelve la de la primera vez: se pone al día mientras siga sin enviar.
    if (r.estado !== 'borrador') {
      cotizado(cliente, sistema)
      if (!dice(r, q) || borrador) return { mal: 'La primera vez sí llegó y ya está enviada, como estaba entonces.', id }
      return { id, deshacer: retirar(id, cliente, sistema) }
    }
    if (!dice(r, q) || r.vence !== vence) await mandar('editarCotizacion', { id, entrada: cambios(q) })
    if (!borrador) await mandar('enviarCotizacion', { id, entrada: { vence } })
    cotizado(cliente, sistema); return { id, ...(!borrador && { deshacer: retirar(id, cliente, sistema) }) }
  } catch (e) { cotizado(cliente, sistema); return { mal: id && !borrador ? `Quedó guardada sin enviar. ${porque(e)}` : porque(e), id } }
}
/** Corrige un borrador. Nulo: guardado. */
export async function corregir(c: Cotizacion, q: Escrita): Promise<string | null> {
  try { ponFila(await mandar('editarCotizacion', { id: c.id, entrada: cambios(q) })); cotizado(c.clienteId, c.sistema); return null } catch (e) { cotizado(c.clienteId, c.sistema); return porque(e) }
}
/** Las retiradas aquí, mientras la lista no lo diga. */
const salidas = new Set<string>()
export const porQueNoSeBorra = (c: Cotizacion): string | null => (c.estado === 'borrador' && (c.salio || salidas.has(c.id)) ? 'Ya se llegó a enviar: se queda guardada con su rastro.' : null)
export const sePuedeBorrar = (c: Cotizacion) => c.estado === 'borrador' && !porQueNoSeBorra(c)
/** Borra un borrador que nunca salió. Nulo: borrado. */
export async function borrar(c: Cotizacion): Promise<string | null> {
  try { await mandar('borrarCotizacion', { id: c.id }); enListas((F) => F.filter((x) => x.id !== c.id)); cotizado(c.clienteId, c.sistema); return null } catch (e) { if (e instanceof ErrorDatos && e.codigo === 'ya_salio') salidas.add(c.id); cotizado(c.clienteId, c.sistema); return porque(e) }
}
/** Retirar lo recién enviado: el servidor lo admite 24 h y mientras no la haya abierto. */
const retirar = (id: string, cliente: string | undefined, sistema: string) => () => void mandar('deshacerEnvio', { id }).then(() => { salidas.add(id); cotizado(cliente, sistema) }, (e: unknown) => { cotizado(cliente, sistema); falla(e) })
/** Envía un borrador, o reenvía una vencida con otro plazo. */
export async function enviar(c: Cotizacion, vence: string): Promise<{ deshacer: () => void } | { mal: string }> {
  try { await mandar('enviarCotizacion', { id: c.id, entrada: { vence } }); cotizado(c.clienteId, c.sistema); return { deshacer: retirar(c.id, c.clienteId, c.sistema) } } catch (e) { cotizado(c.clienteId, c.sistema); return { mal: porque(e) } }
}
/** Una respuesta toca también el cobro que nace o se anula. */
function contestada(c: Cotizacion | undefined) { cotizado(c?.clienteId, c?.sistema ?? ''); caduca('listaFacturas'); if (c?.sistema) caduca('facturas', c.sistema) }
/** Lo que contestó el cliente, anotado por la oficina y por dónde lo dijo. Se puede deshacer; si el servidor no deja, se dice por qué. */
export async function anotarRespuesta(id: string, acepta: boolean, via: Via): Promise<{ deshacer: () => void } | { mal: string }> {
  const c = deAqui(id)
  try { await mandar('anotarRespuesta', { id, entrada: { acepta, via } }); contestada(c); return { deshacer: () => void deshacerRespuesta(id).then((m) => m && queja(m)) } } catch (e) { contestada(c); return { mal: porque(e) } }
}
export type NoSeDeshace = NonNullable<Api.Cotizacion['noSeDeshace']>
const NO_SE_DESHACE: Record<NoSeDeshace, string> = { ya_hecha: 'Ya se hizo una visita por ella: la respuesta no se deshace.', con_visita: 'Hay una visita puesta por ella. Cancélala antes de deshacer.', ya_cotizado: 'Ya hay otra cotización por lo mismo: la respuesta no se deshace.', ya_cobrado: 'Su cobro ya está pagado: la respuesta no se deshace.', fuera_de_plazo: 'La respuesta solo se deshace durante las primeras 24 horas.' }
/** Lo dice el servidor al pedir la lista; las 24 h se miran también aquí, que pasan con la pantalla abierta. */
export function porQueNoSeDeshace(c: Cotizacion): string | null { if (!c.anotada) return null; const k = c.noSeDeshace ?? (hora.ms - c.anotada.ms < 864e5 ? null : 'fuera_de_plazo'); return k ? NO_SE_DESHACE[k] : null }
export const sePuedeDesdecir = (c: Cotizacion) => !!c.anotada && !porQueNoSeDeshace(c)
/** Vuelve a estar enviada, esperando respuesta. Nulo: deshecha. */
export async function deshacerRespuesta(id: string): Promise<string | null> {
  const c = deAqui(id)
  try { await mandar('deshacerRespuesta', { id }); contestada(c); return null } catch (e) { contestada(c); return porque(e) }
}
/** Ya tiene sistema: la cotización pasa a él y, si estaba aceptada, nace su cobro. No se deshace. */
export async function pasarASistema(id: string, sistema: string): Promise<string | null> {
  const c = deAqui(id)
  try { await mandar('asignarCotizacion', { id, entrada: { sistemaId: sistema } }); cotizado(c?.clienteId, sistema); caduca('listaFacturas'); caduca('facturas', sistema); return null } catch (e) { cotizado(c?.clienteId, sistema); return porque(e) }
}

// ── Averías ──
export interface Averia { id: string; sistema: string; titulo: string }
/** La cotización que ya tiene una avería: la que está en curso o, si no, su borrador. Con la rechazada o la vencida se puede hacer otra. */
export const cotizacionDe = (S: Negocio, hallazgo: string) => S.cotizaciones.find((c) => c.hallazgo === hallazgo && (c.estado === 'enviada' || c.estado === 'aceptada')) ?? S.cotizaciones.find((c) => c.hallazgo === hallazgo && c.estado === 'borrador') ?? null
export interface Cubre { cubierto: 'contrato' | 'garantia' | null; explicacion: string; /** Falta decir de qué equipo es para mirar su garantía: estos son los del sistema. */ equipos?: { id: string; nombre: string }[] }
const DE_EQUIPO = { panel: 'Paneles', inversor: 'Inversor', bateria: 'Batería', monitoreo: '', otro: 'Equipo' } as const
/** Si el contrato o la garantía cubren una avería, preguntado al momento. */
export async function cubre({ id, sistema }: Pick<Averia, 'id' | 'sistema'>): Promise<Cubre | { mal: string }> {
  try {
    const r = await mandar('coberturaHallazgo', { id })
    if (!r.faltaEquipo) return { cubierto: r.cubierto, explicacion: r.explicacion }
    const s = await mandar('sistema', { id: sistema })
    return { cubierto: r.cubierto, explicacion: r.explicacion, equipos: s.equipos.map((e) => ({ id: e.id, nombre: [`${DE_EQUIPO[e.tipo]} ${e.modelo.startsWith(e.marca) ? '' : e.marca} ${e.modelo}`.replace(/\s+/g, ' ').trim(), e.serie].filter(Boolean).join(', ') })) }
  } catch (e) { return { mal: porque(e) } }
}
/** Dice de qué equipo es la avería. Nulo: anotado. */
export async function deQueEquipo({ id, sistema }: Pick<Averia, 'id' | 'sistema'>, equipo: string): Promise<string | null> {
  try { await mandar('editarHallazgo', { id, entrada: { equipoId: equipo } }); caduca('fichaSistema', sistema); caduca('visita'); return null } catch (e) { return porque(e) }
}
/** Lo que espera fecha: solicitudes y cotizaciones aceptadas que aún no tienen visita. */
export interface PorAgendar { id: string; de: 'solicitud' | 'cotizacion'; sistema: string; motivo: string; dura: number; tipo: TipoVisita }
export const porAgendar = (S: Negocio): PorAgendar[] => [
  ...S.cotizaciones.filter((c) => c.estado === 'aceptada' && c.sistema && c.entera && !c.visita).map((c) => ({ id: c.id, de: 'cotizacion' as const, sistema: c.sistema, motivo: c.motivo, dura: c.dura, tipo: C })),
  ...S.solicitudes.filter((q) => q.estado === 'enviada' && !vigente(S, q.visita)).map((q) => ({ id: q.id, de: 'solicitud' as const, sistema: q.sistema, /* Con lo que contó: es lo que lee el técnico. */ motivo: q.detalle.slice(0, 500), dura: duraDe[q.tipo], tipo: q.tipo === 'mantenimiento' ? P : C })),
]
/** El número del menú de Agenda: lo cuenta el servidor, como la lista de la agenda. Nulo mientras no llega. */
export const cuantasPorAgendar = (_S: Negocio) => DATOS?.porAgendar
/** Lo que se va a agendar: algo de la cola o, con el id de un sistema, una visita suelta por lo que le pase a ese sistema. */
export function cosaDe(S: Negocio, id: string): (Omit<PorAgendar, 'de'> & { de: PorAgendar['de'] | 'sistema' | 'visita'; /** Por qué se quedó sin día. */ nota?: string | null }) | null {
  const q = porAgendar(S).find((x) => x.id === id) ?? S.sinDia.map((x) => ({ ...x, de: 'visita' as const })).find((x) => x.id === id); if (q) return q
  const e = PIDE.find(([k]) => id.startsWith(k)); if (e) return deTipo(id, id.slice(e[0].length), e[1])
  const x = FLOTA.find((y) => y.id === id); return x ? { id, de: 'sistema', sistema: id, motivo: x.asunto ?? MANT, dura: x.estado === 'bien' ? 2 : 1.5, tipo: x.estado === 'bien' ? P : C } : null
}
/** Cuánto ocupa una visita suelta de cada tipo, en horas. */
export const DURA_VISITA: Record<TipoVisita, number> = { 'Puesta en marcha': 3, Preventiva: 2, Correctiva: 1.5 }
const PIDE: [string, TipoVisita][] = [['marcha:', 'Puesta en marcha'], ['mantiene:', P], ['repara:', C]]
/** Con qué id se pide, en la hoja de la fecha, una visita suelta del tipo elegido: el sistema solo no lo dice. */
export const idSuelta = (que: TipoVisita, sistema: string) => PIDE.find(([, t]) => t === que)![0] + sistema
const deTipo = (id: string, sistema: string, que: TipoVisita) => ({ id, de: 'sistema' as const, sistema, tipo: que, dura: DURA_VISITA[que], motivo: que === P ? MANT : que === C ? FLOTA.find((y) => y.id === sistema)?.asunto ?? 'Reparación' : que })
/** La de un sistema, del tipo que se eligió al asignarla desde su ficha. Lo demás ya trae el suyo. */
const pedida = (S: Negocio, id: string, que?: TipoVisita) => { const q = cosaDe(S, id); return q && que && q.de === 'sistema' ? deTipo(id, q.sistema, que) : q }
/** La próxima visita sin cerrar de un sistema; una que se pasó de fecha, si no hay otra. */
export const visitaAbierta = (S: Negocio, sistema: string, ahora: number) => activas(S.visitas).filter((v) => v.sistema === sistema && estadoVisita(v, ahora) !== 'cerrada').sort((a, b) => +(a.dia < 0) - +(b.dia < 0) || a.dia - b.dia || a.hora - b.hora)[0] ?? null
const vigente = (S: Negocio, id?: string) => !!id && S.visitas.some((v) => v.id === id && !v.cancelada)
/** Le da día y técnico a la que se quedó sin ellos. No se deshace: soltarla otra vez es cosa de su técnico; se mueve o se cancela. */
function ponDia(id: string, sistema: string, a: { tecnico: string; dia: number; hora: number }) {
  const cuando = hora.dia + a.dia, programada = new Date(msDe(cuando, a.hora, zonaDe(sistema))).toISOString()
  manda(mandar('moverVisita', { id, entrada: { programada, tecnicoId: a.tecnico || null } }), conVisita(id, (v) => ({ ...v, programada, dia: fechaDe(cuando), tecnicoId: a.tecnico || null, tecnico: a.tecnico ? tecnico(a.tecnico).nombre : null, soltada: null })), () => { caduca('flota'); caduca('huecos'); caduca('fichaSistema', sistema) })
  return { hora: a.hora, visita: id, deshacer: fijo }
}
/** Pone la visita. Se ve ya en la agenda; si el servidor no la acepta, se quita y se dice por qué. */
export function agendar(id: string, a: { tecnico: string; dia: number; hora: number; firme?: boolean; que?: TipoVisita }, ahora: number) {
  const q = pedida(E, id, a.que), f = DATOS; if (!q || !f) return null
  const h = a.firme ? a.hora : hueco(E.visitas, a.tecnico, a.dia, a.hora, q.dura, ahora); if (h === null) return null
  if (q.de === 'visita') return ponDia(id, q.sistema, { ...a, hora: h })
  const x = itemDe(q.sistema), programada = new Date(msDe(hora.dia + a.dia, h, zonaDe(q.sistema))).toISOString(), tipo = q.tipo === C ? 'correctiva' as const : q.tipo === P ? 'preventiva' as const : 'puesta_en_marcha' as const, provisional = uuid(), alerta = tipo === 'correctiva' && q.de === 'sistema' ? alertaDe(f, q.sistema)?.id : undefined, solicitudId = q.de === 'solicitud' ? id : undefined, hallazgoId = q.de === 'cotizacion' ? E.cotizaciones.find((c) => c.id === id)?.hallazgo : undefined
  const v: Api.VisitaResumen = { id: provisional, sistemaId: q.sistema, sistema: x.nombre, sector: x.sector, tipo, estado: 'programada', programada, cerrada: null, tecnico: tecnico(a.tecnico).nombre, resumen: null, salud: null, portada: null, contacto: null, motivo: q.motivo, alertaId: alerta ?? null, solicitudId: solicitudId ?? null, hallazgoId: hallazgoId ?? null, avance: 0, tecnicoId: a.tecnico, duracionMin: Math.round(q.dura * 60) }
  puestas.add(provisional)
  const enF = cambiar('flota', {}, (F) => ({ ...F, agenda: [...F.agenda, v], solicitudes: F.solicitudes?.filter((s) => s.solicitud.id !== solicitudId) ?? null })), enL = solicitudId ? enSolicitud(solicitudId, { estado: 'en_proceso', visita: { id: provisional, programada, tecnico: v.tecnico } }) : fijo
  const atras = () => { enL(); enF() }, al = () => { caduca('flota'); caduca('huecos'); caduca('fichaSistema', q.sistema); caduca('cotizaciones', q.sistema); if (hallazgoId) caduca('listaCotizacionesTodas'); if (solicitudId) caduca('listaSolicitudes') }
  // El técnico la pone también sin señal: espera en la cola con lo de sus visitas.
  if (quien.yo?.rol === 'tecnico') {
    const fuera = apuntaVisita(provisional, q.sistema, { tipo, programada, motivo: q.motivo, duracionMin: v.duracionMin, alertaId: alerta, solicitudId, hallazgoId }, E.visitas.filter((z) => z.sistema === q.sistema && !z.cancelada && z.id !== provisional).map((z) => z.id))
    return { hora: h, visita: provisional, deshacer: () => { atras(); fuera() } }
  }
  // Con la cuenta de administrador se elige quién va.
  const va = mandar('crearVisita', { id: q.sistema, entrada: { clienteId: provisional, tipo, programada, motivo: q.motivo, duracionMin: v.duracionMin, alertaId: alerta, solicitudId, hallazgoId, tecnicoId: a.tecnico || undefined } }).then((r) => { puestas.add(r.id); al(); return r }, (e: unknown) => { atras(); falla(e); return null })
  return { hora: h, visita: provisional, deshacer: () => { atras(); void va.then((r) => r && mandar('cancelarVisita', { id: r.id, entrada: { motivo: 'Se deshizo al agendarla' } })).catch(falla).finally(al) } }
}
/** Cuándo le toca el mantenimiento, en días. */
export const tocaDe = (x: Item) => (DATOS ? vence(DATOS.vencimientos.mantenimientos, x.id, hora.dia) : null)
export { diaFlota }
export type { Parada }
