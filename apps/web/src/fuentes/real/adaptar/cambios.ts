/**
 * Lo que alguien acaba de cambiar en la instalación, puesto encima de lo último que dijo el servidor: se ve ya, también sin señal. Cuando
 * el servidor contesta manda lo suyo; repetir aquí un cambio que ya trae no cambia nada. Puro.
 */
import type { Api } from '@electsun/contratos'
import { conPinzaDe, deCatalogo, insertar, plantilla, quitar, revisar, type Cable, type Equipo, type Id, type Instalacion, type Pieza, type StringPV } from '@electsun/instalacion'

type R = Api.InstalacionSistema
type Sin<T> = T extends unknown ? Omit<T, 'id' | 'cuando'> : never
export type Cambio = Api.CambioInstalacion
export type Que = Sin<Cambio>
type De<Q extends Que['que']> = Extract<Que, { que: Q }>
/** Lo que había antes de un cambio que se deshace: el servidor solo dice que se deshizo. */
export interface Parche { piezas: Pieza[]; cables: Cable[]; fuera: Id[]; como?: R['como']; servicio?: { s: R['servicio']; a: R['servicioAnotado'] } }
export interface Hecho { cambio: Cambio; repone?: Parche }
export type Catalogo = readonly (Readonly<Record<string, unknown>> & { id: string; type: string; brand: string; displayName: string })[]

const TIPO: Record<string, 'panel' | 'inversor' | 'bateria'> = { panel: 'panel', inverter: 'inversor', battery: 'bateria' }
const DEL_SITIO = new Set(['id', 'clase', 'equipo', 'string', 'inversor', 'de', 'a', 'puerto'])
const igual = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
const limpia = <T extends object>(x: T): T => Object.fromEntries(Object.entries(x).filter(([, v]) => v !== null && v !== undefined)) as T
const mal = (i: Instalacion) => new Set(revisar(i).map((x) => `${x.donde}|${x.que}`))
const vale = (antes: Instalacion, luego: Instalacion | null): luego is Instalacion => { if (!luego) return false; const M = mal(antes); return ![...mal(luego)].some((q) => !M.has(q)) }
const esDeFicha = (p: Pieza) => !!p.equipo || !!p.string || p.clase === 'monitoreo'
const inversores = (E: readonly Equipo[]) => E.filter((e) => e.tipo === 'inversor').reduce((n, e) => n + e.cantidad, 0)

// ── La hora y el nombre de cada cambio ──
let ultimo = 0
/** Nunca dos a la misma hora, y el nombre crece con ella: el servidor los pone en el orden en que se hicieron aunque el reloj del aparato vaya adelantado. */
export function sella<T extends Que>(q: T, ms: number): T & { id: string; cuando: string } { ultimo = Math.max(ultimo + 1, Math.floor(ms)); return { ...q, id: nombre(ultimo), cuando: new Date(ultimo).toISOString() } }
/** Un UUID que empieza por la hora. */
export function nombre(ms: number): string {
  const h = [...crypto.getRandomValues(new Uint8Array(10))].map((x) => x.toString(16).padStart(2, '0')).join(''), t = Math.max(0, Math.floor(ms)).toString(16).padStart(12, '0')
  return `${t.slice(0, 8)}-${t.slice(8)}-7${h.slice(0, 3)}-${'89ab'[parseInt(h[3]!, 16) % 4]}${h.slice(4, 7)}-${h.slice(7, 19)}`
}

