/**
 * Los clientes de la oficina: la lista (`/listas/clientes`) y la ficha (`/clientes/:id`). Solo las pide el administrador.
 * Los días son enteros contados desde hoy, como en `negocio.ts`: 0 es hoy, −1 ayer.
 */
import { edadDe } from '../edad'
import type { Api } from '@electsun/contratos'
import { TIPO } from '../fuentes/real/adaptar/flota.ts'
import { deTs, diaDe, fechaDe, nombreMes, partes, ZONA } from '../fuentes/real/adaptar/tiempo.ts'
import { ErrorDatos } from '../fuentes/real/fuente.ts'
import { caduca, falloDe, hora, leer, mandar, recibir } from '../fuentes/real/tienda.ts'
import { encendida } from './funciones.ts'
import { itemPor, type Item } from './flota.ts'
import { reloj } from './modelo.ts'
import { cuando, fecha, itemDe, llevaEsperando, NOMBRE_SOLICITUD, pideHoy, porAgendar, seguidaDe, tecnico, tramoDe, type Contrato, type Cotizacion, type EstadoVisita, type Factura, type Moneda, type Negocio, type SinDia, type Solicitud, type Visita } from './negocio.ts'

const CADA = 2 * 60_000
const enDia = (f: string) => diaDe(f) - hora.dia, deHora = (ts: string) => deTs(ts, ZONA).dia - hora.dia

export interface Acceso { estado: 'entra' | 'invitado' | 'sin'; /** Con el que entra. Nulo: sin correo no hay cuenta. */ correo: string | null; /** Horas desde que entró, o días desde que se le mandó el enlace. */ hace: number | null; vencido: boolean }
const accesoDe = (a: Api.AccesoCliente | undefined): Acceso => ({
  estado: a?.estado ?? 'sin', correo: a?.correo ?? null, vencido: !!a?.enlace?.vencido,
  hace: a?.estado === 'entra' ? (a.ultimaEntrada ? Math.max(0, (hora.ms - Date.parse(a.ultimaEntrada)) / 36e5) : null) : a?.estado === 'invitado' ? (a.enlace?.creado ? Math.max(0, -deHora(a.enlace.creado)) : null) : null,
})
export interface Debe { moneda: Moneda; total: number; facturas: number; desde: number }
const deDebe = (L: Api.Debe[] | null | undefined): Debe[] => (L ?? []).map((d) => ({ moneda: d.moneda, total: d.total, facturas: d.facturas, desde: enDia(d.desde) }))
export interface FilaCliente {
  id: string; nombre: string; contacto: { nombre: string; que: string | null } | null; telefono: string | null; correo: string | null
  sistemas: { id: string; nombre: string }[]; provincias: string[]; kwp: number | null; acceso: Acceso; debe: Debe[]; /** Días de la factura más vieja sin cobrar. */ vieja: number
  planes: { vigentes: number; de: number }; /** Días desde la última visita en el sistema que más lleva. */ ultima: number | null; proxima: number | null; alertas: number
  P: Pendiente[]
}

/** La lista entera, de 200 en 200. Nulo mientras no llega la primera página. */
function entera(): Api.FilaCliente[] | null {
  const p = (pagina: number) => leer('listaClientes', { consulta: { pagina, porPagina: 200 } }, CADA), a = p(1); if (!a) return null
  const L = [...a.filas]; for (let n = 2; n <= Math.min(20, Math.ceil(a.totalFilas / 200)); n++) L.push(...(p(n)?.filas ?? [])); return L
}

const grupo = <T extends { sistema: string }>(L: T[]) => { const m = new Map<string, T[]>(); for (const x of L) { const a = m.get(x.sistema); if (a) a.push(x); else m.set(x.sistema, [x]) } return m }
const delos = <T,>(m: Map<string, T[]>, ids: string[]) => ids.flatMap((i) => m.get(i) ?? [])

