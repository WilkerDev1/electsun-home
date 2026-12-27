import { mirando } from '../../../ui/mirar.ts'
import type * as Real from '../../../datos/papeles.ts'
import type { Moneda } from '../../../datos/negocio.ts'
import { CASO } from './casos.ts'
import { enPalabras } from './dicho.ts'
import { historialDe, type Foto } from './ficha.ts'
import { FLOTA, sistemaDe, type Item } from './flota.ts'
import { informeDe, type DatosInforme } from './informe.ts'
import { agendar, confirmar as confirmaN, cuando, diaMes, domingo, estadoVisita, fecha, impuestoDe, mesDe, NOMBRE_MES, otroDia, lee, responder as respondeN, semana, subtotalDe, tecnico, TECNICOS, type Contrato, type Cotizacion, type EstadoCotizacion, type Forma, type Factura, type Linea, type Negocio, type Visita } from './negocio.ts'
import type { Sistema } from './sistemas.ts'
import { deMuestra } from './visitaDemo.ts'
import { contextoDe, pasosDe, plantillaDe } from './visita.ts'

/**
 * Lo que enseñan Visitas e informes, Cotizaciones, Facturas, Garantías y Documentos. Cada pantalla recibe lo suyo hecho.
 * Junto a cada dato, la ruta de la API de la que sale. Los días van contados desde hoy: 0 es hoy y −1 ayer.
 */
const sinPapeles = CASO === 'nuevo' || CASO === 'sinpapeles', bruto = CASO === 'sinpapeles'
export const itemDelCliente = (s: Sistema): Item => FLOTA.find((x) => x.nombre === s.nombre)!
export const dinero = (v: number, m: Moneda = 'DOP', dec?: number) => `${m === 'USD' ? 'US$' : 'RD$'} ${v.toLocaleString('en-US', { minimumFractionDigits: dec ?? (v % 1 ? 2 : 0), maximumFractionDigits: dec ?? 2 })}`
/** «el 23 ene», «hoy», «mañana». */
export const elDia = (d: number) => (d === 0 ? 'hoy' : d === 1 ? 'mañana' : d === -1 ? 'ayer' : `el ${fecha(d)}`)
/** «3 días», «2 meses», «8 años»: lo que falta, sin decimales que nadie usa. */
export const queda = (d: number) => { const n = Math.abs(Math.round(d)); return n < 60 ? `${n} ${n === 1 ? 'día' : 'días'}` : n < 720 ? `${Math.round(n / 30.4)} meses` : `${Math.floor(n / 365.25 + 0.1)} años` }