// ── Rehacer el dibujo cuando cambia lo que sale de la ficha ──
/** El dibujo que saldría sin nada anotado. `conLink`: si alguien le puso ya un Link. */
function dePlantilla(r: R, i: Instalacion): Instalacion {
  // En el dibujo, una pieza se llama siempre igual aunque su equipo se haya cambiado por otro.
  const raiz = new Map(i.piezas.flatMap((p) => (p.equipo && p.clase !== 'monitoreo' ? [[p.equipo, p.id.split(':')[1] ?? p.equipo] as const] : []))), de = (id: Id) => raiz.get(id) ?? id, real = new Map([...raiz].map(([a, b]) => [b, a])), c = r.como
  const t = plantilla({
    tipo: c.tipo, casa: c.casa ?? undefined, generador: c.generador === 'no' ? null : c.generador, bypass: c.bypass ?? false, pinza: c.pinza, monitoreo: i.piezas.some((p) => p.clase === 'monitoreo'), servicio: r.servicio,
    equipos: r.equipos.map((e) => ({ ...e, id: de(e.id) })), strings: r.strings.map((s) => ({ ...s, ...(s.inversorId && { inversorId: de(s.inversorId) }) })),
  })
  return { ...t, equipos: r.equipos, strings: r.strings, piezas: t.piezas.map((p) => (p.equipo ? { ...p, equipo: real.get(p.equipo) ?? p.equipo } : p)) }
}
const campos = (x: object) => Object.fromEntries(Object.entries(x).filter(([k]) => !DEL_SITIO.has(k)))
/** Lo de `antes` con el modelo de `r`: las piezas nuevas sin anotar, y las que siguen, con todo lo suyo. Lo que ya no tiene dónde ir no sale. */
function rehace(antes: R, r: R): R {
  const era = instDe(antes), T0 = dePlantilla(antes, era), P0 = new Map(T0.piezas.map((p) => [p.id, p])), C0 = new Map(T0.cables.map((c) => [c.id, c])), P = new Map(era.piezas.map((p) => [p.id, p])), C = new Map(era.cables.map((c) => [c.id, c]))
  let i = dePlantilla(r, era)
  // Las que alguien puso en medio de un cable, en el orden en que se pueda; y las que cuelgan de otra, con sus cables.
  let esperan = era.piezas.filter((p) => !P0.has(p.id) && !p.equipo && !p.string)
  const suyos = (p: Pieza) => [era.cables.filter((c) => c.a === p.id), era.cables.filter((c) => c.de === p.id)] as const, esta = (id: Id) => i.cables.some((c) => c.id === id)
  const enMedio = (p: Pieza) => { const [llega, sale] = suyos(p); if (llega.length !== 1 || sale.length !== 1 || !esta(llega[0]!.id) || esta(sale[0]!.id)) return false; const q = insertar(i, llega[0]!.id, p, sale[0]!.id); return vale(i, q) ? ((i = q), true) : false }
  const colgada = (p: Pieza) => { const C = suyos(p).flat().filter((c) => i.piezas.some((q) => q.id === (c.de === p.id ? c.a : c.de)) && !esta(c.id)), q = { ...i, piezas: [...i.piezas, p], cables: [...i.cables, ...C] }; return C.length && vale(i, q) ? ((i = q), true) : false }
  // Una que cuelga solo se pone cuando ya no hay ninguna que quepa en medio: si no, la que va detrás de otra perdería su sitio.
  for (let x: Pieza | undefined; (x = esperan.find(enMedio) ?? esperan.find(colgada));) { const p = x; esperan = esperan.filter((q) => q !== p) }
  for (const p of T0.piezas) if (!P.has(p.id) && !esDeFicha(p)) { const q = i.piezas.some((x) => x.id === p.id) ? quitar(i, p.id) : null; if (q) i = q }
  // Lo que se recableó a mano sigue como se dejó, si sus dos puntas siguen ahí.
  const hay = new Set(i.piezas.map((p) => p.id)), movidos = i.cables.map((c) => { const x = C.get(c.id), o = C0.get(c.id); return x && o && (x.de !== c.de || x.a !== c.a) && (x.de !== o.de || x.a !== o.a) && hay.has(x.de) && hay.has(x.a) ? { ...c, de: x.de, a: x.a, puerto: x.puerto } : c }), q = { ...i, cables: movidos }
  if (vale(i, q)) i = q
  i = {
    ...i, piezas: i.piezas.map((p) => { const x = P.get(p.id), o = P0.get(p.id); return x?.anotado ? { ...p, ...campos(x) } : x && o ? { ...p, ...Object.fromEntries(Object.entries(campos(x)).filter(([k, v]) => !igual(v, (o as unknown as Record<string, unknown>)[k]))) } : p }),
    cables: i.cables.map((c) => { const x = C.get(c.id); return x && Object.keys(campos(x)).some((k) => k !== 'anotado' || x.anotado) ? { ...c, ...campos(x) } : c }),
  }
  return pon(r, i)
}
export const instDe = (r: R): Instalacion => ({ servicio: r.servicio, piezas: r.piezas as Pieza[], cables: r.cables as Cable[], equipos: r.equipos as Equipo[], strings: r.strings })
const pon = (r: R, i: Instalacion): R => { const q = conPinzaDe(i, r.como.pinzaDe); return { ...r, piezas: q.piezas as R['piezas'], cables: q.cables as R['cables'] } }

