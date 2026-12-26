/**
 * CSV para abrir en una hoja de cálculo: comas, CRLF y UTF-8 con marca para que Excel lea los acentos.
 *
 * Un texto que empiece por `=`, `+`, `-` o `@` (o sus variantes anchas, o una tabulación) lo tomaría por una fórmula:
 * se le pone un apóstrofo delante. También tras un `;` o un salto de línea, por si la hoja parte por ahí la celda.
 * Los números se escriben como números: un -5 sigue siendo un -5.
 */
export type Celda = string | number | boolean | null | undefined

const FORMULA = /^\s*[=+\-@＝＋－＠]|^[\t\r\n]/
const FORMULA_DENTRO = /([;\t\r\n][ \t]*)(?=[=+\-@＝＋－＠])/g

export function celda(v: Celda): string {
  if (v === null || v === undefined) return ''
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : ''
  if (typeof v === 'boolean') return v ? 'sí' : 'no'
  const t = (FORMULA.test(v) ? `'${v}` : v).replace(FORMULA_DENTRO, "$1'")
  return /[",;\t\r\n]|^ | $/.test(t) ? `"${t.replaceAll('"', '""')}"` : t
}

export const csv = (filas: Celda[][]) => `\uFEFF${filas.map((f) => f.map(celda).join(',')).join('\r\n')}\r\n`

/** Una columna: su título y de dónde sale en cada fila. `false` la quita. */
export type Columna<T> = [titulo: string, valor: (fila: T) => Celda] | false

export const tabla = <T>(columnas: Columna<T>[], filas: T[]) => {
  const hay = columnas.filter((c) => c !== false)
  return csv([hay.map(([t]) => t), ...filas.map((f) => hay.map(([, valor]) => valor(f)))])
}
