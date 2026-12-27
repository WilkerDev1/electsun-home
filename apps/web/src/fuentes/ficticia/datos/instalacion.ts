/**
 * Lo que alguien anotó de una instalación, y su historia mientras se edita. En la app son `piezas`, `cables`, `servicio` y las posiciones que
 * guarda el servidor; aquí vive en memoria, con la forma justa para rehacer el dibujo entero.
 */
import { insertar, plantilla, quitar, type Cable, type Equipo, type Id, type Instalacion, type Modelo, type Pieza, type Servicio, type StringPV } from '../../../instalacion/motor.ts'
import type { Disposicion, Forma } from '../../../instalacion/orden.ts'
import type { Circuito } from '../../../diagrama/circuito.ts'
import type { Item } from './flota.ts'
import { DIA_MS, HOY_MS, lecturasDemo, perfilDemo } from './instalacionDemo.ts'
import { balance } from './modelo.ts'
import { diaPasado, type Estado, type Momento, type Sistema } from './sistemas.ts'
import { debeMarcar, type Lecturas, type Valor } from '../../../instalacion/motor.ts'

export type Nota = Partial<Omit<Pieza, 'id' | 'clase'>> & Partial<Omit<Cable, 'id' | 'de' | 'a'>>
/** Lo que marcaba el medidor. No se corrige: se añade otra. `hace`: días. */
export interface Lectura { hace: number; kwh: number; entregado: number | null; quien: string }
export interface Perfil {
  como: Pick<Modelo, 'tipo' | 'casa' | 'generador' | 'bypass' | 'pinza' | 'pinzaDe' | 'monitoreo'>
  servicio: Servicio | null
  equipos: Equipo[]
  strings: StringPV[]
  /** Por pieza o cable. */
  notas: Record<Id, Nota>
  /** Las que se pusieron a mano en un cable, en orden. */
  metidas: { cable: Id; pieza: Pieza; nuevo: Id }[]
  quitadas: Id[]
  lecturas: Lectura[]
  /** Se sabe cuántos paneles hay, pero no cuántos van en cada string: de momento, todos en uno solo a trazos. */
  sinRepartir?: boolean
  /** Lo que dice la placa de cada equipo, y si hay foto de ella. */
  series?: Record<Id, string>
  placas?: Record<Id, boolean>
  /** Lo que se corrigió: qué decía antes, quién lo cambió y cuándo. */
  cambios?: { id: Id; antes: string; quien: string; cuando: number }[]
  /** Una para el teléfono, otra para la tableta y el plano, y otra para el montaje del escritorio. Vacía: se ordena sola. */
  disp: Record<Forma, Disposicion>
}
const hechas = new WeakMap<Perfil, Instalacion>()
export function instalacionDe(p: Perfil): Instalacion {
  let i = hechas.get(p); if (i) return i
  i = plantilla({ ...p.como, servicio: p.servicio, equipos: p.equipos, strings: p.strings })
  for (const m of p.metidas) {
    if (i.cables.some((x) => x.id === m.cable)) i = insertar(i, m.cable, m.pieza, m.nuevo)
  }
  for (const id of p.quitadas) i = quitar(i, id) ?? i
  i = { ...i, piezas: i.piezas.map((x) => (p.notas[x.id] ? { ...x, ...p.notas[x.id] } as Pieza : x)), cables: i.cables.map((x) => (p.notas[x.id] ? { ...x, ...p.notas[x.id] } as Cable : x)) }
  hechas.set(p, i); return i
}

// ── Cambios. Cada uno es un perfil nuevo: deshacer es volver al anterior. ──
export const anota = (p: Perfil, id: Id, n: Nota, quien: string, cuando: number): Perfil => ({ ...p, notas: { ...p.notas, [id]: { ...p.notas[id], ...n, anotado: { quien, cuando } } } })
/** Se suelta una tarjeta: se guarda dónde están todas, para que ninguna otra se mueva después por su cuenta. */
export const mueve = (p: Perfil, forma: Forma, sitios: Disposicion): Perfil => ({ ...p, disp: { ...p.disp, [forma]: sitios } })
export const ordenaSolo = (p: Perfil, forma: Forma): Perfil => ({ ...p, disp: { ...p.disp, [forma]: {} } })
let n = 0
export function mete(p: Perfil, cable: Id, pieza: Omit<Pieza, 'id'>, marca = Date.now().toString(36)): [Perfil, Id] { const id = `${pieza.clase}-${marca}${n++}`; return [{ ...p, metidas: [...p.metidas, { cable, pieza: { ...pieza, id }, nuevo: `${id}>` }] }, id] }
/** Nulo: de ella cuelgan varios cables y habría que mover antes lo que cuelga. */
export function saca(p: Perfil, id: Id): Perfil | null {
  const { [id]: _, ...notas } = p.notas; if (p.metidas.some((m) => m.pieza.id === id) && !p.metidas.some((m) => m.cable === `${id}>`)) return { ...p, notas, metidas: p.metidas.filter((m) => m.pieza.id !== id) }
  return quitar(instalacionDe(p), id) ? { ...p, notas, quitadas: [...p.quitadas, id] } : null
}
/** Cambia cómo es el sistema. Lo anotado sigue en las piezas que siguen. Las que cambian de sitio se vuelven a ordenar solas. */
export const cambia = (p: Perfil, como: Partial<Perfil['como']>): Perfil => ({ ...p, como: { ...p.como, ...como }, disp: { alta: {}, ancha: {}, montaje: {} } })