export function filasClientes(S: Negocio, plata: Plata): FilaCliente[] | null {
  const L = entera(); if (!L) return null
  const F = grupo(S.facturas), Q = grupo(S.cotizaciones), So = grupo(S.solicitudes), K = grupo(S.contratos), V = grupo(S.visitas), A = porAgendar(S)
  return L.map((c) => {
    const ids = c.sistemas.map((s) => s.id), debe = deDebe(c.debe), acceso = accesoDe(c.acceso)
    return {
      id: c.id, nombre: c.nombre, contacto: c.contacto ?? null, telefono: c.telefono, correo: c.correo, sistemas: c.sistemas, provincias: c.provincias, kwp: c.potenciaKwp, acceso, debe,
      vieja: Math.max(0, ...debe.map((d) => -d.desde)), planes: c.planes ?? { vigentes: 0, de: ids.length }, ultima: c.ultimaVisita ? Math.max(0, -deHora(c.ultimaVisita)) : null, proxima: c.proximaVisita ? deHora(c.proximaVisita) : null, alertas: c.alertas,
      P: pendienteDe({ ids, quien: c.contacto?.nombre ?? c.nombre, acceso, facturas: delos(F, ids), cotizaciones: [...delos(Q, ids), ...S.cotizaciones.filter((q) => !q.sistema && q.clienteId === c.id)], solicitudes: delos(So, ids), contratos: delos(K, ids), visitas: delos(V, ids), agendar: A.filter((q) => ids.includes(q.sistema)), sinDia: S.sinDia.filter((q) => ids.includes(q.sistema)) }, plata),
    }
  })
}

