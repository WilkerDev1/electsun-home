/**
 * Los clientes de la oficina: quién es, cómo se le llama y todo lo suyo junto. Todo ficticio.
 * Cada pantalla recibe un solo objeto hecho aquí: `filasClientes` para la lista (`GET /listas/clientes`) y `fichaCliente` para la ficha.
 * Los días son enteros contados desde hoy, como en `negocio.ts`: 0 es hoy, −1 ayer.
 */
import { azar } from './modelo.ts'
import { avisoTexto, edadDe, historialDe } from './ficha.ts'
import { FLOTA, POR_INSTALAR, vivoDe, type Item, type Vivo } from './flota.ts'
import { estadoVisita, fecha, itemDe, mesesDinero, NOMBRE_SOLICITUD, pideHoy, porAgendar, porCobrar, sumaDe, tecnico, tramoDe, TRAMOS, llevaEsperando, type Contrato, type Cotizacion, type EstadoVisita, type Factura, type Moneda, type Negocio, type Visita } from './negocio.ts'

// ── Quién es ──
/** `que`: para qué se le llama. `sistema`: es quien abre la puerta en ese sitio. */
export interface Contacto { id: string; nombre: string; que: string; telefono: string | null; correo: string | null; sistema?: string }
/** Si ya entra a la app. `hace`: horas desde que entró, o días desde que se le mandó el enlace. */
export type Acceso = { estado: 'entra' | 'invitado'; hace: number } | { estado: 'sin' }
export interface Cliente { id: string; nombre: string; empresa: boolean; contactos: Contacto[]; sistemas: string[]; /** Cotizado y sin montar. */ lotes: string[]; acceso: Acceso; /** Días que hace que es cliente. */ desde: number; /** Anotado hoy en la oficina. */ nuevo?: boolean }

const EMPRESA = /^(Plásticos|Condominio|Bahía|Agro|Grupo|Empaques|Costa|Farmacia|Plátanos|Hostal|Banano|Clínica|Metales|Hacienda|Café)/
const GENTE = ['Dilenia Mota', 'Ramón Febles', 'Yudelka Sosa', 'Ángel Brito', 'Carmen Lora', 'Wilson Peguero', 'Noemí Santana', 'Julio Almánzar', 'Altagracia Feliz', 'Edwin Cabral', 'Milagros Tapia', 'Starlin Rosado']
/** 555-01xx: números reservados para ejemplos, no son de nadie. */
const tel = (i: number) => `${['809', '829', '849'][i % 3]}-555-${String(100 + (i * 7) % 100).padStart(4, '0')}`
const correo = (n: string) => `${n.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(' ').slice(0, 2).join('.')}@correo.example`
const ACCESO: Record<string, Acceso> = { 'Laura Méndez': { estado: 'entra', hace: 3.4 }, 'Costa Este': { estado: 'entra', hace: 26 }, 'Rosario Almonte': { estado: 'invitado', hace: 2 }, 'Café La Loma': { estado: 'sin' } }
const deContactos = (nombre: string, L: Item[], i: number): Contacto[] => {
  if (nombre === 'Café La Loma') return [{ id: 'c', nombre: 'Tomasa Reynoso', que: 'Dueña', telefono: tel(97), correo: null }]
  const e = EMPRESA.test(nombre), G = (k: number) => GENTE[(i * 5 + k) % GENTE.length]!
  const r: Contacto[] = e ? [{ id: 'c', nombre: G(0), que: 'Administración', telefono: tel(i), correo: correo(G(0)) }, { id: 'p', nombre: G(3), que: 'Pagos', telefono: tel(i + 31), correo: correo(G(3)) }] : [{ id: 'c', nombre, que: 'Titular', telefono: tel(i), correo: correo(nombre) }]
  // En una casa abre la puerta su dueño; en un negocio o con varias propiedades, hay alguien en cada sitio.
  L.forEach((x, k) => { if (L.length > 1 ? k > 0 : e) r.push({ id: x.id, nombre: G(5 + k * 2), que: x.nombre, telefono: tel(i + 40 + k * 3), correo: null, sistema: x.id }) })
  return r
}
/** Uno por nombre, en el orden en que aparecen. Los que aún no tienen sistema, al final. */
export const CLIENTES: Cliente[] = (() => {
  const N = [...new Set([...FLOTA, ...POR_INSTALAR].map((x) => x.cliente)), 'Café La Loma']
  return N.map((nombre, i) => { const L = FLOTA.filter((x) => x.cliente === nombre), a = azar(i * 17 + 5); return { id: `k${i}`, nombre, empresa: EMPRESA.test(nombre), contactos: deContactos(nombre, L, i), sistemas: L.map((x) => x.id), lotes: POR_INSTALAR.filter((x) => x.cliente === nombre).map((x) => x.id), acceso: ACCESO[nombre] ?? (a < 0.62 ? { estado: 'entra', hace: 1 + Math.round(azar(i * 5) * 400) } : a < 0.78 ? { estado: 'invitado', hace: 1 + Math.round(azar(i * 9) * 12) } : { estado: 'sin' }), desde: L.length ? Math.max(...L.map(edadDe)) : nombre === 'Rosario Almonte' ? 8 : 0 } })
})()
/** Quien aún no estaba: nombre y teléfono, y lo demás cuando se sepa. */
export function clienteNuevo(nombre: string, telefono: string, empresa: boolean, id = `k${CLIENTES.length}`): Cliente { const c: Cliente = { id, nombre, empresa, contactos: [{ id: 'c', nombre, que: empresa ? 'Administración' : 'Titular', telefono: telefono || null, correo: null }], sistemas: [], lotes: [], acceso: { estado: 'sin' }, desde: 0, nuevo: true }; CLIENTES.push(c); return c }
export const clienteDe = (x: Item) => CLIENTES.find((c) => c.nombre === x.cliente)!

