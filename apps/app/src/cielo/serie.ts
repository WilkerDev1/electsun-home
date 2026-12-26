import type { Api } from '@electsun/contratos'
import { alturaEn, type Jornada, type Lugar } from '@/reloj/sol'

/** Curvas del día listas para dibujar y recorrer: un valor cada 5 minutos (289), nulo donde no hay datos. */
export interface Curvas { pv: (number | null)[]; soc: (number | null)[]; tope: number; ultimo: number }

const N = 289, CADA = 3 // tramos de 15 minutos: se pierde el temblor, no la forma

function tersa(v: (number | null)[]): (number | null)[] {
  const c: (number | null)[] = []
  for (let i = 0; i < N; i += CADA) { const g = v.slice(Math.max(0, i - 1), i + 2).filter((x): x is number => x !== null); c.push(g.length ? g.reduce((a, b) => a + b, 0) / g.length : null) }
  // Cúbica monótona: pasa por los datos y no inventa picos entre ellos.
  const s: (number | null)[] = []
  const d = (i: number) => { const a = c[i - 1], b = c[i], e = c[i + 1]; if (a == null || b == null || e == null) return 0; const p = b - a, q = e - b; return p * q <= 0 ? 0 : (2 * p * q) / (p + q) }
  for (let i = 0; i < N; i++) {
    const k = Math.min(c.length - 2, Math.floor(i / CADA)), t = i / CADA - k, a = c[k], b = c[k + 1]
    if (t === 0 && a != null) { s.push(a); continue }
    if (a == null || b == null) { s.push(t === 1 && b != null ? b : null); continue }
    const t2 = t * t, t3 = t2 * t
    s.push(a * (2 * t3 - 3 * t2 + 1) + d(k) * (t3 - 2 * t2 + t) + b * (3 * t2 - 2 * t3) + d(k + 1) * (t3 - t2))
  }
  return s
}

export function curvasDe(puntos: readonly Api.Punto[], j: Jornada, potenciaKwp: number | null): Curvas {
  const pv: (number | null)[] = Array(N).fill(null), soc = [...pv]
  let ultimo = -1
  for (const p of puntos) {
    const i = Math.round((Date.parse(p.ts) - j.inicio) / 300_000)
    if (i < 0 || i >= N) continue
    pv[i] = p.pv; soc[i] = p.soc
    if (p.pv !== null || p.carga !== null || p.situacion) ultimo = Math.max(ultimo, i)
  }
  const mayor = Math.max(0, ...pv.filter((x): x is number => x !== null))
  // La última lectura casi nunca cae en un cuarto de hora: la punta usa el dato tal cual.
  const corta = (v: (number | null)[], crudo: (number | null)[]) => v.map((x, i) => (i > ultimo ? null : x ?? crudo[i]!))
  return { pv: corta(tersa(pv), pv), soc: corta(tersa(soc), soc), tope: Math.max(mayor * 1.05, (potenciaKwp ?? 0) * 800, 1), ultimo }
}
/** Tramos del día en minutos en los que se cumple algo, para marcarlos sobre la curva. */
export function tramosDe(puntos: readonly Api.Punto[], j: Jornada, es: (p: Api.Punto) => boolean): [number, number][] {
  const r: [number, number][] = []
  for (const p of puntos) {
    if (!es(p)) continue
    const m = Math.round((Date.parse(p.ts) - j.inicio) / 60_000), u = r.at(-1)
    if (u && m - u[1] <= 5) u[1] = m; else r.push([m, m])
  }
  return r
}
/** Altura del sol de 0 a 1 respecto a la mayor del día. Es el camino del sol cuando no hay producción que seguir. */
export function caminoSol(j: Jornada, lugar: Lugar): number[] {
  const a = Array.from({ length: N }, (_, i) => Math.sin((alturaEn(j, i * 5, lugar) * Math.PI) / 180))
  const m = Math.max(...a)
  return a.map((x) => x / m)
}
/** Punto de 5 min más cercano, o nulo si ahí no hay datos. */
export const puntoEn = (puntos: readonly Api.Punto[] | undefined, j: Jornada, minuto: number) =>
  puntos?.find((p) => Math.abs(Date.parse(p.ts) - (j.inicio + Math.floor(minuto / 5) * 300_000)) < 150_000 && (p.carga !== null || !!p.situacion)) ?? null
