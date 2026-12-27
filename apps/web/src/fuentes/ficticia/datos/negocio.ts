/**
 * El negocio del administrador: técnicos, visitas, solicitudes, cotizaciones, facturas y contratos. Todo ficticio.
 * Los días son enteros contados desde hoy (martes 12 de enero de 2027): 0 es hoy, −1 ayer. Las horas, decimales.
 * Las formas siguen a la API (`/flota`, `/listas/…`, `moverVisita`, `cancelarVisita`, `atenderSolicitud`, `pagarFactura`, `editarContrato`).
 */
import { mirando, negar } from '../../../ui/mirar.ts'
import { azar, dia } from './modelo.ts'
import { diaFlota, enlace, FLOTA, JORNADA, kmEntre, MANANA, rindeHasta, sistemaDe, vivoDe, type Item, type Parada } from './flota.ts'
import { CASO } from './casos.ts'
import { HOY, nubesDia } from './sistemas.ts'
import { alrededor, enPunto, MANANA as PORLAMANANA, TARDE, type Tramo } from './dicho.ts'

// ── Fechas ──
const FECHA = (d: number) => new Date(Date.UTC(2027, 0, 12 + d)), MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'], SEM = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'], SEMANA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
export const fecha = (d: number) => { const f = FECHA(d), a = f.getUTCFullYear(); return `${f.getUTCDate()} ${MES[f.getUTCMonth()]}${a === 2027 || d > -120 ? '' : ` ${a}`}` }
export const diaMes = (d: number) => FECHA(d).getUTCDate(), sem = (d: number) => SEM[FECHA(d).getUTCDay()]!, semana = (d: number) => SEMANA[FECHA(d).getUTCDay()]!, mesDe = (d: number) => MES[FECHA(d).getUTCMonth()]!
export const cuando = (d: number) => (d === 0 ? 'Hoy' : d === 1 ? 'Mañana' : d === -1 ? 'Ayer' : `${semana(d)} ${diaMes(d)}`)
export const domingo = (d: number) => FECHA(d).getUTCDay() === 0
/** Meses atrás desde este; 0 es enero de 2027. */
const mesesAtras = (d: number) => { const f = FECHA(d); return (2027 - f.getUTCFullYear()) * 12 - f.getUTCMonth() }
export const NOMBRE_MES = (k: number) => MES[(120 - k) % 12]!

// ── Técnicos ──
export interface Tecnico { id: string; nombre: string; ini: string; zona: string; forma: 'galleta9' | 'galleta6' | 'pentagono' | 'gema'; base: { lat: number; lon: number }; provincias: string[] }
const TODOS: Tecnico[] = [
  { id: 't1', nombre: 'Rafael Peña', ini: 'RP', zona: 'Santo Domingo', forma: 'galleta9', base: { lat: 18.486, lon: -69.931 }, provincias: ['Distrito Nacional', 'Santo Domingo', 'San Cristóbal', 'Monte Plata'] },
  { id: 't2', nombre: 'Daniela Cruz', ini: 'DC', zona: 'Cibao', forma: 'galleta6', base: { lat: 19.45, lon: -70.69 }, provincias: ['Santiago', 'La Vega', 'Espaillat', 'Puerto Plata', 'Valverde', 'Monte Cristi', 'Duarte', 'Monseñor Nouel', 'Sánchez Ramírez'] },
  { id: 't3', nombre: 'Yeison Marte', ini: 'YM', zona: 'Este', forma: 'pentagono', base: { lat: 18.615, lon: -68.71 }, provincias: ['La Altagracia', 'La Romana', 'San Pedro de Macorís', 'Hato Mayor', 'Samaná', 'María Trinidad Sánchez'] },
  { id: 't4', nombre: 'Ramona Díaz', ini: 'RD', zona: 'Sur', forma: 'gema', base: { lat: 18.45, lon: -70.73 }, provincias: ['Peravia', 'Azua', 'Barahona', 'San Juan'] },
]
/** En la oficina pequeña de la demo, dos se reparten el país. */
export const TECNICOS: Tecnico[] = CASO === 'poco' ? TODOS.slice(0, 2).map((t, i) => ({ ...t, provincias: [...t.provincias, ...TODOS[3 - i]!.provincias] })) : TODOS
export const tecnico = (id: string) => TECNICOS.find((t) => t.id === id)!
export const itemDe = (id: string) => FLOTA.find((x) => x.id === id)!