// ── Cada cambio ──
export function equipoDe(id: Id, es: NonNullable<De<'equipo'>['datos']['es']>, cat: Catalogo): Omit<Equipo, 'cantidad'> | null {
  if (!('catalogoId' in es)) return { id, catalogoId: null, tipo: es.tipo, modelo: `${es.marca ?? ''} ${es.modelo ?? ''}`.trim(), tecnica: null }
  const c = cat.find((q) => q.id === es.catalogoId), tipo = c && TIPO[c.type]; if (!c || !tipo) return null
  const t = deCatalogo(tipo, c), tecnica = t?.tipo === 'inversor' ? (({ corrientesPorEntradaA: _, ...x }) => x)(t) : t
  return { id, catalogoId: c.id, tipo, modelo: `${c.brand} ${typeof c['modelSeries'] === 'string' ? c['modelSeries'] : c.displayName}`.trim(), tecnica }
}
const enOrden = (L: StringPV[]) => [...L].sort((a, b) => a.mppt - b.mppt || a.nombre.localeCompare(b.nombre, 'es', { numeric: false }))
function uno(r: R, { cambio: c, repone }: Hecho, quien: string, cat: Catalogo): R {
  const anotado = { quien, cuando: Date.parse(c.cuando) }, i = instDe(r)
  const anota = <T extends Pieza | Cable>(L: T[], id: Id, datos: object): T[] => L.map((x) => { if (x.id !== id) return x; const n = { ...x } as Record<string, unknown>; for (const [k, v] of Object.entries(datos)) { if (v === undefined) continue; if (v === null) delete n[k]; else n[k] = v } n.anotado = anotado; return n as unknown as T })
  switch (c.que) {
    case 'pieza': return { ...r, piezas: anota(i.piezas, c.pieza, c.datos) as R['piezas'] }
    case 'cable': return { ...r, cables: anota(i.cables, c.cable, c.datos) as R['cables'] }
    case 'servicio': return { ...r, servicio: { voltaje: null, fases: null, amperios: null, medicionNeta: null, ...r.servicio, ...c.datos }, servicioAnotado: anotado }
    case 'como': return rehace(r, { ...r, como: { ...r.como, ...c.datos } })
    case 'insertar': { if (i.piezas.some((p) => p.id === c.pieza.id) || i.cables.some((x) => x.id === c.nuevo) || !i.cables.some((x) => x.id === c.cable)) return r; const q = insertar(i, c.cable, { ...limpia(c.pieza), anotado } as Pieza, c.nuevo); return vale(i, q) ? pon(r, q) : r }
    case 'armar': {
      const fuera = new Set(c.quita), une = <T extends { id: Id }>(L: T[], N: readonly object[]): T[] => { const M = new Map(N.map((n) => [(n as T).id, { ...limpia(n), anotado } as unknown as T])); return [...L.filter((x) => !fuera.has(x.id)).map((x) => { const n = M.get(x.id); M.delete(x.id); return n ? { ...x, ...n } : x }), ...M.values()] }
      const q = { ...i, piezas: une(i.piezas, c.piezas ?? []), cables: une(i.cables, c.cables ?? []) }; return vale(i, q) ? pon(r, q) : r
    }
    case 'quitar': { const p = i.piezas.find((x) => x.id === c.pieza), q = p && !esDeFicha(p) ? quitar(i, p.id) : null; return q ? pon(r, q) : r }
    case 'deshacer': {
      if (!repone) return r
      const fuera = new Set(repone.fuera), vuelve = <T extends { id: Id }>(L: T[], V: T[]): T[] => { const M = new Map(V.map((x) => [x.id, x])); return [...L.filter((x) => !fuera.has(x.id)).map((x) => { const n = M.get(x.id); M.delete(x.id); return n ?? x }), ...M.values()] }
      return { ...r, piezas: vuelve(i.piezas, repone.piezas) as R['piezas'], cables: vuelve(i.cables, repone.cables) as R['cables'], ...(repone.como && { como: repone.como }), ...(repone.servicio && { servicio: repone.servicio.s, servicioAnotado: repone.servicio.a }) }
    }
    case 'equipo': {
      const ya = i.equipos.find((e) => e.id === c.equipo), es = c.datos.es ? equipoDe(c.equipo, c.datos.es, cat) : null
      // Se corrige por uno del mismo tipo: de otro, el servidor lo deja esperando.
      if (c.datos.es && !es) return r; if (ya && es && ya.tipo !== es.tipo) return r; if (!ya && !es) return r
      const e: Equipo = { ...(ya ?? { cantidad: 1 }), ...(es ?? {}), ...(c.datos.cantidad && { cantidad: c.datos.cantidad }) } as Equipo, E = ya ? i.equipos.map((x) => (x === ya ? e : x)) : [...i.equipos, e]
      // Con dos inversores, de los strings de antes nadie ha dicho a cuál llegan.
      return rehace(r, { ...r, equipos: E as R['equipos'], strings: inversores(E) > 1 ? r.strings.map((s) => ({ ...s, inversorId: s.inversorId ?? null })) : r.strings })
    }
    case 'quitar_equipo': {
      if (!i.equipos.some((e) => e.id === c.equipo) || i.strings.some((s) => s.panelId === c.equipo)) return r
      const E = i.equipos.filter((e) => e.id !== c.equipo), varios = inversores(E) > 1
      return rehace(r, { ...r, equipos: E as R['equipos'], strings: r.strings.map(({ inversorId, ...s }) => (varios ? { ...s, inversorId: inversorId === c.equipo ? null : inversorId ?? null } : s)) })
    }
    case 'string': {
      const { azimut: _a, inclinacion: _i, inversorId, ...d } = c.datos, ya = r.strings.find((s) => s.id === c.string), varios = inversores(i.equipos) > 1
      if (d.panelId && !i.equipos.some((e) => e.id === d.panelId)) return r
      const s = { ...ya, id: c.string, ...limpia(d), ...(varios && { inversorId: inversorId === undefined ? ya?.inversorId ?? null : inversorId }) } as StringPV
      if (!s.panelId || !s.nombre || !s.mppt || !s.enSerie) return r
      return rehace(r, { ...r, strings: enOrden(ya ? r.strings.map((q) => (q === ya ? s : q)) : [...r.strings, s]) })
    }
    case 'quitar_string': return r.strings.some((s) => s.id === c.string) ? rehace(r, { ...r, strings: r.strings.filter((s) => s.id !== c.string) }) : r
  }
}
/** Todos, en el orden en que se hicieron. */
export const aplica = (r: R, H: readonly Hecho[], quien: string, cat: Catalogo): R => H.reduce((q, h) => uno(q, h, quien, cat), r)