// ── Visitas (`GET /visitas`, `/visitas/:id`, `/visitas/:id/campo`) ──
export type EstadoC = 'confirmar' | 'puesta' | 'camino' | 'hecha'
export interface VisitaC {
  id: string; estado: EstadoC; dia: number; mes: string; n: number; /** «Jueves 28 de enero». */ largo: string; /** «hacia las 10 am». Sin nada: solo se le dijo el día. */ dicho: string | null
  que: string; motivo: string | null; tecnico: string; ini: string
  /** Solo de las hechas. */ dura: number | null; fotos: Foto[]; pendientes: number; informe: boolean
}
const LARGO = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'], CORTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
export const largoDe = (d: number) => `${d === 0 ? 'Hoy' : d === 1 ? 'Mañana' : d === -1 ? 'Ayer' : semana(d)}${Math.abs(d) < 2 ? ',' : ''} ${diaMes(d)} de ${LARGO[CORTO.indexOf(mesDe(d))]}${d < -320 ? ` de ${fecha(d).slice(-4)}` : ''}`
const QUE: Record<string, string> = { Preventiva: 'Mantenimiento', Correctiva: 'Reparación', 'Puesta en marcha': 'Puesta en marcha' }, iniDe = (n: string) => n.split(' ').map((p) => p[0]).join('').slice(0, 2)
const puesta = (v: Visita, ahora: number): VisitaC => ({ id: v.id, estado: estadoVisita(v, ahora) === 'en_curso' ? 'camino' : v.porConfirmar ? 'confirmar' : 'puesta', dia: v.dia, mes: mesDe(v.dia), n: diaMes(v.dia), largo: largoDe(v.dia), dicho: v.dicho ? enPalabras(v.dicho) : null, que: QUE[v.tipo]!, motivo: v.motivo === 'Mantenimiento periódico' ? null : v.motivo, tecnico: tecnico(v.tecnico).nombre, ini: tecnico(v.tecnico).ini, dura: null, fotos: [], pendientes: 0, informe: false })
export interface VistaVisitas { proximas: VisitaC[]; hechas: VisitaC[]; /** `Contrato.visitas`: las que trae el plan y las que ya se usaron. */ plan: { nombre: string; incluidas: number; usadas: number; vence: string; quedan: number; cuota: string } | null }
export function vistaVisitas(s: Sistema, S: Negocio, ahora: number): VistaVisitas {
  const x = itemDelCliente(s), suyas = S.visitas.filter((v) => v.sistema === x.id && !v.cancelada && v.dia >= 0 && estadoVisita(v, ahora) !== 'cerrada')
  // Con el caso sin papeles, esa casa no tiene nada puesto por la oficina: lo que acepte o pida sí sale.
  const proximas = suyas.filter((v) => !sinPapeles || /^n\d/.test(v.id)).sort((a, b) => a.dia - b.dia).map((v) => puesta(v, ahora))
  const hechas = bruto ? [] : CASO === 'nuevo' ? [{ ...deHecho({ id: 'puesta', hace: 1, titulo: 'Puesta en marcha', quien: TECNICOS[0]!.nombre, dura: 6.5, fotos: [{ t: 'Instalación', escena: [0.1, 0] }, { t: 'Tablero', pieza: 'tablero', estado: 'abierto' }, { t: 'Paneles', pieza: 'panel-grupo' }] }) }] : historialDe(x).filter((q) => q.que === 'visita' || q.que === 'puesta').map(deHecho)
  const c = sinPapeles || mirando?.sinDinero ? undefined : S.contratos.find((q) => q.sistema === x.id)
  return { proximas, hechas, plan: c ? planDe(c, hechas.filter((q) => q.dia > -365 && q.que === 'Mantenimiento').length, proximas.filter((v) => v.que === 'Mantenimiento').length) : null }
}
const deHecho = (q: { id: string; hace: number; titulo: string; quien: string; dura?: number; fotos?: Foto[]; hallazgos?: { estado: string }[] }): VisitaC => { const d = -Math.round(q.hace); return { id: q.id, estado: 'hecha', dia: d, mes: mesDe(d), n: diaMes(d), largo: largoDe(d), dicho: null, que: q.titulo, motivo: null, tecnico: q.quien, ini: iniDe(q.quien), dura: q.dura ?? null, fotos: q.fotos ?? [], pendientes: (q.hallazgos ?? []).filter((h) => h.estado !== 'resuelto').length, informe: true } }
const planDe = (c: Contrato, usadas: number, puestas = 0) => ({ nombre: c.nombre, incluidas: Math.max(2, usadas + puestas), usadas, vence: fecha(c.vence), quedan: c.vence, cuota: dinero(c.cuota) })
/** Los días que de verdad caben (`GET /visitas/:id/otros-dias`): sin domingos ni el que ya tiene, por la mañana o por la tarde. */
export interface OtroDia { dia: number; t: string; manana: boolean; tarde: boolean }
export const otrosDiasD = (v: Pick<VisitaC, 'dia'>): OtroDia[] => Array.from({ length: 24 }, (_, i) => i + 2).filter((d) => !domingo(d) && d !== v.dia && d % 3 !== 1).slice(0, 6).map((d) => ({ dia: d, t: cuando(d), manana: d % 4 !== 2, tarde: d % 5 !== 3 }))
const informes = new Map<string, DatosInforme>()
/** El informe de una visita hecha, el mismo que firmó: `GET /visitas/:id`. */
export function informeD(s: Sistema, v: VisitaC): DatosInforme {
  const k = `${s.id}${v.id}`; let r = informes.get(k)
  if (!r) {
    const x = itemDelCliente(s), tipo = v.que === 'Puesta en marcha' ? v.que : v.que === 'Mantenimiento' ? 'Preventiva' : 'Correctiva', t = deMuestra(k, { ...x, estado: 'bien', asunto: undefined }, tipo, 9, 9 + (v.dura ?? 2)), c = contextoDe(x)
    // Lo que el historial dice que quedó por hacer sale también en su informe.
    t.hallazgos = (historialDe(x).find((q) => q.id === v.id)?.hallazgos ?? []).filter((h) => h.estado !== 'resuelto').map((h, i) => ({ id: `q${i}`, campo: '+paneles:0', tipo: 'otro', severidad: h.gravedad, titulo: h.titulo, nota: '', eq: h.eq, queda: 'pendiente' }))
    const resumen = tipo === 'Puesta en marcha' ? 'El sistema quedó instalado y funcionando.' : t.hallazgos.length ? `${(t.resumen ?? '').replace(/ ?Tu sistema queda funcionando\.?/, '')} Queda por resolver: ${t.hallazgos[0]!.titulo.toLowerCase()}.` : t.resumen ?? ''
    r = informeDe({ t, P: pasosDe(plantillaDe(x, tipo, 9), c), c, item: x, equipos: sistemaDe(x).equipos, tipo, fecha: fecha(v.dia), tecnico: { nombre: v.tecnico, ini: v.ini }, resumen, piezas: [], proxima: (q) => { const m = CORTO.indexOf(v.mes) + parseInt(q); return `${CORTO[m % 12]} ${2027 + Math.floor(m / 12) - (v.dia < -11 ? 1 : 0)}` } }); informes.set(k, r)
  }
  return r
}