// ── Visitas ──
export type TipoVisita = 'Preventiva' | 'Correctiva' | 'Puesta en marcha'
export type EstadoVisita = 'programada' | 'en_curso' | 'cerrada' | 'cancelada'
export interface Visita { id: string; sistema: string; tecnico: string; dia: number; hora: number; dura: number; tipo: TipoVisita; motivo: string; /** Lo que se le dijo al cliente además del día. Sin nada, que es lo normal: solo el día. */ dicho?: Tramo; /** El cliente aún no ha dicho que sí. */ porConfirmar?: boolean; cancelada?: string; lleva?: Parada['lleva'] }
export const ABRE = 8, CIERRA = 18, SEMANA_H = 44
const P: TipoVisita = 'Preventiva', C: TipoVisita = 'Correctiva', M: TipoVisita = 'Puesta en marcha', MANT = 'Mantenimiento periódico'
const V: [tec: string, dia: number, hora: number, dura: number, sistema: number, tipo: TipoVisita, motivo: string, porConfirmar?: 1][] = [
  ['t1', -1, 9, 2, 35, P, MANT], ['t1', -1, 14, 2, 20, P, MANT], ['t1', 2, 9, 2, 19, P, MANT], ['t1', 2, 13, 2, 6, P, MANT, 1], ['t1', 16, 9, 1.5, 0, P, MANT],
  ['t2', -1, 8.5, 3.5, 12, P, MANT], ['t2', -1, 13, 2, 13, P, MANT], ['t2', -1, 16, 1.5, 27, P, MANT], ['t2', 0, 10.5, 2, 10, C, 'Batería a 44 °C'], ['t2', 0, 14.5, 2, 9, P, MANT], ['t2', 1, 8.5, 2, 33, P, MANT], ['t2', 1, 11.5, 2, 32, P, MANT, 1], ['t2', 1, 15, 3, 11, C, 'Limpieza y ajuste de estructura'], ['t2', 2, 9, 2.5, 7, P, MANT], ['t2', 2, 14, 2, 2, P, MANT, 1], ['t2', 3, 8.5, 2, 26, P, MANT], ['t2', 3, 12, 3, 25, P, MANT], ['t2', 4, 9, 2, 13, C, 'Revisar el conector del Link'],
  ['t3', -1, 9, 2.5, 14, P, MANT], ['t3', -1, 14, 2, 15, P, MANT], ['t3', 0, 8, 3, 29, M, 'Encender y dejar en línea'], ['t3', 0, 14.5, 2, 34, P, MANT], ['t3', 2, 10, 2, 17, P, MANT, 1], ['t3', 2, 14, 2, 18, P, MANT], ['t3', 3, 9, 4, 8, P, MANT],
  ['t4', -1, 9.5, 2, 21, P, MANT], ['t4', 0, 10.75, 1.75, 22, P, MANT], ['t4', 1, 10, 3, 23, P, MANT], ['t4', 3, 10, 2, 24, P, MANT, 1],
  ['t3', 6, 10, 2, 16, P, MANT], ['t2', 7, 9, 2, 12, C, 'Cambiar un ventilador del inversor'], ['t1', 8, 10, 1.5, 35, C, 'Revisar el breaker de la batería'], ['t4', 9, 11, 1.5, 22, C, 'Ajustar la estructura'],
]
const deParada = (p: Parada, d: number, i: number): Visita => ({ id: `j${d}${i}`, sistema: p.item.id, tecnico: 't1', dia: d, hora: p.hora, dura: p.dura, tipo: p.tipo, motivo: p.item.asunto ?? MANT, lleva: p.lleva })
/** A casi todos se les dice solo el día. Estos pidieron algo más. */
const DICHO: Record<string, Tramo> = { j01: enPunto(13), j02: alrededor(16), j11: PORLAMANANA, v3: TARDE, v8: alrededor(10.5), v14: alrededor(14), v28: PORLAMANANA }
const VISITAS: Visita[] = [...JORNADA.map((p, i) => deParada(p, 0, i)), ...MANANA.map((p, i) => deParada(p, 1, i)), ...V.map(([tecnico, dia, hora, dura, s, tipo, motivo, c], i) => ({ id: `v${i}`, sistema: `s${s}`, tecnico, dia, hora, dura, tipo, motivo, porConfirmar: !!c || undefined }))].filter((v) => (CASO === 'sinvisitas' ? v.tecnico !== 't1' || v.dia < 0 : CASO === 'lejos' ? v.tecnico !== 't1' || v.dia < 0 || v.dia > 2 : CASO === 'poco' ? v.tecnico === 't1' || v.tecnico === 't2' : true)).map((v) => (CASO === 'corta' && v.id === 'j00' ? { ...v, sistema: 's0', hora: 9.5, dura: 1 / 6 } : CASO === 'corta' && v.id === 'j01' ? { ...v, sistema: 's6', hora: 9.75, dura: 1 / 6 } : v)).map((v) => (DICHO[v.id] ? { ...v, dicho: DICHO[v.id] } : v))
export const estadoVisita = (v: Visita, ahora: number): EstadoVisita => (v.cancelada ? 'cancelada' : v.dia < 0 || (v.dia === 0 && v.hora + v.dura <= ahora) ? 'cerrada' : v.dia === 0 && v.hora <= ahora ? 'en_curso' : 'programada')
export const activas = (L: Visita[]) => L.filter((v) => !v.cancelada)
export const deTecnico = (L: Visita[], t: string, d: number) => activas(L).filter((v) => v.tecnico === t && v.dia === d).sort((a, b) => a.hora - b.hora)
/** Horas puestas en una semana. `s`: 0 es esta, 1 la que viene. */
export const horasDe = (L: Visita[], t: string, s = 0) => activas(L).filter((v) => v.tecnico === t && v.dia >= -1 + s * 7 && v.dia <= 4 + s * 7).reduce((a, v) => a + v.dura, 0)
/** Horas de carretera de una semana, a 45 km/h. Estimadas: no hay servicio de rutas. */
export const caminoDe = (L: Visita[], t: string, s = 0) => activas(L).filter((v) => v.tecnico === t && v.dia >= -1 + s * 7 && v.dia <= 4 + s * 7).reduce((a, v) => a + kmHasta(L, v).km / 45, 0)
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
/** Cuántos kilómetros hay hasta esa visita desde la anterior de su día, o desde la base. En línea recta por 1,3. */
export function kmHasta(L: Visita[], v: Pick<Visita, 'tecnico' | 'dia' | 'hora' | 'sistema'> & { id?: string }) { const A = deTecnico(L, v.tecnico, v.dia).filter((q) => q.id !== v.id && q.hora < v.hora).at(-1); return { km: kmEntre(A ? itemDe(A.sistema) : tecnico(v.tecnico).base, itemDe(v.sistema)), de: A ?? null } }
/** A 45 km/h de media no le da tiempo a llegar desde la anterior. */
export const aprieta = (L: Visita[], v: Visita) => { const { km, de } = kmHasta(L, v); return !!de && km / 45 > v.hora - de.hora - de.dura }
export interface Hueco { tecnico: string; dia: number; hora: number; km: number; /** La del servidor. Aquí no hay. */ firme?: boolean }
/** Los mejores huecos para un sistema: cerca, pronto y con quien va menos cargado. Uno por técnico y día. */
export function huecosPara(L: Visita[], sistema: string, dura: number, ahora: number, n = 3, menos?: string, /** Solo los de esta persona. */ solo?: string): Hueco[] {
  const r: (Hueco & { c: number })[] = []
  for (const t of TECNICOS) if (!solo || t.id === solo) for (let d = 0; d <= 9; d++) for (const h0 of [8.5, 11, 14, 16]) { const h = hueco(L, t.id, d, h0, dura, ahora, menos); if (h === null) continue; const q = { sistema, tecnico: t.id, dia: d, hora: h, dura, id: menos ?? 'x', tipo: C, motivo: '' }, { km } = kmHasta(L, q); if (aprieta(L.filter((v) => v.id !== menos), q)) continue; r.push({ tecnico: t.id, dia: d, hora: h, km, c: km + d * 9 + horasDe(L, t.id) * 0.6 + (h % 1 ? 0.5 : 0) }) }
  r.sort((a, b) => a.c - b.c); const S: Hueco[] = []; for (const q of r) if (!S.some((s) => s.dia === q.dia && s.tecnico === q.tecnico)) S.push({ tecnico: q.tecnico, dia: q.dia, hora: q.hora, km: q.km })
  return S.slice(0, n)
}

