import type { Api } from '@electsun/contratos'
import { ahoraDe, vanDato } from '../fuentes/real/adaptar/dia.ts'
import { avisoFlota, bateriaDe, citasDe, cuandoEs, deMedias, estadoFlota, fuenteFlota, jornadaDe, normalDe, semillaDe, serieHoy, TIPO, vence, VIA, viva, type Cita, type EstadoFlota, type Fuente } from '../fuentes/real/adaptar/flota.ts'
import { estadoConCaso, parado } from '../fuentes/real/adaptar/caso.ts'
import { llevarDe } from '../fuentes/real/adaptar/llevar.ts'
import { sistemaDeFicha } from '../fuentes/real/adaptar/sistema.ts'
import { corta, deTs } from '../fuentes/real/adaptar/tiempo.ts'
import { alPublicar, cambiar, deCampo, hora, leer, mandar, quien } from '../fuentes/real/tienda.ts'
import { balance, HAY, N, num, ponerViva, pos, type Curva, type Dia, type EscenaId, type Planta, type Tipo, type Van } from './modelo.ts'
import type { Tramo } from './dicho.ts'
import { caidoDe, diaDeSistema, fichaDe, SIN_SISTEMA, ponerSistemas, sueltoDesde, ultimaDe, type Estado, type Sistema } from './sistemas.ts'

export type { EstadoFlota, Fuente }
export interface Item {
  id: string; nombre: string; sector: string; provincia: string; lat: number; lon: number; escena: EscenaId; tipo: Tipo; kwp: number; cliente: string
  estado: EstadoFlota; asunto?: string; /** Desde cuándo pasa lo de `asunto`. Nulo: no se sabe. */ avisoDesde?: string | null; planta: Planta; inversor: string
  /** Nula mientras no haya días suficientes para calcularla. */
  salud: number | null
  /** Recién instalado: hora de hoy desde la que hay lecturas. Negativa si empezó otro día; infinita si aún no ha leído. */
  desde?: number
  /** Días que faltan; `NaN` si no se sabe. */
  garantia: number; proxima: number | null
  /** Tiene foto de su instalación. */
  foto: boolean
  /** Lo que falla, cuando no es un string: el inversor no convierte nada. */
  averia?: 'inversor'
  /** No tiene Electsun Link ni ha leído nunca: no hay lecturas ni las va a haber hasta que se le ponga uno. */
  sinLink?: boolean
}
/** Lo último que dijo `/flota`. */
export let DATOS: Api.Flota | undefined
export let FLOTA: Item[] = []
const FALTA_INVERSOR = '—'
const sinMonitoreo = (q: Api.SistemaFlota) => q.monitoreo === null && !q.ultimaLectura
function itemDe(q: Api.SistemaFlota, f: Api.Flota): Item {
  const lista = fichaDada(q.id), p = lista ? lista.puesta : q.puesta, av = avisoFlota(f, q), bat = lista?.sistema.almacenamientoKwh ?? q.almacenamientoKwh ?? bateriaDe(q), primera = p?.primeraLectura ? deTs(p.primeraLectura, q.zonaHoraria ?? hora.zona) : null
  return {
    id: q.id, nombre: q.nombre, sector: q.sector, provincia: q.provincia ?? 'Sin provincia', lat: q.latitud, lon: q.longitud, escena: q.escena, tipo: q.tipo, kwp: q.potenciaKwp ?? NaN, cliente: q.cliente ?? 'Sin cliente',
    estado: estadoFlota(q), asunto: av.asunto, avisoDesde: av.desde, ...estadoConCaso(estadoFlota(q), lista), inversor: q.inversor?.modelo ?? lista?.sistema.equipos.find((e) => e.tipo === 'inversor')?.modelo ?? FALTA_INVERSOR, salud: q.salud,
    desde: p ? (primera ? primera.h - (hora.dia - primera.dia) * 24 : Infinity) : undefined, garantia: vence(f.vencimientos.garantias, q.id, hora.dia) ?? NaN, proxima: vence(q.mantenimiento ? [{ sistemaId: q.id, vence: q.mantenimiento }] : f.vencimientos.mantenimientos, q.id, hora.dia), foto: !!q.foto,
    planta: { kwp: q.potenciaKwp ?? NaN, inversorKw: lista?.sistema.potenciaInversorKw ?? q.inversor?.potenciaKw ?? NaN, bateriaKwh: bat, tipo: q.tipo, reserva: lista?.sistema.reservaPct ?? undefined, consumo: NaN, semilla: semillaDe(q.id), nubes: q.situacion.nubosidad ?? undefined },
    ...(sinMonitoreo(q) ? { sinLink: true, asunto: 'Sin Electsun Link', avisoDesde: null } : {}), averia: lista && parado(lista, hora.ms) ? 'inversor' as const : undefined,
  }
}
/** La ficha, solo si ya se había pedido: recorrer la flota no baja la de todos. */
const pedidas = new Set<string>()
const fichaDada = (id: string) => (pedidas.has(id) ? fichaDe(id) : undefined)
const conFicha = (id: string) => { pedidas.add(id); return fichaDe(id) }
alPublicar(() => {
  if (!quien.yo) { DATOS = undefined; FLOTA = []; pedidas.clear(); ponerSistemas([]); return }
  DATOS = leer('flota', {}, 60_000); const f = DATOS
  FLOTA = f ? f.sistemas.map((q) => itemDe(q, f)) : []
  // El cliente mira los suyos enteros; quien los atiende, la lista.
  ponerSistemas(deCampo() ? [] : FLOTA.map(sistemaDe))
})
/** Ya contestó y no tiene ninguno. Mientras carga, no. */
export const sinSistemas = (): boolean => DATOS?.sistemas.length === 0
/** La hora de cada sistema es la suya. */
export const zonaDe = (id: string) => crudo(id)?.zonaHoraria ?? hora.zona
/** La agenda y lo que hoy ya se cerró, que el servidor manda aparte. */
export const visitasDe = (f: Api.Flota): Api.VisitaResumen[] => { const L = new Map(f.agenda.map((v) => [v.id, v])); for (const v of f.hechas ?? []) L.set(v.id, v); return [...L.values()] }
const crudo = (id: string) => DATOS?.sistemas.find((q) => q.id === id)