// ── Lo suyo ──
/** Una visita suya, de las que vienen o de las que ya pasaron. Las de antes de esta semana salen del historial del sistema. */
export interface Paso { id: string; sistema: string; dia: number; hora?: number; dura: number; quien: string; tecnico?: string; titulo: string; estado: EstadoVisita; porConfirmar?: boolean; /** Está en la agenda: se puede abrir. */ enAgenda: boolean }
const primero = (n: string) => n.split(' ')[0]!
export function pasosDe(ids: string[], S: Negocio, ahora: number): Paso[] {
  const V: Paso[] = S.visitas.filter((v) => ids.includes(v.sistema)).map((v) => ({ id: v.id, sistema: v.sistema, dia: v.dia, hora: v.hora, dura: v.dura, quien: tecnico(v.tecnico)?.nombre ?? '—', tecnico: v.tecnico, titulo: v.motivo, estado: estadoVisita(v, ahora), porConfirmar: v.porConfirmar, enAgenda: true }))
  const H = ids.flatMap((id) => historialDe(itemDe(id)).filter((q) => (q.que === 'visita' || q.que === 'puesta') && q.hace > 1).map((q): Paso => ({ id: `${id}-${q.id}`, sistema: id, dia: -q.hace, dura: q.dura ?? 1, quien: q.quien, titulo: q.titulo, estado: 'cerrada', enAgenda: false })))
  return [...V, ...H].sort((a, b) => b.dia - a.dia || (b.hora ?? 0) - (a.hora ?? 0))
}

