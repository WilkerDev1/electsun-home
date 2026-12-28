/** Lo que se calcula del mapa: qué sistemas van juntos a cada escala, cuál manda en el grupo y a dónde hay que acercarse. Sin pantalla. */
import type { Item } from '../datos/flota.ts'

/** Lo que se ve: el punto del centro, en unidades del mapa (`enMapa`), y cuántos píxeles mide una. */
export interface Vista { x: number; y: number; k: number }
export type Caja = readonly [number, number, number, number]
export interface Sitio { id: string; x: number; y: number; estado: Item['estado'] }
/** `de`: los de dentro, con el peor delante. `x`, `y`: el centro de todos. */
export interface Grupo { x: number; y: number; de: number[] }

/** En la silueta: a menos de esto, en px, dos puntos no se distinguen con el dedo y van en un grupo. */
export const JUNTOS = 30
/** Hasta dónde se acerca la silueta: unos 60 px por kilómetro. */
export const TOPE = 24
/** De lo más grave a lo menos. */
export const GRAVE: Record<Item['estado'], number> = { falla: 0, sinluz: 1, aviso: 2, sindatos: 3, bien: 4 }
/** El escalón de una escala: los grupos se rehacen al cambiar de escalón, no en cada fotograma. */
export const escalon = (k: number) => 2 ** (Math.floor(Math.log2(k) * 2 + 1e-6) / 2)

/** Junta los que quedarían a menos de `radio` píxeles. Empieza por los peores: el que da nombre al grupo es siempre el más grave de dentro. */
export function agrupa(S: Sitio[], k: number, radio = JUNTOS): Grupo[] {
  const R = radio / k, casilla = (v: number) => Math.floor(v / R), C = new Map<string, number[]>(), ya = new Uint8Array(S.length), G: Grupo[] = []
  S.forEach((s, i) => { const c = `${casilla(s.x)},${casilla(s.y)}`, L = C.get(c); if (L) L.push(i); else C.set(c, [i]) })
  for (const i of [...S.keys()].sort((a, b) => GRAVE[S[a]!.estado] - GRAVE[S[b]!.estado] || a - b)) {
    if (ya[i]) continue
    const s = S[i]!, de = [i], cx = casilla(s.x), cy = casilla(s.y); let x = s.x, y = s.y; ya[i] = 1
    for (let a = cx - 1; a <= cx + 1; a++) for (let b = cy - 1; b <= cy + 1; b++) for (const j of C.get(`${a},${b}`) ?? []) if (!ya[j] && Math.hypot(S[j]!.x - s.x, S[j]!.y - s.y) < R) { ya[j] = 1; de.push(j); x += S[j]!.x; y += S[j]!.y }
    G.push({ x: x / de.length, y: y / de.length, de })
  }
  return G
}

/** Para que una caja quepa en `w` × `h`. */
export const encuadra = ([a, b, c, d]: Caja, w: number, h: number, tope = Infinity): Vista => ({ x: (a + c) / 2, y: (b + d) / 2, k: Math.min(w / Math.max(1e-9, c - a), h / Math.max(1e-9, d - b), tope) })
const ESTADOS = { falla: 'con falla', sinluz: 'sin red', aviso: 'con aviso', sindatos: 'sin datos' }
/** Un grupo, dicho: «8 sistemas, 1 con falla, 2 sin datos». */
export const diceGrupo = (E: Item['estado'][]) => [`${E.length} sistemas`, ...Object.entries(ESTADOS).map(([e, t]) => [E.filter((q) => q === e).length, t] as const).filter(([n]) => n).map((q) => q.join(' '))].join(', ')
/** Los puntos que hay en el mapa: todos o, con los sistemas apagados, donde quede algo de otra capa y el elegido. Son los que se pintan y los que recorre el teclado. */
export const alcance = (G: Grupo[], ve: boolean, dice: ReadonlyMap<Grupo, string>, elegido: Grupo | undefined): Grupo[] => (ve ? G : G.filter((g) => dice.has(g) || g === elegido))
