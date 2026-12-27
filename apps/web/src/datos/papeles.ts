/**
 * Lo que enseñan Visitas e informes, Cotizaciones, Facturas, Garantías y Documentos del cliente. Cada pantalla recibe lo suyo hecho y,
 * si no está, por qué. Los días van contados desde hoy: 0 es hoy y −1 ayer.
 */
import type { Api, NombreApi } from '@electsun/contratos'
import { SIN_CAMPO } from '../fuentes/real/campo.ts'
import { idDe } from '../fuentes/real/adaptar/sistema.ts'
import { corta, deTs, diaDe, larga, nombreMes, partes, reloj } from '../fuentes/real/adaptar/tiempo.ts'
import type { Peticion } from '../fuentes/real/fuente.ts'
import { caduca, falloDe, hora, leer, mandar, quien, recibir } from '../fuentes/real/tienda.ts'
import { dDe } from '../lapiz.ts'
import { enPalabras } from './dicho.ts'
import type { Foto } from './ficha.ts'
import { mirando, paraVer } from '../ui/mirar.ts'
import { itemPor, SIN_ITEM, type Item } from './flota.ts'
import { informeDe, type DatosInforme } from './informe.ts'
import type { EstadoCotizacion, Forma, Linea, Moneda } from './negocio.ts'
import { sinEllo, type Falta } from './secciones.ts'
import { fichaDe, type Sistema } from './sistemas.ts'
import { COMUNES } from './visitaActiva.ts'
import { contextoDe, nuevo, pasosDe, plantillaDe, type HallazgoV, type Trabajo } from './visita.ts'

/** Lo que hay, o por qué no está. */
export interface Trae<T> { L: T | null; falta: Falta }
const RATO = 5 * 60_000, DIA = 24 * 3_600_000
const trae = <N extends NombreApi>(n: N, p: Peticion<N>, cada = RATO) => { const v = leer(n, p, cada); return { v, falta: v === undefined ? sinEllo(falloDe(n, p)) : null } }
const motivo = (e: unknown) => (e instanceof Error ? e.message : 'No se pudo. Prueba otra vez.')
export const itemDelCliente = (s: Sistema): Item => itemPor(s.id) ?? { ...SIN_ITEM, id: s.id, nombre: s.nombre, sector: s.sector, escena: s.escena, tipo: s.tipo }

