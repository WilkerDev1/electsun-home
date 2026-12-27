import type { BarraH, Sumas } from '../datos/historial.ts'
import type { Cual } from './EntraSale'

/** Si esa cantidad no es una medida: va con «≈». */
export const aprox = (s: Sumas, k: keyof Sumas): boolean => s[k] !== null && (k === 'casa' ? s.calculada : k === 'sol' ? s.solAprox : k === 'carga' || k === 'descarga' ? s.bateriaAprox : false)

/** Los días, meses o años que más: tocar uno lo elige. Con pocos leídos no hay nada que destacar. */
export function recordesDe(d: BarraH[], hay: Cual[]): { i: number; t: string; v: number; c: Cual; ca: boolean }[] {
  const L: [Cual, keyof Sumas, string][] = [['sol', 'sol', 'Más producido'], ['casa', 'casa', 'Más consumido'], ['red', 'comprado', 'Más comprado'], ['red', 'vendido', 'Más vendido']]
  if (d.filter((x) => x.sol !== null).length < 3) return []
  return L.flatMap(([c, k, t]) => { if (!hay.includes(c)) return []; const i = d.reduce((a, x, j) => (((x[k] as number | null) ?? 0) > ((a < 0 ? 0 : (d[a]![k] as number | null)) ?? 0) ? j : a), -1); return i < 0 ? [] : [{ i, t, v: d[i]![k] as number, c, ca: aprox(d[i]!, k) }] })
}