// ── Lo pendiente ──
export type QuePendiente = 'averia' | 'factura' | 'solicitud' | 'contrato' | 'agendar' | 'cotizacion' | 'visita' | 'garantia' | 'acceso'
/** Algo que la oficina puede hacer hoy por este cliente. `va`: la pantalla donde se hace. `haz`: el verbo de su botón. */
export interface Pendiente { id: string; que: QuePendiente; t: string; d: string; tono: 'mal' | 'ojo' | ''; haz: string; va?: { id: string; de?: string }; sistema?: string }
const ORDEN: QuePendiente[] = ['averia', 'factura', 'solicitud', 'contrato', 'agendar', 'cotizacion', 'visita', 'garantia', 'acceso']
const dias = (n: number) => `${n} día${n === 1 ? '' : 's'}`
export type Plata = (v: number, m?: Moneda) => string
interface Suyo { ids: string[]; quien: string; acceso: Acceso; facturas: Factura[]; cotizaciones: Cotizacion[]; solicitudes: Solicitud[]; contratos: Contrato[]; visitas: Visita[]; agendar: ReturnType<typeof porAgendar>; sinDia: SinDia[] }
function pendienteDe(q: Suyo, plata: Plata): Pendiente[] {
  const n = (id: string) => itemDe(id).nombre, r: Pendiente[] = []
  const abierta = (id: string) => q.visitas.some((v) => v.sistema === id && v.dia >= 0 && v.estado !== 'cerrada' && v.estado !== 'cancelada')
  for (const id of q.ids) {
    const x = itemPor(id); if (!x) continue
    if (x.estado !== 'bien') { const ver = abierta(id) || x.estado === 'sinluz' || !!x.sinLink; r.push({ id: `a${id}`, que: 'averia', t: x.asunto ?? 'Tiene un aviso', d: x.nombre, tono: x.estado === 'falla' ? 'mal' : x.sinLink ? '' : 'ojo', haz: ver ? 'Ver' : 'Agendar', va: ver ? { id: 'sistema', de: id } : { id: 'agenda', de: id }, sistema: id }) }
    if (x.garantia >= 0 && x.garantia <= 30) r.push({ id: `g${id}`, que: 'garantia', t: `Garantía, quedan ${dias(x.garantia)}`, d: x.nombre, tono: 'ojo', haz: 'Ver', va: { id: 'sistema', de: id }, sistema: id })
  }
  for (const f of q.facturas) if (pideHoy.factura(f)) r.push({ id: f.id, que: 'factura', t: `${plata(f.total, f.moneda)}, ${f.periodo === undefined ? `hace ${dias(-f.emitida)}` : edadDe(f)}`, d: [f.concepto, n(f.sistema)].filter(Boolean).join(', '), tono: tramoDe(f) === 2 ? 'mal' : 'ojo', haz: 'Cobrar', va: { id: 'cobros', de: f.id }, sistema: f.sistema })
  for (const s of q.solicitudes) if (pideHoy.solicitud(s)) { const h = llevaEsperando(s, 0); r.push({ id: s.id, que: 'solicitud', t: `${NOMBRE_SOLICITUD[s.tipo]}, espera hace ${h < 24 ? `${Math.max(1, Math.round(h))} h` : dias(Math.floor(h / 24))}`, d: n(s.sistema), tono: h >= 24 ? 'ojo' : '', haz: 'Responder', va: { id: 'solicitudes', de: s.id }, sistema: s.sistema }) }
  for (const k of q.contratos) if (pideHoy.contrato(k)) r.push({ id: `k${k.sistema}`, que: 'contrato', t: k.vence < 0 ? `Plan vencido hace ${dias(-k.vence)}` : `Plan, vence en ${dias(k.vence)}`, d: n(k.sistema), tono: k.vence < 0 ? 'mal' : 'ojo', haz: 'Renovar', va: { id: 'contratos', de: k.sistema }, sistema: k.sistema })
  for (const p of q.agendar) if (p.de === 'cotizacion') r.push({ id: `p${p.id}`, que: 'agendar', t: `${p.motivo}, aceptada`, d: n(p.sistema), tono: 'ojo', haz: 'Agendar', va: { id: 'agenda', de: p.id }, sistema: p.sistema })
  for (const v of q.sinDia) r.push({ id: `d${v.id}`, que: 'agendar', t: `${v.motivo}, falta poner el día`, d: [n(v.sistema), v.nota].filter(Boolean).join(', '), tono: 'ojo', haz: 'Agendar', va: { id: 'agenda', de: v.id }, sistema: v.sistema })
  for (const c of q.cotizaciones) if (c.estado === 'enviada' || c.estado === 'borrador') r.push({ id: c.id, que: 'cotizacion', t: `${plata(c.total, c.moneda)}, ${c.estado === 'borrador' ? 'sin enviar' : `vence en ${dias(c.vence)}`}`, d: [c.motivo, c.sistema && n(c.sistema)].filter(Boolean).join(', '), tono: pideHoy.cotizacion(c) ? 'ojo' : '', haz: 'Ver', va: { id: 'cotizaciones', de: c.id }, sistema: c.sistema || undefined })
  for (const v of q.visitas) if (v.porConfirmar && v.estado === 'programada' && v.dia >= 0) r.push({ id: v.id, que: 'visita', t: `Visita del ${fecha(v.dia)}, sin confirmar`, d: [n(v.sistema), v.tecnico && tecnico(v.tecnico).nombre.split(' ')[0]].filter(Boolean).join(', '), tono: '', haz: 'Confirmar', va: { id: 'agenda', de: v.id }, sistema: v.sistema })
  if (q.acceso.estado !== 'entra') r.push({ id: 'acceso', que: 'acceso', t: q.acceso.estado === 'sin' ? 'Sin acceso a la app' : q.acceso.hace ? `Invitado hace ${dias(q.acceso.hace)}, no ha entrado` : 'Invitado hoy, no ha entrado', d: q.quien, tono: '', haz: q.acceso.estado === 'sin' ? 'Invitar' : 'Reenviar' })
  const T = { mal: 0, ojo: 1, '': 2 }
  return r.sort((a, b) => T[a.tono] - T[b.tono] || ORDEN.indexOf(a.que) - ORDEN.indexOf(b.que))
}

