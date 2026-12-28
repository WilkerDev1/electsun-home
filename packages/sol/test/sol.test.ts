import { describe, expect, it } from 'vitest'
import { bajoNubes, enPanel, faseLuna, irradianciaClara, posicionSol, salidaYPuesta } from '../src/index.ts'

const SD = [18.47, -69.93] as const
/** Santo Domingo no cambia la hora: siempre UTC-4. */
const local = (dia: string, hora: string) => Date.parse(`${dia}T${hora}:00-04:00`)
const hora = (ms: number) => new Date(ms - 4 * 3_600_000).toISOString().slice(11, 16)

describe('el sol', () => {
  it('al mediodía solar de diciembre está bajo, al sur; en junio casi encima', () => {
    const invierno = posicionSol(local('2026-12-21', '12:39'), ...SD), verano = posicionSol(local('2026-06-21', '12:41'), ...SD)
    expect(invierno.altura).toBeCloseTo(48.1, 0)
    expect(invierno.azimut).toBeCloseTo(180, -1)
    expect(verano.altura).toBeGreaterThan(84)
    expect(invierno.elevacion).toBeGreaterThan(invierno.altura)
  })

  it('sale y se pone a las horas de Santo Domingo', () => {
    const { sale, pone } = salidaYPuesta(local('2026-12-26', '00:00'), ...SD)
    expect(hora(sale!) > '07:00' && hora(sale!) < '07:10').toBe(true)
    expect(hora(pone!) > '18:05' && hora(pone!) < '18:15').toBe(true)
  })

  it('donde no amanece no inventa una hora', () => {
    expect(salidaYPuesta(Date.parse('2026-12-21T00:00:00Z'), 80, 0)).toEqual({ sale: null, pone: null })
  })

  it('las nubes quitan y nunca añaden; de noche no hay nada', () => {
    const medio = posicionSol(local('2026-03-21', '12:40'), ...SD), noche = posicionSol(local('2026-03-21', '23:00'), ...SD)
    const claro = irradianciaClara(medio)
    expect(claro).toBeGreaterThan(900)
    expect(bajoNubes(claro, 0)).toBe(claro)
    expect(bajoNubes(claro, 1)).toBeCloseTo(claro * 0.25, 5)
    expect(irradianciaClara(noche, 180, 15)).toBe(0)
    expect(enPanel(noche, 100, 180, 15)).toBe(0)
  })

  it('sobre el panel, el cielo despejado coincide con la cuenta directa', () => {
    const s = posicionSol(local('2026-12-26', '10:00'), ...SD)
    expect(enPanel(s, irradianciaClara(s), 180, 15)).toBeCloseTo(irradianciaClara(s, 180, 15), 6)
    // Con el cielo cubierto la orientación pesa mucho menos.
    const gris = bajoNubes(irradianciaClara(s), 1)
    expect(enPanel(s, gris, 90, 25)).toBeCloseTo(enPanel(s, gris, 270, 25), 6)
  })
})

describe('la luna', () => {
  const luz = (s: string) => faseLuna(Date.parse(s)).luz
  it('es nueva en los eclipses de sol y llena en los de luna', () => {
    for (const s of ['2024-04-08T18:21Z', '2026-08-12T17:37Z', '2000-01-06T18:14Z']) expect(luz(s)).toBeLessThan(0.01)
    for (const s of ['2025-03-14T06:55Z', '2026-08-28T04:18Z']) expect(luz(s)).toBeGreaterThan(0.99)
  })
  it('crece de nueva a llena y mengua después', () => {
    expect(faseLuna(Date.parse('2026-08-19T12:00Z')).crece).toBe(true); expect(faseLuna(Date.parse('2026-09-03T12:00Z')).crece).toBe(false)
    expect(luz('2026-08-20T02:46Z')).toBeCloseTo(0.5, 1)
  })
})
