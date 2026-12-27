import type { Api } from '@electsun/contratos'
import { diaDeHistoria, diaVacio, esperadoDe, valor, ahoraDe, aTramos, vanDe } from '../fuentes/real/adaptar/dia.ts'
import { serieHoy, viva as deLista } from '../fuentes/real/adaptar/flota.ts'
import { clavesDe, entradasDe, lecturasDeAhora, lecturasDeCurvas, limiteDeFicha, limitesDeFicha, nominalDe, panelDeEntrada, textoPanelesDe, VIA, type Entrada } from '../fuentes/real/adaptar/sistema.ts'
import { rato } from '../fuentes/real/adaptar/historial.ts'
import { curvasDeInversores, enTramo, hastaDe, type CadaInversor } from '../fuentes/real/adaptar/inversores.ts'
import { conHora, deTs, diaDe, fechaDe, medianoche, msDe, nombreMes, partes } from '../fuentes/real/adaptar/tiempo.ts'
import { alPublicar, deCampo, hora, leer, visto, vivas } from '../fuentes/real/tienda.ts'
import type { Tramo } from './dicho.ts'
import { duracion, en, ETA, horaDe, N, num, ponerViva, reloj, sol, type Apagon, type Curva, type Dia, type EscenaId, type Planta, type Tipo, type Van, type VanAhora, vanEn } from './modelo.ts'

export type Estado = 'normal' | 'sinluz' | 'falla' | 'sindatos'
/** `cat`: su ficha del catálogo; de ahí sale la foto. */
export interface Equipo { id: 'paneles' | 'inversor' | 'bateria' | 'medidor' | 'link'; cat?: string; nombre: string; marca: string; modelo: string; cantidad: number; /** Con más de un modelo, cuántos hay de cada uno. */ modelos?: { modelo: string; marca: string; n: number }[]; garantia: number; de: number; /** El de la API. */ uuid?: string }
export interface Sistema {
  id: string; nombre: string; sector: string; escena: EscenaId; tipo: Tipo; planta: Planta; tarifa: number; costo: number; ahorrado: number
  salud: { total: number; partes: { id: string; nombre: string; valor: number }[] }; ciclos: number; soh: number
  equipos: Equipo[]; apagones: Apagon[]; visita: { dia: number; mes: string; semana: string; dicho?: Tramo; hora: number; tecnico: string }; contrato: { nombre: string; vence: string; queda: number }
  desde?: number; calor?: number; flojo?: number
  /** Lo que mide el inversor por separado: una fila por entrada, no por string. */
  entradas?: Entrada[]
  /** Con el estado «falla»: lo que está parado es el inversor, no un string. */
  averia?: 'inversor'; sinLink?: boolean
  /** Hay luz en la calle, pero el inversor se soltó de ella hace estas horas. */
  suelto?: number
}
export interface Panel { w: number | null; voc: number | null; isc: number | null; vmp: number | null; imp: number | null }
export interface Limites { vMax: number | null; mppt: [number, number] | null; aMax: number | null; /** Lo que admite cada entrada, en su orden. Si no son iguales, `aMax` es nulo. */ porEntrada?: number[] | null; /** El string más largo, abierto. */ vPanel?: number | null }
/** Número del día de hoy donde está el sistema. */
export let HOY = 0
const EQ = (id: Equipo['id'], nombre: string): Equipo => ({ id, nombre, marca: '', modelo: '', cantidad: NaN, garantia: NaN, de: NaN })
/** Un sistema del que aún no se sabe nada. */
export const SIN_SISTEMA: Sistema = { id: '', nombre: '', sector: '', escena: 'casa', tipo: 'hibrido', tarifa: NaN, costo: NaN, ahorrado: NaN, planta: { kwp: NaN, inversorKw: NaN, bateriaKwh: 0, tipo: 'hibrido', consumo: NaN, semilla: 1 }, salud: { total: NaN, partes: [] }, ciclos: NaN, soh: NaN, equipos: [EQ('paneles', 'Paneles'), EQ('inversor', 'Inversor')], apagones: [], visita: { dia: NaN, mes: '', semana: '', hora: NaN, tecnico: '' }, contrato: { nombre: '', vence: '', queda: NaN } }
/** Los sistemas del cliente. Un técnico no tiene: los suyos están en `FLOTA`. */
export let SISTEMAS: Sistema[] = [SIN_SISTEMA]
alPublicar(() => { HOY = hora.dia })
/** Los de la cuenta, ya con su ficha. Los pone `flota.ts`, que es quien sabe cuáles son. */
export const ponerSistemas = (L: Sistema[]) => { SISTEMAS = L.length ? L : [SIN_SISTEMA] }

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

