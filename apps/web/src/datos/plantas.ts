/**
 * Sistemas con varios inversores: qué string es de cuál, cuánto da cada uno y cuál se sale de lo normal. Puro.
 * Cada string conserva el nombre que le pusieron en la oficina: es el que lleva escrito el tablero y el que usan los avisos.
 */
export type Nota = 'bien' | 'bajo' | 'nada' | 'sin'
export interface StringP { id: string; /** Su puesto en su inversor. */ n: number; nombre: string; paneles: number; kw: number | null; v: number | null; a: number | null; /** Lo que da cada panel suyo contra la mitad de los demás: 1 es igual. Nulo sin lectura o sin sol. */ f: number | null; nota: Nota }
export interface InversorP { id: string; k: number; nombre: string; leido: boolean; kw: number | null; kwp: number; f: number | null; strings: StringP[]; /** Cuántos de los suyos no van bien. */ mal: number }
export interface Planta { inversores: InversorP[]; leidos: number; /** Suma de los que se leen. Nunca cuenta como cero al que falta. */ kw: number | null; strings: number; paneles: number; mal: StringP[]; /** Lo normal ahora, en kW por panel. */ medio: number | null; /** Sin sol que compare. */ noche: boolean }
const mitad = (L: number[]) => { const o = [...L].sort((a, b) => a - b), k = o.length >> 1; return !o.length ? null : o.length % 2 ? o[k]! : (o[k - 1]! + o[k]!) / 2 }
/** Un string entra en la lista si da menos de tres cuartos de lo que dan sus iguales. */
export const FLOJO = 0.78, NADA = 0.08
export function plantaDe(L: { id: string; /** «String 3.4». Si falta, se llama por su inversor y su puesto. */ nombre?: string; paneles: number; kw: number | null; v: number | null; a: number | null }[], de: number[], n: number, mudos: ReadonlySet<number> = new Set(), wp = 590): Planta {
  const pp = L.flatMap((s) => (s.kw === null ? [] : [s.kw / s.paneles])), medio = mitad(pp), noche = medio === null || medio * 1000 < wp * 0.04
  const inversores = Array.from({ length: n }, (_, k): InversorP => {
    const S = L.flatMap((s, i) => (de[i] === k ? [s] : [])).map((s, j): StringP => { const f = noche || s.kw === null ? null : s.kw / s.paneles / medio!; return { ...s, n: j + 1, nombre: s.nombre?.replace(/^Strings? (?=\d)/, '') ?? (n > 1 ? `${k + 1}.${j + 1}` : String(j + 1)), f, nota: s.kw === null ? 'sin' : f === null ? 'bien' : f < NADA ? 'nada' : f < FLOJO ? 'bajo' : 'bien' } })
    const leido = !mudos.has(k) && S.some((s) => s.kw !== null), P = S.reduce((a, s) => a + s.paneles, 0), kw = leido ? S.reduce((a, s) => a + (s.kw ?? 0), 0) : null
    return { id: `i${k}`, k, nombre: n > 1 ? `Inversor ${k + 1}` : 'Inversor', leido, kw, kwp: (P * wp) / 1000, f: kw === null || noche ? null : kw / P / medio!, strings: S, mal: S.filter((s) => s.nota === 'nada' || s.nota === 'bajo').length }
  })
  const leidos = inversores.filter((i) => i.leido).length
  return { inversores, leidos, kw: leidos ? inversores.reduce((a, i) => a + (i.kw ?? 0), 0) : null, strings: L.length, paneles: L.reduce((a, s) => a + s.paneles, 0), mal: inversores.flatMap((i) => i.strings).filter((s) => s.nota === 'nada' || s.nota === 'bajo').sort((a, b) => a.f! - b.f!), medio, noche }
}
/**
 * La planta con lo que dice cada inversor de sus paneles (`T`, en kW). Manda en cuanto falta alguno de sus strings: sumar los que se leen
 * contaría el que falta como cero. Sin ese total va sin cifra, y la planta dice lo que se midió de toda ella (`medido`).
 */
export function conTotales(P: Planta, T: readonly (number | null)[] | null, medido: number | null): Planta {
  const I = P.inversores.map((q): InversorP => {
    if (q.strings.every((z) => z.kw !== null)) return q
    const t = T?.[q.k] ?? null; if (t === null && !q.leido) return q
    const n = q.strings.reduce((a, z) => a + z.paneles, 0); return { ...q, leido: true, kw: t, f: t === null || !P.medio || P.noche ? null : t / n / P.medio }
  })
  if (I.every((q, k) => q === P.inversores[k])) return P
  const L = I.filter((q) => q.leido)
  return { ...P, inversores: I, leidos: L.length, kw: L.some((q) => q.kw === null) ? medido : L.reduce((a, q) => a + q.kw!, 0), noche: P.medio !== null && P.noche }
}
/** Los que hay que ver primero: los que no se leen, los que tienen strings caídos y los que dan menos. */
export const porUrgencia = (L: InversorP[]) => [...L].sort((a, b) => peso(b) - peso(a) || a.k - b.k)
const peso = (i: InversorP) => (i.leido ? 0 : 1000) + i.strings.reduce((a, s) => a + (s.nota === 'nada' ? 100 : s.nota === 'bajo' ? 10 : 0), 0)
