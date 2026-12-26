import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { expect, it, vi } from 'vitest'
import { abrirSerie, despertarAlLeer } from '../src/index.ts'
import { parPty } from './esclavo.ts'

const ruta = (f: string) => fileURLToPath(new URL(f, import.meta.url))

it('100 idas y vueltas por debajo de 50 ms, con el esclavo en otro proceso', async () => {
  const par = await parPty()
  const esclavo = spawn(process.execPath, [ruta('proceso-esclavo.ts'), par.esclavo], { stdio: ['ignore', 'pipe', 'inherit'] })
  try {
    await once(esclavo.stdout, 'data')
    const { stdout } = await promisify(execFile)(process.execPath, [ruta('proceso-maestro.ts'), par.maestro])
    expect(JSON.parse(stdout)).toMatchObject({ malas: 0, lentas: 0 })
  } finally { esclavo.kill(); par.cerrar() }
}, 60_000)

it('la versión de serialport está fijada', () => {
  const { dependencies } = JSON.parse(readFileSync(ruta('../package.json'), 'utf8')) as { dependencies: Record<string, string> }
  expect(dependencies.serialport).toMatch(/^\d+\.\d+\.\d+$/)
})

it('engancha con el serialport instalado y avisa si cambia por dentro', async () => {
  const aviso = vi.spyOn(process, 'emitWarning').mockImplementation(() => {})
  const par = await parPty()
  try {
    await (await abrirSerie(par.maestro)).cerrar()
    expect(aviso).not.toHaveBeenCalled()
    despertarAlLeer({ port: {} })
    expect(aviso.mock.calls[0]?.[0]).toMatch(/serialport ha cambiado/)
  } finally { aviso.mockRestore(); par.cerrar() }
})
