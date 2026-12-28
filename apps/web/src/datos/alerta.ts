/** Una alerta por dentro, quitarla de las vistas previas y todo lo que le pasó a un sistema, con la hora del sistema. */
import type { Api } from '@electsun/contratos'
import { rato } from '../fuentes/real/adaptar/historial.ts'
import { conHora, corta, desfase, deTs, diaDe, diceDia, diceTramo, fechaDe, local, msDe, partes, reloj, relojDe } from '../fuentes/real/adaptar/tiempo.ts'
import { ErrorDatos } from '../fuentes/real/fuente.ts'
import { caduca, cambiar, copiar, falloDe, hora, leer, mandar, sesionDe } from '../fuentes/real/tienda.ts'
import { mirando } from '../ui/mirar.ts'
import { itemPor, zonaDe, type Item } from './flota.ts'

export type Gravedad = Api.Alerta['gravedad']
export type Carril = Api.Carril

// ── Quitarla de las vistas previas ──
/** Mirando como otro no se le quita nada. */
export const puedeOcultar = () => !mirando
/** De una en una: el «Deshacer» no puede adelantar a lo que deshace. */
let cola: Promise<unknown> = Promise.resolve(), deQuien = -1
/** Lo que el servidor tiene de las que se están mandando, y cuántas veces van. */
const sabido = new Map<string, { oculta: boolean; leido: boolean | undefined; van: number }>()
/** Se ve ya y se manda. Si el servidor no lo acepta, vuelve como la tiene él y se devuelve el motivo. Solo esa: mientras tanto se pudo ocultar otra. */
export function ocultarAlerta(sistema: string, id: string, ocultas: boolean): Promise<string | null> {
  const mia = sesionDe(), sigue = () => mia === sesionDe(); if (deQuien !== mia) { deQuien = mia; cola = Promise.resolve(); sabido.clear() }
  type Leido = boolean | undefined; const era = { oculta: false, leido: undefined as Leido }
  const deja = (si: boolean, leido: (antes: Leido) => Leido) => {
    const pon = (a: Api.Alerta): Api.Alerta => { if (a.id !== id) return a; const { oculta, ...x } = a; era.oculta ||= !!oculta; return si ? { ...x, oculta: true } : x }
    cambiar('flota', {}, (f) => ({ ...f, alertas: f.alertas.map((q) => { if (q.alerta.id !== id) return q; era.leido = q.leido; return { ...q, alerta: pon(q.alerta), leido: leido(q.leido) } }) }))
    cambiar('alertas', { id: sistema }, (L) => L.map(pon))
    cambiar('fichaAlerta', { id: `${sistema}/${id}` }, (f) => ({ ...f, alerta: pon(f.alerta) }))
  }, comoPide = () => deja(ocultas, (l) => ocultas || l)
  comoPide()
  const q = sabido.get(id) ?? { ...era, van: 0 }; q.van++; sabido.set(id, q)
  const va = cola.then(async () => { if (sigue()) await mandar('ocultarAvisos', { entrada: { ids: [id], ocultas } }) })
  cola = va.catch(() => {})
  // Con otra orden de la misma detrás, manda esa. Al entrar se pone otra vez: lo que se pidió entretanto pudo llegar sin ella.
  // Si entró otra persona, ni se manda lo que esperaba ni se le toca nada.
  return va.then(() => { if (!sigue()) return null; q.oculta = ocultas; q.leido ||= ocultas; if (q.van === 1) { comoPide(); copiar('flota'); copiar('alertas', { id: sistema }) } return null }, (e: unknown) => { if (!sigue()) return null; if (q.van === 1) deja(q.oculta, () => q.leido); caduca('alertas', sistema); return e instanceof ErrorDatos ? e.message : 'No se pudo. Prueba otra vez.' })
    .finally(() => { if (!--q.van && sabido.get(id) === q) sabido.delete(id) })
}