// ── Cómo se dice ──
export const dinero = (v: number, m: Moneda = 'DOP', dec?: number) => `${m === 'USD' ? 'US$' : 'RD$'} ${v.toLocaleString('en-US', { minimumFractionDigits: dec ?? (Math.round(v * 100) % 100 ? 2 : 0), maximumFractionDigits: dec ?? 2 })}`
const fecha = (d: number) => corta(hora.dia + d, partes(hora.dia + d).anio !== partes(hora.dia).anio)
/** «el 23 ene», «hoy», «mañana». */
export const elDia = (d: number) => (d === 0 ? 'hoy' : d === 1 ? 'mañana' : d === -1 ? 'ayer' : `el ${fecha(d)}`)
/** «3 días», «2 meses», «8 años»: lo que falta, sin decimales que nadie usa. */
export const queda = (d: number) => { const n = Math.abs(Math.round(d)); return n < 60 ? `${n} ${n === 1 ? 'día' : 'días'}` : n < 720 ? `${Math.round(n / 30.4)} meses` : `${Math.floor(n / 365.25 + 0.1)} años` }
export const largoDe = (d: number) => { const t = larga(hora.dia + d, true), p = partes(hora.dia + d); return Math.abs(d) < 2 ? `${['Ayer', 'Hoy', 'Mañana'][d + 1]}, ${t.replace(/^\S+ /, '')}` : `${t}${p.anio === partes(hora.dia).anio || (d > 0 && d < 300) ? '' : ` de ${p.anio}`}` }
export const pesa = (b: number) => (b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} kB`)
/** El año que será dentro de esos días. */
export const anioEn = (d: number) => partes(Math.round(hora.dia + d)).anio
const iniciales = (n: string) => n.split(/\s+/).map((p) => p[0] ?? '').join('').slice(0, 2).toUpperCase(), desde = (f: string) => diaDe(f) - hora.dia, delTs = (t: string) => deTs(t, hora.zona).dia - hora.dia

// ── Visitas ──
/** `confirmar`: puesta, y espera que diga si le viene bien. `sindia`: la oficina aún le busca hueco. `informe`: hecha, y su informe se está revisando. */
export type EstadoC = 'confirmar' | 'puesta' | 'sindia' | 'viene' | 'trabaja' | 'informe' | 'hecha'
export interface VisitaC {
  id: string; estado: EstadoC; dia: number; mes: string; n: number; /** «Jueves 28 de enero». */ largo: string; /** «por la mañana». Sin nada: solo se le dijo el día. */ dicho: string | null; /** A qué hora llega, cuando ya va de camino. */ llega: string | null
  que: string; motivo: string | null; /** Nulo: todavía no se sabe quién va. */ tecnico: string | null; ini: string
  /** Solo de las hechas. */ informe: boolean
  /** Lo que se le dijo, tal cual: con eso se contesta. */ visto?: Api.DiaDicho
}
export interface VistaVisitas { proximas: VisitaC[]; hechas: VisitaC[]; /** Sin ninguna puesta, cuándo toca el mantenimiento. */ toca: string | null; /** El plan contratado. `incluidas`: nulo si no se anotó. */ plan: { nombre: string; incluidas: number | null; usadas: number; vence: string; vencido: boolean; cuota: string | null } | null }
const QUE: Record<Api.VisitaResumen['tipo'], string> = { preventiva: 'Mantenimiento', correctiva: 'Reparación', puesta_en_marcha: 'Puesta en marcha' }, CADA: Record<Api.Cuota['cada'], string> = { mes: 'al mes', trimestre: 'cada tres meses', semestre: 'cada seis meses', anio: 'al año' }
const enHoras = (t: Api.TramoDelDia | null | undefined) => (t ? enPalabras({ desde: t.desde / 60, hasta: t.hasta / 60 }) : null)
const dia = (d: number) => { const p = partes(hora.dia + d); return { dia: d, mes: nombreMes(p.mes), n: p.n, largo: largoDe(d) } }
function visitaC(v: Api.VisitaResumen, P: Api.ProximaDelCliente['visita']): VisitaC {
  const q = P?.id === v.id ? P : null, hecha = v.estado === 'cerrada', /* Empezada, vale cuando fue: se pudo ir antes de su día. */ d = hecha || v.estado !== 'programada' ? delTs(v.programada) : q ? desde(q.dia) : v.dia ? desde(v.dia) : v.estado === 'programada' ? null : delTs(v.programada), dicho = q ? q.dicho : v.dicho ?? null
  const estado: EstadoC = hecha ? 'hecha' : v.estado === 'pendiente_validacion' ? 'informe' : v.estado === 'en_curso' || q?.estado === 'en_curso' ? 'trabaja' : d === null ? 'sindia' : q?.estado === 'en_camino' ? 'viene' : (q ? q.confirmada : v.confirmada) ? 'puesta' : 'confirmar'
  return { id: v.id, estado, ...dia(d ?? 0), dicho: hecha || d === null ? null : enHoras(dicho), llega: q?.llega == null ? null : reloj(q.llega / 60), que: QUE[v.tipo], motivo: hecha ? null : q?.motivos[0] ?? v.motivo, tecnico: q?.tecnico ?? v.tecnico, ini: iniciales(q?.tecnico ?? v.tecnico ?? ''), informe: hecha, ...(d !== null && !hecha && { visto: { dia: q?.dia ?? v.dia ?? '', dicho } }) }
}
export function visitasDe(s: Sistema, _ahora: number): Trae<VistaVisitas> {
  if (!s.id) return { L: null, falta: 'cargando' }
  const { v: V, falta } = trae('visitas', { id: s.id }), P = leer('proximaVisita', { id: s.id }, RATO), c = fichaDe(s.id)?.sistema.contrato; if (!V) return { L: null, falta }
  const L = V.filter((v) => v.estado !== 'cancelada').map((v) => visitaC(v, P?.visita ?? null)), van = L.filter((v) => v.estado !== 'hecha'), fin = c ? desde(c.vence) : 0
  return { falta: null, L: {
    proximas: van.sort((a, b) => +(a.estado === 'sindia') - +(b.estado === 'sindia') || a.dia - b.dia), hechas: L.filter((v) => v.estado === 'hecha').sort((a, b) => b.dia - a.dia), toca: P?.toca ? elDia(desde(P.toca)) : null,
    plan: c ? { nombre: c.nombre, incluidas: c.visitas?.incluidas ?? null, usadas: c.visitas?.usadas ?? 0, vence: fecha(fin), vencido: fin < 0, cuota: c.cuota ? `${dinero(c.cuota.total, c.cuota.moneda)} ${CADA[c.cuota.cada]}` : null } : null,
  } }
}
const trasVisita = (s: Sistema, r?: Api.ProximaDelCliente) => { if (r) recibir('proximaVisita', { id: s.id }, r); else caduca('proximaVisita', s.id); for (const n of ['visitas', 'cotizaciones', 'fichaSistema'] as const) caduca(n, s.id); caduca('otrosDias') }
/** Me viene bien. Devuelve el motivo si no se pudo: si la oficina la cambió entre medias, lo que hay ahora se pide otra vez. */
export const confirmar = (s: Sistema, v: VisitaC): Promise<string | null> => (v.visto ? mandar('confirmarVisita', { id: v.id, entrada: v.visto }).then((r) => { trasVisita(s, r); return null }, (e: unknown) => { trasVisita(s); return motivo(e) }) : Promise.resolve('Todavía no tiene día.'))
/** Los días que de verdad caben, con su mañana y su tarde. */
export interface OtroDia { dia: number; t: string; manana: Api.DiaDicho | null; tarde: Api.DiaDicho | null }
export function otrosDias(v: VisitaC): Trae<OtroDia[]> {
  const { v: D, falta } = trae('otrosDias', { id: v.id }, 60_000); if (!D) return { L: null, falta }
  const M = new Map<string, OtroDia>(); for (const q of D) { const d = desde(q.dia), x = M.get(q.dia) ?? { dia: d, t: d < 2 ? largoDe(d).split(',')[0]! : larga(hora.dia + d) + ` ${nombreMes(partes(hora.dia + d).mes)}`, manana: null, tarde: null }; x[(q.dicho?.desde ?? 0) >= 720 ? 'tarde' : 'manana'] = q; M.set(q.dia, x) }
  return { L: [...M.values()].sort((a, b) => a.dia - b.dia), falta: null }
}
export const pasar = (s: Sistema, v: VisitaC, d: OtroDia, tarde: boolean): Promise<string | null> => { const a = tarde ? d.tarde : d.manana; return v.visto && a ? mandar('pedirOtroDia', { id: v.id, entrada: { de: v.visto, a } }).then((r) => { trasVisita(s, r); return null }, (e: unknown) => { trasVisita(s); return motivo(e) }) : Promise.resolve('Ese día ya no cabe. Elige otro.') }

/** El informe de una visita publicada, con las mismas piezas que ve el técnico al cerrarla. */
export function informeCliente(s: Sistema, v: VisitaC): Trae<DatosInforme> {
  const { v: q, falta } = trae('visita', { id: v.id }, 60 * 60_000), k = trae('campoVisita', { id: v.id }, 60 * 60_000), S = q?.sistemaInicial ?? fichaDe(s.id)?.sistema; if (!q || !S) return { L: null, falta: falta ?? 'cargando' }
  // Lo de fuera de la hoja (firma, piezas, propuestas) puede no estar; el informe sí.
  if (!k.v && k.falta === 'cargando') return { L: null, falta: 'cargando' }
  const C = k.v ?? SIN_CAMPO, item = itemDelCliente(s), c = contextoDe(item.tipo, S), P = pasosDe(plantillaDe(q.plantilla, item, false), c), eqDe = (id: string | null | undefined, tipo: string) => idDe(S.equipos.find((e) => e.id === id)?.tipo ?? (tipo === 'monitoreo' ? 'monitoreo' : tipo)) ?? 'paneles', aqui = (t: string) => { const x = deTs(t, hora.zona); return x.h }
  const mejora = (h: Api.Hallazgo) => h.tipo === 'mejora' || h.tipo === 'expansion', H = q.hallazgos.filter((h) => h.estado !== 'descartado')
  const averias = H.filter((h) => !mejora(h)).map((h): HallazgoV => { const eq = eqDe(h.equipoId, h.tipo); return { id: h.id, campo: h.campo ?? `+${eq}:${h.id}`, tipo: h.tipo, severidad: h.severidad, titulo: h.titulo, nota: h.descripcion, eq, queda: h.estado === 'resuelto' ? 'aqui' : h.queda ?? 'pendiente' } }), deFoto = (campo: string | null) => (campo?.startsWith('hallazgo:') ? averias.find((h) => h.id === campo.slice(9))?.campo ?? null : campo) ?? '+'
  const { resumen_cliente: _r, ...r } = q.respuestas as Trabajo['r'], F = C.firma, props = Object.entries(C.propuestas)
  const t: Trabajo = {
    ...nuevo(v.id), fase: 'enviada', r, fotos: q.fotos.map((f, n) => ({ id: f.id, campo: deFoto(f.campo), h: aqui(f.tomada), n, marcas: C.marcas[f.id], url: f.url })), hallazgos: averias, piezas: C.piezas,
    propuestas: props.length ? props.map(([id, p]) => ({ id, ...p })) : H.filter(mejora).map((h) => ({ id: h.id, tipo: h.tipo as 'mejora' | 'expansion', que: h.titulo, n: 1, por: h.descripcion })),
    cambios: q.cambios.map((x) => { const e = S.equipos.find((z) => z.id === x.equipoId), tipo = e?.tipo ?? x.tipo ?? 'otro'; return { id: x.id ?? x.descripcion, eq: idDe(tipo) ?? 'paneles', que: NOMBRE_EQ[tipo] ?? 'Equipo', sale: e ? `${e.marca} ${e.modelo}` : '—', entra: x.modelo ? [x.marca, x.modelo].filter(Boolean).join(' ') : x.descripcion.split('→').at(-1)!.trim(), serie: x.serie ?? '—', h: 0 } }),
    apagado: C.corte.apagado ?? undefined, firma: !F ? undefined : 'ausente' in F ? { ausente: true, h: aqui(F.cuando) } : { trazo: F.trazos.map(dDe).join('|'), nombre: F.nombre, h: aqui(F.cuando) },
  }
  const d = informeDe({ t, P, c, item, equipos: s.equipos, tipo: q.tipo === 'preventiva' ? 'Preventiva' : q.tipo === 'correctiva' ? 'Correctiva' : 'Puesta en marcha', fecha: fecha(v.dia), tecnico: { nombre: v.tecnico ?? 'Electsun', ini: v.tecnico ? v.ini : 'E' }, resumen: q.resumen ?? '', piezas: Object.keys(C.piezas).flatMap((valor) => { const etiqueta = C.piezasNombres?.[valor] ?? COMUNES.find(([k]) => k === valor)?.[1]; return etiqueta ? [{ valor, etiqueta }] : [] }), proxima: () => '' })
  return { L: { ...d, proxima: q.proxima ? fecha(desde(q.proxima)) : null }, falta: null }
}
const NOMBRE_EQ: Record<string, string> = { panel: 'Paneles', inversor: 'Inversor', bateria: 'Batería', monitoreo: 'Electsun Link', otro: 'Equipo' }

// ── Cotizaciones ──
export interface CotizacionC {
  id: string; numero: string; motivo: string; estado: EstadoCotizacion; /** Nulo: no se anotó cuándo salió. */ enviada: number | null; vence: number; lineas: Linea[]; subtotal: number; impuesto: number; total: number; moneda: Moneda
  /** Horas de trabajo. Nulo: no se anotó. */ dura: number | null; /** Quién paga, si no es el cliente: entonces el total es cero. */ cubierto: 'contrato' | 'garantia' | null
  /** La visita que quedó al aceptarla. */ visita: VisitaC | null; /** Está en la lista de lo que espera una respuesta. */ pide: boolean; /** Lo que la oficina le escribió en ella. */ nota?: string
}
export function cotizacionesDe(s: Sistema, ahora: number): Trae<CotizacionC[]> {
  if (!s.id) return { L: null, falta: 'cargando' }
  const { v: C, falta } = trae('cotizaciones', { id: s.id }), V = visitasDe(s, ahora).L; if (!C) return { L: null, falta }
  return { falta: null, L: C.filter((c) => c.estado !== 'borrador').map((c): CotizacionC => ({ id: c.id, numero: c.numero, motivo: c.motivo, estado: c.estado, enviada: c.enviada ? delTs(c.enviada) : null, vence: desde(c.vence), lineas: c.lineas, subtotal: c.subtotal, impuesto: c.impuesto, total: c.total, moneda: c.moneda, dura: c.duracionMin ? c.duracionMin / 60 : null, cubierto: c.cubierto, visita: c.visita && V ? [...V.proximas, ...V.hechas].find((v) => v.id === c.visita!.id) ?? null : null, pide: c.estado === 'enviada', nota: c.nota })).sort((a, b) => +b.pide - +a.pide || (b.enviada ?? -1e6) - (a.enviada ?? -1e6)) }
}
/** Acepta o dice que no. Al aceptarla nace su cobro, y la oficina le busca día. */
export const responder = (s: Sistema, q: CotizacionC, acepta: boolean): Promise<string | null> => mandar('responderCotizacion', { id: q.id, entrada: { acepta } }).then(() => { for (const n of ['cotizaciones', 'visitas', 'proximaVisita', 'facturas', 'fichaSistema'] as const) caduca(n, s.id); caduca('flota'); return null }, (e: unknown) => { caduca('cotizaciones', s.id); return motivo(e) })
const vistas = new Set<string>()
/** El cliente la tiene abierta delante: la oficina deja de poder retirarla. Una vez basta; si no llega, se intenta al volver a abrirla. */
export function abierta(q: CotizacionC) { if (!q.pide || mirando || quien.yo?.rol !== 'cliente' || vistas.has(q.id)) return; vistas.add(q.id); void mandar('cotizacionVista', { id: q.id }).catch(() => vistas.delete(q.id)) }

// ── Facturas ──
export interface FacturaC { id: string; numero: string; concepto: string; total: number; moneda: Moneda; emitida: number; /** Solo en un cobro del plan ya anotado: el día en que se apuntó. */ apuntada?: number; estado: 'pagada' | 'pendiente' | 'cubierta' | 'anulada'; /** Cuándo se cobró. Nulo en una pagada: no se anotó. */ pagada: number | null; forma: Forma | null; comprobante: string | null; motivo: string | null }
export function facturasDe(s: Sistema): Trae<FacturaC[]> {
  if (!s.id) return { L: null, falta: 'cargando' }
  const { v: F, falta } = trae('facturas', { id: s.id }); if (!F) return { L: null, falta }
  return { falta: null, L: F.map((f): FacturaC => ({ id: f.id, numero: f.numero, concepto: f.concepto || 'Servicio', total: f.total, moneda: f.moneda, emitida: desde(f.emitida), estado: f.anulada ? 'anulada' : f.estado, pagada: f.pagada ? desde(f.pagada) : null, forma: f.formaPago ?? null, comprobante: f.comprobante ?? null, motivo: f.anulada?.motivo ?? null, ...(f.apuntada && { apuntada: delTs(f.apuntada) }) })).sort((a, b) => b.emitida - a.emitida) }
}
/** Lo pagado cada mes de los últimos doce. Pesos y dólares nunca se suman: cada moneda, lo suyo. */
export function pagadoPorMes(L: FacturaC[], m: Moneda = 'DOP') {
  const h = partes(hora.dia); return Array.from({ length: 12 }, (_, i) => { const k = 11 - i, f = new Date(Date.UTC(h.anio, h.mes - k, 1)), a = Math.round(f.getTime() / 864e5) - hora.dia, z = Math.round(Date.UTC(h.anio, h.mes - k + 1, 1) / 864e5) - hora.dia; return { k, mes: nombreMes(f.getUTCMonth()), v: L.filter((q) => q.moneda === m && q.estado === 'pagada' && q.pagada !== null && q.pagada >= a && q.pagada < z).reduce((t, q) => t + q.total, 0) } })
}

// ── Garantías ──
export interface GarantiaC { id: string; concepto: string; /** Días que le quedan; negativo si ya venció. */ quedan: number; /** Días que dura entera. Nulo: no se sabe cuándo se instaló. */ entera: number | null; vence: string; condiciones: string | null; estado: 'vigente' | 'por_vencer' | 'vencida' }
export interface EquipoG { id: string; /** Nulo: algo que no tiene dibujo. */ eq: Sistema['equipos'][number]['id'] | null; nombre: string; modelo: string; cantidad: number; instalado: string | null; garantias: GarantiaC[] }
const ORDEN = ['panel', 'inversor', 'bateria', 'monitoreo', 'otro']
/** Un renglón por modelo: veinte inversores iguales, puestos el mismo día y con las mismas garantías, son uno. */
export function garantiasDe(s: Sistema): Trae<EquipoG[]> {
  const f = s.id ? fichaDe(s.id) : undefined; if (!f) return { L: null, falta: s.id ? sinEllo(falloDe('fichaSistema', { id: s.id })) : 'cargando' }
  const M = new Map<string, EquipoG & { orden: number }>()
  for (const e of f.sistema.equipos) {
    const k = JSON.stringify([e.tipo, e.marca, e.modelo, e.instalado, e.garantias]), ya = M.get(k); if (ya) { ya.cantidad += e.cantidad; continue }
    const en = e.instalado ? desde(e.instalado) : null, eq = idDe(e.tipo) as EquipoG['eq'] | undefined
    M.set(k, { id: e.id, orden: ORDEN.indexOf(e.tipo), eq: s.equipos.some((q) => q.id === eq) ? eq! : null, nombre: NOMBRE_EQ[e.tipo] ?? 'Equipo', modelo: [e.marca, e.modelo].filter(Boolean).join(' '), cantidad: e.cantidad, instalado: en === null ? null : fecha(en), garantias: e.garantias.map((g, i) => { const quedan = desde(g.vence); return { id: `${e.id}${i}`, concepto: g.concepto, quedan, entera: en === null || quedan <= en ? null : quedan - en, vence: Math.abs(quedan) <= 90 ? fecha(quedan) : `${nombreMes(partes(diaDe(g.vence)).mes)} ${partes(diaDe(g.vence)).anio}`, condiciones: g.condiciones, estado: g.estado } }) })
  }
  return { L: [...M.values()].sort((a, b) => a.orden - b.orden), falta: null }
}

// ── Documentos ──
export type TipoDoc = Api.Documento['tipo']
export interface DocumentoC { id: string; nombre: string; tipo: TipoDoc; formato: 'pdf' | 'imagen'; bytes: number; subido: string; hace: number; por: string | null; /** Lo que se ve si es una imagen. */ vista?: Foto; /** Se abre en el navegador, y se baja con su nombre. Sin ellos, es de la demo del diseño. */ abre?: string; baja?: string }
export const NOMBRE_DOC: Record<TipoDoc, string> = { plano: 'Plano', manual: 'Manual', garantia: 'Garantía', contrato: 'Contrato', permiso: 'Permiso', factura: 'Factura', otro: 'Otro' }
export function documentosDe(s: Sistema): Trae<DocumentoC[]> {
  if (!s.id) return { L: null, falta: 'cargando' }
  const { v: D, falta } = trae('documentos', { id: s.id }); if (!D) return { L: null, falta }
  return { falta: null, L: D.map((d): DocumentoC => { const k = delTs(d.subido); return { id: d.id, nombre: d.nombre, tipo: d.tipo, formato: d.formato, bytes: d.bytes, subido: fecha(k), hace: -k, por: d.subidoPor, ...(d.formato === 'imagen' && { vista: { t: d.nombre, url: paraVer(d.url) } }), abre: paraVer(d.url), baja: d.url } }).sort((a, b) => a.hace - b.hace) }
}

// ── Pagar y preguntar ──
/** Los números de la empresa. Sin ellos no se inventa ninguno, y lo que se pide va como solicitud. */
export const contacto = (): { whatsapp: string | null; telefono: string | null } => { const q = leer('soporte', {}, DIA), n = (t: string | null | undefined) => t?.replace(/\D/g, '') || null; return { whatsapp: n(q?.whatsapp), telefono: n(q?.telefono) } }
export const porWhatsApp = (t: string) => `https://wa.me/${contacto().whatsapp ?? ''}?text=${encodeURIComponent(t)}`
/** La cuenta del banco no la sabe la app: la manda la oficina. */
export const mensajePago = (L: FacturaC[], casa: string, comprobante: boolean) => { const n = L.map((f) => f.numero).join(', '), M = [...new Set(L.map((f) => f.moneda))], t = M.map((m) => dinero(L.filter((f) => f.moneda === m).reduce((a, f) => a + f.total, 0), m)).join(' y '); return comprobante ? `Hola. Ya transferí ${L.length === 1 ? 'la factura' : 'las facturas'} ${n} de ${casa}. Les mando el comprobante.` : `Hola. Quiero pagar ${L.length === 1 ? 'la factura' : 'las facturas'} ${n} de ${casa}, ${t}, por transferencia. ¿Me mandan los datos de la cuenta?` }
export const mensajeCotizacion = (c: CotizacionC, casa: string) => `Hola. Tengo una pregunta sobre la cotización ${c.numero}, ${c.motivo.toLowerCase()}, de ${casa}: `
