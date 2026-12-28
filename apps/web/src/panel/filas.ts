/** Las cuentas de las páginas que se personalizan: cómo se reparten las tarjetas en filas y dónde cae la que se lleva con el dedo. Sin nada de pantalla. */
const COLUMNAS = 12
/**
 * Cuánto ocupa cada una, de doce. Van en su orden y ninguna salta por delante de otra; la fila que no llega al borde se reparte
 * lo que sobra según lo que pedía cada una. Así no quedan huecos se ponga lo que se ponga.
 */
export function enFilas(L: readonly { id: string; w: number }[]): Map<string, number> {
  const R = new Map<string, number>(); let F: { id: string; w: number }[] = [], suma = 0
  const cierra = () => {
    let queda = COLUMNAS
    F.forEach((q, i) => { const w = i === F.length - 1 ? queda : Math.round((q.w / suma) * COLUMNAS); R.set(q.id, w); queda -= w })
    F = []; suma = 0
  }
  for (const q of L) { const w = Math.min(COLUMNAS, Math.max(1, q.w)); if (suma + w > COLUMNAS) cierra(); F.push({ id: q.id, w }); suma += w }
  if (F.length) cierra()
  return R
}
/** Las seguidas que están igual, juntas: un tramo de abiertas, uno de recogidas. */
export function enTramos<T>(L: readonly T[], recogida: (x: T) => boolean): { recogidas: boolean; de: T[] }[] {
  const R: { recogidas: boolean; de: T[] }[] = []
  for (const x of L) { const r = recogida(x), u = R.at(-1); if (u && u.recogidas === r) u.de.push(x); else R.push({ recogidas: r, de: [x] }) }
  return R
}
/** Dónde va la ficha del puesto `i`, desde la esquina de la mesa. */
export const sitioDe = (i: number, W: number, H: number, cols: number) => ({ x: (i % cols) * W, y: Math.floor(i / cols) * H })
/** Lo que hay que pasarse de la raya para cambiar de puesto, en partes de la ficha: sin eso, el pulso del dedo justo en la raya las hace bailar. */
const RAYA = 0.12
/**
 * En qué puesto cae una ficha de `W` × `H` cuyo centro está en (x, y), con `cols` por fila y `n` en total. `suelo`: las primeras, que no
 * se mueven. `ahora`: el puesto en el que está, que no deja por poco.
 */
export function puestoEn(x: number, y: number, W: number, H: number, cols: number, n: number, suelo = 0, ahora?: number): number {
  if (ahora !== undefined) { const s = sitioDe(ahora, W, H, cols), cerca = (v: number, de: number, L: number) => v >= de - L * RAYA && v <= de + L * (1 + RAYA); if (cerca(y, s.y, H) && (cols === 1 || cerca(x, s.x, W))) return ahora }
  const c = Math.min(cols - 1, Math.max(0, Math.floor(x / W))), f = Math.max(0, Math.floor(y / H))
  return Math.max(suelo, Math.min(n - 1, f * cols + c))
}
/** Cuánto se mueve la página en cada cuadro de 60 por segundo con el dedo cerca de un borde: más cuanto más cerca, y nunca de golpe. */
export function empuje(y: number, techo: number, suelo: number, margen = 84): number {
  const a = techo + margen - y, b = y - (suelo - margen)
  return a > 0 ? -Math.min(18, (a / margen) ** 2 * 14) : b > 0 ? Math.min(18, (b / margen) ** 2 * 14) : 0
}
/**
 * En una tableta: las anchas, solas; las demás, en dos columnas, cada una a la que va más corta según lo que mide. En su orden, y
 * sin que una larga deje un hueco al lado de una corta.
 */
export type Franja = { ancha: string } | { a: string[]; b: string[] }
export function porColumnas(L: readonly { id: string; w: number; alto: number }[]): Franja[] {
  const R: Franja[] = []; let G: { a: string[]; b: string[]; x: number; y: number } | null = null
  const cierra = () => { if (G) R.push(G.b.length ? { a: G.a, b: G.b } : { ancha: G.a[0]! }); G = null }
  for (const q of L) {
    if (q.w >= COLUMNAS) { cierra(); R.push({ ancha: q.id }); continue }
    const g: { a: string[]; b: string[]; x: number; y: number } = (G ??= { a: [], b: [], x: 0, y: 0 })
    if (g.x <= g.y) { g.a.push(q.id); g.x += q.alto } else { g.b.push(q.id); g.y += q.alto }
  }
  cierra(); return R
}
