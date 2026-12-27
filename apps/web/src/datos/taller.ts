/**
 * El taller: completar un sistema, y corregirlo, sobre su propio dibujo. Los equipos, los strings y el servicio de la calle se cambian con los
 * mismos cambios que las piezas y los cables (`instalacion.ts`); aquí está lo que falta, qué se gana y las cuentas de cada ficha.
 */
import { deFila, type Fila } from './app.ts'
import type { Api } from '@electsun/contratos'
import { entradasDe, repartos, vocEnFrio, type Clase, type EnEntrada, type Equipo, type Falta, type Id, type Instalacion, type Servicio } from '@electsun/instalacion'
import { aplica, instDe, sella, type Cambio, type Catalogo, type Que } from '../fuentes/real/adaptar/cambios.ts'
import { conMonitoreo } from '../fuentes/real/adaptar/instalacion.ts'
import { corta, deTs } from '../fuentes/real/adaptar/tiempo.ts'
import { ErrorDatos } from '../fuentes/real/fuente.ts'
import { caduca, cambiar, hora, leer, mandar } from '../fuentes/real/tienda.ts'
import { uuid } from '../fuentes/real/uuid.ts'
import { dondeEsta, type Esquema } from '../instalacion/grupos.ts'
import type { QueEquipo } from './alta.ts'
import type { Item } from './flota.ts'
import { con, instalacionDe, serieDe, suelta, type Perfil } from './instalacion.ts'
import type { EscenaId } from './modelo.ts'
import { fichaDe } from './sistemas.ts'

export type { QueEquipo }
/** Los sistemas se completan y se corrigen en su taller. */
export const TALLER = true
const cat = (): Catalogo => (leer('catalogo', {}, 864e5) ?? []) as Catalogo, deCat = (id: string | null) => (id ? cat().find((c) => c.id === id) : undefined)