// ── Lo pendiente ──
export type QuePendiente = 'averia' | 'factura' | 'solicitud' | 'contrato' | 'agendar' | 'cotizacion' | 'visita' | 'garantia' | 'acceso'
/** Algo que la oficina puede hacer hoy por este cliente. `va`: la pantalla donde se hace. `haz`: el verbo de su botón. */
export interface Pendiente { id: string; que: QuePendiente; t: string; d: string; tono: 'mal' | 'ojo' | ''; haz: string; va?: { id: string; de?: string }; sistema?: string }
const ORDEN: QuePendiente[] = ['averia', 'factura', 'solicitud', 'contrato', 'agendar', 'cotizacion', 'visita', 'garantia', 'acceso']
const dias = (n: number) => `${n} día${n === 1 ? '' : 's'}`
export function pendienteDe(c: Cliente, S: Negocio, ahora: number, plata: (v: number, m?: Moneda) => string): Pendiente[] {
  const suyo = (q: { sistema: string }) => c.sistemas.includes(q.sistema) || c.lotes.includes(q.sistema), n = (id: string) => itemDe(id).nombre, r: Pendiente[] = [], abierta = (id: string) => S.visitas.some((v) => v.sistema === id && !v.cancelada && v.dia >= 0 && estadoVisita(v, ahora) !== 'cerrada')
  for (const id of c.sistemas) { const x = itemDe(id); if (x.estado !== 'bien') r.push({ id: `a${id}`, que: 'averia', t: x.asunto ?? 'Tiene un aviso', d: [x.nombre, avisoTexto(x, ahora)].filter(Boolean).join('. '), tono: x.estado === 'falla' ? 'mal' : 'ojo', haz: abierta(id) || x.estado === 'sinluz' ? 'Ver' : 'Agendar', va: abierta(id) || x.estado === 'sinluz' ? { id: 'sistema', de: id } : { id: 'agenda', de: id }, sistema: id }); if (x.garantia <= 30) r.push({ id: `g${id}`, que: 'garantia', t: `Garantía, quedan ${dias(x.garantia)}`, d: x.nombre, tono: 'ojo', haz: 'Ver', va: { id: 'sistema', de: id }, sistema: id }) }
  for (const f of S.facturas) if (suyo(f) && pideHoy.factura(f)) r.push({ id: f.id, que: 'factura', t: `${plata(f.total, f.moneda)}, hace ${dias(-f.emitida)}`, d: `${f.concepto}, ${n(f.sistema)}`, tono: tramoDe(f) === 2 ? 'mal' : 'ojo', haz: 'Cobrar', va: { id: 'cobros', de: f.id }, sistema: f.sistema })
  for (const q of S.solicitudes) if (suyo(q) && pideHoy.solicitud(q)) { const h = llevaEsperando(q, ahora); r.push({ id: q.id, que: 'solicitud', t: `${NOMBRE_SOLICITUD[q.tipo]}, espera hace ${h < 24 ? `${Math.max(1, Math.round(h))} h` : dias(Math.floor(h / 24))}`, d: n(q.sistema), tono: h >= 24 ? 'ojo' : '', haz: 'Responder', va: { id: 'solicitudes', de: q.id }, sistema: q.sistema }) }
  for (const k of S.contratos) if (suyo(k) && pideHoy.contrato(k)) r.push({ id: `k${k.sistema}`, que: 'contrato', t: k.vence < 0 ? `Plan vencido hace ${dias(-k.vence)}` : `Plan, vence en ${dias(k.vence)}`, d: n(k.sistema), tono: k.vence < 0 ? 'mal' : 'ojo', haz: 'Renovar', va: { id: 'contratos', de: k.sistema }, sistema: k.sistema })
  for (const p of porAgendar(S)) if (p.de === 'cotizacion' && suyo(p)) r.push({ id: `p${p.id}`, que: 'agendar', t: `${p.motivo}, aceptada`, d: n(p.sistema), tono: 'ojo', haz: 'Agendar', va: { id: 'agenda', de: p.id }, sistema: p.sistema })
  for (const q of S.cotizaciones) if (suyo(q) && (q.estado === 'enviada' || q.estado === 'borrador')) r.push({ id: q.id, que: 'cotizacion', t: `${plata(q.total, q.moneda)}, ${q.estado === 'borrador' ? 'sin enviar' : `vence en ${dias(q.vence)}`}`, d: `${q.motivo}, ${n(q.sistema)}`, tono: pideHoy.cotizacion(q) ? 'ojo' : '', haz: q.estado === 'borrador' ? 'Enviar' : 'Recordar', va: { id: 'cotizaciones', de: q.id }, sistema: q.sistema })
  for (const v of S.visitas) if (suyo(v) && v.porConfirmar && estadoVisita(v, ahora) === 'programada') r.push({ id: v.id, que: 'visita', t: `Visita del ${fecha(v.dia)}, sin confirmar`, d: `${n(v.sistema)}, ${primero(tecnico(v.tecnico).nombre)}`, tono: '', haz: 'Confirmar', va: { id: 'agenda', de: v.id }, sistema: v.sistema })
  if (c.acceso.estado !== 'entra') r.push({ id: 'acceso', que: 'acceso', t: c.acceso.estado === 'sin' ? 'Aún no tiene acceso a la app' : `${c.acceso.hace ? `Invitado hace ${dias(c.acceso.hace)}` : 'Invitado hoy'}, no ha entrado`, d: c.contactos[0]!.nombre, tono: '', haz: c.acceso.estado === 'sin' ? 'Invitar' : 'Reenviar' })
  const T = { mal: 0, ojo: 1, '': 2 }
  return r.sort((a, b) => T[a.tono] - T[b.tono] || ORDEN.indexOf(a.que) - ORDEN.indexOf(b.que))
}

