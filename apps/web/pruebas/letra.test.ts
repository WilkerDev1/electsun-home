import { expect, test } from 'vitest'
import { crece, reparteFormula } from '../src/nativo/letra.ts'

test('con la letra normal nada cambia', () => { for (const s of [11, 14, 24, 56]) expect(crece(s, 1)).toBe(1) })
test('al 130 % la letra de leer crece lo pedido y el titular se queda', () => { expect(crece(14, 1.3)).toBeCloseTo(1.3); expect(crece(60, 1.3)).toBe(1) })
test('al 200 % lo menudo sube a cerca del 170 % y nunca adelanta a lo grande', () => { expect(crece(14, 2)).toBeCloseTo(1.7, 1); for (let s = 11; s < 90; s++) expect((s + 1) * crece(s + 1, 2)).toBeGreaterThan(s * crece(s, 2) * 0.999) })
test('más pequeña también se respeta', () => expect(crece(14, 0.85)).toBe(0.85))
test('lo atado al ancho no crece, los em siguen a su padre', () => { expect(reparteFormula('min(60px, 23cqi)', 2)).toBe('min(30px, 11.5cqi)'); expect(reparteFormula('max(.5em, 60px)', 2)).toBe('max(.5em, 30px)') })
