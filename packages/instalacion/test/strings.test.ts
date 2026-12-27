/** Cuántos paneles caben en serie y en qué entradas. */
import { CATALOGO, equipo } from '@electsun/catalogo'
import { describe, expect, it } from 'vitest'
import { deCatalogo, entradasDe, repartos, vocEnFrio, type Entrada, type PanelEnSerie } from '../src/index.ts'
import { PANEL } from './ayuda.ts'

const panel: PanelEnSerie = { vocV: 50, vmpV: 42, impA: 13, iscA: 14 }
const E = (inversor: string, cuantas: number, x: Partial<Entrada> = {}): Entrada[] => Array.from({ length: cuantas }, (_, k) => ({ inversor, mppt: k + 1, minV: 120, maxV: 500, topeV: 600, aguantaA: 26, cortoA: 32, ...x }))
const di = (R: ReturnType<typeof repartos>) => R.map((L) => L.map((s) => `${s.inversor}${s.mppt}:${s.enSerie}`).join(' '))

describe('los repartos en strings', () => {
  it('en frío dan más voltaje que en su ficha', () => { expect(vocEnFrio(50, 10)).toBeCloseTo(520.25); expect(vocEnFrio(50, 1)).toBeGreaterThan(50) })
  it('ninguno pasa del voltaje: 10 de 50 V son 500 V en la ficha y 520 en frío', () => {
    expect(di(repartos(10, panel, E('a', 1)))).toEqual(['a1:5 a1:5'])
    expect(di(repartos(9, panel, E('a', 1)))).toEqual(['a1:9'])
    expect(repartos(9, panel, E('a', 1, { topeV: 460 }))).toEqual([])
  })
  it('ni quedan por debajo de donde el inversor trabaja', () => { expect(repartos(2, panel, E('a', 1))).toEqual([]); expect(di(repartos(3, panel, E('a', 1)))).toEqual(['a1:3']) })
  it('dos en la misma entrada, solo si aguanta la corriente y el corto', () => {
    expect(di(repartos(16, panel, E('a', 1)))).toEqual(['a1:8 a1:8'])
    expect(repartos(16, panel, E('a', 1, { aguantaA: 25 }))).toEqual([])
    expect(repartos(16, panel, E('a', 1, { cortoA: 27 }))).toEqual([])
    expect(repartos(5, panel, E('a', 1, { aguantaA: 12 }))).toEqual([])
  })
  it('los dos de una entrada son iguales', () => {
    for (const n of [17, 19, 23, 25, 27, 31]) for (const L of repartos(n, panel, E('a', 2), { tope: 99 })) {
      expect(L.reduce((s, x) => s + x.enSerie, 0)).toBe(n)
      for (const m of [1, 2]) expect(new Set(L.filter((x) => x.mppt === m).map((x) => x.enSerie)).size).toBeLessThan(2)
    }
    expect(repartos(17, panel, E('a', 1))).toEqual([])
  })
  it('con varios inversores, primero los que llevan todos igual', () => {
    expect(di(repartos(32, panel, [...E('a', 2), ...E('b', 2)]))[0]).toBe('a1:8 b1:8 a2:8 b2:8')
    const L = repartos(360, panel, ['a', 'b', 'c', 'd', 'e'].flatMap((q) => E(q, 6)))
    expect(L.length).toBeGreaterThan(0); expect(L.length).toBeLessThanOrEqual(4)
    expect(new Set(['a', 'b', 'c', 'd', 'e'].map((q) => L[0]!.filter((s) => s.inversor === q).length)).size).toBe(1)
  })
  it('sin un dato del panel o del inversor no se ofrece ninguno', () => {
    for (const k of ['vocV', 'vmpV', 'impA', 'iscA'] as const) expect(repartos(8, { ...panel, [k]: null }, E('a', 1))).toEqual([])
    expect(repartos(8, null, E('a', 1))).toEqual([]); expect(repartos(8, panel, null)).toEqual([]); expect(repartos(8, panel, [])).toEqual([]); expect(repartos(0, panel, E('a', 1))).toEqual([])
    const f = { mpptCount: 2, voltageMPPT: '120-500V', voc: 600, maxPvCurrentPerMpptA: 26, maxPvShortCircuitCurrentPerMpptA: 32 }
    expect(entradasDe('a', f)).toEqual(E('a', 2))
    for (const k of Object.keys(f)) expect(entradasDe('a', { ...f, [k]: undefined })).toBeNull()
    expect(entradasDe('a', undefined)).toBeNull(); expect(entradasDe('a', { ...f, maxPvCurrentPerMpptA: undefined, maxPvCurrentsA: [26] })).toBeNull()
  })
  it('con todo el catálogo, lo que sale respeta cada ficha', () => {
    const p = deCatalogo('panel', equipo(PANEL)); if (p?.tipo !== 'panel') throw new Error('panel')
    let salen = 0
    for (const i of CATALOGO.filter((x) => x.type === 'inverter')) { const F = entradasDe('i', i); for (const n of [4, 9, 12, 20, 37, 90]) for (const L of repartos(n, p, F)) {
      salen++; expect(L.reduce((s, x) => s + x.enSerie, 0)).toBe(n)
      for (const x of L) { const e = F![x.mppt - 1]!, k = L.filter((y) => y.mppt === x.mppt).length; expect(k).toBeLessThanOrEqual(2); expect(vocEnFrio(p.vocV!, x.enSerie)).toBeLessThanOrEqual(Math.min(e.maxV, e.topeV ?? Infinity)); expect(k * p.impA!).toBeLessThanOrEqual(e.aguantaA); expect(p.vmpV! * x.enSerie).toBeGreaterThanOrEqual(e.minV) }
    } }
    expect(salen).toBeGreaterThan(10)
  })
})