// ── Solicitudes ──
export type TipoSolicitud = 'problema' | 'revision' | 'mantenimiento' | 'expansion' | 'garantia' | 'otro'
export interface Solicitud { id: string; sistema: string; tipo: TipoSolicitud; detalle: string; /** Horas que lleva esperando a las 11:36 de hoy. */ espera: number; estado: 'enviada' | 'en_proceso' | 'cerrada'; visita?: string; nota?: string; deshacerHasta?: number }
export const NOMBRE_SOLICITUD: Record<TipoSolicitud, string> = { problema: 'Problema', revision: 'Revisión', mantenimiento: 'Mantenimiento', expansion: 'Ampliación', garantia: 'Garantía', otro: 'Otro' }
const SOLICITUDES: Solicitud[] = [
  { id: 'q1', sistema: 's6', tipo: 'problema', detalle: 'Anoche se fue la luz y la nevera se apagó un momento. Las luces no.', espera: 3.4, estado: 'enviada' },
  { id: 'q2', sistema: 's8', tipo: 'expansion', detalle: 'Vamos a abrir ocho habitaciones y la piscina. ¿Cuántos paneles más caben en el techo?', espera: 5.2, estado: 'enviada' },
  { id: 'q3', sistema: 's7', tipo: 'mantenimiento', detalle: 'Los paneles están llenos de salitre. ¿Pueden pasar antes de fin de mes?', espera: 27, estado: 'enviada' },
  { id: 'q4', sistema: 's16', tipo: 'garantia', detalle: 'El medidor no coincide con la factura de la distribuidora desde diciembre.', espera: 49, estado: 'enviada' },
  { id: 'q5', sistema: 's27', tipo: 'revision', detalle: '¿Es normal que el inversor suene más al mediodía?', espera: 74, estado: 'cerrada', nota: 'Se explicó por teléfono: es el ventilador.' },
]
const ESPERA_H = 11.6
export const llevaEsperando = (q: Solicitud, ahora: number) => Math.max(0.1, q.espera + ahora - ESPERA_H)
export const duraDe: Record<TipoSolicitud, number> = { problema: 1.5, revision: 1, mantenimiento: 2, expansion: 1.5, garantia: 1, otro: 1 }

