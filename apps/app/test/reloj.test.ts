import { describe, expect, it } from 'vitest'
import { alturaEn, diaLocal, faseLuna, fraccionDia, inicioDe, jornadaDe, minutoLocal, posicionSol, SANTO_DOMINGO } from '../src/reloj/sol.ts'

const RD = 'America/Santo_Domingo'
describe('reloj solar', () => {
  it('sale y se pone a la hora del almanaque en Santo Domingo (±1 min)', () => {
    // api.sunrise-sunset.org para 18.48, -69.93; consultado el 26-12-2026.
    for (const [dia, sale, pone] of [
      ['2026-03-20', '10:43:28', '22:50:45'], ['2026-06-21', '10:04:20', '23:18:50'], ['2026-12-21', '11:07:14', '22:08:31'],
    ] as const) {
      const j = jornadaDe(dia, SANTO_DOMINGO)
      for (const [m, h] of [[j.sale, sale], [j.pone, pone]] as const) expect(Math.abs(j.inicio + m * 60_000 - Date.parse(`${dia}T${h}Z`))).toBeLessThan(60_000)
    }
  })
  it('en el cenit del verano el sol pasa casi por encima', () => {
    const j = jornadaDe('2026-05-21', SANTO_DOMINGO)
    expect(alturaEn(j, (j.sale + j.pone) / 2, SANTO_DOMINGO)).toBeGreaterThan(87)
  })
  it('sale por el este y se pone por el oeste', () => {
    const j = jornadaDe('2026-03-20', SANTO_DOMINGO)
    expect(posicionSol(j.inicio + j.sale * 60_000, SANTO_DOMINGO).azimut).toBeCloseTo(90, -1)
    expect(posicionSol(j.inicio + j.pone * 60_000, SANTO_DOMINGO).azimut).toBeCloseTo(270, -1)
  })
  it('usa la zona del sistema, no la del aparato', () => {
    const ms = Date.parse('2026-12-27T02:30:00Z')
    expect(diaLocal(ms, RD)).toBe('2026-12-26')
    expect(minutoLocal(ms, RD)).toBe(22 * 60 + 30)
    expect(inicioDe('2026-12-26', RD)).toBe(Date.parse('2026-12-26T04:00:00Z'))
    expect(inicioDe('2026-07-01', 'America/New_York')).toBe(Date.parse('2026-07-01T04:00:00Z'))
  })
  it('la fracción del día va de 0 a 1 con sol y sigue de noche sin saltos raros', () => {
    const j = jornadaDe('2026-12-26', SANTO_DOMINGO)
    expect(fraccionDia(j, j.sale)).toBeCloseTo(0)
    expect(fraccionDia(j, j.pone)).toBeCloseTo(1)
    for (let m = 0; m <= 1440; m += 5) expect(fraccionDia(j, m)).toSatisfy((d: number) => d >= -0.5 && d <= 1.5)
    expect(fraccionDia(j, 0)).toBeLessThan(0)
  })
  it('la luna llena del 24 de diciembre de 2026', () => {
    expect(faseLuna(Date.parse('2026-12-24T01:30:00Z'))).toSatisfy((f: number) => Math.abs(f - 0.5) < 0.03)
  })
})
