import { describe, expect, it } from 'vitest'
import { posicionSol } from '@electsun/sol'
import { cieloClaro, enPlano, turbidez } from '../src/sol.ts'

/** Calculado con pvlib 0.16.2 (docs/investigacion/firmware-y-emuladores.md): 18,47 N, 69,89 O, 15 m, hora local. */
const LINKE = [3.85, 3.6, 4.2, 4.3, 4.75, 4.6, 4.65, 5.15, 4.65, 4.4, 4.0, 3.65]
const PVLIB: [string, number, number, number, number, number][] = [
  ['2026-03-21T12:00', 68.625, 146.323, 934.3, 835.2, 156.5], ['2026-03-21T16:00', 39.289, 254.831, 585.0, 722.1, 127.8],
  ['2026-06-21T07:00', 11.416, 68.856, 93.9, 220.6, 50.3], ['2026-06-21T12:00', 79.138, 61.02, 939.8, 786.0, 167.9],
  ['2026-06-21T16:00', 43.613, 285.129, 611.1, 683.7, 139.6], ['2026-12-21T07:00', -2.358, 113.951, 0, 0, 0],
  ['2026-12-21T12:00', 47.107, 167.248, 739.7, 841.1, 123.4], ['2026-12-21T16:00', 25.303, 231.58, 375.7, 666.2, 91.0],
]
const t = (local: string) => Date.parse(`${local}:00-04:00`) / 1000

describe('sol', () => {
  it.each(PVLIB)('%s coincide con pvlib', (cuando, el, az, ghi, dni, dhi) => {
    const s = posicionSol(t(cuando) * 1000, 18.47, -69.89)
    expect(Math.abs(s.elevacion - el)).toBeLessThan(0.05)
    expect(Math.abs(s.azimut - az)).toBeLessThan(0.1)
    const c = cieloClaro(s, LINKE[Number(cuando.slice(5, 7)) - 1]!, 15)
    expect(Math.abs(c.ghi - ghi)).toBeLessThan(3)
    expect(Math.abs(c.dni - dni)).toBeLessThan(10)
    expect(Math.abs(c.dhi - dhi)).toBeLessThan(3)
  })

  it('coincide con el ejemplo del algoritmo SPA de NREL', () => {
    const s = posicionSol(Date.parse('2003-10-17T12:30:30-07:00'), 39.742476, -105.1786)
    expect(90 - s.elevacion).toBeCloseTo(50.1116, 1)
    expect(s.azimut).toBeCloseTo(194.3402, 1)
  })

  it('transpone al plano como Hay-Davies de pvlib, salvo la reflexión del vidrio', () => {
    // pvlib: 21-12-2026 12:40, 18,486 N 69,931 O, Linke 4, 15° al sur → 878,5 W/m²
    const s = posicionSol(t('2026-12-21T12:40') * 1000, 18.486, -69.931)
    const p = enPlano(s, cieloClaro(s, 4), { azimut: 180, inclinacion: 15 })
    expect(p.directa + p.difusa).toBeGreaterThan(878.5 * 0.975)
    expect(p.directa + p.difusa).toBeLessThan(878.5)
  })

  it('interpola la turbidez entre meses sin saltos', () => {
    expect(turbidez(0.5)).toBeCloseTo(3.85)
    expect(Math.abs(turbidez(11.999) - turbidez(0))).toBeLessThan(0.01)
  })
})
