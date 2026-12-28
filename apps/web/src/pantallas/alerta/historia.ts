/** La cuenta de la lista del Historial, sin pantalla: qué pasa los filtros, qué días tocan y qué va junto. */
import type { Carril, DiaL, EventoL, Gravedad } from '../../datos/alerta.ts'
import { unicos } from '../../ui/unicos.ts'
import { peorDe } from './tira.ts'

export interface Filtro { que: Carril[]; g: Gravedad[] }
export const SIN_FILTRO: Filtro = { que: [], g: [] }
export const hayFiltro = (f: Filtro) => f.que.length + f.g.length > 0
export const pasa = (f: Filtro, c: Carril, g: Gravedad | null) => (!f.que.length || f.que.includes(c)) && (!f.g.length || (g !== null && f.g.includes(g)))
/** Cuántas hay de cada cosa. Cada filtro cuenta lo que deja pasar el otro: es lo que saldría al elegirla. */
export function cuentaDe(dias: DiaL[], f: Filtro): { que: Partial<Record<Carril, number>>; g: Partial<Record<Gravedad, number>> } {
  const r: ReturnType<typeof cuentaDe> = { que: {}, g: {} }
  for (const d of dias) { if (pasa({ que: [], g: f.g }, d.c, d.g)) r.que[d.c] = (r.que[d.c] ?? 0) + d.n; if (d.g && pasa({ que: f.que, g: [] }, d.c, d.g)) r.g[d.g] = (r.g[d.g] ?? 0) + d.n }
  return r
}
/** Los días que tocan, del más reciente al más antiguo, desde hace `tope` hasta juntar `caben` cosas. `mas`: quedan más atrás. */
export function diasPara(dias: DiaL[], tope: number, caben: number): { K: { k: number; n: number }[]; mas: boolean } {
  const N = new Map<number, number>(); for (const d of dias) if (d.k >= tope) N.set(d.k, (N.get(d.k) ?? 0) + d.n)
  const T = [...N].sort((a, b) => a[0] - b[0]).map(([k, n]) => ({ k, n })); let suma = 0, i = 0
  while (i < T.length && suma < caben) suma += T[i++]!.n
  return { K: T.slice(0, i), mas: i < T.length }
}
/** Los días que caen cerca, en un mismo pedido. De uno a otro muy lejano no se pide lo de en medio, que ya se sabe que está vacío. */
export function tandas(K: { k: number }[], salto = 28): [number, number][] { const R: [number, number][] = []; for (const { k } of K) { const u = R.at(-1); if (u && k - u[1] <= salto) u[1] = k; else R.push([k, k]) } return R }

/**
 * Lo de cada día, del más antiguo al más reciente. Lo que empezó un día y terminó otro llega en las dos tandas: cuenta una vez, en el
 * día en que empezó y en su hora.
 */
export function porDia(tandas: { L: EventoL[] }[], K: { k: number }[], vale: (e: EventoL) => boolean): Map<number, EventoL[]> {
  const M = new Map(K.map(({ k }) => [k, [] as EventoL[]]))
  for (const e of unicos(tandas.flatMap((t) => t.L)).sort((a, b) => a.desde - b.desde || (a.id < b.id ? -1 : 1))) if (vale(e)) M.get(e.k)?.push(e)
  return M
}

/**
 * Lo que sigue pasando va arriba y lo demás en su día. `ahora`: el tramo de ahora mismo; nulo si la lista empieza en otra fecha. Mientras
 * no llega, o si falla, lo abierto que ya se sabía se queda en su día: solo sale de ahí cuando está arriba.
 */
export function reparte(tandas: { L: EventoL[] }[], ahora: { L: EventoL[] } | null, K: { k: number }[], vale: (e: EventoL) => boolean): { arriba: EventoL[]; M: Map<number, EventoL[]> } {
  const T = ahora ? [...tandas, ahora] : tandas, cerradas = new Set(T.flatMap((t) => t.L.flatMap((e) => (e.abierto ? [] : [e.id])))), arriba = (ahora?.L ?? []).filter((e) => e.abierto && !cerradas.has(e.id) && vale(e)), ya = new Set(arriba.map((e) => e.id))
  return { arriba, M: porDia(T, K, (e) => vale(e) && !ya.has(e.id)) }
}

/** Una tarjeta: una cosa, o varias iguales y seguidas. */
export interface Fila { id: string; e: EventoL; /** De la más reciente a la más antigua. */ E: EventoL[]; g: Gravedad | null }
/** Del más reciente al más antiguo, con las iguales y seguidas en una. Las visitas, los cambios y los papeles nunca se juntan: cada uno lleva lo suyo. */
export function filasDe(L: EventoL[]): Fila[] {
  const R: Fila[] = []
  for (const e of [...L].reverse()) { const u = R.at(-1); if (u && e.alerta && u.e.alerta && u.e.t === e.t && u.e.carril === e.carril && !e.abierto && !u.e.abierto && e.carril !== 'papeles') { u.E.push(e); u.g = peorDe(u.g, e.g) } else R.push({ id: e.id, e, E: [e], g: e.g }) }
  // El nombre es el de la más antigua: al llegar otra igual arriba, la tarjeta abierta sigue siendo la misma.
  for (const f of R) f.id = f.E.at(-1)!.id
  return R
}
/** El rato solo: «12 min». */
export const rato = (e: EventoL) => e.lapso.replace(/^duró /, '')
/** La línea de abajo: a qué hora y cuánto. Un papel que vence ese día no tiene hora. De varias, de la primera a la última. */
export function cuandoFila(f: Fila): string { const a = f.E.at(-1)!; return f.E.length > 1 ? (a.hora === f.e.hora ? a.hora : `${a.hora} – ${f.e.hora}`) : [f.e.abierto && f.e.k > 0 ? f.e.cuando : /^12:00.a/.test(f.e.hora) && f.e.carril === 'papeles' ? '' : f.e.hora, rato(f.e)].filter(Boolean).join(', ') }