// ── Cotizaciones ──
export type EstadoCotizacion = 'borrador' | 'enviada' | 'aceptada' | 'rechazada' | 'vencida'
export interface Linea { concepto: string; cantidad: number; precio: number }
export type Via = 'whatsapp' | 'telefono' | 'persona'
export const VIAS: [Via, string][] = [['whatsapp', 'WhatsApp'], ['telefono', 'Teléfono'], ['persona', 'En persona']]
export interface Cotizacion { nota?: string; anotada?: { quien: string; dia: number; via: Via | null; ms: number }; cubierto?: 'contrato' | 'garantia'; duracionMin?: number; hallazgo?: string; moneda?: 'DOP' | 'USD'; id: string; numero: string; sistema: string; motivo: string; estado: EstadoCotizacion; /** Nula en un borrador. */ enviada: number | null; vence: number; lineas: Linea[]; total: number; visita?: string; dura: number; clienteId?: string; quien?: string }
export const deQuien = (c: Cotizacion) => (c.sistema ? itemDe(c.sistema).nombre : c.quien ?? '')
const ITBIS = 0.18, redondo = (v: number) => Math.round(v * 100) / 100
export const subtotalDe = (L: Linea[]) => redondo(L.reduce((a, l) => a + l.cantidad * l.precio, 0)), impuestoDe = (L: Linea[]) => redondo(subtotalDe(L) * ITBIS), totalDe = (L: Linea[]) => redondo(subtotalDe(L) + impuestoDe(L))
const Q: [n: number, s: number, motivo: string, e: EstadoCotizacion, enviada: number | null, vence: number, dura: number, lineas: [string, number, number][]][] = [
  [118, 12, 'Ventilador del inversor 3', 'aceptada', -12, 3, 2, [['Ventilador de repuesto', 1, 8200], ['Mano de obra', 2, 2500]]],
  [119, 17, 'Seis paneles más', 'vencida', -34, -4, 6, [['Panel 590 W', 6, 9800], ['Estructura', 1, 9500], ['Mano de obra', 1, 18000]]],
  [120, 19, 'Segunda batería', 'rechazada', -21, 9, 3, [['Batería 14.3 kWh', 1, 198000], ['Instalación', 1, 14000]]],
  [121, 11, 'Limpieza y ajuste de estructura', 'aceptada', -9, 21, 2, [['Lavado de 60 paneles', 1, 6300], ['Ajuste de estructura', 1, 3500]]],
  [122, 26, 'Segunda batería', 'enviada', -13, 2, 3, [['Batería 14.3 kWh', 1, 198000], ['Instalación', 1, 14000]]],
  [123, 31, 'Lavado cada tres meses', 'enviada', -10, 5, 2, [['Lavado de 50 paneles', 4, 5500]]],
  [124, 0, 'Protector de sobretensión', 'enviada', -4, 11, 1.5, [['Protector clase II', 1, 6400], ['Mano de obra', 1, 2600]]],
  [125, 10, 'Extractor para la batería', 'enviada', -3, 12, 2, [['Extractor con termostato', 1, 9800], ['Mano de obra', 1, 4700]]],
  [126, 16, 'Medidor nuevo', 'enviada', -1, 14, 1.5, [['Medidor bidireccional', 1, 12800], ['Mano de obra', 1, 4500]]],
  [127, 8, '24 paneles para la piscina', 'enviada', -1, 29, 16, [['Panel 590 W', 24, 9800], ['Estructura', 1, 38000], ['Mano de obra', 1, 62000]]],
  [128, 28, 'Protector trifásico', 'aceptada', -5, 25, 2, [['Protector trifásico clase II', 1, 28500], ['Mano de obra', 1, 6500]]],
  [129, 4, 'Conectores y fusibles del string 3', 'enviada', 0, 15, 2, [['Par de conectores MC4', 6, 450], ['Fusible gPV 15 A', 2, 650], ['Mano de obra', 1, 6000]]],
  [130, 5, 'Medir el consumo por piso', 'borrador', null, 30, 4, [['Medidor con pinza', 9, 7400], ['Mano de obra', 1, 21000]]],
]
const COTIZACIONES: Cotizacion[] = Q.map(([n, s, motivo, estado, enviada, vence, dura, l]) => { const lineas = l.map(([concepto, cantidad, precio]) => ({ concepto, cantidad, precio })); return { id: `c${n}`, numero: `COT-0${n}`, sistema: `s${s}`, motivo, estado, enviada, vence, lineas, total: totalDe(lineas), dura, visita: n === 118 ? 'v30' : n === 121 ? 'v12' : undefined } })
export const NOMBRE_COTIZACION: Record<EstadoCotizacion, string> = { borrador: 'Borrador', enviada: 'Enviada', aceptada: 'Aceptada', rechazada: 'Rechazada', vencida: 'Vencida' }

