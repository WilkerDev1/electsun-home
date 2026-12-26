import { describe, expect, it } from 'vitest'
import { planoDe } from '../src/pantallas/plano.ts'
import { encuadre } from '../src/escena/paquete.ts'

type Ed = Parameters<typeof planoDe>[0]['ed']
const copas = (v: number) => Array(41).fill(v) as number[]
// La casa real y dos formas límite que vendrán: una torre y una nave muy ancha.
const EDIFICIOS: Record<string, Ed> = {
  casa: { proporcion: 1.2, caja: [0.147, 0.335, 0.905, 0.9], alero: 0.335, copas: copas(0.15) }, torre: { proporcion: 0.9, caja: [0.3, 0.08, 0.7, 0.93], alero: 0.08, copas: copas(0.08) }, nave: { proporcion: 1.7, caja: [0.04, 0.4, 0.97, 0.85], alero: 0.4, copas: copas(0.38) },
}
describe.each(Object.entries(EDIFICIOS))('la primera vista con %s', (_, ed) => {
  it.each([[390, 196, 640], [360, 170, 484], [320, 230, 400], [768, 260, 840], [412, 300, 700]])('cabe entera a %i de ancho', (ancho, texto, hasta) => {
    const p = planoDe({ forma: 'pila', ed, texto, x: 0, ancho, hasta, margen: 10 }), { casa: c, marco: m } = p, [x0, , x1, y1] = ed.caja
    expect(c.x + x0 * c.ancho).toBeGreaterThanOrEqual(9.9); expect(c.x + x1 * c.ancho).toBeLessThanOrEqual(ancho - 9.9)
    expect(c.y + y1 * c.alto).toBeLessThanOrEqual(p.alto)
    // El sol sube siempre un buen trozo sin meterse en las palabras, y la luna nunca queda detrás del techo.
    expect(m.alto).toBeGreaterThanOrEqual(36); expect(m.base - m.alto).toBeGreaterThanOrEqual(texto)
    expect(m.baseLuna).toBeLessThan(c.y + ed.alero * c.alto)
  })
})
it('la vista se acerca a los equipos sin salirse', () => {
  const e = { caja: [0.147, 0.335, 0.905, 0.9], alero: 0.335, equipos: [0.545, 0.62, 0.715, 0.79] } as const
  const c = encuadre(e, 'bateria', { ancho: 0.8, alto: 1 })
  expect(c.k).toBeGreaterThan(2); expect(c.x).toBeCloseTo(0.63, 2); expect(encuadre(e, null, { ancho: 1, alto: 1 }).k).toBe(1)
})
