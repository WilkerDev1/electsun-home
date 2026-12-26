import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Banco, montar } from './banco.ts'

let b: Banco
beforeAll(async () => { b = await montar() })
afterAll(() => b.desmontar())

describe('cortar a mitad', () => {
  it('Ctrl-C a mitad del volcado conserva lo leído', async () => {
    let cortado = false
    const p = b.lab(['--segundos', '60', '--preguntar'], (h, t) => { if (!cortado && /Grabando todos los registros/.test(t)) { cortado = true; setTimeout(() => h.kill('SIGINT'), 700) } })
    const g = await p
    expect(g.codigo).toBe(130)
    expect(g.out).toMatch(/Lo grabado hasta aquí está guardado/)
    const ultima = readdirSync(b.carpeta).filter((d) => /-deye$/.test(d)).sort().at(-1)!
    const v = JSON.parse(readFileSync(join(b.carpeta, ultima, 'volcado.json'), 'utf8'))
    expect(v.completo).toBe(false)
    expect(Object.keys(v.registros[3]).length).toBeGreaterThan(20)
  }, 120_000)

  it('al inversor nunca le llegó nada que no fuera una lectura', async () => {
    const r = await b.recuento()
    expect(r.malas).toBe(0)
    expect(r.preguntas).toBeGreaterThan(20)
  })
})