export interface Momento { hora: number; pv: number | null; casa: number | null; bateria: number | null; calle: number | null; soc: number | null; estimado: boolean; sinLuz: boolean; /** Hay luz y el inversor está suelto de ella. */ suelto?: boolean; /** Lo que no es el total porque falta algún inversor: `pv` y `bateria` llevan entonces lo que suman los demás. */ van?: VanAhora | null }
/** Desde cuándo va el inversor por su cuenta habiendo luz, en ms. Lo dice el servidor con su aviso; nulo si no es así. */
export function sueltoDesde(id: string): number | null {
  const c = UUID.test(id) ? leer('flota', {}, 60_000)?.alertas.find((q) => q.sistemaId === id && !q.alerta.hasta && q.alerta.asunto === 'suelto_de_calle')?.alerta.desde : null
  return c ? Date.parse(c) : null
}
/** Lo de una hora. Más allá de ahora solo hay lo que se espera del sol: lo demás no se inventa. */
export function momentoDe(d: Dia, h: number, ahora: number, estado: Estado): Momento {
  const o = ORIGEN.get(d), fin = o && estado === 'sindatos' ? finDe(o.id, estado) : ahora
  if (h > ahora + 0.09) return { hora: h, pv: en(d.esperado, h), casa: null, bateria: null, calle: null, soc: null, estimado: true, sinLuz: false }
  // Lo de ahora solo lo dice una lectura de ahora: la de hace un rato está en la curva, no en la cifra grande.
  if (h > fin + 0.09 || (o?.id && o.dia === hora.dia && Math.abs(h - ahora) < 0.02 && !ultimaDe(o.id)?.vale && !SEMBRADO.has(d))) return { hora: h, pv: null, casa: null, bateria: null, calle: null, soc: null, estimado: false, sinLuz: h === ahora && estado === 'sinluz' }
  // La calle cortada ahora la dice la situación, antes de que el tramo se cierre.
  const pv = en(d.pv, h), bat = en(d.bateria, h), V = vanEn(d, h), van = V && (pv === null || bat === null) ? { pv: pv === null ? V.pv : undefined, bateria: bat === null ? V.bateria : undefined, casa: en(d.casa, h) === null ? V.casa : undefined } : null
  return { hora: h, van, pv: pv ?? van?.pv?.v ?? null, casa: en(d.casa, h), bateria: bat ?? van?.bateria?.v ?? null, calle: en(d.calle, h), soc: en(d.soc, h), estimado: false, sinLuz: h === ahora ? estado === 'sinluz' : !!d.sinLuz[Math.min(N - 1, Math.round(h * 6))], suelto: sueltoA(o, h, estado) }
}
function sueltoA(o: De | undefined, h: number, estado: Estado) { if (!o?.id || o.dia !== hora.dia || estado === 'sinluz') return false; const t = sueltoDesde(o.id); return t !== null && msDe(o.dia, h, hora.zona) >= t - 60_000 }
/** Cuánto dura la batería, según el servidor. Solo vale para ahora: no se calcula para otra hora. */
export function autonomia(s: Sistema, _d: Dia, h: number) { if (!s.id || Math.abs(h - hora.h) > 0.05) return null; const m = fichaDe(s.id)?.sistema.situacion.autonomiaMin ?? (s.planta.bateriaKwh > 0 && !deCampo() ? valor(leer('bateria', { id: s.id, consulta: { periodo: 'dia' } }, 60_000)?.ahora.autonomiaMin) : null); return m === null ? null : m / 60 }
/** A qué hora se llenaría si sigue entrando lo de ahora. */
export function llena(d: Dia, h: number): number | null { const o = ORIGEN.get(d), s = o && fichaDe(o.id)?.sistema.almacenamientoKwh, soc = en(d.soc, h), kw = en(d.bateria, h); if (!s || soc === null || kw === null || kw > -0.05) return null; const t = h + (((100 - soc) / 100) * s) / (-kw * ETA); return t < 24 ? t : null }

