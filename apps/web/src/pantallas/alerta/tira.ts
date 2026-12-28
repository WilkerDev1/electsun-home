/**
 * La cuenta de la línea de tiempo, sin pantalla. Una sola tira continua, en milisegundos: lo que se ve es un tramo de ella.
 * Lo que va junto depende de la escala y nunca de dónde se esté: al arrastrar no cambia ni un número.
 */
import type { Carril, DiaL, EventoL, Gravedad } from '../../datos/alerta.ts'

export const M = 60_000, H = 60 * M, D = 24 * H
export type Tramo = [number, number]
export const ALCANCES = { dia: ['Día', D], semana: ['Semana', 7 * D], mes: ['Mes', 30 * D], anio: ['Año', 365 * D] } as const satisfies Record<string, readonly [string, number]>
export type Alcance = keyof typeof ALCANCES
/** Lo más cerca y lo más lejos que se llega. */
export const CERCA = 10 * M, LEJOS = 3 * 365 * D
/** A qué alcance se parece lo que se ve. Nulo: a ninguno, se acercó a mano. */
export const alcanceDe = (largo: number): Alcance | null => (Object.keys(ALCANCES) as Alcance[]).find((k) => { const q = largo / ALCANCES[k][1]; return q > 0.8 && q < 1.25 }) ?? null

// ── Hasta dónde se corre ──
/** Los topes de la tira: un poco más allá de ahora y un poco antes de lo primero que hay. Si todo cabe, se queda pegada a ahora. */
export const AIRE = 0.06
export function topes(primero: number, ahora: number, largo: number): Tramo { const aire = largo * AIRE, z = ahora + aire; return [Math.min(primero - aire, z - largo), z] }
export const dentro = ([a, b]: Tramo, [x, z]: Tramo): Tramo => { const t = b - a, i = Math.max(x, Math.min(z - t, a)); return [i, i + t] }
/** Lo que cede al tirar más allá del tope: cada vez menos, sin pasar nunca de `d`. */
export const goma = (x: number, d: number) => (x === 0 ? 0 : Math.sign(x) * (1 - 1 / ((Math.abs(x) * 0.55) / d + 1)) * d)
/** Acerca (`f` > 1) o aleja sin mover el momento `en`. */
export const acercaEn = ([a, b]: Tramo, f: number, en: number): Tramo => { const t = Math.min(LEJOS, Math.max(CERCA, (b - a) / f)), u = (en - a) / (b - a), i = en - u * t; return [i, i + t] }
/** Lo que habría que tirar para que ceda `y`: al agarrarla estirada no salta. */
export const desgoma = (y: number, d: number) => { const q = Math.min(0.98, Math.abs(y) / d); return Math.sign(y) * ((1 / (1 - q) - 1) / 0.55) * d }
/** Con dos dedos: cada momento se queda debajo del dedo que lo tocó. `u`: por dónde va cada dedo, de 0 a 1. */
export function pellizca([h1, h2]: Tramo, [u1, u2]: Tramo): Tramo { const du = Math.abs(u2 - u1) < 0.03 ? 0.03 * (Math.sign(u2 - u1) || 1) : u2 - u1, t = Math.min(LEJOS, Math.max(CERCA, Math.abs((h2 - h1) / du))), i = (h1 + h2) / 2 - ((u1 + u2) / 2) * t; return [i, i + t] }
/** De un tramo a otro sin saltos, también de un año a un día: el punto que coincide en los dos no se mueve. */
export function entre([a0, b0]: Tramo, [a1, b1]: Tramo, k: number): Tramo {
  const s0 = b0 - a0, s1 = b1 - a1; if (Math.abs(s1 / s0 - 1) < 0.01) { const a = a0 + (a1 - a0) * k; return [a, a + s0 + (s1 - s0) * k] }
  const u = (a1 - a0) / (s0 - s1), s = s0 * (s1 / s0) ** k, a = a0 + u * (s0 - s); return [a, a + s]
}
/** Cada cuánto se frena sola a la mitad y pico: la misma cuenta que el desplazamiento de los teléfonos. En ms. */
export const FRENA = 325
/** Un cuadro de la inercia. `x`, en px; `v`, en px por ms. Pasado el tope vuelve como un muelle sin rebote. */
export function rueda(x: number, v: number, lo: number, hi: number, dt: number): { x: number; v: number; fin: boolean } {
  const K = 0.012
  for (let q = Math.min(64, dt); q > 0; q -= 4) { const h = Math.min(4, q), t = x < lo ? lo : x > hi ? hi : null; if (t === null) { v *= Math.exp(-h / FRENA); x += v * h } else { v += (-K * K * (x - t) - 2 * K * v) * h; x += v * h } }
  const t = x < lo ? lo : x > hi ? hi : null, fin = t === null ? Math.abs(v) < 0.02 : Math.abs(x - t) < 0.4 && Math.abs(v) < 0.02; return { x: fin && t !== null ? t : x, v, fin }
}

