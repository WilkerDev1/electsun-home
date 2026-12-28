/** Las cuentas de moverse por el mapa: acercarse, abrir un grupo, pasar al de al lado, poner los nombres y el zoom. Se bajan aparte. */
import { encuadra, escalon, type Caja, type Grupo, type Sitio, type Vista } from './grupos.ts'
import type { Donde, Rotulado } from './mando.ts'

/** Lo que ocupan unos puntos. */
export const cajaDe = (P: { x: number; y: number }[]): Caja => [Math.min(...P.map((p) => p.x)), Math.min(...P.map((p) => p.y)), Math.max(...P.map((p) => p.x)), Math.max(...P.map((p) => p.y))]
/** A dónde ir para que un grupo se abra. Nulo: ni en lo más cerca se separan, y toca decir cuáles son. */
export function abre(g: Grupo, S: Sitio[], w: number, h: number, radio: number, tope: number): Vista | null {
  const P = g.de.map((i) => S[i]!), lejos = Math.max(...P.map((p) => Math.hypot(p.x - P[0]!.x, p.y - P[0]!.y)))
  // Se cuenta con el escalón de abajo, que es con el que se agrupan.
  const v = encuadra(cajaDe(P), w * 0.7, h * 0.7, tope)
  return lejos * escalon(v.k) >= radio ? v : null
}
/** El siguiente hacia un lado, para las flechas. Antes uno que quede de verdad hacia ahí que otro más cerca pero de costado. −1: no hay. */
export function vecino(G: { x: number; y: number }[], i: number, tecla: string): number {
  const d = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[tecla], s = G[i]; if (!d || !s) return -1
  let m = -1, mejor = Infinity
  G.forEach((q, j) => { const dx = q.x - s.x, dy = q.y - s.y, a = dx * d[0]! + dy * d[1]!, l = Math.abs(dx * d[1]!) + Math.abs(dy * d[0]!), c = a + l * 2 + (l > a ? 1e6 : 0); if (j !== i && a > 0 && c < mejor) { mejor = c; m = j } })
  return m
}

/** Que el mapa no se pierda de vista: ni más lejos que entero, ni el centro fuera del país. */
export const sujeta = (v: Vista, [a, b, c, d]: Caja, min: number, max: number): Vista => ({ x: Math.min(c, Math.max(a, v.x)), y: Math.min(d, Math.max(b, v.y)), k: Math.min(max, Math.max(min, v.k)) })
/** Acerca `f` veces dejando quieto el punto que está a `dx`, `dy` píxeles del centro. */
export const acerca = (v: Vista, f: number, dx: number, dy: number, min: number, max: number): Vista => { const k = Math.min(max, Math.max(min, v.k * f)); return { x: v.x + dx / v.k - dx / k, y: v.y + dy / v.k - dy / k, k } }
/** Entre dos vistas, sin dar un rodeo: el punto que no se mueve en la pantalla no se mueve por el camino. */
export const entre = (a: Vista, z: Vista, t: number): Vista => { const k = a.k * (z.k / a.k) ** t, u = Math.abs(z.k / a.k - 1) < 1e-3 ? t : (1 / a.k - 1 / k) / (1 / a.k - 1 / z.k); return { x: a.x + (z.x - a.x) * u, y: a.y + (z.y - a.y) * u, k } }

/** Dónde va cada nombre. Ninguno pisa un punto con problema ni un grupo, y con el país entero van los seis más graves. */
export function rotula(R: Rotulado[], { w, h, cx, cy, cerca }: Donde, v: Vista) {
  const en = (q: Rotulado) => [cx + (q.x - v.x) * v.k, cy + (q.y - v.y) * v.k] as const, cajas = R.filter((q) => !q.solo || q.grave < 3).map((q) => { const [x, y] = en(q); return [x - q.r, y - q.r, x + q.r, y + q.r] as const }), van: (Rotulado & { dx: number; dy: number; an: number })[] = []
  for (const q of R) if (q.mas) { const [x, y] = en(q); cajas.push(...q.mas.map(([a, b, c, d]) => [x + a, y + b, x + c, y + d] as const)) }
  for (const q of R.filter((q) => q.solo && (q.on || cerca || (q.grave < 4 && v.k > 0.34))).sort((a, b) => +b.on - +a.on || a.grave - b.grave).slice(0, cerca ? 24 : 6)) {
    const an = q.nombre.length * 7.2 + 18, [x, y] = en(q)
    const pone = ([[q.r + 6, -11], [-q.r - 6 - an, -11], [-an / 2, -q.r - 28], [-an / 2, q.r + 5]] as const).find(([a, b]) => x + a > 4 && x + a + an < w - 4 && y + b > 2 && y + b + 22 < h - 2 && !cajas.some((c) => x + a < c[2] && x + a + an > c[0] && y + b < c[3] && y + b + 22 > c[1]))
    if (pone) { cajas.push([x + pone[0], y + pone[1], x + pone[0] + an, y + pone[1] + 22]); van.push({ ...q, dx: pone[0], dy: pone[1], an }) }
  }
  return van
}

/** Una unidad del mapa es 1/268,097 de grado de longitud; a zoom 0 el mundo de MapLibre mide 512 px. */
const PX0 = 512 / 360 / 268.097
export const zoomDe = (k: number) => Math.log2(k / PX0)
export const kDe = (zoom: number) => PX0 * 2 ** zoom
export const enGrados = (x: number, y: number) => ({ lon: x / 268.097 - 72.03, lat: 19.96 - y / 283.375 })