// ── Deshacer ──
const TOCA_FICHA = (c: Que) => ['equipo', 'quitar_equipo', 'string', 'quitar_string'].includes(c.que) || (c.que === 'como' && ('tipo' in c.datos || 'pinzaDe' in c.datos)) || (c.que === 'servicio' && 'voltaje' in c.datos)
/** Lo que hay que reponer para volver de `ahora` a `antes`. */
export function parche(antes: R, ahora: R): Parche {
  const cambia = <T extends { id: Id }>(A: readonly T[], B: readonly T[]) => { const M = new Map(B.map((x) => [x.id, x])); return A.filter((x) => { const y = M.get(x.id); return !y || !igual(x, y) }) }, ids = new Set([...antes.piezas, ...antes.cables].map((x) => x.id))
  return { piezas: cambia(antes.piezas, ahora.piezas) as Pieza[], cables: cambia(antes.cables, ahora.cables) as Cable[], fuera: [...ahora.piezas, ...ahora.cables].map((x) => x.id).filter((id) => !ids.has(id)), ...(!igual(antes.como, ahora.como) && { como: antes.como }), ...(!igual([antes.servicio, antes.servicioAnotado], [ahora.servicio, ahora.servicioAnotado]) && { servicio: { s: antes.servicio, a: antes.servicioAnotado } }) }
}
/** Lo que la instalación no trae de la ficha y hace falta para devolver algo a como estaba. */
export interface DeFicha { serie: (equipo: Id) => string | null; /** Desde cuándo estaba puesto, y quién lo puso si se sabe. */ puesto: (equipo: Id) => { instalado: string | null; instaladoPor?: string | null }; string: (id: Id) => { azimut: number | null; inclinacion: number | null } | null }
/**
 * Lo contrario de unos cambios hechos juntos. Los del dibujo se deshacen por su nombre; los que ya están en la ficha, con otro que los devuelve
 * a como estaban. Lo que se quitó de la ficha vuelve con otro nombre: `nombres` guarda cuál, para lo que se deshaga después.
 */