// ── La lista ──
const alDia = (c: Cliente, S: Negocio): Cliente => (S.accesos?.[c.id] ? { ...c, acceso: S.accesos[c.id]! } : c)
export interface FilaCliente { id: string; c: Cliente; L: Item[]; kwp: number; debe: Factura[]; /** Días de la factura más vieja sin cobrar. */ vieja: number; planes: number; proxima: Visita | null; /** Días desde la última visita, en el sistema que más lleva esperando. Nulo: ninguno instalado. */ ultima: number | null; P: Pendiente[] }
const ultimaDe = (id: string, S: Negocio, ahora: number) => Math.min(...pasosDe([id], S, ahora).filter((p) => p.estado === 'cerrada').map((p) => -p.dia), itemDe(id).desde ? 0 : 1e4)
export function filasClientes(S: Negocio, ahora: number, plata: (v: number, m?: Moneda) => string): FilaCliente[] {
  return CLIENTES.map((c0) => {
    const c = alDia(c0, S), L = c.sistemas.map(itemDe), debe = porCobrar(S.facturas).filter((f) => c.sistemas.includes(f.sistema))
    return { id: c.id, c, L, kwp: L.reduce((a, x) => a + x.kwp, 0), debe, vieja: Math.max(0, ...debe.map((f) => -f.emitida)), planes: S.contratos.filter((k) => c.sistemas.includes(k.sistema) && k.vence >= 0).length, proxima: S.visitas.filter((v) => c.sistemas.includes(v.sistema) && !v.cancelada && estadoVisita(v, ahora) !== 'cerrada').sort((a, b) => a.dia - b.dia || a.hora - b.hora)[0] ?? null, ultima: L.length ? Math.max(...c.sistemas.map((id) => ultimaDe(id, S, ahora))) : null, P: pendienteDe(c, S, ahora, plata) }
  })
}

