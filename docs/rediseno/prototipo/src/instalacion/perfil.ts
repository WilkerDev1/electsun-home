/**
 * Lo que alguien anotó de una instalación, y su historia mientras se edita. En la app son `piezas`, `cables`, `servicio` y las posiciones que
 * guarda el servidor; aquí vive en memoria, con la forma justa para rehacer el dibujo entero.
 */
import { insertar, plantilla, quitar, type Cable, type Equipo, type Id, type Instalacion, type Modelo, type Pieza, type Servicio, type StringPV } from './motor.ts'
import type { Disposicion, Forma } from './orden.ts'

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
