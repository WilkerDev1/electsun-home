/** Las filas de un mapa de strings: uno por fila mientras quepan; con más, una por inversor, que se abre. Puro. */
export const TOPE_FILAS = 12
export interface FilaM { id: string; /** Lo que se lee al margen. */ rot: string; /** Qué strings junta. */ js: number[]; /** Si es un inversor, cuál. */ inv?: number; /** Está dentro de un inversor abierto. */ hija?: boolean }
/** `de`: a qué inversor llega cada string; nulo si nadie lo anotó. `peso`: cuánto pide que lo miren, de más a menos. Si no caben todas, se enseñan las que más piden, en su orden. */
export function filasMapa(nombres: string[], de: number[] | null, abierto: number | null, todas: boolean, peso: (js: number[]) => number): { F: FilaM[]; hay: number } {
  const S = nombres.map((rot, j): FilaM => ({ id: `s${j}`, rot, js: [j] })), porInv = nombres.length > TOPE_FILAS && !!de && new Set(de).size > 1
  const base: FilaM[] = porInv ? [...new Set(de)].sort((a, b) => a - b).map((k) => ({ id: `i${k}`, rot: String(k + 1), inv: k, js: S.flatMap((q, j) => (de![j] === k ? q.js : [])) })) : S
  const quedan = todas || base.length <= TOPE_FILAS ? base : (() => { const L = new Set([...base].sort((a, b) => peso(b.js) - peso(a.js)).slice(0, TOPE_FILAS)); return base.filter((q) => L.has(q)) })()
  return { hay: base.length, F: quedan.flatMap((q) => (q.inv !== undefined && q.inv === abierto ? [q, ...q.js.map((j) => ({ ...S[j]!, hija: true }))] : [q])) }
}