// ── Lo que va junto ──
const PASOS = [M, 2 * M, 5 * M, 10 * M, 15 * M, 30 * M, H, 2 * H, 3 * H, 6 * H, 12 * H, D, 2 * D, 4 * D, 7 * D, 14 * D, 28 * D, 56 * D, 112 * D, 224 * D]
/** Cuánto tiempo va junto a esa escala: el escalón más corto que mida al menos `junta` píxeles. */
export const casilla = (largo: number, W: number, junta: number) => PASOS.find((p) => (p / largo) * W >= junta) ?? PASOS.at(-1)!
/** Lo que hay que saber para contar bien ese trozo: casillas enteras y días enteros. `dia`: hace cuántos días fue; `noche`: la medianoche de hace `k`. */
export function entero([a, b]: Tramo, tam: number, cero: number, dia: (ms: number) => number, noche: (k: number) => number): Tramo { return [noche(dia(Math.floor((a - cero) / tam) * tam + cero)), noche(dia(Math.ceil((b - cero) / tam) * tam + cero - 1) - 1)] }
const PEOR: Record<Gravedad, number> = { critica: 0, aviso: 1, info: 2 }
export const peorDe = (a: Gravedad | null, b: Gravedad | null) => (!a ? b : !b ? a : PEOR[a] <= PEOR[b] ? a : b)
/** Una cosa con su hora o, de lo que aún no ha llegado, cuántas hubo ese día. */
export interface Pieza { c: Carril; g: Gravedad | null; a: number; b: number; n: number; e?: EventoL }
export interface Junto { id: string; c: Carril; g: Gravedad | null; n: number; /** Desde cuándo y hasta cuándo pasó algo; `u`, cuándo empezó la última. */ a: number; b: number; u: number; /** Su casilla: no se sale de ella. */ de: number; tam: number; E: EventoL[]; /** Ya llegaron todas. */ sabe: boolean }
/** `cero`: una medianoche del sistema, para que las casillas de un día sean días. */
export function junta(P: Pieza[], tam: number, cero: number): Junto[] {
  const G = new Map<string, Junto>()
  for (const p of P) {
    const i = Math.floor((p.a - cero) / tam), id = `${p.c}|${tam}|${i}`, q = G.get(id)
    if (!q) { G.set(id, { id, c: p.c, g: p.g, n: p.n, a: p.a, b: p.b, u: p.a, de: cero + i * tam, tam, E: p.e ? [p.e] : [], sabe: !!p.e }); continue }
    q.n += p.n; q.g = peorDe(q.g, p.g); q.a = Math.min(q.a, p.a); q.b = Math.max(q.b, p.b); q.u = Math.max(q.u, p.a); if (p.e) q.E.push(p.e); else q.sabe = false
  }
  return [...G.values()].sort((x, y) => x.a - y.a)
}
/**
 * Lo que hay para pintar: lo que ya llegó, con su hora; de lo demás, la cuenta de cada día, para que nunca parezca que no pasó nada.
 * `sabido`: los ratos de los que ya llegó todo; de un día del que solo llegó una parte, lo que falta para su cuenta. `medianoche`: la de hace `k` días. Lo largo que asoma desde un día sin llegar no se cuenta dos veces.
 */