// ── Los equipos ──
export interface EquipoT { id: Id; catalogoId: string | null; /** Vacío: se sabe que lo hay, no cuál es. */ modelo: string; marca: string | null; cantidad: number }
/** Los que admite la API en cada equipo. Los inversores van de uno en uno: su tope es el de la planta. */
export const TOPE: Record<QueEquipo, number> = { inversor: 60, panel: 500, bateria: 100 }
const deTipo = (p: Perfil, q: QueEquipo) => p.inst.equipos.filter((e) => e.tipo === q)
/** Los de una clase, cada modelo por su lado; los inversores, uno a uno. */
export const equiposDe = (p: Perfil, q: QueEquipo): EquipoT[] => deTipo(p, q).map((e) => { const c = deCat(e.catalogoId), marca = c?.brand ?? null, serie = c?.['modelSeries']; return { id: e.id, catalogoId: e.catalogoId, modelo: c ? (typeof serie === 'string' ? serie : c.displayName) : e.modelo, marca, cantidad: e.cantidad } })
/** De qué paneles es un string. Si no lo dice y solo hay unos, de esos. */
const suPanel = (p: Perfil) => { const L = deTipo(p, 'panel'), uno = L.length === 1 ? L[0]!.id : null; return (s: { panelId: Id | null }) => s.panelId ?? uno }
const cambios = (p: Perfil, Q: Que[]) => con(p, Q.map((que) => ({ que })))
const queEs = (q: QueEquipo, e: { catalogoId: string | null; modelo: string }): NonNullable<Extract<Que, { que: 'equipo' }>['datos']['es']> => (e.catalogoId ? { catalogoId: e.catalogoId } : { tipo: q, modelo: e.modelo || null })
/** Pone uno, o dice que ese era otro modelo. `id` nulo: es uno más. Devuelve también cómo se llama. */
export function ponEquipo(p: Perfil, q: QueEquipo, id: Id | null, e: { catalogoId: string | null; modelo: string }, { cantidad = 1, desde }: { cantidad?: number; /** Desde cuándo está puesto, si se sabe. */ desde?: string | null } = {}): [Perfil, Id] {
  if (id) return [cambios(p, [{ que: 'equipo', equipo: id, datos: { es: queEs(q, e) } }]), id]
  const nuevo = uuid(), sigue = cambios(p, [{ que: 'equipo', equipo: nuevo, datos: { es: queEs(q, e), cantidad: q === 'inversor' ? 1 : cantidad, ...(desde && { instalado: desde }) } }])
  return [sigue === p ? p : suelta(sigue), nuevo]
}
export const ponCantidad = (p: Perfil, id: Id, n: number): Perfil => cambios(p, [{ que: 'equipo', equipo: id, datos: { cantidad: n } }])
export const ponPuesto = (p: Perfil, id: Id, dia: string): Perfil => cambios(p, [{ que: 'equipo', equipo: id, datos: { instalado: dia || null } }])
/** Los inversores se cuentan por modelo y cada uno es un equipo: al quitar se van primero los que no tienen serie. */
export const igualesA = (p: Perfil, id: Id): Id[] => { const L = deTipo(p, 'inversor'), e = L.find((x) => x.id === id); return e ? L.filter((x) => x.catalogoId === e.catalogoId && x.modelo === e.modelo).map((x) => x.id) : [] }
export function ponIguales(p: Perfil, sistema: string, id: Id, n: number, desde?: string | null): Perfil {
  const L = igualesA(p, id), e = p.inst.equipos.find((x) => x.id === id); if (!e || n === L.length || n < 1) return p
  if (n > L.length) return suelta(cambios(p, Array.from({ length: n - L.length }, (): Que => ({ que: 'equipo', equipo: uuid(), datos: { es: queEs('inversor', e), cantidad: 1, ...(desde && { instalado: desde }) } }))))
  const fuera = [...L].reverse().sort((a, b) => +!!serieDe(sistema, a) - +!!serieDe(sistema, b)).filter((x) => x !== id).slice(0, L.length - n)
  return suelta(cambios(p, fuera.map((equipo): Que => ({ que: 'quitar_equipo', equipo }))))
}
export const ponSerie = (p: Perfil, id: Id, serie: string): Perfil => cambios(p, [{ que: 'equipo', equipo: id, datos: { serie: serie.trim() || null } }])
/** Uno que no era. Con unos paneles se van sus strings. */
export const quitaEquipo = (p: Perfil, id: Id): Perfil => suelta(cambios(p, [...p.inst.strings.filter((s) => suPanel(p)(s) === id).map((s): Que => ({ que: 'quitar_string', string: s.id })), { que: 'quitar_equipo', equipo: id }]))
/** Lo que dan todos. Nulo: de alguno no se sabe, y la suma de los demás no sería la del sistema. */
function suma(p: Perfil, q: QueEquipo, f: (t: NonNullable<Equipo['tecnica']>) => number | null): number | null { const E = deTipo(p, q), v = E.map((e) => (e.tecnica ? f(e.tecnica) : null)); return !E.length || v.some((x) => x === null) ? null : E.reduce((s, e, i) => s + v[i]! * e.cantidad, 0) }
export const totales = (p: Perfil): { kwp: number | null; kw: number | null; kwh: number | null } => { const w = suma(p, 'panel', (t) => (t.tipo === 'panel' ? t.potenciaW : null)); return { kwp: w === null ? null : w / 1000, kw: suma(p, 'inversor', (t) => (t.tipo === 'inversor' ? t.potenciaKw : null)), kwh: suma(p, 'bateria', (t) => (t.tipo === 'bateria' ? t.capacidadKwh : null)) } }