// ── La ficha ──
export interface Contacto { id: string; nombre: string; que: string | null; telefono: string | null; correo: string | null; sistema: string | null; principal: boolean }
/** Lo de una moneda. Nunca se suma con la otra: con dos, hay dos de estos. Un mes `null` es de antes del primer cobro anotado. */
export interface Cuenta { moneda: Moneda; debe: number; vencido: number; meses: { k: number; mes: string; facturado: number; cobrado: number; pendiente: number }[]; anio: number; alMes: number }
export interface Marca { id: string; dia: number; que: 'visita' | 'cotizacion' | 'factura' | 'cuota'; t: string; d: string; estado: 'hecho' | 'viene' | 'debe' | 'mal' | 'no'; abre?: { id: string; de?: string } }
export interface Carril { id: string; nombre: string; x?: Item; plan: { de: number; a: number } | null; marcas: Marca[] }
export interface Paso { id: string; sistema: string; dia: number | null; titulo: string; quien: string | null; tecnico: string | null; estado: EstadoVisita | 'validar'; porConfirmar: boolean }
export interface SistemaCliente { id: string; x: Item; contrato: Contrato | null; proxima: { id: string; dia: number; tecnico: string | null } | null; ultima: number | null }
export interface Papel { id: string; numero: string; sistema: string | null; t: string; total: number; moneda: Moneda; dia: number | null; estado: string }
export interface FichaCliente {
  id: string; nombre: string; desde: number | null; contactos: Contacto[]; acceso: Acceso; sistemas: SistemaCliente[]; kwp: number | null
  P: Pendiente[]; visitas: Paso[]; cotizaciones: Cotizacion[]; facturas: Factura[]; solicitudes: Solicitud[]; contratos: (Contrato & { x: Item })[]; cuentas: Cuenta[]; linea: Carril[]
  totales: { visitas: number; cotizaciones: number; facturas: number }
}
export const DESDE = -365, HASTA = 182
/** Los primeros de mes de la línea, con su sitio en días. Enero lleva su año. */
export function mesesLinea() {
  const a = partes(hora.dia)
  return Array.from({ length: 19 }, (_, i) => { const d = Math.round(Date.UTC(a.anio, a.mes + i - 12, 1) / 864e5), p = partes(d); return { dia: d - hora.dia, t: nombreMes(p.mes), anio: p.mes === 0 ? p.anio : undefined } }).filter((q) => q.dia >= DESDE && q.dia < HASTA)
}
const MESES = { mes: 1, trimestre: 3, semestre: 6, anio: 12 } as const
const itemDeFicha = (s: Api.SistemaDeCliente): Item => itemPor(s.id) ?? { ...itemDe(s.id), nombre: s.nombre, sector: s.sector, provincia: s.provincia ?? '', tipo: s.tipo, escena: s.escena, kwp: s.potenciaKwp ?? NaN, cliente: s.cliente ?? '' }