// ── Cotizaciones (`GET /sistemas/:id/cotizaciones`) ──
export interface CotizacionC {
  id: string; numero: string; motivo: string; estado: EstadoCotizacion; enviada: number; vence: number; lineas: Linea[]; subtotal: number; impuesto: number; total: number; moneda: Moneda
  /** Horas de trabajo. */ dura: number; /** Quién paga, si no es el cliente: entonces el total es cero. */ cubierto: 'contrato' | 'garantia' | null; nota?: string
  /** La visita que quedó al aceptarla. */ visita: VisitaC | null; /** Está en la lista de lo que espera una respuesta. */ pide: boolean
}
const ANTES: Record<string, { n: string; motivo: string; estado: EstadoCotizacion; e: number; v: number; l: [string, number, number][]; dura: number; cubierto?: 'contrato' | 'garantia' }[]> = {
  s0: [{ n: '0097', motivo: 'Cambio de Electsun Link', estado: 'aceptada', e: -161, v: -146, l: [['Electsun Link', 1, 7800], ['Mano de obra', 1, 2200]], dura: 1, cubierto: 'garantia' }, { n: '0083', motivo: 'Lavado cada tres meses', estado: 'vencida', e: -232, v: -217, l: [['Lavado de 20 paneles', 4, 2600]], dura: 2 }],
}
const deCot = (c: Cotizacion, S: Negocio, ahora: number, cubierto: CotizacionC['cubierto'] = null): CotizacionC => { const v = S.visitas.find((q) => q.id === c.visita && !q.cancelada); return { id: c.id, numero: c.numero, motivo: c.motivo, estado: c.estado, enviada: c.enviada ?? 0, vence: c.vence, lineas: c.lineas, subtotal: subtotalDe(c.lineas), impuesto: impuestoDe(c.lineas), total: cubierto ? 0 : c.total, moneda: 'DOP', dura: c.dura, cubierto, visita: v ? puesta(v, ahora) : null, pide: c.estado === 'enviada', nota: c.nota } }
export function cotizacionesD(s: Sistema, S: Negocio, ahora: number): CotizacionC[] {
  if (sinPapeles || mirando?.sinDinero) return []
  const x = itemDelCliente(s), vivas = S.cotizaciones.filter((c) => c.sistema === x.id && c.estado !== 'borrador').map((c) => deCot(c, S, ahora))
  const viejas = (ANTES[x.id] ?? []).map((q) => { const lineas = q.l.map(([concepto, cantidad, precio]) => ({ concepto, cantidad, precio })); return deCot({ id: `a${q.n}`, numero: `COT-${q.n}`, sistema: x.id, motivo: q.motivo, estado: q.estado, enviada: q.e, vence: q.v, lineas, total: subtotalDe(lineas) + impuestoDe(lineas), dura: q.dura }, S, ahora, q.cubierto) })
  return [...vivas, ...viejas].sort((a, b) => +b.pide - +a.pide || b.enviada - a.enviada)
}

