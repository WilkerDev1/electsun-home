import type { Api } from '@electsun/contratos'
import { nominalDe } from '../fuentes/real/adaptar/sistema.ts'
import { diaDe } from '../fuentes/real/adaptar/tiempo.ts'
import { cambiar, caduca, hora, mandar, oir } from '../fuentes/real/tienda.ts'
import { bandaCalle } from './ficha.ts'
import type { Item } from './flota.ts'
import { num } from './modelo.ts'
import { calleDe, fichaDe } from './sistemas.ts'

/** Cómo llega la luz de la calle a la casa. `hace`: los días desde que se anotó. */
export type Servicio = Api.EntradaAcometida
export interface Red extends Servicio { /** `propuesta`: deducida de lo medido, para que alguien la confirme en la casa. Nunca sirve para juzgar una tensión. */ origen: 'anotada' | 'propuesta'; anotadaPor: string | null; hace: number | null; duda?: string; /** Lo que lee el inversor un día cualquiera: dice si mide entre fases o a neutro. */ medida?: number | null }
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
/** La tensión que hay que ver en la calle según lo anotado: el mismo tramo que pide el servidor al medir. Sin anotar no hay ninguno: no se juzga. */
export function rangoCalle(r: Red | null, v: number | null = null): { a: number; b: number; bueno: [number, number] } | null {
  const q = r && bandaCalle(nominalDe(r, (v ?? 0) > 60 ? v : r.medida ?? null)); return q ? { a: q.a, b: q.b, bueno: q.ok } : null
}

/** Lo que toca a cada línea contra el neutro. Si el inversor ya mide a neutro, o no se sabe qué red es, se deja como se lee. */
export const porLinea = (r: Servicio | null, v: number | null) => (v !== null && r?.tensionFasesV && r.tensionNeutroV && Math.abs(Math.log(v / r.tensionFasesV)) < Math.abs(Math.log(v / r.tensionNeutroV)) ? (v * r.tensionNeutroV) / r.tensionFasesV : v)
export const lineaDe = (r: Servicio | null) => (r?.tensionFasesV && r.tensionNeutroV ? 'en cada línea' : 'en la calle')

// ── Lo anotado: `sistema.red` ──
let memoria = new Map<string, Red | null>(), cuando = -1
export function redDe(x: Item): Red | null {
  if (cuando !== hora.version) { memoria = new Map(); cuando = hora.version }
  let r = memoria.get(x.id); if (r !== undefined) return r
  const q = x.id && x.tipo !== 'aislado' ? fichaDe(x.id)?.red : null
  r = q ? { tensionFasesV: q.tensionFasesV, tensionNeutroV: q.tensionNeutroV, fases: q.fases, frecuenciaHz: q.frecuenciaHz, origen: q.origen, anotadaPor: q.anotadaPor, hace: q.fecha ? hora.dia - diaDe(q.fecha) : null, duda: q.duda, medida: mediana(x) } : null
  memoria.set(x.id, r); return r
}
const mediana = (x: Item) => { const V = calleDe({ id: x.id, tipo: x.tipo } as never, hora.h, false).serie.filter((v): v is number => v !== null && v > 60).sort((a, b) => a - b); return V[Math.floor(V.length / 2)] ?? null }
export const oyeRed = oir
/** Se ve al momento; si el servidor no la acepta, vuelve a como estaba y `falla` dice por qué. Devuelve cómo dejarla igual que antes: nulo si no había ninguna anotada. */
export function anotaRed(x: Item, s: Servicio, por: string, falla: (t: string) => void): (() => void) | undefined {
  const antes = fichaDe(x.id)?.red ?? null
  const pon = (e: Servicio | null, ve: Api.Acometida | null) => { const atras = cambiar('fichaSistema', { id: x.id }, (f) => ({ ...f, red: ve })); void mandar('editarSistema', { id: x.id, entrada: { red: e } }).then(() => { caduca('fichaSistema', x.id); caduca('flota') }, (q: unknown) => { atras(); falla(q instanceof Error ? q.message : 'No se pudo guardar.') }) }
  pon(s, { ...s, origen: 'anotada', anotadaPor: por, fecha: new Date(hora.dia * 864e5).toISOString().slice(0, 10) })
  const de = (r: Api.Acometida): Servicio => ({ tensionFasesV: r.tensionFasesV, tensionNeutroV: r.tensionNeutroV, fases: r.fases, frecuenciaHz: r.frecuenciaHz })
  return () => (antes?.origen === 'anotada' ? pon(de(antes), antes) : pon(null, antes))
}