// ── La hora de cada cosa ──
/** «7:33:05 pm»: cuando lo que importa son segundos. */
export const relojS = (ms: number, zona: string) => relojDe(deTs(new Date(ms).toISOString(), zona).h).replace(/(:\d\d)?(\s)/, (_, m: string | undefined, e: string) => `${m ?? ':00'}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}${e}`)
const cuando = (ts: string, zona: string) => conHora(deTs(ts, zona), hora.dia)
const lapso = (desde: string, hasta: string | null) => (hasta ? `duró ${rato(Date.parse(hasta) - Date.parse(desde))}` : `lleva ${rato(Math.max(0, hora.ms - Date.parse(desde)))}`)
/** «2026-12-27-193305-1a2b3c4d»: el día y la hora en la zona del sistema, y de quién: dos cosas pueden pasar en el mismo segundo. Va en la dirección. */
export function claveMomento(ms: number, sistema: string, de?: string | null): string { const t = deTs(new Date(ms).toISOString(), zonaDe(sistema)), m = Math.floor(t.h * 60 + 1e-6), dos = (n: number) => String(n).padStart(2, '0'); return `${fechaDe(t.dia)}-${dos(Math.floor(m / 60))}${dos(m % 60)}${dos(Math.floor(ms / 1000) % 60)}${de ? `-${de.slice(-8)}` : ''}` }
/** Nulo: esa dirección no dice ningún momento. */
export function momentoDeClave(k: string | undefined, sistema: string): { ms: number; hace: number; h: number } | null {
  const q = /^(\d{4}-\d\d-\d\d)-(\d\d)(\d\d)(\d\d)(?:-[0-9a-f]{8})?$/.exec(k ?? ''); if (!q || +q[2]! > 23 || +q[3]! > 59 || +q[4]! > 59 || !Number.isFinite(Date.parse(q[1]!))) return null
  const dia = diaDe(q[1]!), h = +q[2]! + +q[3]! / 60 + +q[4]! / 3600, ms = Math.round(msDe(dia, h, zonaDe(sistema)) / 1000) * 1000; return ms > hora.ms + 60_000 ? null : { ms, hace: hora.dia - dia, h }
}