// ── La ficha ──
/** Lo de una moneda. Nunca se suma con la otra: con dos, hay dos de estos. */
export interface Cuenta { moneda: Moneda; debe: number; tramos: { id: string; nombre: string; v: number }[]; meses: ReturnType<typeof mesesDinero>; /** Cobrado en los últimos doce meses. */ anio: number; cotizado: number; alMes: number }
/** Algo que pasó o va a pasar, en su día. `abre`: dónde se ve entero. */
export interface Marca { id: string; dia: number; que: 'visita' | 'cotizacion' | 'factura' | 'cuota'; t: string; d: string; estado: 'hecho' | 'viene' | 'debe' | 'mal' | 'no'; abre?: { id: string; de?: string } }
export interface Carril { id: string; nombre: string; x?: Item; plan: { de: number; a: number } | null; marcas: Marca[] }
export interface SistemaCliente { x: Item; v: Vivo; proxima: Paso | null; ultima: number; contrato: Contrato | null; debe: Factura[] }
export interface FichaCliente { c: Cliente; sistemas: SistemaCliente[]; lotes: { x: Item; q: Cotizacion | null }[]; kwp: number; P: Pendiente[]; visitas: Paso[]; cotizaciones: Cotizacion[]; facturas: Factura[]; contratos: (Contrato & { x: Item })[]; cuentas: Cuenta[]; linea: Carril[] }
/** Por dónde va la línea del año: doce meses atrás y seis adelante. */
export const DESDE = -365, HASTA = 182
const enM = <T extends { moneda?: Moneda }>(L: T[], m: Moneda) => L.filter((q) => (q.moneda ?? 'DOP') === m)
export function fichaCliente(id: string, S: Negocio, ahora: number, plata: (v: number, m?: Moneda) => string): FichaCliente | null {
  const c0 = CLIENTES.find((q) => q.id === id); if (!c0) return null
  const c = alDia(c0, S), ids = [...c.sistemas, ...c.lotes], de = <T extends { sistema: string }>(L: T[]) => L.filter((q) => ids.includes(q.sistema))
  const V = pasosDe(c.sistemas, S, ahora), Q = de(S.cotizaciones).sort((a, b) => (b.enviada ?? 1) - (a.enviada ?? 1)), F = de(S.facturas).sort((a, b) => b.emitida - a.emitida), K = de(S.contratos).map((k) => ({ ...k, x: itemDe(k.sistema) })).sort((a, b) => a.vence - b.vence)
  const cuentas = (['DOP', 'USD'] as const).filter((m) => (m === 'DOP' && c.sistemas.length > 0 && !enM([...F, ...Q, ...K], 'USD').length) || enM([...F, ...Q, ...K], m).length).map((moneda): Cuenta => { const f = enM(F, moneda), d = porCobrar(f), meses = mesesDinero(f); return { moneda, debe: sumaDe(d), tramos: TRAMOS.map((t, i) => ({ id: t.id, nombre: t.nombre, v: sumaDe(d.filter((q) => tramoDe(q) === i)) })), meses, anio: meses.reduce((a, q) => a + q.cobrado, 0), cotizado: sumaDe(enM(Q, moneda).filter((q) => q.estado === 'enviada')), alMes: enM(K, moneda).filter((k) => k.vence >= 0).reduce((a, k) => a + k.cuota, 0) } })
  // ── La línea ──
  const mV = (p: Paso): Marca => ({ id: p.id, dia: p.dia, que: 'visita', t: p.titulo, d: `${itemDe(p.sistema).nombre}, ${primero(p.quien)}`, estado: p.estado === 'cancelada' ? 'no' : p.estado === 'cerrada' ? 'hecho' : 'viene', abre: p.enAgenda ? { id: 'agenda', de: p.id } : { id: 'sistema', de: p.sistema } })
  const mQ = (q: Cotizacion): Marca => ({ id: q.id, dia: q.enviada ?? 0, que: 'cotizacion', t: q.motivo, d: `${plata(q.total, q.moneda)}, ${{ borrador: 'sin enviar', enviada: `vence ${fecha(q.vence)}`, aceptada: 'aceptada', rechazada: 'dijo que no', vencida: 'venció' }[q.estado]}`, estado: q.estado === 'aceptada' ? 'hecho' : q.estado === 'enviada' || q.estado === 'borrador' ? 'viene' : 'no', abre: { id: 'cotizaciones', de: q.id } })
  const mF = (f: Factura): Marca => ({ id: f.id, dia: f.emitida, que: f.concepto.startsWith('Plan') ? 'cuota' : 'factura', t: f.concepto, d: `${plata(f.total, f.moneda)}, ${f.pagada === null ? `debe hace ${dias(-f.emitida)}` : `pagada ${fecha(f.pagada)}`}`, estado: f.pagada !== null ? 'hecho' : tramoDe(f) === 0 ? 'debe' : 'mal', abre: { id: 'cobros', de: f.id } })
  const cabe = (m: Marca) => m.dia >= DESDE && m.dia <= HASTA, plan = (k?: Contrato) => { if (!k) return null; const suyas = F.filter((f) => f.sistema === k.sistema && f.concepto.startsWith('Plan')); return { de: Math.max(DESDE, Math.min(k.vence - 365, ...suyas.map((f) => f.emitida))), a: Math.min(HASTA, k.vence) } }
  const linea: Carril[] = c.sistemas.length > 1
    ? c.sistemas.map((s) => ({ id: s, nombre: itemDe(s).nombre, x: itemDe(s), plan: plan(K.find((k) => k.sistema === s)), marcas: [...F.filter((f) => f.sistema === s).map(mF), ...Q.filter((q) => q.sistema === s).map(mQ), ...V.filter((v) => v.sistema === s).map(mV)].filter(cabe) }))
    : [{ id: 'visitas', nombre: 'Visitas', plan: null, marcas: V.map(mV).filter(cabe) }, { id: 'cotizaciones', nombre: 'Cotizaciones', plan: null, marcas: Q.map(mQ).filter(cabe) }, { id: 'facturas', nombre: 'Facturas', plan: null, marcas: F.map(mF).filter((m) => m.que === 'factura' && cabe(m)) }, { id: 'plan', nombre: 'Plan', plan: plan(K[0]), marcas: F.map(mF).filter((m) => m.que === 'cuota' && cabe(m)) }]
  return { c, sistemas: c.sistemas.map((s) => { const x = itemDe(s), suyas = V.filter((v) => v.sistema === s); return { x, v: vivoDe(x, ahora), proxima: [...suyas].reverse().find((v) => v.estado === 'programada' || v.estado === 'en_curso') ?? null, ultima: ultimaDe(s, S, ahora), contrato: K.find((k) => k.sistema === s) ?? null, debe: porCobrar(F).filter((f) => f.sistema === s) } }), lotes: c.lotes.map((s) => ({ x: itemDe(s), q: Q.find((q) => q.sistema === s) ?? null })), kwp: c.sistemas.reduce((a, s) => a + itemDe(s).kwp, 0), P: pendienteDe(c, S, ahora, plata), visitas: V, cotizaciones: Q, facturas: F, contratos: K, cuentas, linea }
}
/** Los primeros de mes de la línea, con su sitio en días. Enero lleva su año. */
export const MESES_LINEA = Array.from({ length: 19 }, (_, i) => { const m = i - 12, dia = Math.round((Date.UTC(2027, m, 1) - Date.UTC(2027, 0, 12)) / 864e5), f = new Date(Date.UTC(2027, m, 1)); return { dia, t: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][f.getUTCMonth()]!, anio: f.getUTCMonth() === 0 ? f.getUTCFullYear() : undefined } }).filter((q) => q.dia >= DESDE && q.dia < HASTA)
