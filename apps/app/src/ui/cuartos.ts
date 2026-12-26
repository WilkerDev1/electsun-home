import type { Api } from '@electsun/contratos'

const TRAMO = 15, CUANTOS = 1440 / TRAMO
export interface Cuartos { pv: (number | null)[]; carga: (number | null)[]; sol: (number | null)[]; bateria: (number | null)[]; calle: (number | null)[] }
/** Medias de cada cuarto de hora: quitan el temblor sin cambiar la forma. De dónde salió la luz lo trae cada punto. */
export function cuartosDia(puntos: readonly Api.Punto[], desde: number): Cuartos {
  const nuevo = () => Array.from({ length: CUANTOS }, () => [0, 0] as [number, number])
  const s = { pv: nuevo(), carga: nuevo(), sol: nuevo(), bateria: nuevo(), calle: nuevo() }
  const sumar = (a: [number, number][], i: number, v: number | null) => { if (v !== null) { a[i]![0] += v; a[i]![1]++ } }
  for (const p of puntos) {
    const i = Math.floor((Date.parse(p.ts) - desde) / (TRAMO * 60_000))
    if (i < 0 || i >= CUANTOS) continue
    sumar(s.pv, i, p.pv); sumar(s.carga, i, p.carga)
    sumar(s.sol, i, p.origen?.solar ?? null); sumar(s.bateria, i, p.origen?.bateria ?? null); sumar(s.calle, i, p.origen?.red ?? null)
  }
  const media = (a: [number, number][]) => a.map(([t, n]) => (n ? t / n : null))
  return { pv: media(s.pv), carga: media(s.carga), sol: media(s.sol), bateria: media(s.bateria), calle: media(s.calle) }
}