/** Un sistema del que solo se sabe el nombre, mientras llega la lista. */
export const SIN_ITEM: Item = { id: '', nombre: '—', sector: '', provincia: '', lat: 18.7, lon: -70.2, escena: 'casa', tipo: 'hibrido', kwp: NaN, cliente: '', estado: 'bien', planta: SIN_SISTEMA.planta, inversor: '—', salud: null, garantia: NaN, proxima: null, foto: false }
export const itemPor = (id: string | null | undefined) => FLOTA.find((x) => x.id === id)
export function diaFlota(x: Item, _ahora: number): Dia { if (x.id) conFicha(x.id); return diaDeSistema(x.id) }

export interface Vivo { /** Falta algún inversor: `pv` es lo que suman los demás. */ van?: Van | null; vanHoy?: Van | null; pv: number | null; soc: number | null; casa: number | null; hoy: number | null; /** Los últimos siete días contra lo normal de la época. */ rinde: number | null; serie: Curva; esperado: Curva; kwhKwp: number | null
  /** Lo que gastan los inversores que se leen, si falta alguno: `casa` va nula. */ vanCasa?: Van | null; /** `casa` sale de una cuenta, no de un contador: va con «≈». */ casaCalculada?: boolean
  /** De dónde sale ahora la energía, y para cuántas horas da la batería sin red. Nulos si no se sabe o lo que hay ya es viejo. */ fuente: Fuente | null; dura: number | null }