// ── Lo que aún no está, para poder tocarlo ──
const FALSO = (q: QueEquipo) => `+${q}`
/** El dibujo con un sitio vacío por cada equipo que falta. Solo se ve: nada de esto se guarda ni entra en ninguna cuenta. */
export function conHuecos(p: Perfil): Instalacion {
  if (!p.r) return instalacionDe(p)
  const hay = (q: QueEquipo) => deTipo(p, q).length > 0, pan = deTipo(p, 'panel'), Q: Que[] = []
  if (!hay('inversor')) Q.push({ que: 'equipo', equipo: FALSO('inversor'), datos: { es: { tipo: 'inversor' } } })
  if (!pan.length) Q.push({ que: 'equipo', equipo: FALSO('panel'), datos: { es: { tipo: 'panel' } } })
  if (!hay('bateria') && p.como.tipo !== 'inyeccion') Q.push({ que: 'equipo', equipo: FALSO('bateria'), datos: { es: { tipo: 'bateria' } } })
  if (!p.inst.strings.length) Q.push({ que: 'string', string: '+string', datos: { mppt: 1, nombre: 'Paneles', panelId: pan[0]?.id ?? FALSO('panel'), enSerie: pan.reduce((s, e) => s + e.cantidad, 0) || 1, inversorId: deTipo(p, 'inversor')[0]?.id ?? null } })
  return Q.length ? conMonitoreo(instDe(aplica(p.r, Q.map((q) => ({ cambio: sella(q, 0) as Cambio })), '', []))) : instalacionDe(p)
}
/** Esa pieza o ese cable no está de verdad: sale porque falta un equipo, y es él lo que hay que poner. Nulo: está. */
export function esHueco(p: Perfil, id: Id): QueEquipo | null {
  if (!p.r || p.inst.piezas.some((x) => x.id === id) || p.inst.cables.some((x) => x.id === id)) return null
  const falta = (q: QueEquipo) => (q === 'panel' ? !p.inst.strings.length : !deTipo(p, q).length), de: QueEquipo = /bateria/.test(id) ? 'bateria' : /string|fusible|seccionador/.test(id) ? 'panel' : 'inversor'
  return falta(de) ? de : (['inversor', 'panel', 'bateria'] as const).find(falta) ?? null
}
/** Lo que falta de lo que sí está. */
export const deVerdad = (p: Perfil, F: Falta[]): Falta[] => F.filter((f) => f.donde === 'servicio' || p.inst.piezas.some((x) => x.id === f.donde) || p.inst.cables.some((x) => x.id === f.donde))

// ── Los strings ──
export interface StringT { id: Id | null; enSerie: number; mppt: number; /** Nulo: hay varios y nadie ha dicho de cuál es. */ inversorId: Id | null }
export const stringsDe = (p: Perfil, panel: Id): StringT[] => { const I = deTipo(p, 'inversor'); return p.inst.strings.filter((s) => suPanel(p)(s) === panel).map((s) => ({ id: s.id, enSerie: s.enSerie, mppt: s.mppt, inversorId: s.inversorId ?? (I.length === 1 ? I[0]!.id : null) })) }
/** Deja así los strings de esos paneles, tocando lo menos posible: el que sigue conserva su nombre, su orientación y lo que se anotó de él. */
export function ponStrings(p: Perfil, panel: Id, L: StringT[]): Perfil {
  const hay = p.inst.strings.filter((s) => suPanel(p)(s) === panel), usados = new Set(p.inst.strings.map((s) => s.nombre)), Q: Que[] = [], quedan = new Set(L.map((s) => s.id)), libres = hay.filter((s) => !quedan.has(s.id)), I = deTipo(p, 'inversor')
  const nombre = () => { for (let n = 1; ; n++) if (!usados.has(`String ${n}`)) { usados.add(`String ${n}`); return `String ${n}` } }
  for (const s of L) {
    const ya = (s.id && hay.find((q) => q.id === s.id)) || libres.shift()
    if (!ya) { Q.push({ que: 'string', string: uuid(), datos: { nombre: nombre(), panelId: panel, enSerie: s.enSerie, mppt: s.mppt, inversorId: s.inversorId } }); continue }
    const suyo = ya.inversorId ?? (I.length === 1 ? I[0]!.id : null), datos = { ...(ya.enSerie !== s.enSerie && { enSerie: s.enSerie }), ...(ya.mppt !== s.mppt && { mppt: s.mppt }), ...(suyo !== s.inversorId && { inversorId: s.inversorId }) }
    if (Object.keys(datos).length) Q.push({ que: 'string', string: ya.id, datos })
  }
  for (const s of libres) Q.push({ que: 'quitar_string', string: s.id })
  const q = cambios(p, Q); return hay.length === L.length ? q : suelta(q)
}
const panelDe = (p: Perfil, id: Id) => { const t = p.inst.equipos.find((e) => e.id === id)?.tecnica; return t?.tipo === 'panel' ? t : null }
/** Formas de estar puestos que caben según las fichas, para escribir de un toque lo que se ve en el techo. No es una recomendación. Vacío: ninguna, o a una ficha le falta un dato. */
export function atajosDe(p: Perfil, panel: Id): StringT[][] {
  const E = deTipo(p, 'inversor').map((i) => entradasDe(i.id, deCat(i.catalogoId))); if (!E.length || E.some((x) => !x)) return []
  const ocupa = new Set(p.inst.strings.filter((s) => suPanel(p)(s) !== panel).map((s) => `${s.inversorId ?? (E.length === 1 ? E[0]![0]!.inversor : '')}|${s.mppt}`)), n = p.inst.equipos.find((e) => e.id === panel)?.cantidad ?? 0
  return repartos(n, panelDe(p, panel), E.flatMap((x) => x!).filter((x) => !ocupa.has(`${x.inversor}|${x.mppt}`))).map((L) => L.map((s: EnEntrada) => ({ id: null, enSerie: s.enSerie, mppt: s.mppt, inversorId: s.inversor })))
}
export interface Tension { /** V en vacío la mañana más fría. */ frio: number | null; /** Lo que admite su inversor. */ tope: number | null; /** Por debajo no trabaja. */ min: number | null; /** V trabajando. */ trabaja: number | null }
export function tensionDe(p: Perfil, panel: Id, s: Pick<StringT, 'enSerie' | 'inversorId'>): Tension {
  const t = panelDe(p, panel), e = p.inst.equipos.find((q) => q.id === s.inversorId)?.tecnica, i = e?.tipo === 'inversor' ? e : null, T = [i?.mpptMaxV, i?.tensionMaxV].filter((v): v is number => v != null)
  return { frio: t?.vocV ? vocEnFrio(t.vocV, s.enSerie) : null, tope: T.length ? Math.min(...T) : null, min: i?.mpptMinV ?? null, trabaja: t?.vmpV ? t.vmpV * s.enSerie : null }
}
/** Las entradas de un inversor. Sin saberlo, las que admite la API. */
export const cuantasEntradas = (p: Perfil, inversor: Id | null): number => { const t = p.inst.equipos.find((e) => e.id === inversor)?.tecnica; return (t?.tipo === 'inversor' && t.entradas) || 12 }

