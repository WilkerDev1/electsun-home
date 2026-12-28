/** Una ruta sobre el mapa: por dónde pasa la línea y qué número lleva cada parada. Pieza aparte: sin `ruta`, el mapa solo enseña sistemas. Se baja con los gestos. */
import type { Grupo } from './grupos.ts'

/** `id`: el sistema. `n`: su orden; sin él va solo la línea. `pasada`: el camino hasta ella ya se hizo. */
export interface Paso { id: string; n?: number; hecha?: boolean; pasada?: boolean }
export interface Trazada { /** De un punto al siguiente. */ T: { a: Grupo; b: Grupo; pasada: boolean }[]; /** Lo que dice cada punto: «2», o «1–3» si hay varias dentro. */ N: { g: Grupo; t: string; /** Lo ancho de la etiqueta. */ an: number; hecha: boolean }[] }
/** La ruta sobre los puntos que se ven, que a esa escala pueden llevar varias paradas dentro. */
export function traza(P: Paso[] | null | undefined, en: (id: string) => Grupo | undefined): Trazada {
  const T: Trazada['T'] = [], D = new Map<Grupo, Paso[]>(); let a: Grupo | undefined
  for (const p of P ?? []) { const b = en(p.id); if (!b) continue; if (a && a !== b) T.push({ a, b, pasada: !!p.pasada }); a = b; if (p.n) D.set(b, [...(D.get(b) ?? []), p]) }
  return { T, N: [...D].map(([g, L]) => { const t = seguidos(L.map((p) => p.n!)); return { g, t, an: Math.max(17, 9 + t.length * 6.6), hecha: L.every((p) => p.hecha) } }) }
}
/** «1», «1,2», «1–3» o «1–3,5». */
export function seguidos(L: number[]): string {
  const R: [number, number][] = []; for (const n of L) { const u = R.at(-1); if (u && n === u[1] + 1) u[1] = n; else R.push([n, n]) }
  return R.map(([a, b]) => (a === b ? `${a}` : `${a}${b === a + 1 ? ',' : '–'}${b}`)).join(',')
}