/** Nulo mientras llega. */
export function fichaDeCliente(id: string, S: Negocio, plata: Plata): FichaCliente | null {
  const f = id ? leer('fichaCliente', { id }, 60_000) : undefined; if (!f) return null
  const x = new Map(f.sistemas.map((s) => [s.id, itemDeFicha(s)])), nombre = (s: string | null) => (s ? x.get(s)?.nombre ?? '' : '')
  const contratos = f.sistemas.flatMap((s) => { const c = s.contrato, q = c?.cuota; return c ? [{ sistema: s.id, nombre: c.nombre, vence: enDia(c.vence), cuota: q ? Math.round((q.total / MESES[q.cada]) * 100) / 100 : NaN, moneda: q?.moneda, x: x.get(s.id)! }] : [] }).sort((a, b) => a.vence - b.vence)
  const visitas: Visita[] = f.visitas.map((v) => ({ id: v.id, sistema: v.sistemaId, tecnico: v.tecnicoId ?? '', /* Empezada, vale cuando fue: se pudo ir antes de su día. */ dia: v.dia && (v.estado === 'programada' || v.estado === 'cancelada') ? enDia(v.dia) : deHora(v.programada), hora: deTs(v.programada, ZONA).h, dura: v.duracionMin ? v.duracionMin / 60 : 2, tipo: TIPO[v.tipo], motivo: v.motivo ?? TIPO[v.tipo], estado: v.estado === 'cancelada' ? 'cancelada' : v.estado === 'en_curso' ? 'en_curso' : v.estado === 'programada' ? 'programada' : 'cerrada', porConfirmar: (v.estado === 'programada' && v.confirmada === false) || undefined }))
  const pasos: Paso[] = f.visitas.map((v, i) => ({ id: v.id, sistema: v.sistemaId, dia: v.estado === 'programada' && !v.dia ? null : visitas[i]!.dia, titulo: visitas[i]!.motivo, quien: v.tecnico, tecnico: v.tecnicoId ?? null, estado: v.estado === 'pendiente_validacion' ? 'validar' : visitas[i]!.estado!, porConfirmar: !!visitas[i]!.porConfirmar }))
  const cotizaciones: Cotizacion[] = (f.cotizaciones ?? []).map((c) => ({ id: c.id, numero: c.numero, sistema: c.sistemaId ?? '', clienteId: f.id, quien: f.nombre, motivo: c.motivo, estado: c.estado, enviada: c.enviada ? deHora(c.enviada) : null, vence: enDia(c.vence), lineas: c.lineas ?? [], total: c.total, visita: c.visita?.id, dura: c.duracionMin ? c.duracionMin / 60 : 2, moneda: c.moneda, seguida: c.estado === 'borrador' || !c.sistemaId ? undefined : seguidaDe(c.seguimiento, c.sistemaId) }))
  const facturas: Factura[] = (f.facturas ?? []).filter((q) => q.estado !== 'cubierta').map((q) => ({ id: q.id, numero: q.numero, sistema: q.sistemaId, concepto: q.concepto ?? '', total: q.total, emitida: enDia(q.emitida), pagada: q.pagada ? enDia(q.pagada) : null, forma: q.formaPago ?? null, moneda: q.moneda, ...(q.periodo && { periodo: q.concepto?.split(', ').pop() ?? '' }), ...(q.apuntada && { apuntada: deHora(q.apuntada) }), anulada: q.anulada ? { dia: deHora(q.anulada.ts), motivo: q.anulada.motivo } : undefined })).filter((q) => !q.anulada).sort((a, b) => b.emitida - a.emitida)
  const solicitudes: Solicitud[] = f.solicitudes.map((q) => ({ id: q.id, sistema: q.sistemaId, tipo: q.tipo, detalle: q.detalle || NOMBRE_SOLICITUD[q.tipo], espera: Math.floor((hora.ms - Date.parse(q.creada)) / 6e4) / 60, estado: q.estado, visita: q.visita?.id }))
  const acceso = accesoDe(f.acceso), ids = f.sistemas.map((s) => s.id)
  const cuentas = (f.cobros?.monedas ?? []).map((m): Cuenta => {
    const meses = m.meses.map((q, i) => ({ k: 11 - i, mes: nombreMes(+q.mes.slice(5) - 1), facturado: q.facturado ?? 0, cobrado: q.cobrado ?? 0, pendiente: 0 }))
    return { moneda: m.moneda, debe: m.porCobrar, vencido: m.tramos.de31a60 + m.tramos.masDe60, meses, anio: meses.reduce((a, q) => a + q.cobrado, 0), alMes: contratos.filter((k) => (k.moneda ?? 'DOP') === m.moneda && k.vence >= 0 && Number.isFinite(k.cuota)).reduce((a, k) => a + k.cuota, 0) }
  })
  const P = pendienteDe({ ids, quien: f.contactos[0]!.nombre, acceso, facturas, cotizaciones, solicitudes, contratos, /* Sin día no hay nada que confirmar. */ visitas: visitas.map((v, i) => (pasos[i]!.dia === null ? { ...v, porConfirmar: false } : v)), agendar: porAgendar({ ...S, cotizaciones: cotizaciones.filter((c) => c.sistema).map((c) => ({ ...c, entera: true })), solicitudes: [] }), sinDia: S.sinDia.filter((q) => ids.includes(q.sistema)) }, plata)
  // ── La línea ──
  const cabe = (m: Marca) => m.dia >= DESDE && m.dia <= HASTA
  const mV = (p: Paso): Marca => ({ id: p.id, dia: p.dia!, que: 'visita', t: p.titulo, d: [nombre(p.sistema), p.quien?.split(' ')[0]].filter(Boolean).join(', '), estado: p.estado === 'cancelada' ? 'no' : p.estado === 'cerrada' || p.estado === 'validar' ? 'hecho' : 'viene', abre: { id: 'visita', de: p.id } })
  const mQ = (q: Cotizacion): Marca => ({ id: q.id, dia: q.enviada ?? 0, que: 'cotizacion', t: q.motivo, d: `${plata(q.total, q.moneda)}, ${{ borrador: 'sin enviar', enviada: `vence ${fecha(q.vence)}`, aceptada: 'aceptada', rechazada: 'dijo que no', vencida: 'venció' }[q.estado]}`, estado: q.estado === 'aceptada' ? 'hecho' : q.estado === 'enviada' || q.estado === 'borrador' ? 'viene' : 'no', abre: { id: 'cotizaciones', de: q.id } })
  const mF = (q: Factura): Marca => ({ id: q.id, dia: q.emitida, que: q.concepto.startsWith('Plan') ? 'cuota' : 'factura', t: q.concepto || q.numero, d: `${plata(q.total, q.moneda)}, ${q.pagada === null ? q.periodo === undefined ? `debe hace ${dias(-q.emitida)}` : `por cobrar, ${edadDe(q)}` : `pagada ${fecha(q.pagada)}`}`, estado: q.pagada !== null ? 'hecho' : tramoDe(q) === 0 ? 'debe' : 'mal', abre: { id: 'cobros', de: q.id } })
  const V = pasos.filter((p) => p.dia !== null)
  const plan = (s: string) => { const k = contratos.find((c) => c.sistema === s); if (!k) return null; const suyas = facturas.filter((q) => q.sistema === s && q.concepto.startsWith('Plan')); return { de: Math.max(DESDE, Math.min(k.vence - 365, ...suyas.map((q) => q.emitida))), a: Math.min(HASTA, k.vence) } }
  let linea: Carril[] = ids.length > 1
    ? ids.map((s) => ({ id: s, nombre: nombre(s), x: x.get(s)!, plan: plan(s), marcas: [...facturas.filter((q) => q.sistema === s).map(mF), ...cotizaciones.filter((q) => q.sistema === s).map(mQ), ...V.filter((v) => v.sistema === s).map(mV)].filter(cabe) }))
    : [{ id: 'visitas', nombre: 'Visitas', plan: null, marcas: V.map(mV).filter(cabe) }, { id: 'cotizaciones', nombre: 'Cotizaciones', plan: null, marcas: cotizaciones.map(mQ).filter(cabe) }, { id: 'facturas', nombre: 'Facturas', plan: null, marcas: facturas.map(mF).filter((m) => m.que === 'factura' && cabe(m)) }, { id: 'plan', nombre: 'Plan', plan: ids[0] ? plan(ids[0]) : null, marcas: facturas.map(mF).filter((m) => m.que === 'cuota' && cabe(m)) }]
  // Una fila de algo apagado no se enseña vacía.
  linea = linea.filter((q) => (q.id === 'cotizaciones' ? encendida('cotizaciones') : q.id === 'facturas' ? encendida('cobros') : q.id === 'plan' ? encendida('planes') : true))
  const ultima = (s: Api.SistemaDeCliente) => (s.ultimaVisita ? -deHora(s.ultimaVisita) : null)
  return {
    id: f.id, nombre: f.nombre, desde: f.desde ? enDia(f.desde) : null, contactos: f.contactos.map((c) => ({ id: c.id, nombre: c.nombre, que: c.que, telefono: c.telefono, correo: c.correo, sistema: c.sistemaId, principal: c.principal })), acceso, kwp: f.potenciaKwp,
    sistemas: f.sistemas.map((s) => ({ id: s.id, x: x.get(s.id)!, contrato: contratos.find((c) => c.sistema === s.id) ?? null, proxima: s.proximaVisita ? { id: s.proximaVisita.id, dia: deHora(s.proximaVisita.programada), tecnico: s.proximaVisita.tecnico } : null, ultima: ultima(s) })),
    P, visitas: pasos, cotizaciones, facturas, solicitudes, contratos, cuentas, linea, totales: { visitas: f.totales.visitas, cotizaciones: f.totales.cotizaciones ?? cotizaciones.length, facturas: f.totales.facturas ?? facturas.length },
  }
}
export const falloFichaCliente = (id: string) => { const e = falloDe('fichaCliente', { id }); return e?.estado === 404 ? 'Ese cliente no existe.' : null }
/** El nombre del cliente de la ficha abierta, para las hojas. */
export const nombreDe = (id: string) => leer('fichaCliente', { id }, 60_000)?.nombre ?? ''