// ── Facturas (`GET /sistemas/:id/facturas`) ──
export interface FacturaC { id: string; numero: string; concepto: string; total: number; moneda: Moneda; emitida: number; estado: 'pagada' | 'pendiente' | 'cubierta' | 'anulada'; pagada: number | null; forma: Forma | null; comprobante: string | null; motivo: string | null; mes: string }
/** «Plan Cuidado, enero 2027», como lo manda la API. */
const deLargo = (t: string, d: number) => t.replace(/, ([a-z]{3})$/, (z, m: string) => (CORTO.includes(m) ? `, ${LARGO[CORTO.indexOf(m)]} ${2027 - (d < -11 ? 1 : 0)}` : z))
export function facturasD(s: Sistema, S: Negocio): FacturaC[] {
  if (sinPapeles || mirando?.sinDinero) return []
  const x = itemDelCliente(s); return S.facturas.filter((f) => f.sistema === x.id).map((f: Factura): FacturaC => ({ id: f.id, numero: f.numero, concepto: deLargo(f.concepto, f.emitida), total: f.total, moneda: 'DOP', emitida: f.emitida, estado: f.anulada ? 'anulada' : f.pagada !== null ? 'pagada' : 'pendiente', pagada: f.pagada, forma: f.forma, comprobante: f.comprobante ?? null, motivo: f.anulada?.motivo ?? null, mes: mesDe(f.emitida) })).sort((a, b) => b.emitida - a.emitida)
}
/** Lo pagado cada mes de los últimos doce. Pesos y dólares nunca se suman: cada moneda, lo suyo. */
export function pagadoPorMes(L: FacturaC[], m: Moneda = 'DOP') { return Array.from({ length: 12 }, (_, i) => { const k = 11 - i, mes = NOMBRE_MES(k); return { k, mes, v: L.filter((f) => f.moneda === m && f.estado === 'pagada' && f.pagada !== null && f.pagada > -365 && mesDe(f.pagada) === mes).reduce((a, f) => a + f.total, 0) } }) }

// ── Garantías (`EquipoInstalado.garantias`) ──
export interface GarantiaC { id: string; concepto: string; /** Días que le quedan; negativo si ya venció. */ quedan: number; /** Días que dura entera, desde que se instaló. */ entera: number; vence: string; condiciones: string | null; estado: 'vigente' | 'por_vencer' | 'vencida' }
export interface EquipoG { id: string; eq: Sistema['equipos'][number]['id']; nombre: string; modelo: string; cantidad: number; instalado: string; garantias: GarantiaC[] }
const MAS: Record<string, [string, number, number, string | null][]> = { paneles: [['Producto', 0, 12, null], ['Que rindan 87 %', 0, 30, null]], inversor: [['Fabricante', 0, 10, 'Conectado a internet']], bateria: [['Fabricante', 0, 10, 'Hasta 6,000 ciclos']], medidor: [['Fabricante', 0, 2, null]], link: [['Electsun', 0, 3, null]] }
export function garantiasD(s: Sistema): EquipoG[] {
  const L = s.equipos.map((e): EquipoG => { const llano = e.id === 'medidor' || e.id === 'link'; const lleva = Math.round((e.de - e.garantia) * 365.25), en = CASO === 'nuevo' ? 1 : lleva; return { id: e.id, eq: e.id, nombre: llano ? e.modelo : e.nombre, modelo: llano ? e.nombre : e.modelo, cantidad: e.cantidad, instalado: fecha(-en), garantias: (MAS[e.id] ?? [['Fabricante', 0, e.de, null]]).map(([concepto, , de, condiciones], i) => { const entera = Math.round((MAS[e.id] ? de : e.de) * 365.25), quedan = entera - en; return { id: `${e.id}${i}`, concepto, quedan, entera, vence: fechaLejos(quedan), condiciones, estado: quedan < 0 ? 'vencida' : quedan <= 90 ? 'por_vencer' : 'vigente' } }) } })
  const en = CASO === 'nuevo' ? 1 : Math.round((25 - (s.equipos[0]?.garantia ?? 24)) * 365), obra = Math.round(2 * 365.25)
  return [...L, { id: 'obra', eq: 'paneles', nombre: 'La instalación', modelo: 'Mano de obra', cantidad: 1, instalado: fecha(-en), garantias: [{ id: 'obra0', concepto: 'Electsun', quedan: obra - en, entera: obra, vence: fechaLejos(obra - en), condiciones: null, estado: obra - en < 0 ? 'vencida' : obra - en <= 90 ? 'por_vencer' : 'vigente' }] }]
}
const fechaLejos = (d: number) => { const f = new Date(Date.UTC(2027, 0, 12 + d)); return `${CORTO[f.getUTCMonth()]} ${f.getUTCFullYear()}` }

