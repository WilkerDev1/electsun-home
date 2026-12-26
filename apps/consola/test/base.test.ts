import { Api as Completo } from '@electsun/contratos'
import { describe, expect, it } from 'vitest'
import { bezier } from '../src/base/animado'
import { Api } from '../src/base/contratos'

describe('lo que sustituye a las bibliotecas de la app', () => {
  it('los nombres de cada lugar son los de los contratos', () => expect(Api.LUGAR).toEqual(Completo.LUGAR))
  it('la curva es la de CSS: empieza en 0, acaba en 1 y pasa por donde toca', () => {
    const recta = bezier(0, 0, 1, 1), suave = bezier(0.42, 0, 0.58, 1)
    for (const x of [0, 0.25, 0.5, 0.9, 1]) expect(recta(x)).toBeCloseTo(x, 4)
    expect(suave(0)).toBeCloseTo(0, 4); expect(suave(1)).toBeCloseTo(1, 4); expect(suave(0.5)).toBeCloseTo(0.5, 4)
    expect(suave(0.25)).toBeCloseTo(0.129, 2)
  })
})
