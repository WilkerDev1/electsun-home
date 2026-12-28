/**
 * La rejilla de los paneles editables, sin nada de pantalla: 24 columnas y filas del mismo alto.
 * Solo se guarda el orden y la talla de cada tarjeta; el sitio sale de acomodarlas una tras otra en el primer hueco donde caben,
 * de arriba abajo y de izquierda a derecha. Por eso no pueden solaparse ni dejar una fila vacía, se haga lo que se haga.
 */
export const COLS = 24
export interface Talla { w: number; h: number }
/** Una tarjeta puesta: `t` es la talla elegida entre las que admite. */
export interface Puesta { id: string; t: number }
export interface Pieza extends Talla { id: string }
export interface Sitio extends Pieza { x: number; y: number }

export function acomoda(L: Pieza[]): Sitio[] {
  const filas: number[] = [], S: Sitio[] = []; let desde = 0
  for (const p of L) {
    const w = Math.min(COLS, Math.max(1, p.w)), m = (1 << w) - 1; let y = desde
    for (;; y++) {
      let ocupa = 0; for (let k = 0; k < p.h; k++) ocupa |= filas[y + k] ?? 0
      let x = 0; while (x <= COLS - w && ocupa & (m << x)) x++
      if (x <= COLS - w) { for (let k = 0; k < p.h; k++) filas[y + k] = (filas[y + k] ?? 0) | (m << x); S.push({ id: p.id, x, y, w, h: p.h }); break }
    }
    while ((filas[desde] ?? 0) === (1 << COLS) - 1) desde++
  }
  return S
}
/**
 * Cierra los huecos: la vecina que menos crece se estira hasta ellos, una columna o una fila cada vez, y las filas terminan en el mismo borde.
 * Solo cambia lo que se ve. Lo guardado sigue siendo el orden y la talla.
 */
export function cierra(S: Sitio[]): Sitio[] {
  const H = altoDe(S), R = S.map((s) => ({ ...s })), G = Array.from({ length: H }, () => new Uint8Array(COLS)), libre = (x: number, y: number, w: number, h: number) => { if (x < 0 || y < 0 || x + w > COLS || y + h > H) return false; for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (G[j]![i]) return false; return true }, llena = (x: number, y: number, w: number, h: number) => { for (let j = y; j < y + h; j++) G[j]!.fill(1, x, x + w) }
  for (const s of R) llena(s.x, s.y, s.w, s.h)
  for (;;) {
    let mejor: (() => void) | null = null, costo = Infinity
    R.forEach((s, i) => {
      const o = S[i]!, prueba = (dx: number, dy: number, x: number, y: number, w: number, h: number) => { if (!libre(x, y, w, h)) return; const nw = s.w + Math.abs(dx), nh = s.h + Math.abs(dy), c = Math.max(nw / o.w, 1) * Math.max(nh / o.h, 1) + (dy ? 0.02 : 0); if (c < costo) { costo = c; mejor = () => { llena(x, y, w, h); s.x = Math.min(s.x, x); s.y = Math.min(s.y, y); s.w = nw; s.h = nh } } }
      prueba(1, 0, s.x + s.w, s.y, 1, s.h); prueba(-1, 0, s.x - 1, s.y, 1, s.h); prueba(0, 1, s.x, s.y + s.h, s.w, 1); prueba(0, -1, s.x, s.y - 1, s.w, 1)
    })
    if (!mejor) return R; (mejor as () => void)()
  }
}
export const altoDe = (S: Sitio[]) => S.reduce((a, s) => Math.max(a, s.y + s.h), 0)
export const mete = <T,>(L: T[], i: number, x: T) => [...L.slice(0, i), x, ...L.slice(i)]

/**
 * En qué puesto de la lista hay que meter `p` para que quede lo más cerca posible de donde la llevan.
 * `antes`: el puesto que ya tenía; solo se cambia si el nuevo es claramente mejor, para que no baile entre dos.
 */
