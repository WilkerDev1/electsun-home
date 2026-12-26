import { describe, expect, it } from 'vitest'
import type { Rato } from '../src/real/leido'
import { acerca, cadaHora, corre, DIA, esDia, inicial, MINIMO, pellizca, sujeta } from '../src/real/ventana'

const INICIO = Date.parse('2026-03-15T04:00:00Z')
/** Medias de cinco minutos entre dos horas. */
const entre = (a: number, b: number, w: number | null = 300): Rato[] => Array.from({ length: Math.round((b - a) * 12) }, (_, i) => ({ t: INICIO / 1000 + a * 3600 + (i + 0.5) * 300, pv: w, carga: w, red: w, soc: 50 }))

describe('con qué se abre el día', () => {
  it('un sistema puesto hoy abre en lo leído, y crece con ello', () => {
    expect(inicial(entre(15, 17), INICIO)).toEqual([14.75, 17.25])
    expect(inicial(entre(15, 15.2), INICIO)).toEqual([14.5, 15.5])
    expect(inicial(entre(15, 20.5), INICIO)).toEqual([14.5, 21])
  })
  it('con más de seis horas, o leyendo desde la medianoche, el día entero', () => {
    for (const p of [entre(9, 17), entre(0, 3), []]) expect(inicial(p, INICIO)).toEqual(DIA)
  })
  it('un tramo sin una sola lectura no cuenta', () => expect(inicial([...entre(8, 15, null), ...entre(15, 17)], INICIO)).toEqual([14.75, 17.25]))
})

describe('acercar', () => {
  it('cada hora se queda debajo de su dedo', () => {
    const [a, b] = pellizca([10, 12], [0.25, 0.75])
    expect([a + 0.25 * (b - a), a + 0.75 * (b - a)]).toEqual([10, 12])
    const z = acerca(DIA, 4, 15)
    expect((15 - z[0]) / (z[1] - z[0])).toBeCloseTo(15 / 24, 9)
  })
  it('ni se sale del día ni baja de una hora', () => {
    expect(corre([2, 5], -9)).toEqual([0, 3]); expect(corre([2, 5], 40)).toEqual([21, 24])
    expect(sujeta([23.9, 24])).toEqual([23, 24]); expect(acerca([10, 12], 50, 11)).toEqual([10.5, 11.5]); expect(MINIMO).toBe(1)
    expect(esDia(acerca([6, 18], 0.1, 12))).toBe(true)
  })
  it('las horas no se tocan', () => expect([cadaHora(DIA, 330), cadaHora(DIA, 700), cadaHora([12, 17], 330), cadaHora([15, 16], 330)]).toEqual([6, 2, 1, 0.25]))
})