export function piezas(L: EventoL[], dias: DiaL[], sabido: Tramo[], medianoche: (k: number) => number): Pieza[] {
  const P: Pieza[] = L.map((e) => ({ c: e.carril, g: e.g, a: e.desde, b: e.hasta, n: 1, e })), enteros = new Map<number, boolean>(), ya = (k: number) => { let r = enteros.get(k); if (r === undefined) { const x = medianoche(k), z = medianoche(k - 1); enteros.set(k, r = sabido.some(([a, b]) => a <= x && b >= z)) } return r }, sueltos = new Map<string, number>()
  for (const e of L) if (!ya(e.k)) { const k = `${e.k}|${e.carril}|${e.g}`; sueltos.set(k, (sueltos.get(k) ?? 0) + 1) }
  for (const d of dias) { if (ya(d.k)) continue; const a = medianoche(d.k), n = d.n - (sueltos.get(`${d.k}|${d.c}|${d.g}`) ?? 0); if (n > 0) P.push({ c: d.c, g: d.g, a: a + D / 2, b: d.fin === null ? a + D / 2 : medianoche(d.fin) + D / 2, n }) }
  return P
}
/** Lo que se ve al abrir un grupo: lo justo para que se separen. Nulo: pasaron tan seguidas que ya no se separan más. */
export function abreEn(q: Junto, largo: number): Tramo | null {
  const [a, b] = q.sabe ? [q.a, q.u] : [q.a - D, q.u + D], medio = (a + b) / 2, pide = Math.max(CERCA, (b - a) * 1.5); if (b - a < 2 * M) return null
  const t = Math.min(pide, largo / 2); return t < CERCA ? null : [medio - t / 2, medio + t / 2]
}

// ── Dónde cae cada una ──
export interface Sitio { x: number; w: number; /** Lo que asoma detrás de un grupo: la más larga sigue hasta ahí. */ cola: number }
/** Lo más estrecho que se pinta una y lo que mide la ficha de un grupo, según las cifras que lleva. */
export const UNA = 14, ficha = (n: number) => (n < 100 ? 28 : n < 1000 ? 34 : 42)
/** Las de un carril, del más antiguo al más reciente. Nunca se pisan: una larga acaba donde empieza la siguiente. `fin`: hasta dónde se ve estando en hoy; la última cabe entera. */
export function sitios(C: Junto[], X: (ms: number) => number, fin = Infinity): Sitio[] {
  const R = C.map((q): Sitio => { if (q.n === 1) { const x = X(q.a); return { x, w: Math.max(UNA, X(q.b) - x), cola: 0 } } const w = ficha(q.n), x = Math.max(X(q.de), Math.min(X(q.de + q.tam) - w, (X(q.a) + X(q.u) - w) / 2)); return { x, w, cola: Math.max(0, X(q.b) - x - w) } })
  const z = R.at(-1); if (z) { const w = C.at(-1)!.n === 1 ? UNA : z.w; z.x = Math.min(z.x, fin - w); z.w = Math.min(z.w, fin - z.x) }
  for (let i = R.length - 2; i >= 0; i--) { const r = R[i]!, s = R[i + 1]!, hasta = s.x - 2; if (C[i]!.n > 1) r.x = Math.min(r.x, hasta - r.w); else { r.x = Math.min(r.x, hasta - UNA); r.w = Math.min(r.w, hasta - r.x) } r.cola = Math.max(0, Math.min(r.cola, hasta - r.x - r.w)) }
  return R
}