// ── Contratos ──
export interface Contrato { sistema: string; nombre: string; /** Días hasta que vence; negativo si ya venció. */ vence: number; /** RD$ al mes, con ITBIS. */ cuota: number }
const CUOTA = (k: number) => (k > 60 ? 17700 : k > 25 ? 9440 : k > 13 ? 4720 : 2400)
const SIN_PLAN = [3, 9, 13, 20, 21, 24, 26, 29, 30, 32, 33, 34], VENCEN: Record<number, number> = { 0: 29, 31: -6, 11: 12, 1: 21, 14: 46, 5: 68 }
const CONTRATOS: Contrato[] = FLOTA.flatMap((x, i) => (SIN_PLAN.includes(i) ? [] : [{ sistema: x.id, nombre: 'Plan Cuidado', vence: VENCEN[i] ?? Math.round(80 + azar(i * 37 + 3) * 270), cuota: CUOTA(x.kwp) }]))

// ── Facturas ──
export type Forma = 'transferencia' | 'efectivo' | 'tarjeta' | 'cheque' | 'otro'
export interface Factura { deshacerHasta?: number; id: string; numero: string; sistema: string; concepto: string; total: number; emitida: number; pagada: number | null; forma: Forma | null; /** El comprobante fiscal que alguien anotó: la app no lo emite. */ comprobante?: string | null; /** No se cobra ni suma, y solo se ve pidiéndola. */ anulada?: { dia: number; motivo: string } }
export const FORMAS: [Forma, string][] = [['transferencia', 'Transferencia'], ['efectivo', 'Efectivo'], ['tarjeta', 'Tarjeta'], ['cheque', 'Cheque'], ['otro', 'Otro']]
/** Sin cobrar: [sistema, meses atrás]. */
const DEBEN: [number, number][] = [[31, 0], [31, 1], [31, 2], [22, 0], [22, 1], [5, 0], [17, 0], [18, 0], [28, 0], [12, 0], [25, 0], [16, 0], ...(CASO === 'debe' ? [[0, 0], [0, 1]] as [number, number][] : [])]
const FACTURAS: Factura[] = (() => {
  const r: Omit<Factura, 'id' | 'numero'>[] = []
  for (let k = 11; k >= 0; k--) { const e = Math.round((Date.UTC(2027, -k, 2) - Date.UTC(2027, 0, 12)) / 864e5); for (const c of CONTRATOS) { const i = +c.sistema.slice(1), a = azar(i * 13 + k * 7); if (k > 1 + Math.round(azar(i * 41) * 16)) continue; const debe = DEBEN.some(([s, m]) => s === i && m === k), dias = Math.round(Math.pow(a, 1.6) * 24); r.push({ sistema: c.sistema, concepto: `Plan Cuidado, ${NOMBRE_MES(k)}`, total: c.cuota, emitida: e, pagada: debe ? null : Math.min(0, i === 0 ? e : e + dias), forma: debe ? null : a < 0.62 ? 'transferencia' : a < 0.84 ? 'tarjeta' : 'efectivo' }) } }
  for (const [s, concepto, total, emitida, pagada] of [[7, 'Batería nueva', 233640, -204, -190], [4, 'Ampliación de 20 paneles', 318600, -148, -120], [23, 'Inversor de repuesto', 141600, -262, -251], [12, 'Lavado de toda la nave', 38940, -96, -80], [15, 'Protector de sobretensión', 10620, -61, -57], [2, 'Puesta en marcha', 59000, -301, -289], [28, 'Cambio de breakers', 24780, -74, null], [12, 'Revisión termográfica', 45430, -38, null], [29, 'Instalación, último pago', 186000, -1, null], [10, 'Estructura reforzada', 29500, -7, -2]] as const) r.push({ sistema: `s${s}`, concepto, total, emitida, pagada, forma: pagada === null ? null : total > 100000 ? 'cheque' : 'transferencia' })
  return r.sort((a, b) => a.emitida - b.emitida || +a.sistema.slice(1) - +b.sistema.slice(1)).map((f, i) => ({ ...f, id: `f${i}`, numero: `FAC-${String(301 + i).padStart(4, '0')}` }))
})()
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
const rindes = new Map<string, (number | null)[]>()
/** Rendimiento de los últimos 14 días y hoy, contra lo que el cielo de cada día permitía. Nulo: no hay lecturas. Sin calle, con la batería llena no se cuenta: ahí sobra sol, no falta. */
export function rindeDe(x: Item, ahora: number): (number | null)[] {
  let r = rindes.get(x.id)
  if (!r) {
    const s = sistemaDe(x); r = Array.from({ length: 14 }, (_, i) => { const k = 14 - i; if (x.desde || (x.nombre === 'Colmado Mao' && (k === 9 || k === 8))) return null; const d = dia({ ...x.planta, nubes: nubesDia(s, k) }, HOY - k, { socInicial: 0.4, sinSeries: k < 4 && x.estado === 'aviso' ? s.flojo : 0 }); return (rindeHasta(x, d) ?? 1) * (x.nombre === 'Finca Montecristi' ? 1 - (15 - k) * 0.009 : 1) })
    rindes.set(x.id, r)
  }
  return [...r, vivoDe(x, ahora).rinde]
}
/** Media de los últimos siete días: el número que se enseña y el que ordena. Con menos de tres días de lecturas no hay media. */
export const mediaRinde = (r: (number | null)[]) => { const n = r.slice(-7).filter((v): v is number => v !== null); return n.length > 2 ? n.reduce((a, b) => a + b, 0) / n.length : null }
/** Sin polvo ni sombra, ¿cuánto habría dado hoy de más? kWh perdidos contra lo esperado, solo donde rinde menos de 95 %. */
export const perdidoHoy = (x: Item, ahora: number) => { const v = vivoDe(x, ahora); return v.rinde !== null && v.hoy !== null && v.rinde < 0.95 ? v.hoy / v.rinde - v.hoy : 0 }

