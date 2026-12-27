/**
 * Sistemas con varios inversores: qué string es de cuál, cuánto da cada uno y cuál se sale de lo normal. Puro.
 * Un string se llama por su inversor y su puesto en él, «3.4»: con treinta y cinco, «String 18» no dice adónde ir.
 */
/** Cómo se arma una planta de ejemplo. */
export interface Especial { /** Paneles de cada string, por inversor. */ strings: number[][]; /** Strings que dan menos que sus iguales: la parte que dan. Cero, nada. */ bajos?: Record<string, number>; /** Inversores que dejaron de leerse, contando desde cero. */ sinLeer?: number[]; /** Nadie ha anotado qué string es de qué inversor. */ sinReparto?: boolean }
export const DESDE_MUDO = 10.33
const iguales = (inv: number, porInv: number, serie: number) => Array.from({ length: inv }, () => Array<number>(porInv).fill(serie))
/** Todo inventado. `?caso=grandes` las pone en la flota. */
export const ESPECIALES: { id: string; nombre: string; sector: string; provincia: string; lat: number; lon: number; escena: 'fabrica' | 'edificio' | 'comercio'; cliente: string; kw: number; e: Especial }[] = [
  { id: 's96', nombre: 'Escuela Mirador', sector: 'Mirador Norte', provincia: 'Distrito Nacional', lat: 18.5, lon: -69.95, escena: 'edificio', cliente: 'Escuela Mirador', kw: 50, e: { strings: iguales(1, 6, 16) } },
  { id: 's216', nombre: 'Súper Las Palmas', sector: 'Los Alcarrizos', provincia: 'Santo Domingo', lat: 18.51, lon: -70.02, escena: 'comercio', cliente: 'Grupo Las Palmas', kw: 50, e: { strings: iguales(2, 6, 18), bajos: { s8: 0 } } },
  { id: 's203', nombre: 'Hotel Arenas', sector: 'Uvero Alto', provincia: 'La Altagracia', lat: 18.81, lon: -68.6, escena: 'edificio', cliente: 'Hotel Arenas', kw: 50, e: { strings: iguales(3, 4, 18), sinReparto: true } },
  { id: 's630', nombre: 'Parque Industrial Norte', sector: 'Villa González', provincia: 'Santiago', lat: 19.54, lon: -70.79, escena: 'fabrica', cliente: 'Parque Industrial Norte', kw: 80, e: { strings: iguales(5, 7, 18), bajos: { s17: 0.62 }, sinLeer: [3] } },
  { id: 's1080', nombre: 'Zona Franca Este', sector: 'Hato Mayor', provincia: 'Hato Mayor', lat: 18.76, lon: -69.26, escena: 'fabrica', cliente: 'Zona Franca Este', kw: 50, e: { strings: iguales(12, 5, 18), bajos: { s42: 0, s7: 0.7 }, sinLeer: [10] } },
  { id: 's1800', nombre: 'Planta Valdesia', sector: 'Baní', provincia: 'Peravia', lat: 18.3, lon: -70.35, escena: 'fabrica', cliente: 'Energía Valdesia', kw: 50, e: { strings: iguales(20, 5, 18), bajos: { s31: 0.55 } } },
]
/** De qué inversor es cada string, contando desde cero. Nulo: nadie lo anotó. */
export const repartoDe = (e: Especial | undefined, strings: number, inversores: number): number[] | null => (e ? (e.sinReparto ? null : e.strings.flatMap((s, k) => s.map(() => k))) : inversores < 2 ? Array<number>(strings).fill(0) : Array.from({ length: strings }, (_, i) => Math.floor((i * inversores) / strings)))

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
    const S = L.flatMap((s, i) => (de[i] === k ? [s] : [])).map((s, j): StringP => { const f = noche || s.kw === null ? null : s.kw / s.paneles / medio!; return { ...s, n: j + 1, nombre: s.nombre?.match(/[\d.]+$/)?.[0] ?? (n > 1 ? `${k + 1}.${j + 1}` : String(j + 1)), f, nota: s.kw === null ? 'sin' : f === null ? 'bien' : f < NADA ? 'nada' : f < FLOJO ? 'bajo' : 'bien' } })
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
