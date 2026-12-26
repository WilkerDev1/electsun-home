import json from './tokens.json' with { type: 'json' }

export const tokens = json
export type Fase = keyof typeof json.fases
export type ColorTema = keyof typeof json.fases.dia.color
export type Tema = Record<ColorTema, string>
export type EstiloTexto = keyof typeof json.tipografia.escala
export type RGB = readonly [number, number, number]

/** De más luz a más oscuridad. */
export const FASES = ['dia', 'dorada', 'crepusculo', 'noche'] as const satisfies readonly Fase[]

/** Fase del tema según la altura del sol en grados. La tinta cambia de golpe entre fases; el cielo, de forma continua dentro de cada una. */
export const faseDe = (altura: number): Fase => FASES.find((f) => altura >= json.fases[f].desde) ?? 'noche'
export const esOscura = (f: Fase) => f === 'noche' || f === 'crepusculo'
export const temaDe = (f: Fase): Tema => json.fases[f].color

export const rgb = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
export const hex = (c: RGB) => '#' + c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')
const mezclar = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]

export interface Cielo { cenit: RGB; medio: RGB; horizonte: RGB; suelo: RGB; halo: RGB }
const CIELOS = json.cielos.map((c) => ({
  altura: c.altura, cenit: rgb(c.cenit), medio: rgb(c.medio), horizonte: rgb(c.horizonte), suelo: rgb(c.suelo), halo: rgb(c.halo),
}))

/** Colores del cielo para una altura del sol. */
export function cieloDe(altura: number): Cielo {
  const i = Math.max(1, CIELOS.findIndex((c) => c.altura >= altura))
  const a = CIELOS[i - 1]!, b = CIELOS[i]!
  const k = Math.min(1, Math.max(0, (altura - a.altura) / (b.altura - a.altura)))
  const m = (p: keyof Cielo) => mezclar(a[p], b[p], k)
  return { cenit: m('cenit'), medio: m('medio'), horizonte: m('horizonte'), suelo: m('suelo'), halo: m('halo') }
}

// ── Contraste (WCAG 2.2) ───────────────────────────────────────────────────
const lineal = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)
export const luminancia = (c: RGB) => 0.2126 * lineal(c[0]) + 0.7152 * lineal(c[1]) + 0.0722 * lineal(c[2])
export function contraste(a: RGB, b: RGB) {
  const [x, y] = [luminancia(a), luminancia(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
/** Color de un token (hex o rgba) puesto encima de un fondo opaco. */
export function sobre(color: string, fondo: RGB): RGB {
  if (color.startsWith('#')) return rgb(color)
  const [r, g, b, a] = color.match(/[\d.]+/g)!.map(Number) as [number, number, number, number]
  return mezclar(fondo, [r, g, b], a)
}