// ── Estado y lo que se puede hacer ──
export interface SinDia { id: string; sistema: string; motivo: string; dura: number; tipo: TipoVisita; nota: string | null }
export interface Negocio { visitas: Visita[]; solicitudes: Solicitud[]; cotizaciones: Cotizacion[]; facturas: Factura[]; contratos: Contrato[]; sinDia: SinDia[] }
export const inicial = (): Negocio => ({ visitas: VISITAS, solicitudes: SOLICITUDES, cotizaciones: COTIZACIONES, facturas: FACTURAS, contratos: CONTRATOS, sinDia: [] })
let E = inicial(); const oyen = new Set<() => void>()
export const lee = () => E
export const oye = (f: () => void) => { oyen.add(f); return () => { oyen.delete(f) } }
const LLEVA: Parada['lleva'] = [{ id: 'multimetro', nombre: 'Multímetro', n: 1 }, { id: 'candado', nombre: 'Candado', n: 1 }, { id: 'guantes', nombre: 'Guantes', n: 1 }]
/** La jornada que ve el técnico sale de aquí: si la oficina le mueve una visita, su inicio cambia. */
function reparte() { for (const [L, d] of [[JORNADA, 0], [MANANA, 1]] as const) { const N = deTecnico(E.visitas, 't1', d); if (N.length) L.splice(0, L.length, ...N.map((v) => ({ item: itemDe(v.sistema), hora: v.hora, dura: v.dura, tipo: v.tipo, km: kmHasta(E.visitas, v).km, lleva: v.lleva ?? LLEVA }))) } }
const primeraDe = (x: Item) => activas(E.visitas).filter((q) => q.sistema === x.id && q.dia >= 0).sort((a, b) => a.dia - b.dia)[0]
enlace.proxima = (x) => primeraDe(x)?.dia ?? null
enlace.hecha = (x, ahora) => { const L = activas(E.visitas).filter((q) => q.sistema === x.id && q.dia >= 0); return L.length > 0 && L.every((v) => estadoVisita(v, ahora) === 'cerrada') }
enlace.tipo = (x) => primeraDe(x)?.tipo ?? null
/** Aplica un cambio y devuelve cómo deshacerlo. */
const cambia = (n: Partial<Negocio>) => { if (mirando) { negar(); return () => {} } const antes = E; E = { ...E, ...n }; reparte(); oyen.forEach((f) => f()); return () => { E = antes; reparte(); oyen.forEach((f) => f()) } }
export const reinicia = () => cambia(inicial())
const en = <T extends { id: string }>(L: T[], id: string, c: Partial<T>) => L.map((q) => (q.id === id ? { ...q, ...c } : q))
let n = 0
/** Cambia fecha, hora o técnico de una visita sin empezar. Devuelve dónde quedó, o nulo si no cabe. */
export function mover(id: string, a: { tecnico: string; dia: number; hora: number }, ahora: number) {
  const v = E.visitas.find((q) => q.id === id); if (!v || estadoVisita(v, ahora) !== 'programada') return null
  const h = hueco(E.visitas, a.tecnico, a.dia, a.hora, v.dura, ahora, id); if (h === null || (h === v.hora && a.dia === v.dia && a.tecnico === v.tecnico)) return null
  return { hora: h, deshacer: cambia({ visitas: en(E.visitas, id, { tecnico: a.tecnico, dia: a.dia, hora: h, dicho: a.dia === v.dia ? v.dicho : undefined, porConfirmar: a.dia !== v.dia ? true : v.porConfirmar }) }) }
}
export function cancelar(id: string, motivo: string, ahora: number) { const v = E.visitas.find((q) => q.id === id); return !v || motivo.trim().length < 3 || estadoVisita(v, ahora) !== 'programada' ? null : cambia({ visitas: en(E.visitas, id, { cancelada: motivo.trim() }) }) }
/** El cliente la pasa a otro de los días que caben: queda confirmada y con el rato que eligió (`POST /visitas/:id/otro-dia`). */
export const otroDia = (id: string, dia: number, tarde: boolean) => cambia({ visitas: en(E.visitas, id, { dia, hora: tarde ? 14 : 9, dicho: tarde ? TARDE : PORLAMANANA, porConfirmar: undefined }) })
/** Lo que contesta el cliente a una cotización (`POST /cotizaciones/:id/respuesta`). */
export const responder = (id: string, acepta: boolean) => { const c = E.cotizaciones.find((q) => q.id === id); return !c || c.estado !== 'enviada' ? null : cambia({ cotizaciones: en(E.cotizaciones, id, { estado: acepta ? 'aceptada' : 'rechazada' }) }) }
export const confirmar = (id: string) => cambia({ visitas: en(E.visitas, id, { porConfirmar: undefined }) })
/** Lo que espera fecha: solicitudes y cotizaciones aceptadas que aún no tienen visita. */
export interface PorAgendar { id: string; de: 'solicitud' | 'cotizacion'; sistema: string; motivo: string; dura: number; tipo: TipoVisita }
export const porAgendar = (S: Negocio): PorAgendar[] => [
  ...S.cotizaciones.filter((c) => c.estado === 'aceptada' && !vigente(S, c.visita)).map((c) => ({ id: c.id, de: 'cotizacion' as const, sistema: c.sistema, motivo: c.motivo, dura: c.dura, tipo: C })),
  ...S.solicitudes.filter((q) => q.estado === 'enviada' && !vigente(S, q.visita)).map((q) => ({ id: q.id, de: 'solicitud' as const, sistema: q.sistema, motivo: NOMBRE_SOLICITUD[q.tipo], dura: duraDe[q.tipo], tipo: q.tipo === 'mantenimiento' ? P : C })),
]
export const cuantasPorAgendar = (S: Negocio) => porAgendar(S).length
/** Lo que se va a agendar: algo de la cola o, con el id de un sistema, una visita suelta por lo que le pase a ese sistema. */
export function cosaDe(S: Negocio, id: string): (Omit<PorAgendar, 'de'> & { de: PorAgendar['de'] | 'sistema' }) | null {
  const q = porAgendar(S).find((x) => x.id === id); if (q) return q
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
/** La próxima visita sin cerrar de un sistema. */
export const visitaAbierta = (S: Negocio, sistema: string, ahora: number) => activas(S.visitas).filter((v) => v.sistema === sistema && v.dia >= 0 && estadoVisita(v, ahora) !== 'cerrada').sort((a, b) => a.dia - b.dia || a.hora - b.hora)[0] ?? null
const vigente = (S: Negocio, id?: string) => !!id && S.visitas.some((v) => v.id === id && !v.cancelada)
export function agendar(id: string, a: { tecnico: string; dia: number; hora: number; que?: TipoVisita }, ahora: number) {
  const q = pedida(E, id, a.que); if (!q) return null
  const h = hueco(E.visitas, a.tecnico, a.dia, a.hora, q.dura, ahora); if (h === null) return null
  const v: Visita = { id: `n${++n}`, sistema: q.sistema, tecnico: a.tecnico, dia: a.dia, hora: h, dura: q.dura, tipo: q.tipo, motivo: q.motivo, porConfirmar: true }
  return { hora: h, visita: v.id, deshacer: cambia({ visitas: [...E.visitas, v], ...(q.de === 'solicitud' ? { solicitudes: en(E.solicitudes, id, { visita: v.id, estado: 'en_proceso' }) } : q.de === 'cotizacion' ? { cotizaciones: en(E.cotizaciones, id, { visita: v.id }) } : {}) }) }
}
export const atender = (id: string, nota: string) => cambia({ solicitudes: en(E.solicitudes, id, { estado: 'cerrada', nota: nota.trim() || undefined }) })
/** Solo se anula lo pendiente: un cobro hecho no se borra con un motivo. */
export const enPlazo = (hasta: number | undefined) => hasta !== undefined && hasta > Date.now()
export const deshacerAtender = async (id: string, _hasta: number) => { cambia({ solicitudes: en(E.solicitudes, id, { estado: 'enviada', nota: undefined, deshacerHasta: undefined }) }); return true }
export const deshacerPago = async (id: string, _hasta: number) => { cambia({ facturas: en(E.facturas, id, { pagada: null, forma: null, deshacerHasta: undefined }) }); return true }
export const anular = (id: string, motivo: string) => { const f = E.facturas.find((q) => q.id === id); return !f || f.pagada !== null || f.anulada || motivo.trim().length < 3 ? null : cambia({ facturas: en(E.facturas, id, { anulada: { dia: 0, motivo: motivo.trim() } }) }) }
export const ponerComprobante = (id: string, v: string) => (E.facturas.some((q) => q.id === id) ? cambia({ facturas: en(E.facturas, id, { comprobante: v.trim() || null }) }) : null)
export const pagar = (id: string, dia: number, forma: Forma) => { const f = E.facturas.find((q) => q.id === id); return !f || f.pagada !== null || f.anulada || dia > 0 || dia < f.emitida ? null : cambia({ facturas: en(E.facturas, id, { pagada: dia, forma }) }) }
/** Renovar suma un año desde que vence, o desde hoy si ya venció. */
export const renovar = (sistema: string) => cambia({ contratos: E.contratos.map((c) => (c.sistema === sistema ? { ...c, vence: Math.max(0, c.vence) + 365 } : c)) })
// ── Cotizar ──
export interface EntradaCotizacion { cliente: string; sistema: string; motivo: string; moneda: 'DOP' | 'USD'; lineas: Linea[]; vence: string; duracionMin: number | null; nota: string; borrador: boolean; intento: string; hallazgo?: string }
export const isoDe = (d: number) => FECHA(d).toISOString().slice(0, 10)
const diasDe = (iso: string) => Math.round((Date.parse(iso) - FECHA(0).getTime()) / 864e5)
let intentos = 0
export const nuevoIntento = () => `i${++intentos}`
const escrita = (q: Pick<EntradaCotizacion, 'motivo' | 'moneda' | 'lineas' | 'vence' | 'nota' | 'duracionMin'>) => ({ motivo: q.motivo.trim(), moneda: q.moneda, lineas: q.lineas, total: totalDe(q.lineas), vence: diasDe(q.vence), nota: q.nota.trim() || undefined, duracionMin: q.duracionMin ?? undefined, dura: q.duracionMin ? q.duracionMin / 60 : 2 })
export async function cotizar(q: EntradaCotizacion): Promise<{ id: string; deshacer?: () => void } | { mal: string; id?: string }> {
  const n = 200 + E.cotizaciones.length, id = `c${n}`
  return { id, deshacer: cambia({ cotizaciones: [{ id, numero: `COT-0${n}`, sistema: q.sistema, clienteId: q.cliente, hallazgo: q.hallazgo, ...escrita(q), estado: q.borrador ? 'borrador' : 'enviada', enviada: q.borrador ? null : 0 }, ...E.cotizaciones] }) }
}
export async function corregir(c: Cotizacion, q: Parameters<typeof escrita>[0]): Promise<string | null> { cambia({ cotizaciones: en(E.cotizaciones, c.id, escrita(q)) }); return null }
export const porQueNoSeBorra = (_c: Cotizacion): string | null => null
export const sePuedeBorrar = (c: Cotizacion) => c.estado === 'borrador'
export async function borrar(c: Cotizacion): Promise<string | null> { cambia({ cotizaciones: E.cotizaciones.filter((x) => x.id !== c.id) }); return null }
export async function enviar(c: Cotizacion, vence: string): Promise<{ deshacer: () => void } | { mal: string }> {
  return c.estado !== 'borrador' && c.estado !== 'vencida' ? { mal: 'Solo se envía un borrador o una vencida.' } : { deshacer: cambia({ cotizaciones: en(E.cotizaciones, c.id, { estado: 'enviada', enviada: 0, vence: diasDe(vence) }) }) }
}
export async function anotarRespuesta(id: string, acepta: boolean, via: Via): Promise<{ deshacer: () => void } | { mal: string }> { return { deshacer: cambia({ cotizaciones: en(E.cotizaciones, id, { estado: acepta ? 'aceptada' : 'rechazada', anotada: { quien: 'La oficina', dia: 0, via, ms: 0 } }) }) } }
export const porQueNoSeDeshace = (_c: Cotizacion): string | null => null
export const sePuedeDesdecir = (c: Cotizacion) => !!c.anotada
export async function deshacerRespuesta(id: string): Promise<string | null> { cambia({ cotizaciones: en(E.cotizaciones, id, { estado: 'enviada', anotada: undefined }) }); return null }
export interface Averia { id: string; sistema: string; titulo: string }
export const cotizacionDe = (S: Negocio, hallazgo: string) => S.cotizaciones.find((c) => c.hallazgo === hallazgo && (c.estado === 'enviada' || c.estado === 'aceptada')) ?? S.cotizaciones.find((c) => c.hallazgo === hallazgo && c.estado === 'borrador') ?? null
export interface Cubre { cubierto: 'contrato' | 'garantia' | null; explicacion: string; equipos?: { id: string; nombre: string }[] }
export async function cubre(_q: Pick<Averia, 'id' | 'sistema'>): Promise<Cubre | { mal: string }> { return { cubierto: null, explicacion: 'No hay contrato de mantenimiento.' } }
export async function deQueEquipo(_q: Pick<Averia, 'id' | 'sistema'>, _equipo: string): Promise<string | null> { return null }
export async function pasarASistema(id: string, sistema: string): Promise<string | null> { cambia({ cotizaciones: en(E.cotizaciones, id, { sistema }) }); return null }
export { diaFlota }
/** Las letras de un nombre, para su avatar. */
export const iniciales = (n: string) => n.split(/\s+/).filter((p) => /^[A-ZÁÉÍÓÚÑ]/i.test(p)).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('')
