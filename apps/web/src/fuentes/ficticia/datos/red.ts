import type { Item } from './flota.ts'
import { num } from './modelo.ts'

/** Cómo llega la luz de la calle a la casa. Mismos campos que `Acometida` del contrato; `hace` son los días desde que se anotó. */
export interface Servicio { /** Voltios entre fases. Nulo: una sola fase y el neutro. */ tensionFasesV: number | null; /** De una fase al neutro. Nulo: no hay neutro. */ tensionNeutroV: number | null; fases: 1 | 3; frecuenciaHz: 50 | 60 }
export interface Red extends Servicio { /** `propuesta`: deducida de lo medido, para que alguien la confirme en la casa. Nunca sirve para juzgar una tensión. */ origen: 'anotada' | 'propuesta'; anotadaPor: string | null; hace: number | null; duda?: string }
/** Las que hay en el país, de la más común a la menos. */
export const SERVICIOS: { id: string; nombre: string; s: Servicio }[] = [
  { id: '120/240', nombre: 'Fase dividida', s: { tensionFasesV: 240, tensionNeutroV: 120, fases: 1, frecuenciaHz: 60 } },
  { id: '120/208', nombre: 'Trifásica', s: { tensionFasesV: 208, tensionNeutroV: 120, fases: 3, frecuenciaHz: 60 } },
  { id: '277/480', nombre: 'Trifásica', s: { tensionFasesV: 480, tensionNeutroV: 277, fases: 3, frecuenciaHz: 60 } },
  { id: '120', nombre: 'Una fase', s: { tensionFasesV: null, tensionNeutroV: 120, fases: 1, frecuenciaHz: 60 } },
]
export const idDe = (r: Servicio) => SERVICIOS.find(({ s }) => s.tensionFasesV === r.tensionFasesV && s.tensionNeutroV === r.tensionNeutroV && s.fases === r.fases)?.id ?? null
export const nombreRed = (r: Servicio) => `${[r.tensionNeutroV, r.tensionFasesV].filter((v) => v !== null).map((v) => num(v, 0)).join('/')} V`
export const tipoRed = (r: Servicio) => (r.fases === 3 ? 'Trifásica' : r.tensionFasesV === null ? 'Una fase' : 'Fase dividida')
/** Entre qué dos puntas se mide y qué tensión hay que ver: un diez por ciento arriba y abajo. */
export type Par = 'll' | 'ln'
export const PARES: Record<Par, string> = { ll: 'L1 a L2', ln: 'L1 a neutro' }
export interface Mide { par: Par; de: number; a: number; nominal: number }
export const enElBreaker = (r: Servicio): Mide[] => ([['ll', r.tensionFasesV], ['ln', r.tensionNeutroV]] as [Par, number | null][]).flatMap(([par, v]) => (v === null ? [] : [{ par, nominal: v, de: Math.round(v * 0.9), a: Math.round(v * 1.1) }]))
/** Con lo que dio el multímetro, cuál es. Nulo si no cuadra con ninguna o si cuadra con más de una. */
export function reconoce(m: Partial<Record<Par, number | null>>): string | null {
  const dio = (Object.entries(m) as [Par, number | null | undefined][]).filter((q): q is [Par, number] => typeof q[1] === 'number'); if (!dio.length) return null
  const L = SERVICIOS.map((q) => { const P = enElBreaker(q.s), d = dio.map(([par, v]) => { const p = P.find((z) => z.par === par); return p && v >= p.de && v <= p.a ? Math.abs(v / p.nominal - 1) : null }); return { id: q.id, d: d.some((z) => z === null) ? null : Math.max(...(d as number[])) } }).filter((q): q is { id: string; d: number } => q.d !== null).sort((a, b) => a.d - b.d)
  // 220 V entra en 208 y en 240: si las dos quedan igual de cerca, no se escoge por nadie.
  return !L.length || (L[1] && L[1].d - L[0]!.d < 0.02) ? null : L[0]!.id
}
/** Lo que toca a cada línea contra el neutro, sacado de la tensión entre líneas. Sin saber qué red es, se deja como se lee. */
export const porLinea = (r: Servicio | null, v: number) => (r?.tensionFasesV && r.tensionNeutroV ? (v * r.tensionNeutroV) / r.tensionFasesV : v)
export const lineaDe = (r: Servicio | null) => (r?.tensionFasesV && r.tensionNeutroV ? 'en cada línea' : 'en la calle')
/** La tensión que hay que ver en la calle según lo anotado. Sin anotar no hay ninguna: no se juzga. */
export function rangoCalle(r: Red | null, _v: number | null = null): { a: number; b: number; bueno: [number, number] } | null {
  if (r?.origen !== 'anotada') return null
  const m = enElBreaker(r)[0]!; return { a: Math.round(m.nominal * 0.83), b: Math.round(m.nominal * 1.13), bueno: [m.de, Math.round(m.nominal * 1.06)] }
}

// ── Lo anotado. En la app es `sistema.red` y `PUT /sistemas/:id`; aquí vive en memoria. ──
const puestas = new Map<string, Red | null>(), oyentes = new Set<() => void>()
const deFabrica = (x: Item): Red | null => {
  if (x.tipo === 'aislado' || x.desde !== undefined) return null
  const s = SERVICIOS[x.tipo === 'inyeccion' && x.kwp > 25 ? 2 : 0]!.s, i = +x.id.slice(1)
  return i % 9 === 6 ? { ...s, origen: 'propuesta', anotadaPor: null, hace: null, duda: 'También podría ser 120/208: mide entre L1 y L2.' } : { ...s, origen: 'anotada', anotadaPor: 'Rafael Peña', hace: 40 + i * 9 }
}
export function redDe(x: Item): Red | null { let r = puestas.get(x.id); if (r === undefined) { r = deFabrica(x); puestas.set(x.id, r) } return r }
export const oyeRed = (f: () => void) => { oyentes.add(f); return () => { oyentes.delete(f) } }
export function anotaRed(x: Item, s: Servicio, por: string, _falla?: (t: string) => void) { const antes = redDe(x), pon = (r: Red | null) => { puestas.set(x.id, r); oyentes.forEach((f) => f()) }; pon({ ...s, origen: 'anotada', anotadaPor: por, hace: 0 }); return () => pon(antes) }