// ── La ficha ──
export interface SerieA { id: string; nombre: string; u: string; /** Cada punto: su hora en ms y su valor. Nulo: ahí empieza un hueco. */ t: number[]; v: (number | null)[]; min?: (number | null)[]; max?: (number | null)[] }
export interface PruebaA {
  desde: number; hasta: number; /** De qué salen los puntos, y desde y hasta cuándo los hay. Nulo: de ese rato no queda nada. */ hay: { cada: string; de: number; a: number; entero: boolean } | null
  inversor: string | null; series: SerieA[]; /** Las que fallan, dibujadas junto a las que sirven para comparar. */ malas: string[]; banda: { min: number; max: number; aprox: boolean } | null; limite: { v: number; t: string } | null; puntos: { id: string; t: number; v: number }[]
}
export interface OtraVez { id: string; ms: number; g: Gravedad; cuando: string; lapso: string }
export interface FichaA {
  id: string; sistema: string; carril: Carril; casa: string; zona: string; x: Item | undefined; titulo: string; asunto: Api.Asunto; g: Gravedad; abierta: boolean; oculta: boolean
  desde: number; hasta: number; cuando: string; lapso: string; veces: { cuando: string; lapso: string }[]
  significa: string; hacer: { texto: string; quien: 'nadie' | 'cliente' | 'oficina' | 'tecnico' }
  prueba: PruebaA | null; tecnico: { regla: string; codigo: string; fabricante: string | null; valores: { que: string; valor: string }[] } | null
  otras: { total: number; L: OtraVez[] }; /** De dónde salen los doce meses de esa línea. */ hoy: number
}
const HUECO = 2.6
function pruebaDe(p: Api.PruebaAlerta): PruebaA {
  const t0 = Date.parse(p.desde), k = (u: string | null) => (u === 'W' ? 1 / 1000 : 1)
  const series = p.series.map((s): SerieA => {
    const n = k(s.unidad), de = (V: (number | null)[]) => V.map((v) => (v === null ? null : v * n)), r: SerieA = { id: s.clave, nombre: s.etiqueta, u: s.unidad === 'W' ? 'kW' : s.unidad ?? '', t: s.t.map((t) => t0 + t * 1000), v: de(s.valores) }
    if (s.agrupada && s.minimos && s.maximos) { r.min = de(s.minimos); r.max = de(s.maximos) }
    return r
  })
  const T = series.flatMap((s) => { const L = s.t.filter((_, i) => s.v[i] !== null); return L.length ? [[L[0]!, L.at(-1)!] as const] : [] }), de = Math.min(...T.map((q) => q[0])), a = Math.max(...T.map((q) => q[1])), paso = (p.cadaMin ?? 1) * 60_000 * HUECO, largo = Date.parse(p.hasta) - t0
  return {
    desde: t0, hasta: Date.parse(p.hasta), inversor: p.inversor, series, malas: p.malas,
    hay: !p.fuente || !T.length ? null : { cada: p.fuente === 'lecturas' ? 'Las lecturas tal como llegaron' : `Medias de ${p.cadaMin! >= 1440 ? 'un día' : p.cadaMin! >= 60 ? `${p.cadaMin! / 60} h` : `${p.cadaMin} min`}`, de, a, entero: de - t0 <= Math.max(paso, largo * 0.08) && Date.parse(p.hasta) - a <= Math.max(paso, largo * 0.08) },
    banda: p.banda && { min: p.banda.min, max: p.banda.max, aprox: p.banda.estimada }, limite: p.limite && { v: p.limite.valor, t: p.limite.nombre },
    puntos: p.puntos.map((q) => ({ id: q.clave, t: Date.parse(q.ts), v: q.valor * k(p.series.find((s) => s.clave === q.clave)?.unidad ?? null) })),
  }
}
/** Nulo mientras llega; un texto si no se pudo. */
export function fichaDeAlerta(sistema: string, id: string): FichaA | string | null {
  const p = { id: `${sistema}/${id}` }, f = leer('fichaAlerta', p, 60_000)
  if (!f) { const e = falloDe('fichaAlerta', p); return !e ? null : e.estado === 404 || e.estado === 403 ? 'Esta alerta ya no está' : e.message }
  const z = f.sistema.zona, a = f.alerta
  return {
    id: a.id, sistema, carril: f.carril, casa: f.sistema.nombre, zona: z, x: itemPor(sistema), titulo: a.titulo.replace(/ \d+ veces( hoy)?$/, ''), asunto: a.asunto, g: a.gravedad, abierta: a.hasta === null, oculta: !!a.oculta,
    desde: Date.parse(a.desde), hasta: a.hasta ? Date.parse(a.hasta) : hora.ms, cuando: cuando(a.desde, z), lapso: lapso(a.desde, a.hasta),
    veces: f.episodios.length > 1 ? f.episodios.map((e) => ({ cuando: cuando(e.desde, z), lapso: lapso(e.desde, e.hasta) })) : [],
    significa: f.significa, hacer: f.hacer, prueba: f.prueba && pruebaDe(f.prueba), tecnico: f.tecnico,
    otras: { total: f.otras.cuantas, L: f.otras.lista.map((q) => ({ id: q.id, ms: Date.parse(q.desde), g: q.gravedad, cuando: cuando(q.desde, z), lapso: lapso(q.desde, q.hasta) })) }, hoy: hora.ms,
  }
}
/** Vuelve a pedirla. */
export const reintentarFicha = (sistema: string, id: string) => caduca('fichaAlerta', `${sistema}/${id}`)