const NADA: Curva = Array<number | null>(N).fill(null)
let vivos = new Map<string, Vivo>(), cuando = -1
/** Lo que dijo la lista de «ahora» deja de serlo al rato, si no vuelve a llegar (sin señal, por ejemplo). */
const reciente = (f: Api.Flota) => hora.ms - Date.parse(f.ts) < 15 * 60_000
export function vivoDe(x: Item, _ahora: number): Vivo {
  if (cuando !== hora.version) { vivos = new Map(); cuando = hora.version }
  let r = vivos.get(x.id); if (r) return r
  const q = crudo(x.id), f = DATOS
  if (!q || !f) r = { pv: null, soc: null, casa: null, hoy: null, rinde: null, serie: NADA, esperado: NADA, kwhKwp: null, fuente: null, dura: null }
  else {
    // Si se está mirando ese sistema, manda su última lectura: la misma cifra en la lista y en su ficha.
    const L = viva(q), v = x.estado === 'sindatos' || !reciente(f) ? { ...L, pv: null, casa: null, soc: null } : L, u = fichaDada(x.id) ? ultimaDe(x.id) : null, a = u?.vale ? ahoraDe(u.l, hora.h) : null, d = a ? diaDeSistema(x.id) : null, entera = d && d.pv.some((p) => p !== null) ? d : null
    const dice = x.estado !== 'sindatos' && reciente(f) && !q.situacion.deducida
    const van: Van | null = a ? (a.pv === null ? a.van?.pv ?? null : null) : v.pv === null && x.estado !== 'sindatos' && reciente(f) ? vanDato(q.produccionW, 1e-3) : null, vanHoy = (entera?.contador ? entera.contador.sol : v.hoy) === null ? entera?.contador?.vanSol ?? vanDato(q.hoyKwh) : null
    r = { van, vanHoy, pv: (a ? a.pv : v.pv) ?? van?.v ?? null, soc: a ? a.soc : v.soc, casa: a ? a.casa : v.casa, hoy: entera?.contador?.sol ?? v.hoy ?? vanHoy?.v ?? null, rinde: v.rinde, serie: entera ? entera.pv : serieHoy(q, f.ts, hora.zona, hora.h), esperado: entera ? entera.esperado : q.dia ? normalDe(q.dia.esperadoKw) : NADA, kwhKwp: null, vanCasa: (a ? a.casa : v.casa) !== null || !dice ? null : a ? a.van?.casa ?? null : vanDato(q.consumoW, 1e-3),
      casaCalculada: a ? !!u?.l.cargaCalculada : q.consumoW.valor !== null && q.consumoW.tipo !== 'medido',
      fuente: dice ? fuenteFlota(q) : null, dura: !dice || q.situacion.autonomiaMin === null ? null : q.situacion.autonomiaMin / 60 }
    r.kwhKwp = r.hoy === null || r.vanHoy || !x.kwp ? null : r.hoy / x.kwp
  }
  vivos.set(x.id, r); return r
}
/**
 * Producción contra lo esperado hasta el paso `i`. Con el total del contador manda él: un tramo sin leer no quita nada de lo que
 * se produjo. Un aislado va por tramos, para saltarse los de batería llena. La suma de parte de los inversores no se compara,
 * ni un día al que le falta el pronóstico de alguna hora: un rato de la tarde no juzga el día.
 */
export function rindeHasta(x: Item, d: Dia, i = N) {
  const c = d.contador; if ((c && c.sol === null && c.vanSol) || d.esperado.slice(0, i).includes(null)) return null
  let a = 0, b = 0
  if (x.tipo !== 'aislado' && typeof c?.sol === 'number') { for (let k = 0; k < i; k++) b += d.esperado[k] ?? 0; return b / 6 > 0.5 ? c.sol / (b / 6) : null }
   for (let k = 0; k < i; k++) { const v = d.pv[k], e = d.esperado[k]; if (v === null || v === undefined || e === null || e === undefined || (x.tipo === 'aislado' && (d.soc[k] ?? 0) > 95)) continue; a += v; b += e } return b > 3 ? a / b : null }
/**
 * La suma de todos. Lo esperado es lo de los sistemas que están hablando: de uno callado no se sabe si produce menos.
 * De aquí en adelante, lo de un día normal en la misma proporción. `capacidad`: la de las baterías que dicen su carga.
 */