// ── La calle ──
export const servicioDe = (p: Perfil): Servicio => ({ voltaje: null, fases: null, amperios: null, medicionNeta: null, ...p.inst.servicio })
/** El voltaje va siempre con sus fases. */
export const ponServicio = (p: Perfil, s: Partial<Servicio>): Perfil => cambios(p, [{ que: 'servicio', datos: s }])
/** De qué inversor es la pinza de la entrada, con varios. */
export const pinzaDe = (p: Perfil): Id | null => p.r?.como.pinzaDe ?? null
export const ponPinzaDe = (p: Perfil, id: Id): Perfil => cambios(p, [{ que: 'como', datos: { pinzaDe: id } }])

// ── Qué falta, y quién lo sabe ──
export type Cuando = 'oficina' | 'casa' | 'monitoreo'
export interface Pendiente { id: string; /** Qué se abre: una tarjeta o un cable del dibujo. */ donde: Id; clase: Clase; t: string; gana: string; momento: Cuando; /** Cuántos datos. */ n: number }
/** Lo que falta, junto por lo que se toca: un cable con su breaker son una sola parada. En cada momento, primero lo que más abre. */
export function pendientesDe(x: Item, p: Perfil, e: Esquema, F: Falta[]): Pendiente[] {
  const r: Pendiente[] = [], inv = deTipo(p, 'inversor'), pan = deTipo(p, 'panel'), bat = deTipo(p, 'bateria'), sin = (L: Equipo[]) => !L.length || L.some((q) => !q.modelo), f = fichaDe(x.id)
  if (sin(inv)) r.push({ id: 'inversor', donde: 'inversor', clase: 'inversor', t: 'Qué inversor', gana: 'Saber cuánto da y cuánto aguanta', momento: 'oficina', n: 1 })
  if (sin(pan)) r.push({ id: 'panel', donde: 'panel', clase: 'panel', t: 'Qué paneles', gana: 'Saber cuánto debería producir', momento: 'oficina', n: 1 })
  if (p.como.tipo !== 'inyeccion' && sin(bat)) r.push({ id: 'bateria', donde: 'bateria', clase: 'bateria', t: 'Qué batería', gana: 'Saber cuánto dura sin luz', momento: 'oficina', n: 1 })
  else if (bat.length && f && !f.sistema.usoBateria) r.push({ id: 'uso', donde: 'bateria', clase: 'bateria', t: 'Para qué es la batería', gana: 'Saber si va como debe', momento: 'oficina', n: 1 })
  // Uno a uno: los de un modelo pueden estar repartidos y los del otro no.
  const cuenta = (id: Id) => p.inst.strings.filter((s) => suPanel(p)(s) === id).reduce((s, q) => s + q.enSerie, 0)
  if (!sin(pan) && pan.some((q) => cuenta(q.id) !== q.cantidad)) r.push({ id: 'reparto', donde: 'panel', clase: 'panel', t: 'Cuántos en cada string', gana: 'Ver cada string y saber cuál falla', momento: 'casa', n: 1 })
  const sinSerie = f ? inv.filter((q) => q.modelo && !serieDe(x.id, q.id)).length : 0
  if (sinSerie) r.push({ id: 'serie', donde: 'inversor', clase: 'inversor', t: inv.length > 1 ? (sinSerie === inv.length ? 'Las series de los inversores' : `La serie de ${sinSerie === 1 ? 'un inversor' : `${sinSerie} inversores`}`) : 'Serie del inversor', gana: 'Reclamar su garantía', momento: 'casa', n: sinSerie })
  const DE: Partial<Record<Clase, string>> = { panel: 'los paneles', bateria: 'la batería', inversor: inv.length > 1 ? 'los inversores' : 'el inversor', medidor: 'el medidor', calle: 'la calle', carga: 'la casa', generador: 'el generador', monitoreo: 'el Link', bypass: 'el bypass', transferencia: 'la transferencia', transformador: 'el transformador' }
  const nombre = (id: Id) => { const g = e.grupos.find((q) => q.id === id); if (!g || g.union) return 'la derivación'; const n = g.piezas[0]!.nombre; return DE[g.clase] ?? (/^(Tablero|Breaker|Seccionador|Fusible)/.test(n) ? `el ${n.toLowerCase()}` : n.toLowerCase()) }
  for (const q of deVerdad(p, F)) {
    if (q.datos.includes('monitoreo') || q.datos.includes('modelo')) continue
    const donde = q.donde === 'servicio' ? (p.como.tipo === 'aislado' ? 'carga' : 'calle') : dondeEsta(e, q.donde), id = `casa:${donde}`; if (!donde) continue
    const h = e.hilos.find((z) => z.id === donde), g = e.grupos.find((z) => z.id === donde), ya = r.find((z) => z.id === id); if (ya) { ya.n += q.datos.length; continue }
    const que = q.datos.includes('inversor') || q.datos.includes('strings') ? 'De qué inversor es cada string' : q.datos.includes('pinzaDe') ? 'De qué inversor es la pinza' : g?.clase === 'inversor' ? 'Dónde va la pinza' : g?.clase === 'calle' ? 'El servicio de la calle' : g?.clase === 'carga' ? 'El voltaje de la casa' : g?.piezas[0]!.nombre
    // Para decir de qué inversor es cada string se abren los paneles: allí se reparten.
    const abre = q.datos.includes('strings') ? 'panel' : q.datos.includes('pinzaDe') ? 'inversor' : donde
    if (que === 'De qué inversor es cada string' && r.some((z) => z.t === que)) continue
    r.push({ id, donde: abre, clase: h ? h.pasa.find((z) => !z.union)?.clase ?? 'breaker' : g!.clase, t: h && que === undefined ? `De ${nombre(h.de)} a ${nombre(h.a)}`.replace('De el ', 'Del ').replace(' a el ', ' al ') : que ?? '', gana: q.gana, momento: 'casa', n: q.datos.length })
  }
  if (x.sinLink) r.push({ id: 'monitoreo', donde: 'monitoreo', clase: 'monitoreo', t: 'Conectar el Link', gana: 'Ver en vivo lo que pasa por cada pieza', momento: 'monitoreo', n: 1 })
  return r
}
/** Lo que se anotó y no tiene dónde ir, para que nadie crea que se perdió. */
export const perdidosDe = (p: Perfil): { id: string; porque: string; quien: string }[] => (p.r?.sueltos ?? []).map((s) => ({ id: s.id, porque: s.porque, quien: s.quien }))
/** Le falta un equipo o cómo van los paneles: su ficha lo dice y lleva al taller. */
export const incompleto = (p: Perfil): boolean => !!p.r && (deTipo(p, 'inversor').length === 0 || deTipo(p, 'panel').length === 0 || (p.como.tipo !== 'inyeccion' && deTipo(p, 'bateria').length === 0) || p.inst.equipos.some((e) => ['inversor', 'panel', 'bateria'].includes(e.tipo) && !e.modelo) || !p.inst.strings.length)

