/** Una planta de varios inversores: de quién es cada string, cuál va flojo y cómo se entra en uno. */
import { describe, expect, it } from 'vitest'
import { plantaDe } from '../src/datos/plantas.ts'
import { esquema } from '../src/instalacion/grupos.ts'
import { ahora, plantilla, type Equipo } from '../src/instalacion/motor.ts'
import { escalonDe, inversoresDe, soloInversor, suyosDe } from '../src/instalacion/planta.ts'
import { pinta, type Aparte } from '../src/instalacion/pintura.ts'
import { enDibujo, enFicha } from '../src/instalacion/useInstalacion.tsx'

// Los nombres de verdad son identificadores: ninguno dice su puesto, y alguno acaba en cifra.
const INV = ['a7f0c2d9', 'b1e4', 'c0de', 'd9aa7', 'e55f'], inv = (id: string): Equipo => ({ id, catalogoId: null, tipo: 'inversor', modelo: 'Inversor', cantidad: 1, tecnica: {} }) as unknown as Equipo
const inst = plantilla({ tipo: 'inyeccion', equipos: INV.map(inv), strings: Array.from({ length: 35 }, (_, i) => ({ id: `t${i}`, nombre: `${i + 1}`, paneles: 18, mppt: (i % 7) + 1, inversorId: INV[Math.floor(i / 7)]! })) } as unknown as Parameters<typeof plantilla>[0])
describe('entrar en un inversor', () => {
  it('se encuentra por su puesto en la ficha, no por su nombre, y vuelve', () => {
    const e = esquema(inst); expect(inversoresDe(inst)).toEqual(INV.map((x) => `inversor:${x}`))
    for (const [k, x] of INV.entries()) { expect(enDibujo(inst, e, `i${k}`)).toBe(`inversor:${x}`); expect(enFicha(`inversor:${x}`, inst)).toBe(`i${k}`) }
    expect(enDibujo(inst, e, 'i9')).toBeNull()
  })
  it('dentro quedan él, sus siete strings y el tablero; de los otros no se señala ninguno', () => {
    expect(suyosDe(inst)!.map((q) => q.strings.length)).toEqual([7, 7, 7, 7, 7])
    const uno = soloInversor(inst, inversoresDe(inst)[2]!), e = esquema(uno)
    expect(uno.piezas.filter((p) => p.clase === 'inversor').map((p) => p.id)).toEqual(['inversor:c0de']); expect(uno.piezas.filter((p) => p.clase === 'panel').map((p) => p.id)).toEqual(Array.from({ length: 7 }, (_, i) => `string:t${14 + i}`))
    expect(uno.piezas.some((p) => p.id === 'tablero')).toBe(true); expect(enDibujo(uno, e, 'i2')).not.toBeNull(); expect(enDibujo(uno, e, 'i1')).toBeNull()
  })
  it('cinco inversores van en bloques; sin saber de quién es cada string no se reparten', () => { expect(escalonDe(35, 5, true)).toBe('columnas'); expect(escalonDe(35, 5, false)).toBe('bloque'); expect(escalonDe(60, 12, true)).toBe('cuadricula'); expect(escalonDe(3, 1, true)).toBe('paneles') })
})
describe('cómo va cada string', () => {
  const S = (mudo = -1, flojo = -1) => Array.from({ length: 35 }, (_, i) => { const m = Math.floor(i / 7) === mudo; return { id: `s${i}`, nombre: `String ${i + 1}`, paneles: 18, kw: m ? null : i === flojo ? 3.4 : 5.6, v: m ? null : 720, a: m ? null : 8 } }), de = Array.from({ length: 35 }, (_, i) => Math.floor(i / 7))
  it('el que da bastante menos que los demás sale, con el nombre que le puso la oficina', () => { const P = plantaDe(S(-1, 16), de, 5); expect(P.mal.map((q) => q.nombre)).toEqual([expect.stringContaining('17')]); expect(P.inversores[2]!.mal).toBe(1); expect(P.leidos).toBe(5) })
  it('el inversor que calla no suma cero ni pone en falta a sus strings', () => { const P = plantaDe(S(3), de, 5, new Set([3])); expect(P.leidos).toBe(4); expect(P.kw).toBeCloseTo(28 * 5.6); expect(P.inversores[3]).toMatchObject({ leido: false, kw: null, mal: 0 }); expect(P.mal).toEqual([]) })
})
describe('dentro de un inversor que calla', () => {
  it('no sale lo que suma la planta: sus paneles y él quedan sin dato', () => {
    const uno = soloInversor(inst, inversoresDe(inst)[3]!), x: Aparte = { soc: null, tempInversor: null, tempBateria: null, sinLuz: false, parado: false, caidos: [], link: { enLinea: true, hace: '' }, marca: null, dan: null, planta: null }
    const T = pinta(uno, esquema(uno), ahora(uno, {}), x, 'kw').t; for (const k of ['panel', 'inversor']) expect(T[k]?.cifra?.v ?? null, k).toBeNull(); expect(JSON.stringify(T)).not.toContain(' de 5')
  })
})