export function totalFlota(ahora: number) {
  const f = DATOS, r = f?.resumen, D = f?.dia, viene = !!f && reciente(f), kw = (d: Api.Dato | undefined) => (d?.valor == null || !viene ? null : d.valor / 1000), ya = kw(r?.produccionW), gasta = kw(r?.consumoW)
  if (!f || !r || !D) return { pv: [...NADA], esperado: NADA, casa: NADA, ahora: ya, incompletos: ya === null ? 0 : r?.incompletos ?? 0, hoy: r?.hoyKwh.valor ?? null, gasta, kwp: r?.potenciaKwp.valor ?? NaN, almacen: NaN, capacidad: NaN }
  const pv = deMedias(D.pvKw, hora.h, ya), casa = deMedias(D.consumoKw, hora.h, gasta), k = D.esperadoConDatosKw.findLastIndex((v) => v !== null && v > 0), parte = k >= 0 && D.esperadoKw[k] ? D.esperadoConDatosKw[k]! / D.esperadoKw[k]! : 1
  const esperado = normalDe(D.esperadoKw.map((v, i) => (v === null ? null : i <= k ? D.esperadoConDatosKw[i] ?? (v > 0 ? null : 0) : v * parte)))
  ponerViva(pv, ahora, ya); ponerViva(casa, ahora, gasta)
  return { pv, esperado, casa, ahora: ya, /** De cuántos sistemas falta algún inversor: la suma lleva lo que se sabe de ellos. */ incompletos: ya === null ? 0 : r.incompletos ?? 0, hoy: r.hoyKwh.valor, gasta, kwp: r.potenciaKwp.valor ?? NaN, almacen: viene ? r.almacenadoKwh?.valor ?? NaN : NaN, capacidad: r.capacidadLeidaKwh ?? NaN }
}
export const NOMBRE_ESTADO: Record<EstadoFlota, string> = { bien: 'Bien', aviso: 'Aviso', falla: 'Falla', sinluz: 'Sin red eléctrica', sindatos: 'Sin datos' }
/** Como se dice en una etiqueta corta: quien no tiene Link no está callado, está sin monitoreo. */
export const nombreEstado = (x: Item) => (x.sinLink ? 'Sin monitoreo' : NOMBRE_ESTADO[x.estado])

