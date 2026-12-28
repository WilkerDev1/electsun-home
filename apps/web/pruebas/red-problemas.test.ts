/** Lo de la red que no llega a la décima, y «Problemas» sin ninguno en el teléfono. */
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

let ancha = false, detalle: unknown, P: unknown = null, m = { sinLuz: false }
vi.mock('../src/contexto', () => ({ usar: () => ({ ir: () => {}, ancha, m, avisar: () => {}, verSistema: () => {} }), useRecuerdo: (_: string, v: unknown) => [v, () => {}] }))
vi.mock('../src/pantallas/admin/Pantallas', () => ({ Marco: (q: { detalle: unknown }) => { detalle = q.detalle; return null }, useSel: (p: string | null) => [ancha ? p : null, () => {}, () => {}] }))
vi.mock('../src/datos/problemas.ts', () => ({ contados: () => P, marcaArreglado: async () => null }))
const { Problemas } = await import('../src/pantallas/problemas/Problemas.tsx')
const { numDe, roza } = await import('../src/datos/modelo.ts')
const { Cifra } = await import('../src/ui/base.tsx')
const { Parametros } = await import('../src/pantallas/sistema/Analisis.tsx')
const { escrita } = await import('../src/instalacion/pintura.ts')

describe('«Problemas» sin ninguno', () => {
  beforeEach(() => { P = { L: [], total: 0, quedan: 0, mas: false }; detalle = undefined })
  it('en el teléfono no abre una hoja: no tendría con qué cerrarse', () => { ancha = false; renderToString(createElement(Problemas)); expect(detalle).toBeNull() })
  it('en escritorio lo dice al lado de la lista', () => { ancha = true; renderToString(createElement(Problemas)); expect(detalle).not.toBeNull() })
})

describe('la red que roza el cero', () => {
  it('no se escribe como cero, venga por donde venga', () => {
    for (const v of [0, -0, 0.04, -0.04]) { expect(roza(v)).toBe(true); expect(numDe('calle', v)).toBe('<0.1') }
    expect(numDe('calle', 0.06)).toBe('0.1'); expect(numDe('calle', -0.12)).toBe('−0.1')
  })
  it('sin leer sigue ausente, y sin luz es cero de verdad', () => { expect(numDe('calle', null)).toBe('—'); expect(roza(null)).toBe(false); expect(numDe('calle', 0, 1, true)).toBe('0.0') })
  it('solo la red: el sol de noche es cero', () => { expect(numDe('pv', 0)).toBe('0.0'); expect(numDe('bat', 0)).toBe('0.0') })
  it('la cifra grande lo dice también a quien la oye', () => {
    const t = (q: object) => renderToString(createElement(Cifra, { u: 'kW', ...q } as never))
    expect(t({ v: 0, roza: true })).toContain('Menos de 0.1 kW'); expect(t({ v: 0 })).toContain('>0.0 kW'); expect(t({ v: null, roza: true })).toContain('Sin lectura'); expect(t({ v: 1.2, roza: true })).toContain('>1.2 kW')
  })
  it('la lista de Análisis: sale «Consumo y red», y en un apagón su cero es cero', () => {
    const calle = { id: 'calle', nombre: 'Red', grupo: 'Consumo y red', pista: 'kW', u: 'kW', dec: 1, color: '', f: () => 0 }
    const t = () => renderToString(createElement(Parametros, { P: [calle], ve: [], alternar: () => {}, valores: new Map([['calle', 0]]), van: {} } as never))
    m = { sinLuz: false }; expect(t()).toContain('&lt;0.1'); m = { sinLuz: true }; expect(t()).toContain('0.0'); expect(t()).not.toContain('&lt;')
  })
  it('en el dibujo de la instalación', () => { expect(escrita({ v: 0, dec: 1, u: 'kW', roza: true })).toBe('<0.1'); expect(escrita({ v: 0, dec: 1, u: 'kW' })).toBe('0.0'); expect(escrita({ v: 2.5, dec: 1, u: 'kW', roza: true })).toBe('2.5') })
})
