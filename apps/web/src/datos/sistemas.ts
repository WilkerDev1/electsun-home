import type { Api } from '@electsun/contratos'
import { diaDeHistoria, diaVacio, esperadoDe, valor, ahoraDe, aTramos } from '../fuentes/real/adaptar/dia.ts'
import { serieHoy, viva as deLista } from '../fuentes/real/adaptar/flota.ts'
import { clavesDe, entradasDe, lecturasDeAhora, lecturasDeCurvas, limiteDeFicha, limitesDeFicha, nominalDe, panelDeEntrada, textoPanelesDe, type Entrada } from '../fuentes/real/adaptar/sistema.ts'
import { deTs, diaDe, fechaDe, medianoche, msDe } from '../fuentes/real/adaptar/tiempo.ts'
import { alPublicar, hora, leer, vivas } from '../fuentes/real/tienda.ts'
import type { Tramo } from './dicho.ts'
import { en, ETA, horaDe, N, ponerViva, sol, type Apagon, type Curva, type Dia, type EscenaId, type Planta, type Tipo } from './modelo.ts'

export type Estado = 'normal' | 'sinluz' | 'falla' | 'sindatos'
/** `cat`: su ficha del catálogo; de ahí sale la foto. */
export interface Equipo { id: 'paneles' | 'inversor' | 'bateria' | 'medidor' | 'link'; cat?: string; nombre: string; marca: string; modelo: string; cantidad: number; garantia: number; de: number; /** El de la API. */ uuid?: string }
export interface Sistema {
  id: string; nombre: string; sector: string; escena: EscenaId; tipo: Tipo; planta: Planta; tarifa: number; costo: number; ahorrado: number
  salud: { total: number; partes: { id: string; nombre: string; valor: number }[] }; ciclos: number; soh: number
  equipos: Equipo[]; apagones: Apagon[]; visita: { dia: number; mes: string; semana: string; dicho?: Tramo; hora: number; tecnico: string }; contrato: { nombre: string; vence: string; queda: number }
  desde?: number; calor?: number; flojo?: number
  /** Lo que mide el inversor por separado: una fila por entrada, no por string. */
  entradas?: Entrada[]
  /** Con el estado «falla»: lo que está parado es el inversor, no un string. */
  averia?: 'inversor'; sinLink?: boolean
}
export interface Panel { w: number | null; voc: number | null; isc: number | null; vmp: number | null; imp: number | null }
export interface Limites { vMax: number | null; mppt: [number, number] | null; aMax: number | null; /** El string más largo, abierto. */ vPanel?: number | null }
/** Número del día de hoy donde está el sistema. */
export let HOY = 0
const EQ = (id: Equipo['id'], nombre: string): Equipo => ({ id, nombre, marca: '', modelo: '', cantidad: NaN, garantia: NaN, de: NaN })
/** Un sistema del que aún no se sabe nada. */
export const SIN_SISTEMA: Sistema = { id: '', nombre: '', sector: '', escena: 'casa', tipo: 'hibrido', tarifa: NaN, costo: NaN, ahorrado: NaN, planta: { kwp: NaN, inversorKw: NaN, bateriaKwh: 0, tipo: 'hibrido', consumo: NaN, semilla: 1 }, salud: { total: NaN, partes: [] }, ciclos: NaN, soh: NaN, equipos: [EQ('paneles', 'Paneles'), EQ('inversor', 'Inversor')], apagones: [], visita: { dia: NaN, mes: '', semana: '', hora: NaN, tecnico: '' }, contrato: { nombre: '', vence: '', queda: NaN } }
/** Los sistemas del cliente. Un técnico no tiene: los suyos están en `FLOTA`. */
export let SISTEMAS: Sistema[] = [SIN_SISTEMA]
alPublicar(() => { HOY = hora.dia })

