/** Lo guardado del inicio con una función apagada: mover otra tarjeta no le quita el sitio a la que no se ve. */
import { describe, expect, it } from 'vitest'
import { conserva } from '../src/panel/rejilla.ts'

const id = (x: string) => x, sale = (...no: string[]) => (x: string) => !no.includes(x)
describe('conserva', () => {
  it('sin nada escondido guarda lo que se ve', () => expect(conserva(['b', 'a'], ['a', 'b'], id, sale())).toEqual(['b', 'a']))
  it('la escondida sigue detrás de su vecina, esté donde esté ahora', () => {
    expect(conserva(['a', 'b', 'c'], ['a', 'X', 'b', 'c'], id, sale('X'))).toEqual(['a', 'X', 'b', 'c'])
    expect(conserva(['b', 'c', 'a'], ['a', 'X', 'b', 'c'], id, sale('X'))).toEqual(['b', 'c', 'a', 'X'])
  })
  it('si su vecina se quitó, detrás de la anterior; si era la primera, la primera', () => {
    expect(conserva(['a', 'c'], ['a', 'b', 'X', 'c'], id, sale('X'))).toEqual(['a', 'X', 'c'])
    expect(conserva(['b', 'a'], ['X', 'a', 'b'], id, sale('X'))).toEqual(['X', 'b', 'a'])
    expect(conserva([], ['a', 'X'], id, sale('X'))).toEqual(['X'])
  })
  it('varias seguidas conservan su orden, y la quitada a mano no vuelve', () => {
    expect(conserva(['b', 'a'], ['a', 'X', 'Y', 'b', 'q'], id, sale('X', 'Y'))).toEqual(['b', 'a', 'X', 'Y'])
  })
  it('guarda la talla que tenía', () => expect(conserva([{ id: 'a', t: 1 }], [{ id: 'a', t: 0 }, { id: 'X', t: 2 }], (q) => q.id, sale('X'))).toEqual([{ id: 'a', t: 1 }, { id: 'X', t: 2 }]))
})
