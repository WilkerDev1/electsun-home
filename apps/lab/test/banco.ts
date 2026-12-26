import { type ChildProcess, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parPty } from '../../../packages/modbus/test/esclavo.ts'

const NODE = fileURLToPath(new URL('../node_modules/.bin/node', import.meta.url))
const LAB = fileURLToPath(new URL('../src/index.ts', import.meta.url))
const INVERSOR = fileURLToPath(new URL('./inversor.ts', import.meta.url))

/** Un puerto serie virtual y una carpeta propios, con un inversor de mentira al otro lado si se pide. */
export async function montar(conInversor: boolean | string = true) {
  const par = await parPty()
  const carpeta = mkdtempSync(join(tmpdir(), 'electsun-lab-'))
  const inversor = conInversor ? spawn(NODE, [INVERSOR, par.esclavo, ...(conInversor === true ? ['deye', 'cero'] : [conInversor, 'excepcion'])], { stdio: ['ignore', 'pipe', 'inherit'] }) : null
  if (inversor) await once(inversor.stdout!, 'data')
  return {
    carpeta, puerto: par.maestro, otroLado: par.esclavo,
    sesion: () => join(carpeta, readdirSync(carpeta).find((d) => /-deye$/.test(d))!),
    async lab(args: string[], alSalir?: (p: ChildProcess, texto: string) => void) {
      const p = spawn(NODE, [LAB, ...args, '--carpeta', carpeta, ...(args[0] === 'reproducir' || args[0] === 'comparar' ? [] : ['--puerto', par.maestro])], { stdio: ['ignore', 'pipe', 'pipe'] })
      let out = '', err = ''
      p.stdout.on('data', (d) => { out += d; alSalir?.(p, out) })
      p.stderr.on('data', (d) => { err += d })
      const [codigo] = await once(p, 'exit') as [number]
      return { codigo, out, err, json: () => JSON.parse(out) }
    },
    /** Apaga el inversor y cuenta lo que le llegó: `malas` son las que no eran lecturas. */
    async recuento() {
      let t = ''
      inversor!.stdout!.on('data', (d) => { t += d })
      inversor!.kill('SIGTERM')
      await once(inversor!, 'exit')
      return JSON.parse(t.trim()) as { malas: number; preguntas: number; lista: string[] }
    },
    desmontar() { inversor?.kill('SIGKILL'); par.cerrar(); rmSync(carpeta, { recursive: true, force: true }) },
  }
}
export type Banco = Awaited<ReturnType<typeof montar>>
