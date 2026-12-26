import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AJUSTES, construirPeticion, construirRespuesta, Grabador, leerGrabacion } from '@electsun/modbus'
import { cargarPerfiles } from '@electsun/perfiles'
import { SerialPort } from 'serialport'
import { expect, it } from 'vitest'
import { parPty } from '../../../packages/modbus/test/esclavo.ts'
import { imitar } from '../../../packages/modbus/test/imitadores.ts'
import { Consola } from '../src/consola.ts'
import { escuchar } from '../src/escuchar.ts'

it('oye a un dongle y a su inversor sin transmitir ni un byte', async () => {
  const par = await parPty(), carpeta = mkdtempSync(join(tmpdir(), 'electsun-oir-'))
  const bus = await new Promise<SerialPort>((ok, no) => { const p = new SerialPort({ path: par.esclavo, baudRate: 9600 }, (e) => (e ? no(e) : ok(p))) })
  let transmitido = 0
  bus.on('data', (d: Buffer) => { transmitido += d.length })
  const mapa = imitar(cargarPerfiles().find((p) => p.id === 'deye')!)[3]!
  const preguntas = [[0, 1], [3, 5], [18, 1], [79, 1], [183, 2]].map(([direccion, cantidad]) => ({ id: 1, funcion: 3 as const, direccion: direccion!, cantidad: cantidad! }))
  let i = 0
  const habla = setInterval(() => {
    const p = preguntas[i++ % preguntas.length]!
    bus.write(construirPeticion(p))
    setTimeout(() => bus.write(construirRespuesta(p, { palabras: Array.from({ length: p.cantidad }, (_, k) => mapa[p.direccion + k]!) })), 20)
  }, 120)
  const g = new Grabador(join(carpeta, 'oido.jsonl'))
  try {
    const r = await escuchar(par.maestro, { ajustes: AJUSTES, segundos: 3, grabador: g, senal: new AbortController().signal, c: new Consola(true) })
    expect(r.tramas).toBeGreaterThan(20)
    expect(r.perfil?.id).toBe('deye')
    expect(r.volcado?.registros[3]).toMatchObject({ 183: 5321, 184: 78 })
    expect(transmitido).toBe(0)
    expect(leerGrabacion(g.archivo).filter((l) => l.s === 'tx')).toEqual([])
  } finally {
    clearInterval(habla); g.cerrar(); await new Promise<void>((ok) => bus.close(() => ok())); par.cerrar(); rmSync(carpeta, { recursive: true, force: true })
  }
}, 20_000)
