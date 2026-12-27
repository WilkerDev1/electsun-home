/** Muchas líneas de lo mismo en una gráfica: la franja de todas, la de en medio, las que se salen y la elegida. Puro. */
import type { Linea } from './Traza'

/** Con más, las líneas ya no se siguen con la vista. */
export const TOPE_LINEAS = 8
const mitad = (L: number[]) => { const o = [...L].sort((a, b) => a - b); return o.length ? o[o.length >> 1]! : null }
/** Las que dan menos de tres cuartos de lo normal, de la peor a la menos mala. Se mira lo del día entero, no un instante. */
export function lasPeores(L: Linea[], cuantas = 3): Linea[] {
  const T = L.map((l) => ({ l, t: l.v.some((v) => v !== null) ? l.v.reduce<number>((a, v) => a + (v ?? 0), 0) : null })), M = mitad(T.flatMap((q) => (q.t === null ? [] : [q.t]))) ?? 0
  // Una que dejó de leerse a media mañana suma menos y no está mal: se compara solo en las horas que tiene.
  const F = conParte(L, T, M)
  return F.filter((q) => q.f < 0.78).sort((a, b) => a.f - b.f).slice(0, cuantas).map((q) => q.l)
}
const conParte = (L: Linea[], T: { l: Linea; t: number | null }[], M: number) => T.flatMap(({ l, t }) => { if (t === null || !M) return []; let suya = 0, norma = 0; for (let i = 0; i < l.v.length; i++) { const v = l.v[i]; if (v === null || v === undefined) continue; suya += v; norma += mitad(L.flatMap((q) => (q.v[i] == null ? [] : [q.v[i]!]))) ?? 0 } return norma > 0 ? [{ l, f: suya / norma }] : [] })
/** `elegida`: la que se está mirando en otra parte de la ficha; sale siempre. */
export function resume(L: Linea[], nombre: string, elegida?: string | null): Linea[] {
  if (L.length <= TOPE_LINEAS) return L
  const n = L[0]!.v.length, en = (i: number) => L.flatMap((l) => (l.v[i] == null ? [] : [l.v[i]!])), P = lasPeores(L), mal = new Set(P.map((q) => q.id)), sanas = L.filter((l) => !mal.has(l.id)), B = Array.from({ length: n }, (_, i) => sanas.flatMap((l) => (l.v[i] == null ? [] : [l.v[i]!]))), /** Rojo solo si alguno no da casi nada. */ total = (l: Linea) => l.v.reduce<number>((a, v) => a + (v ?? 0), 0), norma = mitad(sanas.map(total)) ?? 0, colores = P[0] && total(P[0]) < norma * 0.3 ? ['var(--fallaViva)', 'var(--solTrazo)', 'var(--bateria)'] : ['var(--solTrazo)', 'var(--bateria)', 'var(--casa)'], E = L.find((l) => l.id === elegida && !mal.has(l.id))
  /** Los que se están leyendo al final: el inversor que se calló a media mañana ya no cuenta. */
  const ult = B.findLastIndex((q) => q.length > 0)
  return [
    { id: 'franja', nombre: `${B[ult]?.length ?? sanas.length} ${nombre}`, v: B.map((q) => (q.length ? Math.min(...q) : null)), hasta: B.map((q) => (q.length ? Math.max(...q) : null)), color: 'var(--calle)' },
    { id: 'media', nombre: 'Lo normal', v: Array.from({ length: n }, (_, i) => mitad(en(i))), color: 'var(--calle)' },
    ...P.map((l, i): Linea => ({ ...l, fina: false, color: colores[i]! })),
    ...(E ? [{ ...E, fina: false, color: 'var(--tinta)' }] : []),
  ]
}