// ── Documentos (`GET /sistemas/:id/documentos`; se abre con `?ver=1`) ──
export type TipoDoc = 'plano' | 'manual' | 'garantia' | 'contrato' | 'permiso' | 'factura' | 'otro'
export interface DocumentoC { id: string; nombre: string; tipo: TipoDoc; formato: 'pdf' | 'imagen'; bytes: number; subido: string; hace: number; por: string | null; /** Lo que se ve si es una imagen. En la app, el archivo mismo. */ vista?: Foto }
export const NOMBRE_DOC: Record<TipoDoc, string> = { plano: 'Plano', manual: 'Manual', garantia: 'Garantía', contrato: 'Contrato', permiso: 'Permiso', factura: 'Factura', otro: 'Otro' }
export function documentosD(s: Sistema): DocumentoC[] {
  if (sinPapeles) return []
  const edad = Math.round((25 - (s.equipos[0]?.garantia ?? 24)) * 365), inv = s.equipos.find((e) => e.id === 'inversor'), D: [string, TipoDoc, 'pdf' | 'imagen', number, number, string | null, Foto?][] = [
    ['Contrato Plan Cuidado', 'contrato', 'pdf', 214_000, Math.min(edad, 336), 'Marisol Then'], ['Plano eléctrico', 'plano', 'pdf', 684_000, edad, 'Rafael Peña'], ...(s.tipo === 'aislado' ? [] : [['Permiso de medición neta', 'permiso', 'pdf', 392_000, Math.max(0, edad - 41), 'Marisol Then'] as [string, TipoDoc, 'pdf', number, number, string]]),
    ['Garantías de los equipos', 'garantia', 'pdf', 1_240_000, edad, 'Marisol Then'], [`Manual del ${inv?.modelo ?? 'inversor'}`, 'manual', 'pdf', 6_800_000, edad, 'Rafael Peña'], ['El tablero, con sus nombres', 'otro', 'imagen', 2_300_000, edad, 'Rafael Peña', { t: 'Tablero', pieza: 'tablero', estado: 'abierto' }], ['El cuarto de los equipos', 'otro', 'imagen', 3_100_000, edad, null, { t: 'Instalación', escena: [0.1, 0] }]]
  return D.map(([nombre, tipo, formato, bytes, hace, por, vista], i) => ({ id: `d${i}`, nombre, tipo, formato, bytes, subido: fecha(-hace), hace, por, vista })).filter((q) => !mirando?.sinDinero || (q.tipo !== 'contrato' && q.tipo !== 'factura')).sort((a, b) => a.hace - b.hace)
}
export const pesa = (b: number) => (b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.round(b / 1e3)} kB`)

// ── Pagar y preguntar ──
/** `GET /soporte`. En el prototipo no hay número: se abre WhatsApp con el texto escrito. La cuenta del banco no se inventa: la manda la oficina. */
export const porWhatsApp = (t: string) => `https://wa.me/?text=${encodeURIComponent(t)}`
export const mensajePago = (L: FacturaC[], casa: string, comprobante: boolean) => { const n = L.map((f) => f.numero).join(', '), m = new Set(L.map((f) => f.moneda)).size === 1 ? `, ${dinero(L.reduce((a, f) => a + f.total, 0), L[0]!.moneda)}` : ''; return comprobante ? `Hola. Ya transferí ${L.length === 1 ? 'la factura' : 'las facturas'} ${n} de ${casa}. Les mando el comprobante.` : `Hola. Quiero pagar ${L.length === 1 ? 'la factura' : 'las facturas'} ${n} de ${casa}${m}, por transferencia. ¿Me mandan los datos de la cuenta?` }
export const mensajeCotizacion = (c: CotizacionC, casa: string) => `Hola. Tengo una pregunta sobre la cotización ${c.numero}, ${c.motivo.toLowerCase()}, de ${casa}: `

