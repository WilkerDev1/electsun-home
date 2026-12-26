import { type ChildProcess, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type ParPty, parPty } from '../../../packages/modbus/test/esclavo.ts'

const NODE = fileURLToPath(new URL('../node_modules/.bin/node', import.meta.url))
const LAB = fileURLToPath(new URL('../src/index.ts', import.meta.url))
const INVERSOR = fileURLToPath(new URL('./inversor.ts', import.meta.url))
const SERIE = '2600000008'

let par: ParPty, inversor: ChildProcess, carpeta: string
beforeAll(async () => {
  par = await parPty()
  carpeta = mkdtempSync(join(tmpdir(), 'electsun-lab-'))
  inversor = spawn(NODE, [INVERSOR, par.esclavo, 'deye', 'cero'], { stdio: ['ignore', 'pipe', 'inherit'] })
  await once(inversor.stdout!, 'data')
})
afterAll(() => { inversor.kill('SIGKILL'); par.cerrar(); rmSync(carpeta, { recursive: true, force: true }) })

async function lab(args: string[], alSalir?: (p: ChildProcess, texto: string) => void) {
  const p = spawn(NODE, [LAB, ...args, '--carpeta', carpeta, ...(args[0] === 'reproducir' || args[0] === 'comparar' ? [] : ['--puerto', par.maestro])], { stdio: ['ignore', 'pipe', 'pipe'] })
  let out = '', err = ''
  p.stdout.on('data', (d) => { out += d; alSalir?.(p, out) })
  p.stderr.on('data', (d) => { err += d })
  const [codigo] = await once(p, 'exit') as [number]
  return { codigo, out, err, json: () => JSON.parse(out) }
}
const sesion = () => join(carpeta, readdirSync(carpeta).find((d) => /-deye$/.test(d))!)

describe('laboratorio de punta a punta por un puerto serie virtual', () => {
  it('modo guiado: encuentra, reconoce, lee, vuelca, vigila y guarda', async () => {
    const r = await lab(['--segundos', '3'])
    expect(r.err).toBe('')
    expect(r.codigo).toBe(0)
    expect(r.out).toMatch(/Bus en silencio/)
    expect(r.out).toMatch(/Contesta a 9600 8N1, ID 1/)
    expect(r.out).toMatch(/Deye SG03LP1.*puntos/)
    expect(r.out).toMatch(/Carga de la batería\s+78 %/)
    expect(readdirSync(sesion()).sort()).toEqual(['bus.jsonl', 'cambios.jsonl', 'identificacion.json', 'lectura.json', 'resumen.txt', 'vigilancia.json', 'volcado.json'])
    expect(JSON.parse(readFileSync(join(sesion(), 'volcado.json'), 'utf8'))).toMatchObject({ completo: true, perfil: 'deye', registros: { 3: { 184: 78 } } })
    expect(readFileSync(join(sesion(), 'cambios.jsonl'), 'utf8')).toContain('"direccion":186')
  }, 120_000)

  it('leer y crudo aprovechan lo ya reconocido', async () => {
    const r = (await lab(['leer', '--json'])).json()
    expect(r).toMatchObject({ perfil: 'deye', valores: { 'bateria.soc': 78, 'bateria.tension': 53.21, 'red.potencia': -200, 'inversor.estado': 'en_red' }, fallidas: [] })
    expect((await lab(['crudo', '3', '183', '2', '--json'])).json()).toEqual({ funcion: 3, direccion: 183, valores: [5321, 78] })
  }, 60_000)

  it('crudo no admite funciones de escritura', async () => {
    const r = await lab(['crudo', '6', '1', '1'])
    expect(r.codigo).toBe(1)
    expect(r.out).toMatch(/entre 3 y 4/)
  })

  it('adivinar señala el registro que toca', async () => {
    const r = (await lab(['adivinar', '53.2 V', '--json'])).json() as { funcion: number; direccion: number; clave: string; documentado: boolean }[]
    expect(r[0]).toMatchObject({ funcion: 3, direccion: 183, clave: 'bateria.tension', documentado: true })
  })

  it('anonimizar borra la serie y la copia se sigue reconociendo', async () => {
    const r = (await lab(['anonimizar', sesion(), '--json'])).json() as { salida: string; archivos: string[] }
    expect(r.archivos.sort()).toEqual(['bus.jsonl', 'volcado.json'])
    for (const f of r.archivos) {
      const t = readFileSync(join(r.salida, f), 'utf8')
      expect(t).not.toContain(SERIE)
      expect(t).not.toContain(Buffer.from(SERIE).toString('hex'))
      expect((await lab(['reproducir', join(r.salida, f), '--json'])).json()).toMatchObject({ perfil: 'deye', valores: { 'bateria.soc': 78 } })
    }
    const v = JSON.parse(readFileSync(join(r.salida, 'volcado.json'), 'utf8'))
    expect([3, 4, 5, 6, 7].map((d) => v.registros[3][d])).toEqual(Array(5).fill(0x3030))
    const d = (await lab(['comparar', join(sesion(), 'volcado.json'), join(r.salida, 'volcado.json'), '--json'])).json() as { direccion: number }[]
    expect(d.map((x) => x.direccion)).toEqual([3, 4, 7].filter((x) => d.some((y) => y.direccion === x)))
  }, 90_000)

  it('Ctrl-C a mitad del volcado conserva lo leído', async () => {
    let cortado = false
    const p = lab(['--segundos', '60'], (h, t) => { if (!cortado && /Volcado completo/.test(t)) { cortado = true; setTimeout(() => h.kill('SIGINT'), 700) } })
    const g = await p
    expect(g.codigo).toBe(130)
    expect(g.out).toMatch(/Lo grabado hasta aquí está guardado/)
    const ultima = readdirSync(carpeta).filter((d) => /-deye$/.test(d)).sort().at(-1)!
    const v = JSON.parse(readFileSync(join(carpeta, ultima, 'volcado.json'), 'utf8'))
    expect(v.completo).toBe(false)
    expect(Object.keys(v.registros[3]).length).toBeGreaterThan(20)
  }, 120_000)

  it('al inversor nunca le llegó nada que no fuera una lectura', async () => {
    let t = ''
    inversor.stdout!.on('data', (d) => { t += d })
    inversor.kill('SIGTERM')
    await once(inversor, 'exit')
    const r = JSON.parse(t.trim()) as { malas: number; preguntas: number }
    expect(r.malas).toBe(0)
    expect(r.preguntas).toBeGreaterThan(50)
  })

  it('si no contesta nadie, lo dice y ordena las causas', async () => {
    const r = await lab(['buscar', '--baudios', '9600', '--id', '1'])
    expect(r.codigo).toBe(2)
    expect(r.out).toMatch(/1\. A y B al revés/)
  }, 60_000)
})