export function contrarios(H: readonly Cambio[], antes: R, ahora: R, f: DeFicha, nombres: Map<string, string>, nuevo: () => string): { que: Que; repone?: Parche }[] {
  const E = new Map(antes.equipos.map((e) => [e.id, e])), S = new Map(antes.strings.map((s) => [s.id, s])), hechos = new Set<string>(), R: { que: Que; repone?: Parche }[] = [], repone = parche(antes, ahora)
  const una = (k: string) => (hechos.has(k) ? false : (hechos.add(k), true)), previos = (d: object, de: object | null) => Object.fromEntries(Object.keys(d).map((k) => [k, (de as Record<string, unknown> | null)?.[k] ?? null]))
  const de = (e: Equipo): De<'equipo'>['datos'] => ({ es: e.catalogoId ? { catalogoId: e.catalogoId } : { tipo: e.tipo as 'otro', modelo: e.modelo || null }, cantidad: e.cantidad, serie: f.serie(e.id) })
  const elString = ({ id, ...s }: StringPV): De<'string'>['datos'] => ({ ...s, inversorId: s.inversorId ?? null, ...(f.string(id) ?? {}) })
  // Vuelve antes lo que otros necesitan: primero los equipos y luego sus strings.
  const peso = (c: Cambio) => (c.que === 'quitar_equipo' ? 0 : c.que === 'equipo' && !E.has(c.equipo) ? 2 : 1)
  for (const c of [...H].reverse().sort((a, b) => peso(a) - peso(b))) {
    if (!TOCA_FICHA(c)) { R.push({ que: { que: 'deshacer', cambio: c.id }, repone }); continue }
    if (c.que === 'como') { if (una('como')) R.push({ que: { que: 'como', datos: previos(c.datos, antes.como) as De<'como'>['datos'] } }) }
    else if (c.que === 'servicio') { if (una('servicio')) R.push({ que: { que: 'servicio', datos: previos(c.datos, antes.servicio) as De<'servicio'>['datos'] } }) }
    else if (c.que === 'equipo' || c.que === 'quitar_equipo') {
      if (!una(c.equipo)) continue
      const e = E.get(c.equipo) as Equipo | undefined; if (!e) { if (ahora.equipos.some((q) => q.id === c.equipo)) R.push({ que: { que: 'quitar_equipo', equipo: c.equipo } }); continue }
      // La fecha, solo si se tocó o si el equipo se fue: de ella sale su garantía, y otro la pudo corregir entre medias.
      const fuera = !ahora.equipos.some((q) => q.id === c.equipo), fecha = H.some((h) => h.que === 'equipo' && h.equipo === c.equipo && h.datos.instalado !== undefined), { instalado, instaladoPor } = f.puesto(c.equipo)
      if (fuera) nombres.set(c.equipo, nuevo()); R.push({ que: { que: 'equipo', equipo: c.equipo, datos: { ...de(e), ...((fuera || fecha) && { instalado }), ...(fuera && instaladoPor && { instaladoPor }) } } })
    } else if (c.que === 'string' || c.que === 'quitar_string') {
      if (!una(c.string)) continue
      const s = S.get(c.string); if (!s) { if (ahora.strings.some((q) => q.id === c.string)) R.push({ que: { que: 'quitar_string', string: c.string } }); continue }
      if (!ahora.strings.some((q) => q.id === c.string)) nombres.set(c.string, nuevo()); R.push({ que: { que: 'string', string: c.string, datos: elString(s) } })
    }
  }
  return conNombres(R, nombres)
}
/** Con los nombres que tienen ahora las cosas que se quitaron y volvieron. */
export function conNombres<T>(x: T, nombres: ReadonlyMap<string, string>): T { if (!nombres.size) return x; const de = (id: string) => { let q = id; for (let n = 0; nombres.has(q) && n < 200; n++) q = nombres.get(q)!; return q }; return JSON.parse(JSON.stringify(x).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, de)) as T }