// ── Lecturas ──
export interface StringL { nombre: string; n: number; serie?: number; /** Vatios de placa. */ placa?: number | null; v: number | null; a: number | null; kw: number | null; caido: boolean; /** Su inversor no se está leyendo, o no se sabe cuál es el suyo. */ mudo?: boolean }
/** Lo que marca cada equipo a una hora. */
export interface L { strings: StringL[]; inversorTemp: number | null; disipadorTemp: number | null; inversorKw: number | null; bateriaV: number | null; bateriaA: number | null; bateriaTemp: number | null; celdaMax: number | null; celdaMin: number | null; celdaFria?: number | null; celdaCaliente?: number | null; calleV?: number | null; calleHz?: number | null }
export const entradasDeSistema = (s: Sistema): Entrada[] => s.entradas ?? entradasDe({ strings: [], equipos: [] })
/** Paneles de cada entrada del inversor. */
export const stringsDe = (s: Sistema) => entradasDeSistema(s).map((e) => e.n)
export const nombresDe = (s: Sistema) => entradasDeSistema(s).map((e) => e.nombre)
/** Los inversores de la ficha, en su orden. Una línea de cinco iguales son cinco, pero sin nombre propio. */
const inversoresDe = (s: Sistema) => (fichaDe(s.id)?.sistema.equipos ?? []).filter((e) => e.tipo === 'inversor')
/** De qué inversor es cada entrada, contando desde cero. Nulo: hay varios y no está anotado el de todas. */
export function deInversor(s: Sistema): number[] | null {
  const I = inversoresDe(s), E = entradasDeSistema(s); if (I.reduce((a, e) => a + e.cantidad, 0) < 2) return E.map(() => 0)
  const D = E.map((e) => I.findIndex((q) => q.id === e.inversorId && q.cantidad === 1)); return D.every((k) => k >= 0) ? D : null
}
/** A esta hora se mira otra cosa que lo que está llegando. */
const otraHora = (h: number) => Math.abs(h - hora.h) > 0.02
const pideDia = (id: string, strings: boolean) => ({ id, consulta: { fecha: fechaDe(hora.dia), ...(strings && { strings: 'true' }) } })
/**
 * De una planta: el día de cada inversor al abrirla y, con sus strings, solo al mirar una hora que ya pasó. Lo pedido
 * después de esa hora ya la trae, así que llevar la barra de un lado a otro no vuelve a pedir nada.
 */