// ── Lo que se sabe de un sistema ──
const UUID = /^[0-9a-f-]{36}$/
export const fichaDe = (id: string): Api.FichaSistema | undefined => (UUID.test(id) ? leer('fichaSistema', { id }, 60_000) : undefined)
/** La última lectura que se conoce, y si es de ahora mismo. Con el Link caído no lo es, por reciente que sea, salvo que haya llegado después de saberlo. */
export function ultimaDe(id: string): { l: Api.Lectura; vale: boolean } | null {
  const f = fichaDe(id), v = vivas.get(id), l = v && (!f?.lectura || v.ts > f.lectura.ts) ? v : f?.lectura ?? v; if (!l) return null
  const mudo = !!f && (f.sistema.monitoreo?.enLinea === false || f.sistema.situacion.tono === 'sin_datos') && l.ts <= f.ts
  return { l, vale: !mudo && !l.antigua && hora.ms - Date.parse(l.ts) < 15 * 60_000 }
}
/** Mientras llega la ficha, lo que la lista ya sabe: así no se enseña «—» en una cifra que está al lado. Nulo si ya hay lectura o si la de la lista es vieja. */
function semillaDe(id: string): { d: Partial<Dia>; ya: { h: number; pv: number | null; casa: number | null; bateria: null; calle: null; soc: number | null } } | null {
  if (!UUID.test(id) || fichaDe(id) || vivas.has(id)) return null
  const f = leer('flota', {}, 60_000), s = f?.sistemas.find((q) => q.id === id); if (!f || !s?.ultimaLectura || s.estado === 'sin_conexion' || s.estado === 'sin_datos' || s.monitoreo?.enLinea === false || hora.ms - Date.parse(s.ultimaLectura) > 15 * 60_000) return null
  const v = deLista(s); return { ya: { h: hora.h, pv: v.pv, casa: v.casa, bateria: null, calle: null, soc: v.soc }, d: { pv: serieHoy(s, f.ts, hora.zona, hora.h), contador: { sol: v.hoy, casa: null, entregada: null, comprada: null, carga: null, descarga: null, origen: null } } }
}
const SEMBRADO = new WeakSet<Dia>()
/** Hora de hoy hasta la que hay lecturas; 0 si hoy no ha llegado ninguna. */
export function finDe(id: string, estado: Estado): number {
  if (estado !== 'sindatos') return hora.h
  const u = ultimaDe(id); if (!u) return 0
  const t = deTs(u.l.ts, hora.zona); return t.dia === hora.dia ? Math.min(hora.h, t.h) : 0
}
interface De { id: string; dia: number }
/** De qué sistema y de qué día es una curva: así las lecturas de ayer salen de las series de ayer. */
const ORIGEN = new WeakMap<Dia, De>()
let memoria = new Map<string, Dia>(), cuando = -1
/** El día de un sistema, hoy por defecto, con lo que haya llegado. */
export function diaDeSistema(id: string, dia = hora.dia): Dia {
  if (cuando !== hora.version) { memoria = new Map(); cuando = hora.version }
  const k = `${id}|${dia}`; let d = memoria.get(k); if (d) return d
  if (!id) d = diaVacio()
  else {
    const f = fichaDe(id), hoy = dia === hora.dia, fecha = fechaDe(dia), h = leer('historia', { id, consulta: { periodo: 'dia', fecha } }, hoy ? 5 * 60_000 : 3_600_000), u = hoy ? ultimaDe(id) : null
    const e = hoy && f ? esperadoDe(fecha, hora.zona, f.sistema.latitud, f.sistema.longitud, leer('pronostico', { id }, 30 * 60_000), valor(f.hoy.esperadoKwh), f.sistema.monitoreo?.origen === 'real') : null
    const q = hoy && !u ? semillaDe(id) : null
    d = diaDeHistoria(h, fecha, hora.zona, e, u?.vale ? ahoraDe(u.l, hora.h) : h ? q?.ya ?? null : null)
    if (q && !h) { d = { ...diaDeHistoria(undefined, fecha, hora.zona, null, q.ya), ...q.d }; d.pv = d.pv.slice(); ponerViva(d.pv, q.ya.h, q.ya.pv) }
    if (q) SEMBRADO.add(d)
    // Callado, los kWh de hoy siguen siendo los del contador hasta su última lectura.
    if (u && !u.vale) { const t = deTs(u.l.ts, hora.zona); if (t.dia === dia) d.hasta = Math.floor(t.h * 6) }
  }
  ORIGEN.set(d, { id, dia }); memoria.set(k, d); return d
}
export const hoyDe = (s: Sistema, _estado: Estado, _ahora: number): Dia => diaDeSistema(s.id)
export const ayerDe = (s: Sistema): Dia => diaDeSistema(s.id, hora.dia - 1)