// ── La línea de tiempo ──
export interface EventoL { id: string; carril: Carril; t: string; desde: number; /** El final, o ahora si sigue. Igual que `desde`: fue de un momento. */ hasta: number; abierto: boolean; g: Gravedad | null; alerta: string | null; visita: string | null; cuando: string; lapso: string; /** Solo la hora a la que empezó, y hace cuántos días. */ hora: string; k: number; /** Lo que lo explica en pocas letras. Vacío: no hay nada corto que decir. */ dato: string }
export const CARRILES: Record<Carril, string> = { red: 'Red', inversor: 'Inversor', bateria: 'Batería', strings: 'Strings', conexion: 'Conexión', visitas: 'Visitas', cambios: 'Cambios', papeles: 'Papeles' }
const RATO = 5 * 60_000
/** Lo que pasó entre dos días, contados desde hoy hacia atrás. Nulo mientras llega; un texto si no se pudo. */
export function eventosDe(sistema: string, k0: number, dias: number): { L: EventoL[]; faltan: number } | string | null {
  const z = zonaDe(sistema), de = hora.dia - k0, p = { id: sistema, consulta: { desde: new Date(msDe(de, 0, z)).toISOString(), hasta: new Date(msDe(de + dias, 0, z)).toISOString() } }, r = leer('eventos', p, RATO)
  if (!r) { const e = falloDe('eventos', p); return e ? e.message : null }
  return { L: r.eventos.map((e) => eventoDe(e, z)), faltan: r.faltan }
}
const eventoDe = (e: Api.Evento, z: string): EventoL => { const d = deTs(e.desde, z); return { id: e.id, carril: e.carril, t: e.titulo, desde: Date.parse(e.desde), hasta: e.hasta ? Date.parse(e.hasta) : e.abierto ? hora.ms : Date.parse(e.desde), abierto: e.abierto, g: e.gravedad, alerta: e.alertaId, visita: e.visitaId, cuando: cuando(e.desde, z), lapso: e.hasta || e.abierto ? lapso(e.desde, e.hasta) : '', hora: relojDe(d.h), k: hora.dia - d.dia, dato: e.dato ?? '' } }