export function puestoPara(resto: Pieza[], p: Pieza, a: { x: number; y: number }, antes: number | null): number {
  let mejor = 0, costo = Infinity, deAntes = Infinity; const base = new Map(acomoda(resto).map((s) => [s.id, s]))
  for (let i = 0; i <= resto.length; i++) {
    const S = acomoda(mete(resto, i, p)), s = S.find((q) => q.id === p.id)!
    let mueve = 0; for (const q of S) { const b = base.get(q.id); if (b) mueve += (q.x !== b.x || q.y !== b.y ? 1 : 0) }
    const c = Math.abs(s.x - a.x) + Math.abs(s.y - a.y) * 1.5 + mueve * 0.06 + altoDe(S) * 0.02
    if (i === antes) deAntes = c
    if (c < costo - 1e-9) { costo = c; mejor = i }
  }
  return antes !== null && antes <= resto.length && deAntes - costo < 0.7 ? antes : mejor
}
export type Rumbo = 'arriba' | 'abajo' | 'izquierda' | 'derecha'
/** Con las flechas: el puesto que la lleva al sitio más cercano en esa dirección. Nulo si ya no hay más allá. */
export function puestoHacia(L: Pieza[], id: string, d: Rumbo): number | null {
  const i0 = L.findIndex((q) => q.id === id), p = L[i0]!, resto = L.filter((q) => q.id !== id), yo = acomoda(L).find((s) => s.id === id)!; let mejor: number | null = null, costo = Infinity
  for (let i = 0; i <= resto.length; i++) {
    if (i === i0) continue
    const s = acomoda(mete(resto, i, p)).find((q) => q.id === id)!, dx = s.x - yo.x, dy = s.y - yo.y
    const [va, lado] = d === 'derecha' ? [dx, dy] : d === 'izquierda' ? [-dx, dy] : d === 'abajo' ? [dy, dx] : [-dy, dx]
    if (va <= 0) continue
    const c = va + Math.abs(lado) * 2.2 + Math.abs(i - i0) * 0.01; if (c < costo) { costo = c; mejor = i }
  }
  return mejor
}
/** La talla admitida más parecida a la que se está dibujando con la esquina. */
export const tallaCerca = (T: Talla[], w: number, h: number) => T.reduce((m, t, i) => { const c = (q: Talla) => Math.abs(q.w - w) + Math.abs(q.h - h) * 1.2; return c(t) < c(T[m]!) ? i : m }, 0)
/** Lo guardado contra lo que hoy existe: fuera lo que ya no está y las tallas que ya no se admiten. */
export function sanea(L: unknown, tallas: Map<string, Talla[]>): Puesta[] | null {
  if (!Array.isArray(L)) return null; const visto = new Set<string>()
  return L.flatMap((q) => { const id = (q as Puesta)?.id, T = tallas.get(id), t = (q as Puesta)?.t; if (!T || visto.has(id)) return []; visto.add(id); return [{ id, t: Number.isInteger(t) && t >= 0 && t < T.length ? t : 0 }] })
}
/**
 * Al guardar `L`, que es lo que se ve, se le devuelve lo que `entero` tenía y hoy no sale, detrás de su vecina de antes: una tarjeta de una
 * función apagada no pierde el sitio porque se mueva otra.
 */
export function conserva<T>(L: readonly T[], entero: readonly T[], id: (x: T) => string, sale: (id: string) => boolean): T[] {
  const R = [...L]
  entero.forEach((x, i) => {
    if (sale(id(x))) return
    let k = -1; for (let j = i - 1; j >= 0 && k < 0; j--) k = R.findIndex((q) => id(q) === id(entero[j]!))
    R.splice(k + 1, 0, x)
  })
  return R
}
/** Una tarjeta recogida a un riel de dos columnas: las que la tocan por el costado se ensanchan hasta ella. */
export function recoge(S: Sitio[], id: string, riel = 2): Sitio[] {
  const r = S.find((s) => s.id === id); if (!r || r.w <= riel) return S
  const d = r.w - riel, junto = (s: Sitio) => s.id !== id && s.y < r.y + r.h && r.y < s.y + s.h, izq = S.filter((s) => junto(s) && s.x + s.w === r.x), der = S.filter((s) => junto(s) && s.x === r.x + r.w), cabe = (L: Sitio[]) => L.length > 0 && L.every((s) => s.y >= r.y && s.y + s.h <= r.y + r.h)
  return cabe(izq) ? S.map((s) => (s === r ? { ...s, x: s.x + d, w: riel } : izq.includes(s) ? { ...s, w: s.w + d } : s)) : cabe(der) ? S.map((s) => (s === r ? { ...s, w: riel } : der.includes(s) ? { ...s, x: s.x - d, w: s.w + d } : s)) : S.map((s) => (s === r ? { ...s, w: riel } : s))
}
/** El orden guardado contra lo que hoy existe: fuera lo que ya no está, y lo nuevo entra detrás de su vecino de fábrica. */
export function ordenDe(fabrica: readonly string[], guardado: unknown): string[] {
  const L = Array.isArray(guardado) ? [...new Set(guardado)].filter((q): q is string => fabrica.includes(q as string)) : []
  fabrica.forEach((q, i) => { if (!L.includes(q)) L.splice(i ? L.indexOf(fabrica[i - 1]!) + 1 : 0, 0, q) })
  return L
}
