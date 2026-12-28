import { expect, it } from 'vitest'
import { PROTOCOLO_LINK, SABE_MIRAR, TramaLink, VistaLink } from '../src/index.ts'

it('todo lo que se le puede pedir a un Link es mirar, y la ficha del protocolo lo dice entero', () => {
  expect(PROTOCOLO_LINK.servicio.map((x) => x.que)).toEqual([...SABE_MIRAR])
})
it('no hay sitio para una clave ni un código en lo que cuenta un Link', () => {
  const campos = Object.keys(VistaLink.shape)
  expect(campos.filter((k) => /clave|codigo|secret|token/i.test(k))).toEqual([])
  expect(TramaLink.safeParse({ ts: 'x' }).success).toBe(false)
})