// ── Guardados, con deshacer y rehacer ──
export interface Historia { p: Perfil; atras: Perfil[]; delante: Perfil[] }
const todos = new Map<string, Historia>(), oyentes = new Set<() => void>(), avisa = () => oyentes.forEach((f) => f())
export const oyePerfiles = (f: () => void) => { oyentes.add(f); return () => { oyentes.delete(f) } }
export const historiaDe = (id: string, nace: () => Perfil): Historia => { let h = todos.get(id); if (!h) todos.set(id, (h = { p: nace(), atras: [], delante: [] })); return h }
export function guarda(id: string, p: Perfil) { const h = todos.get(id); if (h?.p === p) return; todos.set(id, h ? { p, atras: [...h.atras, h.p].slice(-60), delante: [] } : { p, atras: [], delante: [] }); avisa() }
export function deshaz(id: string) { const h = todos.get(id), a = h?.atras.at(-1); if (!h || !a) return; todos.set(id, { p: a, atras: h.atras.slice(0, -1), delante: [h.p, ...h.delante] }); avisa() }
export function rehaz(id: string) { const h = todos.get(id), d = h?.delante[0]; if (!h || !d) return; todos.set(id, { p: d, atras: [...h.atras, h.p], delante: h.delante.slice(1) }); avisa() }
/** Al salir de editar, lo hecho queda como estaba y ya no se deshace con estos botones. */
export function cierra(id: string) { const h = todos.get(id); if (h) { todos.set(id, { p: h.p, atras: [], delante: [] }); avisa() } }

// ── Lo que pide la frontera y en el prototipo está en la vista ──
export { DIA_MS, HOY_MS }
export const EDITA = true
export const historiaDeItem = (x: Item, s: Sistema) => historiaDe(x.id, () => perfilDemo(s))
export const instalacionLista = (_x: Item) => true
export const leidoDe = (s: Sistema, inst: Instalacion, C: Circuito, m: Momento, _h: number): Lecturas => lecturasDemo(s, C, m, inst)
export function marcaDe(s: Sistema, p: Perfil): Valor | null {
  const u = p.lecturas.at(-1), inst = instalacionDe(p); if (!u) return null
  return debeMarcar(inst, p.lecturas.map((q) => ({ ts: HOY_MS - q.hace * DIA_MS, kwh: q.kwh, entregado: q.entregado })), Array.from({ length: u.hace }, (_, k) => { const b = balance(diaPasado(s, u.hace - k)); return { desde: HOY_MS - (u.hace - k) * DIA_MS, hasta: HOY_MS - (u.hace - k - 1) * DIA_MS, importada: b.calleCasa, exportada: b.solCalle } }), HOY_MS).marca
}
export const paradoDe = (s: Sistema, estado: Estado, h: number) => estado === 'falla' && s.averia === 'inversor' && h > 9.67
export const fechaTs = (ts: number) => { const f = new Date(ts); return `${f.getUTCDate()} ${['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][f.getUTCMonth()]}${f.getUTCFullYear() === 2027 ? '' : ` ${f.getUTCFullYear()}`}` }
export const fechaDia = (iso: string) => fechaTs(Date.parse(iso))
export const hoyIso = () => new Date(HOY_MS).toISOString().slice(0, 10)
export const haceTs = (ts: number) => (Math.round((HOY_MS - ts) / DIA_MS) < 1 ? 'hoy' : fechaTs(ts))
export const seEdita = (_p: Perfil) => true
export const conLectura = (p: Perfil, l: { kwh: number; entregado: number | null; foto: string | null }, quien: string): Perfil => ({ ...p, lecturas: [...p.lecturas, { hace: 0, kwh: l.kwh, entregado: l.entregado, quien }] })
export const conFoto = (p: Perfil, pieza: Id, _que: string, _rotulo: string, _uri: string): Perfil => ({ ...p, placas: { ...p.placas, [pieza]: true } })
export const serieDe = (_sistema: string, _equipo: Id): string | null => null
export const puestoDe = (_sistema: string, _equipo: Id): string | null => null