// ── Jornada del técnico ──
/** `km`: desde la parada anterior; nulo en la primera, que sale de donde esté cada quien. `visita`: la de la API. */
export interface Parada { item: Item; hora: number; dura: number; tipo: 'Preventiva' | 'Correctiva' | 'Puesta en marcha'; km: number | null; lleva: { id: string; nombre: string; n: number; pieza?: boolean; listo?: boolean; visita?: string }[]; visita?: string; /** Del día calculado (`jornada.ts`): cuál visita es, si la hora está marcada o estimada y cómo va. */ id?: string; real?: boolean; estado?: 'hecha' | 'camino' | 'sitio' | 'falta' | 'no'; tarde?: number; dicho?: Tramo | null }
/** Las de quien está dentro, y las de todos. */
let CITAS: Cita[] = [], TODAS: Cita[] = []
export let JORNADA: Parada[] = []
export let MANANA: Parada[] = []
const pedida = new Set<string>()
type EnAgenda = Api.Flota['agenda'][number]
const enAgenda = (v: Api.VisitaResumen): EnAgenda | undefined => ('llevar' in v ? v as EnAgenda : undefined)
function paradaDe(c: Cita): Parada {
  const v = c.v, x = itemPor(v.sistemaId) ?? { ...SIN_ITEM, id: v.sistemaId, nombre: v.sistema, sector: v.sector, cliente: v.contacto?.nombre ?? '', lat: v.contacto?.latitud ?? SIN_ITEM.lat, lon: v.contacto?.longitud ?? SIN_ITEM.lon }
  const e = pedida.has(v.id) ? leer('visita', { id: v.id }, 5 * 60_000) : undefined
  return { item: x, hora: c.hora, dura: c.dura ?? NaN, tipo: TIPO[v.tipo], km: v.tramo?.km ?? null, visita: v.id, lleva: (e?.llevar ?? enAgenda(v)?.llevar ?? []).map((l) => ({ ...llevarDe(l), listo: l.listo, visita: v.id })) }
}
alPublicar(() => {
  const L = DATOS ? visitasDe(DATOS) : []; CITAS = citasDe(L, zonaDe, hora.dia, quien.yo?.rol === 'tecnico' ? quien.yo.id : null); TODAS = citasDe(L, zonaDe, hora.dia); if (!DATOS) pedida.clear()
  JORNADA = CITAS.filter((c) => c.dia === hora.dia).map(paradaDe); MANANA = CITAS.filter((c) => c.dia === hora.dia + 1).map(paradaDe)
})
/** En línea recta por 1,3: siempre con «≈». */
export const kmEntre = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => { const g = Math.PI / 180, x = (b.lon - a.lon) * g * Math.cos(((a.lat + b.lat) / 2) * g), y = (b.lat - a.lat) * g; return Math.max(1, Math.round(Math.hypot(x, y) * 6371 * 1.3)) }
/** Abre el mapa del teléfono; en escritorio, el de la web. */
export const comoLlegar = (x: Item) => `https://www.google.com/maps/dir/?api=1&destination=${x.lat},${x.lon}`
export interface Agenda { lista: Parada[]; k: number; /** La que toca. Nula: no hay visitas por delante. */ p: Parada | null; /** La que toca no es de hoy. */ manana: boolean; /** «hoy», «mañana», «el lunes»… */ cuando: string; enCurso: boolean; faltan: number; /** No hay ninguna por delante. */ nada?: boolean }
/** La visita que toca: la que está en curso, la siguiente de hoy o la primera del próximo día con visitas. */
export function agendaDe(_ahora: number): Agenda {
  const D = enlace.jornada?.(); if (D) return D
  const j = jornadaDe(CITAS, hora.dia); if (!j) return { lista: [], k: 0, p: null, manana: false, cuando: 'hoy', enCurso: false, faltan: NaN, nada: true }
  // Qué llevar viene en la agenda. Si el servidor no lo mandó, se pide la visita, y solo las del día que se enseña.
  j.citas.forEach((c) => { if (!enAgenda(c.v)) pedida.add(c.v.id) })
  const lista = j.citas.map(paradaDe), c = j.citas[j.k]!
  return { lista, k: j.k, p: lista[j.k]!, manana: j.dia > hora.dia, cuando: cuandoEs(j.dia, hora.dia), enCurso: c.enCurso, faltan: c.hora + (j.dia - hora.dia) * 24 - hora.h }
}
/** Marca algo como ya cargado. Se ve al momento; si el servidor no lo acepta, vuelve a como estaba. `visita`: una, o varias con comas si lo mismo sirve para todas. */
export function marcarLleva(visita: string, id: string, listo: boolean): Promise<string | null> {
  if (visita.includes(',')) return Promise.all(visita.split(',').map((v) => marcarLleva(v, id, listo))).then((r) => r.find((m) => m) ?? null)
  // El técnico lo marca sin esperar a que haya señal.
  if (enlace.lleva?.(visita, id, listo)) return Promise.resolve(null)
  const pon = <V extends { llevar?: Api.ItemLlevar[] | null }>(v: V): V => ({ ...v, llevar: v.llevar?.map((l) => (l.id === id ? { ...l, listo } : l)) ?? null }), a = cambiar('visita', { id: visita }, pon), b = cambiar('flota', {}, (f) => ({ ...f, agenda: f.agenda.map((v) => (v.id === visita ? pon(v) : v)) })), atras = () => { b(); a() }
  return mandar('prepararVisita', { id: visita, entrada: { llevar: { [id]: { listo } } } }).then(() => null, (e: unknown) => { atras(); return e instanceof Error ? e.message : 'No se pudo guardar.' })
}
/** Con qué corre la casa en este momento: lo que más pone entre sol, batería y calle. */
export function fuenteDe(x: Item, _h: number): Fuente | null { const q = crudo(x.id); return q && x.estado !== 'sindatos' ? fuenteFlota(q) : null }

/** El Electsun Link de cada sistema. */
export interface LinkItem { enLinea: boolean; via: 'Wi-Fi' | 'Ethernet' | 'LTE' | null; dbm: number | null; llegan: number | null; hace: string }
export function linkDeItem(x: Item): LinkItem {
  const q = crudo(x.id), m = fichaDada(x.id)?.sistema.monitoreo ?? q?.monitoreo, p = m?.llegaron?.dias30 ?? m?.llegaron?.hoy, enLinea = m ? m.enLinea : x.estado !== 'sindatos' && !!q?.ultimaLectura, seg = q?.ultimaLectura ? (hora.ms - Date.parse(ultimaDada(x.id) ?? q.ultimaLectura)) / 1000 : NaN
  return { enLinea, via: m?.salida ? VIA[m.salida] ?? null : null, dbm: m?.senalDbm ?? null, llegan: p === null || p === undefined ? null : p * 100, hace: hace(seg) }
}
const ultimaDada = (id: string) => (pedidas.has(id) ? ultimaDe(id)?.l.ts : undefined)
/** Cuántas horas lleva lo que le pasa. Nulo: no se sabe. */
export const avisoHace = (x: Item, _ahora: number): number | null => (x.avisoDesde ? Math.max(0, (hora.ms - Date.parse(x.avisoDesde)) / 36e5) : null)
/** «8 s», «44 min», «3 h» o «2 días». */
export const hace = (seg: number) => (!Number.isFinite(seg) ? '—' : seg < 90 ? `${Math.max(1, Math.round(seg))} s` : seg < 5400 ? `${Math.round(seg / 60)} min` : seg < 172_800 ? `${Math.round(seg / 3600)} h` : `${Math.round(seg / 86_400)} días`)