export function pideCadaUno(s: Sistema, h: number) {
  if (inversoresDe(s).length < 2) return
  const todo = visto('historiaInversores', pideDia(s.id, true))
  if (h < hora.h - 0.02) leer('historiaInversores', pideDia(s.id, true), Math.max(60_000, hora.ms - msDe(hora.dia, h, hora.zona) - 600_000))
  else if (!todo && !visto('historiaInversores', pideDia(s.id, false))) leer('historiaInversores', pideDia(s.id, false))
}
/** Lo que ha llegado hoy por inversor, primero lo que trae los strings. Vacío: es uno solo, o aún no ha llegado. */
const curvasPorInversor = (s: Sistema) => (inversoresDe(s).length < 2 ? [] : [true, false].flatMap((strings) => { const v = visto('historiaInversores', pideDia(s.id, strings)); return v ? [curvasDeInversores(v, hora.zona)] : [] }))
/** Lo de cada inversor en el tramo `i` de hoy. Nulo: no se sabe. */
function enTramoDeHoy(s: Sistema, i: number, R = curvasPorInversor(s)): CadaInversor | null {
  const cierra = i >= Math.ceil(hora.h * 6) - 1
  if (!R.length || (!cierra && i > hastaDe(R))) return null
  const r = enTramo(R, i)
  // El tramo que se está cerrando aún puede no estar guardado: vale lo que está llegando, como en la curva de la planta.
  if (cierra) { const u = ultimaDe(s.id); for (const [k, q] of Object.entries((u?.vale && u.l.porInversor) || {})) if (!q.antigua && r[k]?.antigua !== false) r[k] = q as CadaInversor[string] }
  return r
}
const tramoDe = (h: number) => Math.min(N - 1, Math.max(0, Math.round(h * 6)))
/** Lo de cada inversor a una hora de hoy que ya pasó. */
export const cadaUnoA = (s: Sistema, h: number): CadaInversor | null => (h < hora.h - 0.02 ? enTramoDeHoy(s, tramoDe(h)) : null)
/** Lo que dan los paneles de cada inversor, en kW: ahora, o a una hora pasada, que llega antes que sus strings. Nulo: de él no se sabe. */
export function totalesDe(s: Sistema, h: number): (number | null)[] | null {
  const u = otraHora(h) ? null : ultimaDe(s.id), P = otraHora(h) ? cadaUnoA(s, h) : u?.vale ? u.l.porInversor : null
  return P ? inversoresDe(s).map((e) => { const q = P[e.id], w = q?.antigua ? undefined : q?.valores['pv.potencia']; return typeof w === 'number' ? w / 1000 : null }) : null
}
/** A otra hora, con varios inversores, lo de cada uno sale de su historia. Sin ella solo se sabe la suma, y no es que callaran. */
export const sinHoraDe = (s: Sistema, h: number) => inversoresDe(s).length > 1 && otraHora(h) && !cadaUnoA(s, h)
/** Los que a esa hora no se leen. Con todo callado, vacío: eso ya lo dice el aviso. */
export function mudosDe(s: Sistema, h: number): ReadonlySet<number> {
  const I = inversoresDe(s); if (I.length < 2) return new Set()
  const u = otraHora(h) ? null : ultimaDe(s.id), P = otraHora(h) ? cadaUnoA(s, h) : u?.vale ? u.l.porInversor : undefined
  const r = P ? I.flatMap((e, k) => (P[e.id]?.antigua === false ? [] : [k])) : []
  return new Set(otraHora(h) && r.length === I.length ? [] : r)
}
/** Desde cuándo calla uno a la hora que se mira: «Hoy, 9:40 am» y «lleva 1 h 56». Nulo si nunca se ha leído. */
export function mudoDesde(s: Sistema, k: number, h: number): { cuando: string; lapso: string } | null {
  const e = inversoresDe(s)[k]; if (!e) return null
  if (otraHora(h)) {
    const R = curvasPorInversor(s)
    for (let i = tramoDe(h) - 1; i >= 0; i--) if (enTramoDeHoy(s, i, R)?.[e.id]?.antigua === false) return { cuando: `Hoy, ${reloj(horaDe(i))}`, lapso: `llevaba ${rato(Math.max(0, h - horaDe(i)) * 36e5)}` }
    return { cuando: 'Hoy', lapso: 'sin lectura hasta entonces' }
  }
  const ts = ultimaDe(s.id)?.l.porInversor?.[e.id]?.ts; if (!ts) return null
  const t = conHora(deTs(ts, hora.zona), hora.dia); return { cuando: t[0]!.toUpperCase() + t.slice(1), lapso: `lleva ${rato(Math.max(0, hora.ms - Date.parse(ts)))}` }
}
/** Cuántos se están leyendo. Nulo si es uno solo o están todos: entonces no hay nada que decir. */
export const leidosDe = (s: Sistema, h: number): { n: number; de: number } | null => { const m = mudosDe(s, h).size, de = inversoresDe(s).length; return m ? { n: de - m, de } : null }
const casoString = (id: string) => fichaDe(id)?.casos.find((c) => c.clave === 'string_sin_corriente' && c.string)
/** La entrada que no da corriente, según el servidor; −1 si la falla no es de un string. */
export function caidoDe(s: Sistema) { const c = casoString(s.id); return c ? entradasDeSistema(s).findIndex((e) => e.ids.some((q) => c.string!.ids.includes(q)) || (e.mppt === c.string!.mppt && !e.inversorId)) : -1 }
/** Desde qué hora de ese día está caída. */
const caidaDe = (id: string, dia: number) => { const c = casoString(id); if (!c?.desde) return c ? 0 : Infinity; const t = deTs(c.desde, hora.zona); return t.dia < dia ? 0 : t.dia > dia ? Infinity : t.h }
/** De cada día, una por cómo se conocían sus entradas: antes de llegar la ficha solo está el techo entero, y no es el primer string. */
const curvas = new WeakMap<Dia, Map<string, L[]>>()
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
const LINEAS = [1, 2, 3].flatMap((n) => [`red.${n}.tension`, ...['red', 'respaldo'].flatMap((q) => [`crudo.${q}.${n}.corriente`, `crudo.${q}.${n}.potencia`])])
/** Lo que se guardó de cada línea de la calle y del respaldo a una hora que ya pasó. Lo que no se guardó no sale. Solo lo pide el diagrama. */
export function lineasDe(d: Dia, h: number): Record<string, number> {
  const o = ORIGEN.get(d), u = o?.id ? ultimaDe(o.id) : null, K = u ? LINEAS.filter((k) => k in u.l.valores) : [], r: Record<string, number> = {}; if (!o?.id || !K.length) return r
  const ini = medianoche(o.dia, hora.zona), desde = new Date(ini).toISOString(), hasta = new Date(msDe(o.dia + 1, 0, hora.zona)).toISOString()
  for (let i = 0; i < K.length; i += 8) {
    const q = leer('series', { id: o.id, consulta: { claves: K.slice(i, i + 8).join(','), desde, hasta } }, o.dia === hora.dia ? 5 * 60_000 : 3_600_000)
    for (const s of q?.series ?? []) { const v = en(aTramos(q!.ts.map((ts, j) => ({ ts, v: s.valores[j] ?? null })), ini, (p) => p.v), h); if (v !== null) r[s.clave] = v }
  }
  return r
}
const NADA = (E: Entrada[]): L => lecturasDeAhora(E, null, -1)
/** En una planta, lo de cada string a una hora pasada sale de la historia de su inversor; las series del sistema no lo separan. */
function conLoSuyo(P: CadaInversor | null, E: Entrada[], caido: number, q: L): L {
  if (!P) return q
  const suyo = lecturasDeAhora(E, { valores: {}, porInversor: P }, caido).strings
  return { ...q, strings: q.strings.map((x, k) => (E[k]!.inversorId ? suyo[k]! : x)) }
}
/** Las lecturas de un día entero. De ahí sale cualquier parámetro. */
export function lecturasDe(s: Sistema, d: Dia): L[] {
  const o = ORIGEN.get(d), E = entradasDeSistema(s), M = curvas.get(d) ?? new Map<string, L[]>(), k = E.map((e) => `${e.inversorId ?? ''}${e.mppt}`).join(); let r = M.get(k); if (r) return r
  if (!o?.id) r = Array.from({ length: N }, () => NADA(E))
  else {
    const C = curvasDe(o.id, o.dia, E), c = caidoDe(s), desde = caidaDe(o.id, o.dia), u = o.dia === hora.dia ? ultimaDe(o.id) : null, j = u?.vale ? Math.ceil(hora.h * 6) : N, R = o.dia === hora.dia ? curvasPorInversor(s) : []
    r = Array.from({ length: N }, (_, i) => {
      if (i > j) return NADA(E)
      if (i === j) return lecturasDeAhora(E, u!.l, c)
      const k = horaDe(i) >= desde ? c : -1, q = lecturasDeCurvas(E, C, i, k)
      return R.length ? conLoSuyo(enTramoDeHoy(s, i, R), E, k, q) : q
    })
    // El tramo que acaba de cerrarse aún no está en las series.
    if (j < N && j > 1 && r[j - 1]!.strings.every((q) => q.v === null) && r[j - 1]!.inversorTemp === null) r[j - 1] = r[j]!
  }
  curvas.set(d, M.set(k, r)); return r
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
/** Los amperios que admite la entrada `i`. */
export const topeEntrada = (s: Sistema, i: number): number | null => { const l = limitesDe(s), n = entradasDeSistema(s)[i]?.mppt; return (n ? l.porEntrada?.[n - 1] : undefined) ?? l.aMax }
export function limitesDe(s: Sistema): Limites { const f = fichaDe(s.id); return f ? limitesDeFicha(f) : { vMax: null, mppt: null, aMax: null } }
/** El umbral de una lectura: el de la ficha del equipo o el de seguridad. */
export const limiteDe = (id: string, clave: string) => { const f = fichaDe(id); return f ? limiteDeFicha(f, clave) : null }
/** Ficha del panel de una entrada, en condiciones de laboratorio. */
export const panelDe = (s: Sistema, i: number): Panel | null => panelDeEntrada(entradasDeSistema(s)[i])
export const textoPaneles = (s: Sistema, i: number) => textoPanelesDe(entradasDeSistema(s)[i])
/** La calle a una hora de hoy: lo que mide el inversor. */
export function calleDe(s: Sistema, h: number, sinLuz: boolean, _suelto?: boolean) {
  const d = diaDeSistema(s.id), l = lecturas(s, d, h, 'normal'), serie = lecturasDe(s, d).map((q) => q.calleV ?? null), V = serie.filter((v): v is number => v !== null && v > 60).sort((a, b) => a - b), tension = sinLuz ? 0 : l.calleV ?? null
  // Cada lectura contra la suya: si el inversor pasa de medir entre fases a medir a neutro, 127 V no es una caída de 240.
  const red = fichaDe(s.id)?.red, de = (v: number | null) => nominalDe(red, v), nominal = de((tension ?? 0) > 60 ? tension : V[Math.floor(V.length / 2)] ?? null), W = V.filter((v) => de(v) === nominal)
  return { tension, min: W[0] ?? null, max: W.at(-1) ?? null, frecuencia: sinLuz ? 0 : l.calleHz ?? null, serie, nominal, /** Hoy se midió de las dos maneras. */ mezcla: W.length < V.length }
}

// ── Historia ──
export type HoraSol = { h: number; altura: number }
export const deNoche = (h: number) => sol(h).altura < -0.6
export const historiaDe = (s: Sistema): { dias: DiaEnergia[] } => ({ dias: diasDeEnergia(s.id) })
/** `k`: hace cuántos días. `perdida`, ausente: la API aún no dice, día por día, si la casa la contó el equipo o es una cuenta (`balance`). */
export interface DiaEnergia { k: number; pv: number | null; esperado: number | null; casa: number | null; /** `casa` no la contó nadie: sale de los demás totales y lleva «≈». */ calculada?: boolean; comprada: number | null; cargada: number | null; sacada: number | null; entregada: number | null; perdida: number | null; /** Faltó algún inversor: `pv` va nulo y aquí lo que sumaron los demás. */ van?: Van | null }
const DIARIAS = ['energia.hoy.pv', 'energia.hoy.carga', 'energia.hoy.importada', 'energia.hoy.exportada', 'energia.hoy.cargaBateria', 'energia.hoy.descargaBateria']
/** La energía de los últimos 30 días; hoy no va. Del contador del equipo o, si no lleva la cuenta de algo, de lo que el servidor sumó ese día. */
export function diasDeEnergia(id: string): DiaEnergia[] {
  if (!id) return []
  const u = ultimaDe(id), claves = DIARIAS.filter((k) => u && k in u.l.valores), q = claves.length ? leer('series', { id, consulta: { claves: claves.join(','), intervalo: 'dia', desde: new Date(medianoche(hora.dia - 30, hora.zona)).toISOString(), hasta: new Date(medianoche(hora.dia, hora.zona)).toISOString() } }, 3_600_000) : undefined
  const r = leer('rendimiento', { id, consulta: { periodo: 'mes' } }, 3_600_000), R = new Map([...(r?.puntos ?? [])].map((p) => [diaDe(p.fecha), p])), M = leer('rendimiento', { id, consulta: { periodo: 'mes', fecha: fechaDe(hora.dia - 30) } }, 3_600_000); for (const p of M?.puntos ?? []) if (!R.has(diaDe(p.fecha))) R.set(diaDe(p.fecha), p)
  const H = u && claves.length < DIARIAS.length ? leer('historia', { id, consulta: { periodo: 'mes', corridos: 'true', fecha: fechaDe(hora.dia - 1) } }, 3_600_000) : undefined, P = new Map((H?.puntos ?? []).map((p) => [deTs(p.ts, hora.zona).dia, p]))
  const de = (k: string) => { const s = q?.series.find((x) => x.clave === k); return new Map((q?.ts ?? []).map((ts, i) => [deTs(ts, hora.zona).dia, s?.valores[i] ?? null])) }
  const C = Object.fromEntries(DIARIAS.map((k) => [k, de(k)])) as Record<string, Map<number, number | null>>
  return Array.from({ length: 30 }, (_, i) => {
    const k = 30 - i, d = hora.dia - k, v = (n: string) => C[n]!.get(d) ?? null, p = P.get(d), pv = v('energia.hoy.pv') ?? R.get(d)?.kwh ?? null, contada = v('energia.hoy.carga'), casa = contada ?? p?.carga ?? null, comprada = v('energia.hoy.importada') ?? p?.importada ?? null, entregada = v('energia.hoy.exportada') ?? p?.exportada ?? null, cargada = v('energia.hoy.cargaBateria') ?? p?.cargaBateria ?? null, sacada = v('energia.hoy.descargaBateria') ?? p?.descargaBateria ?? null
    return { k, pv, esperado: R.get(d)?.esperadoKwh ?? null, casa, ...(contada === null && casa !== null && p?.cargaCalculada && { calculada: true }), comprada, cargada, sacada, entregada, perdida: null, ...(pv === null && R.get(d)?.van && { van: vanDe(R.get(d)!.van) }) }
  })
}
export interface Mes { mes: string; kwh: number | null; esperado: number | null; ahorro: number | null }
const RATO = 30 * 60_000
/** Los doce meses que terminan en este. El ahorro es nulo si no hay tarifa con fuente, o si ese mes aún no había sistema. */
export function mesesDe(s: Sistema): Mes[] {
  const r = s.id ? leer('rendimiento', { id: s.id, consulta: { periodo: 'anio', corridos: 'true' } }, RATO) : undefined, a = s.id && !deCampo() ? leer('ahorro', { id: s.id, consulta: { periodo: 'mes' } }, RATO) : undefined
  const P = new Map((r?.puntos ?? []).map((p) => [p.fecha.slice(0, 7), p])), A = new Map((a?.dinero?.porMes ?? []).map((m) => [m.mes, m.ahorro])), h = partes(hora.dia)
  return Array.from({ length: 12 }, (_, i) => { const f = new Date(Date.UTC(h.anio, h.mes - 11 + i, 1)), k = f.toISOString().slice(0, 7), p = P.get(k); return { mes: nombreMes(f.getUTCMonth()), kwh: p?.kwh ?? null, esperado: p?.kwh == null ? null : p.esperadoKwh, ahorro: A.get(k) ?? null } })
}

// ── Clima ── del sector, y todo es pronóstico: aquí nadie lo mide
export type Cielo = 'despejado' | 'parcial' | 'nublado' | 'lluvia' | 'tormenta' | 'noche'
export interface Hora { h: number; temp: number | null; /** Lo que va a llover, ya escrito. */ lluvia: string; cielo: Cielo }
/** El sistema tiene más de un inversor: lo de cada uno se lee aparte, y puede faltar alguno. */
export const variosInversores = (id: string): boolean => (fichaDe(id)?.sistema.equipos.filter((e) => e.tipo === 'inversor').length ?? 0) > 1
/** `mas` y `menos`: hasta dónde puede irse lo previsto. */
export interface DiaClima { nombre: string; min: number | null; max: number | null; /** Probabilidad: la fuente no la da. */ lluvia?: number; cielo: Cielo; kwh: number | null; mas: number; menos: number }
export interface Clima { temp: number | null; sensacion: number | null; humedad: number | null; viento: number | null; rumbo: number | null; nubes: number | null; uv: number | null; irradiancia: number | null; cielo: Cielo; horas: Hora[]; dias: DiaClima[] }
const CIELO: Record<Api.Condicion, Cielo> = { despejado: 'despejado', poco_nublado: 'parcial', parcialmente_nublado: 'parcial', nublado: 'nublado', niebla: 'nublado', llovizna: 'lluvia', lluvia: 'lluvia', aguaceros: 'lluvia', tormenta: 'tormenta' }
export const cieloDe = (c: Api.Condicion | null, h: number | null): Cielo => { const q = c ? CIELO[c] : 'parcial'; return h !== null && deNoche(h) && (q === 'despejado' || q === 'parcial') ? 'noche' : q }
const SEM = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
/** El clima a una hora: ahora o más tarde. De lo que ya pasó no hay registro, así que sigue lo de ahora. */
export function climaDe(s: Sistema, h: number): Clima {
  const NADA: Clima = { temp: null, sensacion: null, humedad: null, viento: null, rumbo: null, nubes: null, uv: null, irradiancia: null, cielo: deNoche(h) ? 'noche' : 'parcial', horas: [], dias: [] }
  if (!s.id || deCampo()) return NADA
  const q = leer('clima', { id: s.id }, RATO), p = leer('pronostico', { id: s.id }, RATO); if (!q || q.motivo) return NADA
  const ms = msDe(hora.dia, h, hora.zona), a = (h > hora.h + 0.5 ? q.horas.findLast((x) => Date.parse(x.ts) <= ms) : null) ?? q.ahora, K = new Map((p?.dias ?? []).map((d) => [d.fecha, d]))
  return {
    temp: a?.temperaturaC ?? null, sensacion: a?.sensacionC ?? null, humedad: a?.humedadPct ?? null, viento: a?.vientoKmh ?? null, rumbo: a?.vientoDesdeGrados ?? null, nubes: a?.nubes == null ? null : a.nubes * 100, uv: a?.uvDespejado ?? null, irradiancia: a?.irradianciaEstimadaWm2 ?? null, cielo: cieloDe(a?.condicion ?? null, h),
    horas: q.horas.filter((x) => x.horas === 1 && Date.parse(x.ts) > hora.ms).slice(0, 24).map((x) => { const t = deTs(x.ts, hora.zona), H = Math.round(t.h) % 24; return { h: H, temp: x.temperaturaC, lluvia: x.lluviaMm ? `${num(x.lluviaMm, x.lluviaMm < 10 ? 1 : 0)} mm` : '', cielo: cieloDe(x.condicion, H) } }),
    dias: q.dias.filter((d) => diaDe(d.fecha) >= hora.dia).slice(0, 7).map((d) => { const k = K.get(d.fecha), v = k ? valor(k.kwh) : null, n = diaDe(d.fecha); return { nombre: n === hora.dia ? 'Hoy' : SEM[partes(n).semana]!, min: d.temperaturaMinC, max: d.temperaturaMaxC, cielo: cieloDe(d.condicion, null), kwh: v, mas: v !== null && k?.alto != null ? Math.max(0, k.alto - v) : 0, menos: v !== null && k?.bajo != null ? Math.max(0, v - k.bajo) : 0 } }),
  }
}

// ── El Electsun Link ──
export interface LinkS { enLinea: boolean; via: 'Wi-Fi' | 'Ethernet' | 'LTE' | null; dbm: number | null; /** De 0 a 4. Nulo: por cable, o no lo ha dicho. */ barras: number | null; hace: string; cola: number | null; /** De las lecturas de hoy, el porcentaje que llegó. */ llegan: number | null }
export function linkDe(s: Sistema, estado: Estado): LinkS {
  const m = fichaDe(s.id)?.sistema.monitoreo, enLinea = m?.enLinea ?? estado !== 'sindatos', d = m?.senalDbm ?? null, u = ultimaDe(s.id)?.l.ts ?? m?.ultimaLectura, seg = u ? Math.max(0, (hora.ms - Date.parse(u)) / 1000) : NaN
  return { enLinea, via: m?.salida ? VIA[m.salida] ?? null : null, dbm: d, barras: !enLinea ? 0 : d === null ? null : d > -62 ? 4 : d > -72 ? 3 : d > -84 ? 2 : 1, hace: !Number.isFinite(seg) ? '—' : seg < 90 ? `${Math.max(1, Math.round(seg))} s` : duracion(seg / 3600), cola: m?.enCola ?? null, llegan: m?.llegaron?.hoy == null ? null : m.llegaron.hoy * 100 }
}
