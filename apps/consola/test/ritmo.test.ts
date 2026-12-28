import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import { expect, it } from 'vitest'
import type { Enlace } from '../src/datos'
import { DatoRitmo, ritmoLogrado } from '../src/equipos/LinkPorDentro'

const con = (segundos: number[]) => ({ reciente: segundos.map((s) => ({ ts: new Date(1_800_000_000_000 + s * 1000).toISOString(), ms: 900, hechas: 5, contestadas: 5 })) }) as unknown as Enlace
const dice = (pedido: number, e?: Enlace) => renderToStaticMarkup(createElement(DatoRitmo, { pedido, enlace: e }))

it('el ritmo que se consigue sale de lo que separa las lecturas, sin que un corte lo mueva', () => {
  expect(ritmoLogrado(con([0, 5.3, 10.6, 15.9]))).toBeCloseTo(5.3)
  expect(ritmoLogrado(con([0, 5, 65, 70, 75, 80]))).toBeCloseTo(5)
  expect(ritmoLogrado(con([0, 5]))).toBeNull(); expect(ritmoLogrado(undefined)).toBeNull()
})
it('solo se enseña junto al pedido cuando no cabe', () => {
  expect(dice(5, con([0, 5.1, 10.2, 15.2]))).toContain('<dd>5 s</dd>')
  expect(dice(3)).toContain('<dd>3 s</dd>')
  const x = dice(3, con([0, 5.3, 10.6, 15.9]))
  expect(x).toContain('5.3 s'); expect(x).toContain('pedido, 3 s')
})
