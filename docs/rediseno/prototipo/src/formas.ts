/**
 * Formas de Material 3 Expressive y su transformación. Vértices y radios de androidx MaterialShapes.kt (Apache-2.0); el trazado y el
 * morphing son propios: cada forma se remuestrea a M puntos por longitud y se interpolan. Vale igual en un worklet de Reanimated.
 */
type P = [number, number]
type V = { p: P; r: number }
const M = 120, TAU = Math.PI * 2
const estrella = (n: number, dentro: number, r: number, giro = -Math.PI / 2): V[] => Array.from({ length: n * 2 }, (_, i) => { const a = giro + (i * Math.PI) / n, k = i % 2 ? dentro : 1; return { p: [Math.cos(a) * k, Math.sin(a) * k], r } })
/** Repite unos puntos alrededor de (0,5; 0,5), como customPolygon. */
const repite = (pts: [number, number, number][], n: number, espejo = false): V[] => {
  const pol = pts.map(([x, y, r]) => ({ a: Math.atan2(y - 0.5, x - 0.5), d: Math.hypot(x - 0.5, y - 0.5) * 2, r }))
  const q = (a: number, d: number, r: number): V => ({ p: [Math.cos(a) * d, Math.sin(a) * d], r: r * 2 })
  if (!espejo) return Array.from({ length: n }, (_, k) => pol.map((v) => q(v.a + (k * TAU) / n, v.d, v.r))).flat()
  const s = TAU / (n * 2), r: V[] = []
  for (let k = 0; k < n * 2; k++) pol.forEach((_, j) => { const i = k % 2 ? pol.length - 1 - j : j; if (i > 0 || k % 2 === 0) { const v = pol[i]!; r.push(q(s * k + (k % 2 ? s - v.a + 2 * pol[0]!.a : v.a), v.d, v.r)) } })
  return r
}
const poligono = (n: number, r: number, giro = -Math.PI / 2): V[] => Array.from({ length: n }, (_, i) => ({ p: [Math.cos(giro + (i * TAU) / n), Math.sin(giro + (i * TAU) / n)], r }))
const rect = (w: number, h: number, r: number | number[]): V[] => { const q = Array.isArray(r) ? r : [r, r, r, r]; return [{ p: [-w, -h], r: q[0]! }, { p: [w, -h], r: q[1]! }, { p: [w, h], r: q[2]! }, { p: [-w, h], r: q[3]! }] }

const VERTICES = {
  circulo: poligono(24, 0.4),
  cuadrado: rect(0.88, 0.88, 0.5),
  arco: rect(0.88, 0.88, [0.88, 0.88, 0.32, 0.32]),
  soleada: estrella(8, 0.8, 0.15),
  galleta4: repite([[1.237, 1.236, 0.258], [0.5, 0.918, 0.233]], 4),
  galleta6: repite([[0.723, 0.884, 0.394], [0.5, 1.099, 0.398]], 6),
  galleta7: estrella(7, 0.75, 0.5),
  galleta9: estrella(9, 0.8, 0.5),
  galleta12: estrella(12, 0.8, 0.5),
  galleta18: estrella(18, 0.89, 0.16),
  gema: repite([[0.499, 1.023, 0.241], [-0.005, 0.792, 0.208], [0.073, 0.258, 0.228], [0.433, 0, 0.491]], 1, true),
  pentagono: poligono(5, 0.34),
  trebol4: repite([[0.5, 0.074, 0], [0.725, -0.099, 0.476]], 4, true),
  flor: repite([[0.37, 0.187, 0], [0.416, 0.049, 0.381], [0.479, 0.001, 0.095]], 8, true),
  estallido: repite([[0.193, 0.277, 0.053], [0.176, 0.055, 0.053]], 10),
  triangulo: poligono(3, 0.36),
  rombo: repite([[0.5, 1.096, 0.151], [0.04, 0.5, 0.159]], 2),
  pastilla: rect(1, 0.62, 0.62),
  nube: [{ p: [-0.95, 0.42], r: 0.3 }, { p: [-0.92, -0.02], r: 0.32 }, { p: [-0.5, -0.12], r: 0.12 }, { p: [-0.36, -0.6], r: 0.36 }, { p: [0.26, -0.62], r: 0.4 }, { p: [0.42, -0.16], r: 0.14 }, { p: [0.94, -0.12], r: 0.36 }, { p: [0.98, 0.42], r: 0.3 }] as V[],
} satisfies Record<string, V[]>
export type Forma = keyof typeof VERTICES

