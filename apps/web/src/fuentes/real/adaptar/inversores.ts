/** El día de cada inversor (`/sistemas/:id/historia/inversores`, de 5 en 5 min) → tramos de 10, con las claves y unidades de una lectura suya. Puro. */
import type { Api } from '@electsun/contratos'
import type { Curva } from '../../../datos/modelo.ts'
import { aTramos } from './dia.ts'
import { diaDe, medianoche } from './tiempo.ts'

/** Por inversor, el día de cada clave. */
export type CurvasDeInversores = ReadonlyMap<string, ReadonlyMap<string, Curva>>
/** Como `porInversor` de una lectura. `antigua`: de él no se leyó nada. */
export type CadaInversor = Record<string, { antigua: boolean; valores: Record<string, number> }>

const hechas = new WeakMap<Api.HistoriaInversores, CurvasDeInversores>()
export function curvasDeInversores(h: Api.HistoriaInversores, zona: string): CurvasDeInversores {
  let r = hechas.get(h); if (r) return r
  const inicio = medianoche(diaDe(h.fecha), zona), T = h.ts.map((ts, i) => ({ ts, i })), tramos = (v: readonly (number | null)[]) => aTramos(T, inicio, (p) => v[p.i] ?? null)
  r = new Map(h.inversores.map((q) => [q.id, new Map<string, Curva>([
    ['pv.potencia', tramos(q.pv)], ...(q.salida ? [['inversor.potencia', tramos(q.salida)] as const] : []),
    ...(q.strings ?? []).flatMap((s) => [[`pv.${s.mppt}.potencia`, tramos(s.potenciaW)], [`pv.${s.mppt}.tension`, tramos(s.tensionV)], [`pv.${s.mppt}.corriente`, tramos(s.corrienteA)]] as const),
  ])]))
  hechas.set(h, r); return r
}
/** El último tramo con algo de alguno. Más allá no es que callaran: es que aún no se ha pedido. */
export function hastaDe(de: readonly CurvasDeInversores[]): number {
  let r = -1
  for (const R of de) for (const C of R.values()) { const c = C.get('pv.potencia')!; for (let i = c.length - 1; i > r; i--) if (c[i] !== null) { r = i; break } }
  return r
}
/** Lo de cada uno en el tramo `i`. Se juntan varias respuestas del mismo día: manda la primera que tenga el dato. */
export function enTramo(de: readonly CurvasDeInversores[], i: number): CadaInversor {
  const r: CadaInversor = {}
  for (const R of de) for (const [id, C] of R) {
    const q = (r[id] ??= { antigua: true, valores: {} })
    for (const [k, c] of C) { const v = c[i]; if (v !== null && v !== undefined && !(k in q.valores)) { q.valores[k] = v; q.antigua = false } }
  }
  return r
}
