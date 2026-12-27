import { describe, expect, it } from 'vitest'
import { rotulosDebajo } from '../src/ui/rotulos.ts'
import { tantosPaneles } from '../src/ui/van.ts'

describe('los rótulos de las paradas', () => {
  it('con sitio, todos encima', () => expect(rotulosDebajo([30, 110, 200])).toEqual([false, false, false]))
  it('juntos, se turnan', () => expect(rotulosDebajo([30, 70, 110, 150])).toEqual([false, true, false, true]))
  it('después de un hueco vuelve a ir encima', () => expect(rotulosDebajo([30, 60, 180])).toEqual([false, true, false]))
  it('nadie hay a la izquierda del primero', () => expect(rotulosDebajo([0])).toEqual([false]))
})
it('un panel es uno', () => expect([1, 2, 1240].map(tantosPaneles)).toEqual(['1\u00a0panel', '2\u00a0paneles', '1,240\u00a0paneles']))
