import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Banco, montar } from './banco.ts'

let b: Banco
beforeAll(async () => { b = await montar(false) })
afterAll(() => b.desmontar())

describe('sin inversor', () => {
  it('si no contesta nadie, lo dice y ordena las causas', async () => {
    const r = await b.lab(['buscar', '--baudios', '9600', '--id', '1'])
    expect(r.codigo).toBe(2)
    expect(r.out).toMatch(/1\. A y B al revés/)
  }, 60_000)
})