// ── Escribir ──
export interface EntradaContacto { id?: string; nombre: string; que: string; telefono: string; correo: string; sistema: string | null }
const limpio = (c: EntradaContacto) => ({ id: c.id, nombre: c.nombre.trim(), que: c.que.trim() || null, telefono: c.telefono.trim() || null, correo: c.correo.trim().toLowerCase() || null, sistemaId: c.sistema })
const porque = (e: unknown) => (e instanceof ErrorDatos && e.estado === 0 ? 'Hace falta señal para esto.' : e instanceof Error ? e.message : 'No se pudo. Prueba otra vez.')
function puesta(f: Api.FichaCliente) { recibir('fichaCliente', { id: f.id }, f); caduca('listaClientes'); caduca('flota'); caduca('buscar') }
/** Sin `id`, lo anota. Devuelve su id, o el motivo si no se pudo. */
export async function guardaCliente(id: string | null, nombre: string, contactos: EntradaContacto[]): Promise<{ id: string } | { mal: string }> {
  try {
    const lista = contactos.map(limpio), r = id ? await mandar('editarCliente', { id, entrada: { nombre: nombre.trim(), contactos: lista } }) : await mandar('crearCliente', { entrada: { nombre: nombre.trim(), contactos: lista } })
    puesta(r); return { id: r.id }
  } catch (e) { return { mal: porque(e) } }
}
export interface Enlace { url: string; vence: string }
/** Enlace de un solo uso (72 h). El anterior deja de valer. */
export async function invitaCliente(id: string): Promise<Enlace | string> {
  try {
    const r = await mandar('invitarCliente', { id }), t = deTs(r.vence, hora.zona); caduca('fichaCliente', id); caduca('listaClientes')
    return { url: r.enlace, vence: `${cuando(t.dia - hora.dia).toLowerCase()} a las ${reloj(t.h)}` }
  } catch (e) { return porque(e) }
}
/** Solo cifras y con código de país. */
export const paraLlamar = (t: string | null) => { const c = t?.replace(/\D/g, ''); return !c ? null : c.length === 10 ? `1${c}` : c }
export const mesDe = (d: number) => { const p = partes(hora.dia + d); return `${['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][p.mes]} de ${p.anio}` }
export const fechaIso = (d: number) => fechaDe(hora.dia + d)
/** A quién se le puede cotizar, por orden de nombre. Nulo mientras no llega la lista. */
export interface ParaCotizar { id: string; nombre: string; telefono: string | null; sistemas: { id: string; nombre: string }[] }
export const paraCotizar = (): ParaCotizar[] | null => entera()?.map((c) => ({ id: c.id, nombre: c.nombre, telefono: c.telefono, sistemas: c.sistemas })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')) ?? null
/** Lo que se cambió desde fuera de la ficha (confirmar, renovar…): que se vuelva a pedir. */
export const refresca = (id: string) => setTimeout(() => { caduca('fichaCliente', id); caduca('listaClientes') }, 900)