// ── La forma que piden las vistas, la misma que da la real. No llega por parche: es nuestra. ──
const hay = <T>(L: T) => ({ L, falta: null })
const deVisita = (v: VisitaC): Real.VisitaC => ({ ...v, estado: v.estado === 'camino' ? 'trabaja' : v.estado, llega: null, ...(v.estado !== 'hecha' && { visto: { dia: '2027-01-12', dicho: null } }) })
export const anioEn = (d: number) => new Date(Date.UTC(2027, 0, 12 + Math.round(d))).getUTCFullYear()
export function visitasDe(s: Sistema, ahora: number): Real.Trae<Real.VistaVisitas> { const v = vistaVisitas(s, lee(), ahora); return hay({ proximas: v.proximas.map(deVisita), hechas: v.hechas.map(deVisita), toca: null, plan: v.plan && { ...v.plan, vencido: v.plan.quedan < 0, cuota: `${v.plan.cuota} al mes` } }) }
export const confirmar = async (_s: Sistema, v: Real.VisitaC): Promise<string | null> => { confirmaN(v.id); return null }
const RATO = { dia: '2027-01-12', dicho: null }
export const otrosDias = (v: Real.VisitaC): Real.Trae<Real.OtroDia[]> => hay(otrosDiasD(v).map((d) => ({ dia: d.dia, t: d.t, manana: d.manana ? RATO : null, tarde: d.tarde ? RATO : null })))
export const pasar = async (_s: Sistema, v: Real.VisitaC, d: Real.OtroDia, tarde: boolean): Promise<string | null> => { otroDia(v.id, d.dia, tarde); return null }
export const informeCliente = (s: Sistema, v: Real.VisitaC) => hay(informeD(s, { ...v, estado: 'hecha', tecnico: v.tecnico ?? '', dura: null, fotos: [], pendientes: 0 }))
export const cotizacionesDe = (s: Sistema, ahora: number): Real.Trae<Real.CotizacionC[]> => hay(cotizacionesD(s, lee(), ahora).map((c) => ({ ...c, visita: c.visita && deVisita(c.visita) })))
export async function responder(_s: Sistema, q: Real.CotizacionC, si: boolean): Promise<string | null> { respondeN(q.id, si); if (si) for (const d of [6, 7, 8, 9]) if (agendar(q.id, { tecnico: 't1', dia: d, hora: 14 }, 11.6)) break; return null }
export const abierta = (_q: Real.CotizacionC) => {}
export const facturasDe = (s: Sistema): Real.Trae<Real.FacturaC[]> => hay(facturasD(s, lee()))
export const garantiasDe = (s: Sistema): Real.Trae<Real.EquipoG[]> => hay(garantiasD(s).map((e) => (e.id === 'obra' ? { ...e, eq: null } : e)))
export const documentosDe = (s: Sistema): Real.Trae<Real.DocumentoC[]> => hay(documentosD(s))
export const contacto = () => ({ whatsapp: '18095550100', telefono: '18095550100' })
