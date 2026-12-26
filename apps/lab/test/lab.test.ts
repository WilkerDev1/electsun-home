import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Banco, montar } from './banco.ts'

const SERIE = '2600000008'

let b: Banco
beforeAll(async () => { b = await montar() })
afterAll(() => b.desmontar())

describe('laboratorio de punta a punta por un puerto serie virtual', () => {
  it('modo guiado: escucha, y sin permiso no pregunta', async () => {
    const r = await b.lab([])
    expect(r.codigo).toBe(2)
    expect(r.out).toMatch(/Bus en silencio/)
    expect(r.out).toMatch(/--preguntar/)
    expect(readdirSync(b.carpeta).filter((x) => /-deye$/.test(x))).toEqual([])
  }, 30_000)

  it('modo guiado: encuentra, reconoce, lee, vuelca, vigila y guarda', async () => {
    const r = await b.lab(['--segundos', '3', '--preguntar'])
    expect(r.err).toBe('')
    expect(r.codigo).toBe(0)
    expect(r.out).toMatch(/Bus en silencio/)
    expect(r.out).toMatch(/Contesta a 9600 8N1, ID 1/)
    expect(r.out).toMatch(/Es un Deye SG03LP1/)
    expect(r.out).toMatch(/Carga de la batería\s+78 %/)
    expect(readdirSync(b.sesion()).sort()).toEqual(['bus.jsonl', 'cambios.jsonl', 'identificacion.json', 'lectura.json', 'resumen.txt', 'vigilancia.json', 'volcado.json'])
    expect(JSON.parse(readFileSync(join(b.sesion(), 'volcado.json'), 'utf8'))).toMatchObject({ completo: true, perfil: 'deye', registros: { 3: { 184: 78 } } })
    expect(readFileSync(join(b.sesion(), 'cambios.jsonl'), 'utf8')).toContain('"direccion":186')
  }, 120_000)

  it('leer y crudo aprovechan lo ya reconocido', async () => {
    const r = (await b.lab(['leer', '--json'])).json()
    expect(r).toMatchObject({ perfil: 'deye', valores: { 'bateria.soc': 78, 'bateria.tension': 53.21, 'red.potencia': -200, 'inversor.estado': 'en_red' }, fallidas: [] })
    expect((await b.lab(['crudo', '3', '183', '2', '--json'])).json()).toEqual({ funcion: 3, direccion: 183, valores: [5321, 78] })
  }, 60_000)

  it('crudo no admite funciones de escritura', async () => {
    const r = await b.lab(['crudo', '6', '1', '1'])
    expect(r.codigo).toBe(1)
    expect(r.out).toMatch(/entre 3 y 4/)
  })

  it('adivinar señala el registro que toca', async () => {
    const r = (await b.lab(['adivinar', '53.2 V', '--json'])).json() as { funcion: number; direccion: number; clave: string; documentado: boolean }[]
    expect(r[0]).toMatchObject({ funcion: 3, direccion: 183, clave: 'bateria.tension', documentado: true })
  })

  it('anonimizar borra la serie y la copia se sigue reconociendo', async () => {
    const r = (await b.lab(['anonimizar', b.sesion(), '--json'])).json() as { salida: string; archivos: string[] }
    expect(r.archivos.sort()).toEqual(['bus.jsonl', 'volcado.json'])
    for (const f of r.archivos) {
      const t = readFileSync(join(r.salida, f), 'utf8')
      expect(t).not.toContain(SERIE)
      expect(t).not.toContain(Buffer.from(SERIE).toString('hex'))
      expect((await b.lab(['reproducir', join(r.salida, f), '--json'])).json()).toMatchObject({ perfil: 'deye', valores: { 'bateria.soc': 78 } })
    }
    const v = JSON.parse(readFileSync(join(r.salida, 'volcado.json'), 'utf8'))
    expect([3, 4, 5, 6, 7].map((d) => v.registros[3][d])).toEqual(Array(5).fill(0x3030))
    const d = (await b.lab(['comparar', join(b.sesion(), 'volcado.json'), join(r.salida, 'volcado.json'), '--json'])).json() as { direccion: number }[]
    expect(d.map((x) => x.direccion)).toEqual([3, 4, 7].filter((x) => d.some((y) => y.direccion === x)))
  }, 90_000)

  it('al inversor nunca le llegó nada que no fuera una lectura', async () => {
    const r = await b.recuento()
    expect(r.malas).toBe(0)
    expect(r.preguntas).toBeGreaterThan(50)
  })
})