// ── El sitio: va en la ficha, y hace falta señal ──
export interface Sitio { nombre: string; sector: string; /** Calle y señas para llegar. */ referencia: string; provincia: string | null; lat: number; lon: number; escena: EscenaId; }
export function sitioDe(x: Item): Sitio | null { const s = fichaDe(x.id)?.sistema; return s ? { nombre: s.nombre, sector: s.sector, referencia: s.contacto?.direccion ?? '', provincia: s.provincia ?? null, lat: s.latitud, lon: s.longitud, escena: s.escena } : null }
/** Se ve al momento; si no entra, vuelve a como estaba. Devuelve el motivo si no se pudo. */
export async function ponSitio(x: Item, d: Partial<Sitio>): Promise<string | null> {
  const e: Api.EditarSistema = { ...(d.nombre !== undefined && { nombre: d.nombre.trim() }), ...(d.sector !== undefined && { sector: d.sector.trim() }), ...(d.referencia !== undefined && { direccion: d.referencia.trim() || null }), ...(d.provincia !== undefined && { provincia: d.provincia }), ...(d.lat !== undefined && { latitud: d.lat }), ...(d.lon !== undefined && { longitud: d.lon }), ...(d.escena && { escena: d.escena }) }
  const atras = cambiar('fichaSistema', { id: x.id }, (f) => ({ ...f, sistema: { ...f.sistema, ...e, ...(e.direccion !== undefined && f.sistema.contacto && { contacto: { ...f.sistema.contacto, direccion: e.direccion } }) } as Api.FichaSistema['sistema'] }))
  try { await mandar('editarSistema', { id: x.id, entrada: e }) } catch (f) { atras(); return f instanceof ErrorDatos && f.estado === 0 ? 'Hace falta señal para cambiar esto.' : f instanceof Error ? f.message : 'No se pudo guardar.' }
  for (const n of ['fichaSistema', 'sistema'] as const) caduca(n, x.id); caduca('flota'); return null
}