export interface Momento { hora: number; pv: number | null; casa: number | null; bateria: number | null; calle: number | null; soc: number | null; estimado: boolean; sinLuz: boolean }
/** Lo de una hora. Más allá de ahora solo hay lo que se espera del sol: lo demás no se inventa. */
export function momentoDe(d: Dia, h: number, ahora: number, estado: Estado): Momento {
  const o = ORIGEN.get(d), fin = o && estado === 'sindatos' ? finDe(o.id, estado) : ahora
  if (h > ahora + 0.09) return { hora: h, pv: en(d.esperado, h), casa: null, bateria: null, calle: null, soc: null, estimado: true, sinLuz: false }
  // Lo de ahora solo lo dice una lectura de ahora: la de hace un rato está en la curva, no en la cifra grande.
  if (h > fin + 0.09 || (o?.id && o.dia === hora.dia && Math.abs(h - ahora) < 0.02 && !ultimaDe(o.id)?.vale && !SEMBRADO.has(d))) return { hora: h, pv: null, casa: null, bateria: null, calle: null, soc: null, estimado: false, sinLuz: h === ahora && estado === 'sinluz' }
  // La calle cortada ahora la dice la situación, antes de que el tramo se cierre.
  return { hora: h, pv: en(d.pv, h), casa: en(d.casa, h), bateria: en(d.bateria, h), calle: en(d.calle, h), soc: en(d.soc, h), estimado: false, sinLuz: h === ahora ? estado === 'sinluz' : !!d.sinLuz[Math.min(N - 1, Math.round(h * 6))] }
}
/** Cuánto dura la batería, según el servidor. Solo vale para ahora: no se calcula para otra hora. */
export function autonomia(s: Sistema, _d: Dia, h: number) { const f = fichaDe(s.id), m = f?.sistema.situacion.autonomiaMin; return m === null || m === undefined || Math.abs(h - hora.h) > 0.05 ? null : m / 60 }
/** A qué hora se llenaría si sigue entrando lo de ahora. */
export function llena(d: Dia, h: number): number | null { const o = ORIGEN.get(d), s = o && fichaDe(o.id)?.sistema.almacenamientoKwh, soc = en(d.soc, h), kw = en(d.bateria, h); if (!s || soc === null || kw === null || kw > -0.05) return null; const t = h + (((100 - soc) / 100) * s) / (-kw * ETA); return t < 24 ? t : null }

