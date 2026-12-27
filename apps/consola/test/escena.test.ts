import { describe, expect, it } from 'vitest'
import { fraccionDia, jornadaDe, SANTO_DOMINGO } from '../src/casa/sol.ts'
import { nocturnidad, pesosDe, SOLES } from '../src/casa/escena/luz.ts'
import { flujosDe, fuentePrincipal, sentido, velocidad } from '../src/casa/escena/flujos.ts'

const j = jornadaDe('2026-12-26', SANTO_DOMINGO)
const a = (h: number, nubes = 0, luces = 1) => pesosDe(fraccionDia(j, h * 60), nubes, luces).pesos
const sol = (p: ReturnType<typeof a>) => SOLES.reduce((s, k) => s + (p[k] ?? 0), 0)

describe('capas de luz', () => {
  it('a mediodía manda el sol; de noche, la luna y las luces', () => {
    expect(sol(a(12))).toBeGreaterThan(0.9)
    expect(a(12).noche).toBeUndefined()
    expect(sol(a(22))).toBe(0)
    expect(a(22)).toMatchObject({ noche: expect.closeTo(0.85, 5), exterior: 1, interior: 1 })
  })
  it('el sol pasa de este a oeste', () => {
    const lado = (h: number) => SOLES.reduce((s, k, i) => s + i * (a(h)[k] ?? 0), 0) / sol(a(h))
    expect(lado(8)).toBeLessThan(lado(12))
    expect(lado(12)).toBeLessThan(lado(17))
  })
  it('nunca pide más de siete capas y no hay saltos entre minutos', () => {
    for (let m = 0; m < 1439; m++) {
      const x = pesosDe(fraccionDia(j, m)).pesos, y = pesosDe(fraccionDia(j, m + 1)).pesos
      expect(Object.keys(x).length).toBeLessThanOrEqual(7)
      for (const k of new Set([...Object.keys(x), ...Object.keys(y)]) as Set<keyof typeof x>) expect(Math.abs((x[k] ?? 0) - (y[k] ?? 0))).toBeLessThan(0.08)
    }
  })
  it('las nubes apagan el sol y las luces se pueden apagar', () => {
    expect(sol(a(12, 1))).toBeLessThan(0.1)
    expect(a(22, 0, 0).exterior).toBeUndefined()
  })
  it('el respaldo de dos imágenes va de día a noche', () => {
    expect(nocturnidad(0.5)).toBeLessThan(0.05)
    expect(nocturnidad(-0.4)).toBe(1)
  })
})

describe('flujos', () => {
  const m = { pv: 4000, bateria: -1500, carga: 1200, red: -1300 }
  it('traduce los signos del contrato al sentido de cada cable', () => {
    expect(flujosDe(m, 'hibrido')).toEqual({ paneles: 4000, bateria: 1500, casa: 1200, calle: 1300 })
    expect(flujosDe(m, 'inyeccion').bateria).toBeNull()
    expect(flujosDe(m, 'aislado').calle).toBeNull()
  })
  it('sin lectura o casi cero, quieto', () => {
    expect(velocidad(null)).toBe(0)
    expect(velocidad(20)).toBe(0)
    expect(velocidad(-5000)).toBeGreaterThan(velocidad(500))
    expect(sentido(-300)).toBe(-1)
  })
  it('el cable de la casa toma el color de quien más pone', () => {
    expect(fuentePrincipal({ paneles: 0, bateria: -900, casa: 900, calle: 0 })).toBe('bateria')
    expect(fuentePrincipal({ paneles: null, bateria: null, casa: null, calle: null })).toBeNull()
  })
})