/** Un sistema de la flota con la misma forma que los del cliente: así la casa viva y las gráficas sirven igual. */
/** Un string caído se dibuja como falla aunque el servidor lo dé solo como aviso: lo que cambia es cómo se ve la casa, no la etiqueta. */
export const estadoDe = (x: Item): Estado => (x.estado === 'falla' || x.estado === 'sinluz' || x.estado === 'sindatos' ? x.estado : fichaDada(x.id) && caidoDe(sistemaDe(x)) >= 0 ? 'falla' : 'normal')
let hechos = new Map<string, Sistema>(), deCuando = -1
export function sistemaDe(x: Item): Sistema {
  if (deCuando !== hora.version) { hechos = new Map(); deCuando = hora.version }
  let s = hechos.get(x.id)
  if (!s) {
    const f = x.id ? conFicha(x.id) : undefined, nubes = x.estado === 'falla' || x.estado === 'sindatos' ? 0.2 : x.planta.nubes ?? 0.2
    s = f ? sistemaDeFicha(f, hora.dia, x.planta.semilla, nubes) : { ...SIN_SISTEMA, id: x.id, nombre: x.nombre, sector: x.sector, escena: x.escena, tipo: x.tipo, planta: { ...x.planta, nubes } }
    const t = sueltoDesde(x.id); s = { ...s, desde: x.desde, sinLink: x.sinLink, suelto: t === null ? undefined : Math.max(0, (hora.ms - t) / 36e5) }; hechos.set(x.id, s)
  }
  return s
}
/** Lo último que pasó. `dia`: si no fue hoy, cuándo. */
export interface Actividad { h: number; que: string; quien: string; texto: string; ayer: boolean; id?: string; dia?: string }
export const actividadDe = (_ahora: number): Actividad[] => (DATOS?.actividad ?? []).slice(0, 8).map((a) => {
  const t = deTs(a.ts, zonaDe(a.sistemaId)), d = hora.dia - t.dia, que = a.tipo === 'visita' ? 'visita' : a.tipo === 'solicitud' ? 'cotizacion' : a.asunto === 'apagon' ? 'sinluz' : a.asunto === 'sin_conexion' ? 'sindatos' : a.asunto === 'suelto_de_calle' ? 'suelto' : 'falla'
  return { h: t.h, que, quien: a.sistema, id: a.sistemaId, texto: a.texto, ayer: d > 0, dia: d === 0 ? undefined : d === 1 ? 'ayer' : corta(t.dia, false) }
})
/** Cuánto lleva callado un Link, en horas. `NaN`: nunca habló. */
export const calladoHace = (_ahora: number, x?: Item) => { const u = x && crudo(x.id)?.ultimaLectura; return u ? (hora.ms - Date.parse(u)) / 36e5 : NaN }
export { num, pos, balance, HAY }
/** Días que faltan para la próxima visita: la de la agenda manda sobre el mantenimiento que toca. */
export const proximaDe = (x: Item): number | null => enlace.proxima?.(x) ?? x.proxima
const suya = (x: Item) => TODAS.find((c) => c.v.sistemaId === x.id && !c.hecha && c.dia >= hora.dia)
export const enlace: { proxima: ((x: Item) => number | null) | null; tipo: ((x: Item) => string | null) | null; hecha: ((x: Item, ahora: number) => boolean) | null; /** El día del técnico, con lo que ya marcó (`trabajos.ts`). */ jornada: (() => Agenda | null) | null; /** Marca algo como cargado por la cola. Falso: no es de un técnico. */ lleva: ((visita: string, id: string, listo: boolean) => boolean) | null } = {
  proxima: (x) => { const c = suya(x); return c ? c.dia - hora.dia : null }, tipo: (x) => { const c = suya(x); return c ? TIPO[c.v.tipo] : null }, hecha: null, jornada: null, lleva: null,
}