// ── Lecturas ──
export interface StringL { nombre: string; n: number; serie?: number; /** Vatios de placa. */ placa?: number | null; v: number | null; a: number | null; kw: number | null; caido: boolean }
/** Lo que marca cada equipo a una hora. */
export interface L { strings: StringL[]; inversorTemp: number | null; disipadorTemp: number | null; inversorKw: number | null; bateriaV: number | null; bateriaA: number | null; bateriaTemp: number | null; celdaMax: number | null; celdaMin: number | null; celdaFria?: number | null; celdaCaliente?: number | null; calleV?: number | null; calleHz?: number | null }
export const entradasDeSistema = (s: Sistema): Entrada[] => s.entradas ?? entradasDe({ strings: [], equipos: [] })
/** Paneles de cada entrada del inversor. */
export const stringsDe = (s: Sistema) => entradasDeSistema(s).map((e) => e.n)
export const nombresDe = (s: Sistema) => entradasDeSistema(s).map((e) => e.nombre)
const casoString = (id: string) => fichaDe(id)?.casos.find((c) => c.clave === 'string_sin_corriente' && c.string)
/** La entrada que no da corriente, según el servidor; −1 si la falla no es de un string. */
export function caidoDe(s: Sistema) { const c = casoString(s.id); return c ? entradasDeSistema(s).findIndex((e) => e.mppt === c.string!.mppt) : -1 }
/** Desde qué hora de ese día está caída. */
const caidaDe = (id: string, dia: number) => { const c = casoString(id); if (!c?.desde) return c ? 0 : Infinity; const t = deTs(c.desde, hora.zona); return t.dia < dia ? 0 : t.dia > dia ? Infinity : t.h }
let curvas = new WeakMap<Dia, L[]>()
const VACIAS = new Map<string, Curva>()
/** Las curvas de todo lo que lee el inversor ese día, en tramos de 10 minutos. */
export function curvasDe(id: string, dia: number, E: Entrada[]): ReadonlyMap<string, Curva> {
  const u = ultimaDe(id); if (!u) return VACIAS
  const r = new Map<string, Curva>(), ini = medianoche(dia, hora.zona), hoy = dia === hora.dia, desde = new Date(ini).toISOString(), hasta = new Date(msDe(dia + 1, 0, hora.zona)).toISOString()
  for (const claves of clavesDe(E, (k) => k in u.l.valores)) {
    const q = leer('series', { id, consulta: { claves: claves.join(','), desde, hasta } }, hoy ? 5 * 60_000 : 3_600_000)
    if (q) for (const s of q.series) r.set(s.clave, aTramos(q.ts.map((ts, i) => ({ ts, v: s.valores[i] ?? null })), ini, (p) => p.v))
  }
  return r
}
const NADA = (E: Entrada[]): L => lecturasDeAhora(E, null, -1)
/** Las lecturas de un día entero. De ahí sale cualquier parámetro. */
export function lecturasDe(s: Sistema, d: Dia): L[] {
  let r = curvas.get(d); if (r) return r
  const o = ORIGEN.get(d), E = entradasDeSistema(s)
  if (!o?.id) r = Array.from({ length: N }, () => NADA(E))
  else {
    const C = curvasDe(o.id, o.dia, E), c = caidoDe(s), desde = caidaDe(o.id, o.dia), u = o.dia === hora.dia ? ultimaDe(o.id) : null, j = u?.vale ? Math.ceil(hora.h * 6) : N
    r = Array.from({ length: N }, (_, i) => (i > j ? NADA(E) : i === j ? lecturasDeAhora(E, u!.l, c) : lecturasDeCurvas(E, C, i, horaDe(i) >= desde ? c : -1)))
    // El tramo que acaba de cerrarse aún no está en las series.
    if (j < N && j > 1 && r[j - 1]!.strings.every((q) => q.v === null) && r[j - 1]!.inversorTemp === null) r[j - 1] = r[j]!
  }
  curvas.set(d, r); return r
}
export function lecturas(s: Sistema, d: Dia, h: number, estado: Estado): L {
  const o = ORIGEN.get(d), E = entradasDeSistema(s), u = o?.id && o.dia === hora.dia ? ultimaDe(o.id) : null
  if (o?.id && o.dia === hora.dia && Math.abs(h - hora.h) < 0.02) return lecturasDeAhora(E, u?.vale ? u.l : null, caidoDe(s))
  if (h > (o && estado === 'sindatos' && o.dia === hora.dia ? finDe(o.id, estado) : 24) + 0.09) return NADA(E)
  const T = lecturasDe(s, d), i = Math.min(N - 1, Math.max(0, Math.round(h * 6))); return T[i]!
}
/** Series de 24 h de cualquier parámetro, para las pistas con cursor común. */
export const serieDe = (s: Sistema, d: Dia, f: (l: L) => number | null, _estado: Estado): Curva => lecturasDe(s, d).map(f)

/** Límites del inversor, de su ficha técnica. Nulo lo que el catálogo no dice. */
export function limitesDe(s: Sistema): Limites { const f = fichaDe(s.id); return f ? limitesDeFicha(f) : { vMax: null, mppt: null, aMax: null } }
/** El umbral de una lectura: el de la ficha del equipo o el de seguridad. */
export const limiteDe = (id: string, clave: string) => { const f = fichaDe(id); return f ? limiteDeFicha(f, clave) : null }
/** Ficha del panel de una entrada, en condiciones de laboratorio. */
export const panelDe = (s: Sistema, i: number): Panel | null => panelDeEntrada(entradasDeSistema(s)[i])
export const textoPaneles = (s: Sistema, i: number) => textoPanelesDe(entradasDeSistema(s)[i])
/** La calle a una hora de hoy: lo que mide el inversor. */
export function calleDe(s: Sistema, h: number, sinLuz: boolean) {
  const d = diaDeSistema(s.id), l = lecturas(s, d, h, 'normal'), serie = lecturasDe(s, d).map((q) => q.calleV ?? null), V = serie.filter((v): v is number => v !== null && v > 60).sort((a, b) => a - b), tension = sinLuz ? 0 : l.calleV ?? null
  return { tension, min: V[0] ?? null, max: V.at(-1) ?? null, frecuencia: sinLuz ? 0 : l.calleHz ?? null, serie, nominal: nominalDe(fichaDe(s.id)?.red, V[Math.floor(V.length / 2)] ?? l.calleV ?? null) }
}