// ── Lo que dice el inversor ──
export interface Dicho { campo: string; dice: string; anotado: string | null; cuadra: boolean | null; /** Se puede pasar a la ficha tal cual. */ usa: boolean }
/** Lo que el último escaneo dedujo del inversor, al lado de lo anotado. Nulo: nunca se escaneó. `inversor`: con varios, el suyo. */
/** `fila`: con varios inversores leídos, cuál. De una dirección sin dueño se enseña lo que dijo, pero no se aplica a ninguno. */
export function dichoDe(x: Item, inversor: Id | null, fila?: Fila | null): { id: string; cuando: string; L: Dicho[] } | null {
  const e = leer('escaneos', { id: x.id }, 60_000)?.find((q) => q.estado === 'listo' && (fila ? deFila(q, fila) : inversor === null || (q.inversorId ?? null) === inversor)); if (!e) return null
  return { id: e.id, cuando: corta(deTs(e.pedido, hora.zona).dia, false), L: e.deducido.map((d) => ({ campo: d.campo, dice: d.valor, anotado: d.ficha ?? null, cuadra: d.coincide, usa: d.aplicable && d.coincide !== true && !(fila && !fila.inversorId) })) }
}
export async function usaLoDicho(x: Item, escaneo: string, campos: string[]): Promise<string | null> {
  try { await mandar('aplicarEscaneo', { id: escaneo, entrada: { campos } }) } catch (e) { return e instanceof ErrorDatos && e.estado === 0 ? 'Hace falta señal para esto.' : e instanceof Error ? e.message : 'No se pudo.' }
  for (const n of ['fichaSistema', 'instalacion', 'escaneos', 'sistema', 'alertas'] as const) caduca(n, x.id); caduca('flota'); return null
}
