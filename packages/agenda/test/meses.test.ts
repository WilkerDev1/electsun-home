import { expect, it } from 'vitest'
import { probar, veces } from './simulador.ts'

/** Con `pnpm meses`, muchos equipos más. */
const [vidas, meses] = [Number(process.env['VIDAS'] ?? 8), 2]

it(`${vidas} equipos viven ${meses} meses con imprevistos y se cumplen las seis condiciones`, () => {
  expect(probar(Number(process.env['SEMILLA'] ?? 1), vidas, meses * 26 * 30)).toBeNull()
  expect([...veces].filter(([, n]) => !n), 'Esto no ha ocurrido nunca').toEqual([])
}, 30 * 60_000)
