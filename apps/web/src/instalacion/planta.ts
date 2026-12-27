/**
 * El dibujo por escalones: cuánto detalle cabe según lo que hay, y cada string con su inversor. Puro.
 * Hasta cuatro strings se ve cada panel; hasta doce, cada string en un bloque; con varios inversores, un bloque y un cable por inversor; con muchos, una cuadrícula.
 */
import type { Equipo, Id, Instalacion, Pieza, StringPV } from './motor.ts'

export type Escalon = 'paneles' | 'bloque' | 'columnas' | 'cuadricula'
/** Por encima, seis cables y seis equipos en fila ya no se leen a 1366: van en cuadrícula. */
export const COLUMNAS = 5
/** Las cifras que se leen a la vez en el dibujo, como mucho. */
export const CIFRAS = 7
/** `sabe`: se anotó qué string es de cada inversor. Sin eso no se reparten por cuenta propia: van todos en un bloque. */
export const escalonDe = (strings: number, inversores: number, sabe: boolean): Escalon => (inversores > 1 && sabe && strings >= inversores ? (inversores > COLUMNAS ? 'cuadricula' : 'columnas') : strings <= 4 ? 'paneles' : 'bloque')

const esInv = (p: Pieza) => p.clase === 'inversor'
/** Cada inversor es un equipo con su identidad, también si se compraron cinco iguales: una línea de cinco pasa a ser cinco de uno. */
export const unoAUno = (E: readonly Equipo[]): Equipo[] => E.flatMap((e) => (e.tipo === 'inversor' && e.cantidad > 1 ? Array.from({ length: e.cantidad }, (_, k) => ({ ...e, id: `${e.id}:${k + 1}`, cantidad: 1 })) : [e]))
/** Las piezas de los inversores, en el orden de la ficha: el `i0`, el `i1`… Vale también dentro de uno, aunque el dibujo solo lo tenga a él. */
export const inversoresDe = (inst: Instalacion): Id[] => { const L = inst.equipos.flatMap((e) => (e.tipo !== 'inversor' ? [] : e.cantidad > 1 ? Array.from({ length: e.cantidad }, (_, k) => `inversor:${e.id}:${k + 1}`) : [`inversor:${e.id}`])); return L.length ? L : inst.piezas.filter(esInv).map((p) => p.id) }
/** Pone a cada string su inversor y la entrada que le toca en él. `de`: de string a inversor, contando desde cero; nulo, nadie lo ha dicho. */
export function conInversor(S: readonly StringPV[], E: readonly Equipo[], de: ((i: number) => number) | null): StringPV[] {
  const I = E.filter((e) => e.tipo === 'inversor'), n = new Map<number, number>(); if (I.length < 2) return [...S]
  return S.map((s, i) => { if (!de) return { ...s, inversorId: null }; const k = de(i), j = (n.get(k) ?? 0) + 1; n.set(k, j); return { ...s, mppt: j, inversorId: I[k]!.id } })
}
/** La pieza del seccionador de cada inversor: el primero conserva el nombre de cuando era el único. */
const seccionadorDe = (k: number): Id => (k ? `seccionador:${k + 1}` : 'seccionador')
export interface Suyo { /** La pieza. */ inv: Id; k: number; /** Las piezas de sus strings, en orden. */ strings: Id[] }
/** Qué strings llegan a cada inversor, siguiendo los cables. Nulo: hay varios y nadie dijo cuál es de cuál. */
export function suyosDe(inst: Instalacion): Suyo[] | null {
  const I = inst.piezas.filter(esInv), sale = new Map<Id, Id[]>(), P = new Map(inst.piezas.map((p) => [p.id, p])); for (const c of inst.cables) (sale.get(c.de) ?? sale.set(c.de, []).get(c.de)!).push(c.a)
  const R = new Map(I.map((p, k) => [p.id, { inv: p.id, k, strings: [] as Id[] }]))
  for (const p of inst.piezas) if (p.clase === 'panel') { const cola = [p.id], visto = new Set(cola), llega = new Set<Id>(); for (let x = cola.pop(); x; x = cola.pop()) { if (R.has(x)) { llega.add(x); continue } for (const y of sale.get(x) ?? []) if (!visto.has(y) && P.has(y)) { visto.add(y); cola.push(y) } } for (const x of llega) R.get(x)!.strings.push(p.id) }
  const L = [...R.values()], puestos = L.reduce((a, q) => a + q.strings.length, 0); return L.length > 1 && (puestos < inst.piezas.filter((p) => p.clase === 'panel').length || L.filter((q) => q.strings.length).length < 2) && inst.piezas.some((p) => p.clase === 'panel') ? null : L
}
/** Un inversor solo, con sus strings y el tablero al que entrega: es lo que se ve al entrar en él. */
export function soloInversor(inst: Instalacion, inv: Id): Instalacion {
  const S = suyosDe(inst)?.find((q) => q.inv === inv), queda = new Set<Id>([inv, ...(S?.strings ?? [])]), n = S?.k
  for (const p of inst.piezas) if (S?.strings.some((s) => p.id === `fusible:${s.slice(7)}`) || p.id === seccionadorDe(n ?? 0) || p.id === `breaker-inversor:${(n ?? 0) + 1}` || p.id === 'tablero' || p.id === 'tablero-casa') queda.add(p.id)
  const lleva = (id: Id) => !id.startsWith('breaker-inversor') || inst.cables.some((c) => c.de === id && queda.has(c.a)); for (const id of [...queda]) if (!lleva(id)) queda.delete(id)
  const cables = inst.cables.filter((c) => queda.has(c.de) && queda.has(c.a)), T = [...queda].find((id) => id.startsWith('tablero'))
  // Entre los inversores y el tablero puede haber una derivación común: aquí se salta.
  if (T && !cables.some((c) => c.a === T)) cables.push({ id: `${inv}>${T}`, de: inv, a: T, puerto: 'respaldo', anotado: null })
  return { ...inst, piezas: inst.piezas.filter((p) => queda.has(p.id)), cables }
}
