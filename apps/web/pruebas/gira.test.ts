/** El reloj del consumo: qué hora toca el dedo, y cuándo gira en vez de bajar la página. */
import { describe, expect, it } from 'vitest'
import { horaEn, pega, rodea } from '../src/graficas/gira.ts'

describe('el reloj del consumo por hora', () => {
  it('las doce del día arriba, las seis de la tarde a la derecha', () => { expect(horaEn(0, -80)).toBe(12); expect(horaEn(80, 0)).toBe(18); expect(horaEn(0, 80)).toBe(0); expect(horaEn(-80, 0)).toBe(6) })
  it('a los lados, subir o bajar es girar; arriba y abajo, bajar es de la página', () => {
    expect(rodea(80, 0, 0, 15)).toBe(true); expect(rodea(-80, 0, 2, -15)).toBe(true); expect(rodea(0, -80, 0, 15)).toBe(false); expect(rodea(0, 80, 1, -15)).toBe(false)
    expect(rodea(0, -80, 15, 3)).toBe(true); expect(rodea(60, -60, 0, 15)).toBe(true)
  })
  it('en la raya entre dos horas no baila, tampoco a medianoche', () => {
    expect(pega(15.05, 14)).toBe(14); expect(pega(15.2, 14)).toBe(15); expect(pega(13.95, 14)).toBe(14); expect(pega(0.05, 23)).toBe(23); expect(pega(0.3, 23)).toBe(0); expect(pega(23.95, 0)).toBe(0); expect(pega(7.4, null)).toBe(7)
  })
})