// ── Historia ──
export type HoraSol = { h: number; altura: number }
export const deNoche = (h: number) => sol(h).altura < -0.6
export function historiaDe(s: Sistema): { dias: DiaEnergia[]; calor: number[][] } { return { dias: diasDeEnergia(s.id), calor: [] } }
/** `k`: hace cuántos días. `perdida`, ausente: la API aún no dice, día por día, si la casa la contó el equipo o es una cuenta (`balance`). */
export interface DiaEnergia { k: number; pv: number | null; esperado: number | null; casa: number | null; comprada: number | null; cargada: number | null; sacada: number | null; entregada: number | null; perdida: number | null }
const DIARIAS = ['energia.hoy.pv', 'energia.hoy.carga', 'energia.hoy.importada', 'energia.hoy.exportada', 'energia.hoy.cargaBateria', 'energia.hoy.descargaBateria']
/** La energía de los últimos 30 días, del contador del equipo; hoy no va. */
export function diasDeEnergia(id: string): DiaEnergia[] {
  if (!id) return []
  const u = ultimaDe(id), claves = DIARIAS.filter((k) => u && k in u.l.valores), q = claves.length ? leer('series', { id, consulta: { claves: claves.join(','), intervalo: 'dia', desde: new Date(medianoche(hora.dia - 30, hora.zona)).toISOString(), hasta: new Date(medianoche(hora.dia, hora.zona)).toISOString() } }, 3_600_000) : undefined
  const r = leer('rendimiento', { id, consulta: { periodo: 'mes' } }, 3_600_000), R = new Map([...(r?.puntos ?? [])].map((p) => [diaDe(p.fecha), p])), M = leer('rendimiento', { id, consulta: { periodo: 'mes', fecha: fechaDe(hora.dia - 30) } }, 3_600_000); for (const p of M?.puntos ?? []) if (!R.has(diaDe(p.fecha))) R.set(diaDe(p.fecha), p)
  const de = (k: string) => { const s = q?.series.find((x) => x.clave === k); return new Map((q?.ts ?? []).map((ts, i) => [deTs(ts, hora.zona).dia, s?.valores[i] ?? null])) }
  const C = Object.fromEntries(DIARIAS.map((k) => [k, de(k)])) as Record<string, Map<number, number | null>>
  return Array.from({ length: 30 }, (_, i) => {
    const k = 30 - i, d = hora.dia - k, v = (n: string) => C[n]!.get(d) ?? null, pv = v('energia.hoy.pv') ?? R.get(d)?.kwh ?? null, casa = v('energia.hoy.carga'), comprada = v('energia.hoy.importada'), entregada = v('energia.hoy.exportada'), cargada = v('energia.hoy.cargaBateria'), sacada = v('energia.hoy.descargaBateria')
    return { k, pv, esperado: R.get(d)?.esperadoKwh ?? null, casa, comprada, cargada, sacada, entregada, perdida: null }
  })
}
export const mesesDe = (_s: Sistema): { mes: string; kwh: number; esperado: number; ahorro: number }[] => []

// ── Clima ── lo enseña la entrega del cliente
export type Cielo = 'despejado' | 'parcial' | 'nublado' | 'lluvia' | 'tormenta' | 'noche'
export interface Hora { h: number; temp: number; lluvia: number; cielo: Cielo }
export interface DiaClima { nombre: string; min: number; max: number; lluvia: number; cielo: Cielo; kwh: number; margen: number }
export function climaDe(_s: Sistema, h: number) { return { temp: NaN, sensacion: NaN, humedad: NaN, viento: NaN, rumbo: 0, nubes: NaN, uv: NaN, irradiancia: NaN, cielo: (sol(h).altura < -1 ? 'noche' : 'parcial') as Cielo, horas: [] as Hora[], dias: [] as DiaClima[] } }

// ── El Electsun Link ──
export function linkDe(s: Sistema, estado: Estado) { const f = fichaDe(s.id), m = f?.sistema.monitoreo; return { enLinea: m?.enLinea ?? estado !== 'sindatos' } }