// ── El Historial: una sola tira de tiempo ──
/** Se pide por bloques fijos de cuatro semanas: moverse no pide dos veces lo mismo y, al día siguiente, lo de antes sigue valiendo. */
const BLOQUE = 28
/** `falta`: los ratos que aún no han llegado, en ms. Ahí no se sabe qué pasó. `mal`: por qué no se pudieron pedir. */
export interface TramoL { L: EventoL[]; falta: [number, number][]; mal: string | null }
type Bloque = { r: Api.EventosSistema } | { de: number; a: number; mal: string | null }
/** Uno con más de lo que cabe en una respuesta se pide por mitades, primero de días enteros y luego del día: no se pierde nada. En un minuto cabe todo. */
function bloque(sistema: string, de: number, a: number, z: string, papeles: boolean): Bloque[] {
  const p = { id: sistema, consulta: { desde: new Date(de).toISOString(), hasta: new Date(a).toISOString(), ...(papeles && { papeles: 'true' as const }) } }, r = leer('eventos', p, a > hora.ms ? RATO : 6 * RATO)
  if (!r) return [{ de, a, mal: falloDe('eventos', p)?.message ?? null }]
  if (r.faltan > 0 && a - de > M) { const dias = Math.round((a - de) / D), m = dias > 1 ? msDe(local(de, z).dia + (dias >> 1), 0, z) : Math.floor((de + a) / 2); return [...bloque(sistema, de, m, z, papeles), ...bloque(sistema, m, a, z, papeles)] }
  return [{ r }]
}
const hechos = new Map<string, { R: unknown[]; de: string; v: TramoL }>()
/** Lo que pasó en ese rato, del más antiguo al más reciente, con lo que haya llegado. `papeles`: también las cotizaciones y lo que está por vencer. */
export function tramoDe(sistema: string, desde: number, hasta: number, papeles = false): TramoL {
  const z = zonaDe(sistema), i0 = Math.floor(local(desde, z).dia / BLOQUE), i1 = Math.floor(local(Math.min(hasta, hora.ms), z).dia / BLOQUE), B: Bloque[] = []
  for (let i = i0; i <= i1; i++) B.push(...bloque(sistema, msDe(i * BLOQUE, 0, z), msDe((i + 1) * BLOQUE, 0, z), z, papeles))
  // Mientras no llegue nada nuevo es la misma lista: quien la pinta no repite el trabajo. Lo que sigue crece de minuto en minuto.
  const k = `${sistema}|${papeles}|${i0}|${i1}`, R = B.map((b) => ('r' in b ? b.r : b.mal ?? '')), ya = hechos.get(k), abierto = B.some((b) => 'r' in b && b.r.eventos.some((e) => e.abierto)), de = `${hora.dia}|${z}|${abierto ? Math.floor(hora.ms / 60_000) : ''}`
  if (ya && ya.de === de && ya.R.length === R.length && ya.R.every((q, i) => q === R[i])) return ya.v
  const M = new Map<string, EventoL>(); for (const b of B) if ('r' in b) for (const e of b.r.eventos) if (!M.has(e.id)) M.set(e.id, eventoDe(e, z))
  const F = B.flatMap((b) => ('r' in b ? [] : [b])), v: TramoL = { L: [...M.values()].sort((p, q) => p.desde - q.desde || (p.id < q.id ? -1 : 1)), falta: F.map((b) => [b.de, Math.min(b.a, hora.ms)]), mal: F.find((b) => b.mal)?.mal ?? null }
  if (hechos.size > 400) hechos.clear(); hechos.set(k, { R, de, v }); return v
}
/** Lo que no llegó, otra vez. */
export const reintentarTramo = (sistema: string) => { caduca('eventos', sistema); caduca('diasEventos', sistema) }
/** Cuánto pasó un día por un carril con una gravedad. `k`: hace cuántos días; `fin`: hasta qué día llegó la más larga, si pasó de ese. */
export interface DiaL { k: number; c: Carril; g: Gravedad | null; n: number; fin: number | null }
/** Todos los días con algo desde el principio, del más antiguo al más reciente. */
export interface DiasL { primero: number | null; dias: DiaL[] }
const cuentas = new WeakMap<Api.DiasEventos, { hoy: number; v: DiasL }>()
/** Nulo mientras llega; un texto si no se pudo. */
export function diasDe(sistema: string, papeles = false): DiasL | string | null {
  const p = { id: sistema, consulta: papeles ? { papeles: 'true' as const } : {} }, r = leer('diasEventos', p, RATO); if (!r) return falloDe('diasEventos', p)?.message ?? null
  const ya = cuentas.get(r); if (ya?.hoy === hora.dia) return ya.v
  const v: DiasL = { primero: r.primero ? Date.parse(r.primero) : null, dias: r.dias.map((d) => ({ k: hora.dia - diaDe(d.dia), c: d.carril, g: d.gravedad, n: d.n, fin: d.hasta ? hora.dia - diaDe(d.hasta) : null })) }
  cuentas.set(r, { hoy: hora.dia, v }); return v
}
/** Ahora mismo, en ms, con la hora del servidor. */
export const ahoraL = () => hora.ms
/** «Hoy», «Ayer», «sáb 26 dic». `k`: hace cuántos días. */
export const nombreDia = (k: number) => diceDia(hora.dia - k, hora.dia)
/** Lo que se ve de la tira, en palabras. */
export const nombreTramo = (a: number, b: number, sistema: string) => diceTramo(a, b, hora.ms, zonaDe(sistema))
/** El mes de hace `n`: cómo se llama, hace cuántos días empezó, cuántos tiene y en qué día de la semana cae el primero (0, lunes). */
export function mesDe(n: number): { t: string; k: number; dias: number; hueco: number } { const p = partes(hora.dia), de = Date.UTC(p.anio, p.mes - n, 1) / D, a = Date.UTC(p.anio, p.mes - n + 1, 1) / D, q = partes(de); return { t: `${MES_ENTERO[q.mes]}${q.anio === p.anio ? '' : ` ${q.anio}`}`, k: hora.dia - de, dias: a - de, hueco: (q.semana + 6) % 7 } }
const MES_ENTERO = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
/** Los días de un periodo con algo que contar, para marcarlos en las barras: el tono más grave de cada uno. `k`: hace cuántos días. Vacío mientras no llega. */
export function diasConEventos(sistema: string, k0: number, dias: number): Map<number, { g: Gravedad; n: number }> {
  const r = eventosDe(sistema, k0, dias), M = new Map<number, { g: Gravedad; n: number }>(), P = { critica: 0, aviso: 1, info: 2 }, z = zonaDe(sistema); if (!r || typeof r === 'string') return M
  for (const e of r.L) { if (!e.g) continue; const k = hora.dia - deTs(new Date(e.desde).toISOString(), z).dia, a = M.get(k); M.set(k, { g: a && P[a.g] <= P[e.g] ? a.g : e.g, n: (a?.n ?? 0) + 1 }) }
  return M
}
/** Lo mismo para unas barras cualquiera, que dicen cuándo empieza cada una: días o meses. En el orden de las barras. */
export function diasMarcados(sistema: string, ini: string[]): ({ g: Gravedad; n: number } | undefined)[] {
  if (!ini.length) return []
  const z = zonaDe(sistema), I = ini.map((ts) => hora.dia - deTs(ts, z).dia), k0 = I[0]!, fin = I.length > 1 ? Math.max(0, I.at(-1)! - (I[0]! - I[1]! > 20 ? 31 : 0)) : k0, k1 = Math.max(0, fin), M = diasConEventos(sistema, k0, k0 - k1 + 1), P = { critica: 0, aviso: 1, info: 2 }
  return I.map((k, i) => { let r: { g: Gravedad; n: number } | undefined; const hasta = I[i + 1] ?? k1 - 1; for (let j = k; j > hasta; j--) { const q = M.get(j); if (q) r = { g: r && P[r.g] <= P[q.g] ? r.g : q.g, n: (r?.n ?? 0) + q.n } } return r })
}
/** La medianoche de hace `k` días, en ms, y en qué hora de una fila de días que empieza hace `k0` cae un momento. */
export const inicioHace = (k: number, sistema: string) => msDe(hora.dia - k, 0, zonaDe(sistema))
export const horaEnFila = (ms: number, k0: number, sistema: string) => { const t = deTs(new Date(ms).toISOString(), zonaDe(sistema)); return (t.dia - (hora.dia - k0)) * 24 + t.h }
/** Hace cuántos días fue. */
export const haceDias = (ms: number, sistema: string) => hora.dia - deTs(new Date(ms).toISOString(), zonaDe(sistema)).dia
const S = 1000, M = 60 * S, H = 60 * M, D = 24 * H, PASOS = [5 * S, 10 * S, 15 * S, 30 * S, M, 2 * M, 5 * M, 10 * M, 15 * M, 30 * M, H, 2 * H, 3 * H, 6 * H, 12 * H, D, 2 * D, 7 * D, 14 * D]
/** Las marcas de un eje de tiempo, a horas redondas del sistema: la hora con segundos, la hora, el día o el mes, según lo que quepa. */
export function marcasDe(a: number, b: number, caben: number, zona: string): { ms: number; t: string; dia?: boolean }[] {
  const paso = PASOS.find((p) => (b - a) / p <= caben), z = desfase(a, zona)
  if (!paso) { const cada = Math.max(1, Math.ceil((b - a) / (30.5 * D) / caben)), r: { ms: number; t: string }[] = [], p = partes(deTs(new Date(a).toISOString(), zona).dia); for (let i = 1; i < 40; i++) { const d = Math.round(Date.UTC(p.anio, p.mes + i, 1) / D), ms = msDe(d, 0, zona); if (ms > b) break; if ((p.mes + i) % cada === 0) r.push({ ms, t: `${corta(d, false).replace(/^\d+ /, '')}${partes(d).mes === 0 ? ` ${partes(d).anio}` : ''}` }) } return r }
  const L: { ms: number; t: string; dia?: boolean }[] = []
  for (let g = Math.ceil((a + z) / paso) * paso; g - z <= b; g += paso) { const ms = g - z, dia = g % D === 0; L.push({ ms, dia, t: dia ? corta(Math.round(g / D), false) : paso < M ? relojS(ms, zona) : reloj((g % D) / H) }) }
  return L
}
