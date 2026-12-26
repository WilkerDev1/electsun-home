import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ConfigPlanta } from '../src/config.ts'
import type { Detalle } from '../src/detalle.ts'
import { arrancar, type Emulador } from '../src/emulador.ts'
import { config, XTS } from './util.ts'

const datos = mkdtempSync(join(tmpdir(), 'emulador-')), instalada = new Date(Date.now() - 100 * 3_600_000).toISOString().slice(0, 10)
const xts: ConfigPlanta = { ...XTS, instalada, apagonesPorDia: 0 }, otra = config('casa-deye', { instalada, apagonesPorDia: 0 })
let e: Emulador
beforeAll(async () => { e = await arrancar({ plantas: [xts, otra], datos, puerto: 0 }) }, 20_000)
afterAll(async () => { await e.parar(); rmSync(datos, { recursive: true }) })
const ver = async (n = xts.nombre): Promise<Detalle> => (await fetch(`http://127.0.0.1:${e.puerto}/plantas/${n}/detalle`)).json() as Promise<Detalle>
const manda = async (x: unknown, n = xts.nombre) => (await fetch(`http://127.0.0.1:${e.puerto}/plantas/${n}`, { method: 'POST', body: JSON.stringify(x) })).status

describe('los mandos del XTS', () => {
  it('avisos por código: los suyos se encienden, el apagón corta la luz de verdad y todo vuelve', async () => {
    expect(await ver()).toMatchObject({ codigos: [], provocados: [], inversor: { estado: 'en_red' } })
    expect(await manda({ codigos: { C8: true, A2: true } })).toBe(200)
    expect(await ver()).toMatchObject({ provocados: ['C8'], red: { presente: false }, inversor: { estado: 'respaldo' }, mandos: { redCortada: true } })
    expect((await ver()).codigos.map((x) => x.codigo).sort()).toEqual(['A2', 'C8'])
    expect(await manda({ codigos: { C8: false, A2: false } })).toBe(200)
    expect((await ver()).codigos).toEqual([])
    expect(await manda({ codigos: { NADA: true } })).toBe(400)
  })

  it('el modo se cambia y se devuelve al de fábrica; uno que el manual no trae, no', async () => {
    expect((await ver()).modo).toEqual({ puesto: 'bateria', deFabrica: 'bateria' })
    expect(await manda({ modo: 'auto' })).toBe(200)
    expect((await ver()).modo!.puesto).toBe('auto')
    expect(await manda({ modo: 'vender' })).toBe(400)
    expect(await manda({ modo: null })).toBe(200)
    expect((await ver()).modo!.puesto).toBe('bateria')
  })

  it('la batería: una celda floja, caliente o en el corte', async () => {
    expect((await ver()).bateria).toMatchObject({ achaques: [], tensionCorte: 47.5, tensionTope: 58.4 })
    expect(await manda({ bateria: ['celda_floja', 'corte'] })).toBe(200)
    const { bateria: b, codigos } = await ver()
    expect(b).toMatchObject({ achaques: ['celda_floja', 'corte'], soc: 1.7, tension: 47.52 })
    expect(b!.celdaMax - b!.celdaMin).toBeGreaterThan(0.05)
    expect(codigos.map((x) => x.codigo)).toEqual(['D3'])
    expect(await manda({ bateria: [] })).toBe(200)
  })

  it('el Bluetooth simulado sale como un Link más, y al cable no le estorba', async () => {
    expect(await ver()).toMatchObject({ link: null, radio: { activa: false, conectada: false, senal: -74 } })
    expect(await manda({ radio: { activa: true, senal: -90 } })).toBe(200)
    expect(await ver()).toMatchObject({ radio: { activa: true, senal: -90 }, link: { fase: 'buscando', origen: 'emulado', enlace: { via: 'bluetooth' } } })
    expect(await manda({ radio: { activa: false } })).toBe(200)
    expect(await ver()).toMatchObject({ link: null, radio: { activa: false } })
  })

  it('a los demás inversores no se les ofrece nada de esto', async () => {
    expect(await ver(otra.nombre)).toMatchObject({ provocados: null, modo: null, radio: null })
    for (const x of [{ codigos: { A2: true } }, { modo: 'auto' }, { radio: { activa: true } }]) expect(await manda(x, otra.nombre)).toBe(400)
    expect(await manda({ bateria: ['caliente'] }, otra.nombre)).toBe(200)
    expect((await ver(otra.nombre)).bateria!.achaques).toEqual(['caliente'])
  })
})