function trazar(v: V[]): P[] {
  const n = v.length, largo = v.map((a, i) => { const b = v[(i + 1) % n]!; return Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]) })
  const corte = v.map((q, i) => {
    const a = v[(i + n - 1) % n]!.p, b = v[(i + 1) % n]!.p, u: P = [a[0] - q.p[0], a[1] - q.p[1]], w: P = [b[0] - q.p[0], b[1] - q.p[1]]
    const c = Math.max(-1, Math.min(1, (u[0] * w[0] + u[1] * w[1]) / (Math.hypot(...u) * Math.hypot(...w) || 1))), ang = Math.acos(c)
    return Math.min(q.r / Math.tan(ang / 2 || 1e-3), largo[(i + n - 1) % n]! / 2, largo[i]! / 2)
  })
  const denso: P[] = []
  v.forEach((q, i) => {
    const a = v[(i + n - 1) % n]!.p, b = v[(i + 1) % n]!.p, t = corte[i]!, la = largo[(i + n - 1) % n]! || 1, lb = largo[i]! || 1
    const x: P = [q.p[0] + ((a[0] - q.p[0]) * t) / la, q.p[1] + ((a[1] - q.p[1]) * t) / la], y: P = [q.p[0] + ((b[0] - q.p[0]) * t) / lb, q.p[1] + ((b[1] - q.p[1]) * t) / lb]
    for (let k = 0; k <= 10; k++) { const s = k / 10, r = 1 - s, w = 0.8; const den = r * r + 2 * w * r * s + s * s; denso.push([(r * r * x[0] + 2 * w * r * s * q.p[0] + s * s * y[0]) / den, (r * r * x[1] + 2 * w * r * s * q.p[1] + s * s * y[1]) / den]) }
  })
  // Remuestreo por longitud, empezando arriba.
  const d = [0]; for (let i = 1; i <= denso.length; i++) { const a = denso[i - 1]!, b = denso[i % denso.length]!; d.push(d[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1])) }
  const total = d.at(-1)!, r: P[] = []; let j = 0
  for (let i = 0; i < M; i++) { const s = (i * total) / M; while (d[j + 1]! < s) j++; const a = denso[j]!, b = denso[(j + 1) % denso.length]!, k = (s - d[j]!) / (d[j + 1]! - d[j]! || 1); r.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]) }
  const max = Math.max(...r.map((p) => Math.hypot(...p)))
  const cero = r.reduce((m, p, i) => { const f = (q: P) => Math.abs(Math.atan2(q[0], -q[1])); return f(p) < f(r[m]!) ? i : m }, 0)
  return Array.from({ length: M }, (_, i) => { const p = r[(i + cero) % M]!; return [p[0] / max, p[1] / max] as P })
}
const hechas = new Map<Forma, P[]>()
export const puntos = (f: Forma) => { let p = hechas.get(f); if (!p) hechas.set(f, (p = trazar(VERTICES[f]))); return p }
/** Trazo SVG centrado en (0,0), de radio `r`. `k` lleva de `a` a `b`; puede pasarse de 1 con el rebote del muelle. */
export function trazo(a: Forma, b: Forma = a, k = 0, r = 50, giro = 0) {
  const A = puntos(a), B = puntos(b), c = Math.cos(giro) * r, s = Math.sin(giro) * r
  let d = ''
  for (let i = 0; i < M; i++) { const x = A[i]![0] + (B[i]![0] - A[i]![0]) * k, y = A[i]![1] + (B[i]![1] - A[i]![1]) * k; d += (i ? 'L' : 'M') + (x * c - y * s).toFixed(2) + ' ' + (x * s + y * c).toFixed(2) }
  return d + 'Z'
}
