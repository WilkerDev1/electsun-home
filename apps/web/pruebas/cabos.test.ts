import { describe, expect, it } from 'vitest'
import { edadDe } from '../src/edad.ts'

describe('cuánto lleva un cobro', () => {
  it('el del plan dice cuándo se apuntó, no desde cuándo corre su período', () => {
    expect(edadDe({ emitida: -26, periodo: 'diciembre 2026', apuntada: 0 })).toBe('apuntado hoy')
    expect(edadDe({ emitida: -26, periodo: 'diciembre 2026', apuntada: -3 })).toBe('apuntado hace 3 días')
  })
  it('sin ese apunte dice su período, y los demás, sus días', () => {
    expect(edadDe({ emitida: -26, periodo: 'diciembre 2026' })).toBe('dic 2026')
    expect(edadDe({ emitida: -26, periodo: 'diciembre 2026–febrero 2027' })).toBe('dic 2026–feb 2027')
    expect([edadDe({ emitida: 0 }), edadDe({ emitida: -1 }), edadDe({ emitida: -40 })]).toEqual(['hoy', 'ayer', 'hace 40 días'])
  })
})
