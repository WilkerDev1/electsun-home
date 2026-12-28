import { duplexPair } from 'node:stream'
import { cargarPerfiles } from '@electsun/perfiles'
import { describe, expect, it } from 'vitest'
import { exigirLecturaBluetooth } from '../src/bluetooth.ts'
import { AJUSTES, cablear, construirPeticion, type Dialecto, LecturaVedada, LectorPerfil, Maestro, planificar, vedado, VEDADOS } from '../src/index.ts'
import { Esclavo } from './esclavo.ts'
import { imitar } from './imitadores.ts'

const perfiles = cargarPerfiles(), de = (id: string) => perfiles.find((p) => p.id === id)!
const DIALECTOS: Dialecto[] = ['rtu', 'lux', 'tcp']
function banco(dialecto: Dialecto) {
  const [a, b] = duplexPair(), salio: Buffer[] = []
  b.on('data', (t: Buffer) => salio.push(t))
  return { t: cablear('banco', a, AJUSTES, [dialecto]), salio: async () => { await new Promise((ok) => setTimeout(ok, 5)); return Buffer.concat(salio).length } }
}
/** Por dentro, por los dos bordes, empezando fuera y pasando por encima entera. */
const roces = (z: { desde: number; hasta: number }) => [[z.desde, 1], [z.hasta, 1], [z.desde - 1, 2], [z.desde - 39, 40], [z.hasta, 40], [z.desde - 4, z.hasta - z.desde + 9]] as const

describe('zonas vedadas', () => {
  const siempre = VEDADOS.filter((z) => !z.familia), deFamilia = VEDADOS.filter((z) => z.familia)

  it.each(DIALECTOS)('rozar la clave o la red del Wi-Fi no saca ni un byte al cable, con o sin Maestro (%s)', async (dialecto) => {
    const { t, salio } = banco(dialecto), m = new Maestro(t, { esperaMs: 1, pausaMs: 0, reintentos: 0 })
    for (const z of siempre) for (const [direccion, cantidad] of roces(z)) {
      const c = { id: 1, funcion: 3 as const, direccion, cantidad }
      await expect(t.enviar(construirPeticion({ ...c, dialecto }))).rejects.toThrow(LecturaVedada)
      await expect(m.leer(c)).rejects.toThrow(LecturaVedada)
    }
    expect(await salio()).toBe(0)
    // Justo al lado sí, y la función 4 es otra tabla.
    for (const z of siempre) await t.enviar(construirPeticion({ id: 1, funcion: 3, direccion: z.desde - 1, cantidad: 1, dialecto }))
    await t.enviar(construirPeticion({ id: 1, funcion: 4, direccion: siempre[0]!.desde, cantidad: 1, dialecto }))
    expect(await salio()).toBeGreaterThan(0)
  })

  it('lo de una sola familia se para en cuanto se sabe con quién se habla, lo pida quien lo pida, y solo en su dirección', async () => {
    const { t, salio } = banco('rtu'), m = new Maestro(t, { esperaMs: 1, pausaMs: 0, reintentos: 0 })
    for (const id of ['senergy', 'weco-xts']) {
      new LectorPerfil(m, { ...de(id), comunicacion: { ...de(id).comunicacion, pausaMs: 0, esperaMs: 1 } }, 1)
      for (const z of deFamilia) for (const [direccion, cantidad] of roces(z)) await expect(m.leer({ id: 1, funcion: 3, direccion, cantidad })).rejects.toThrow(LecturaVedada)
    }
    expect(await salio()).toBe(0)
    // En la 2 hay un Megarevo, que ahí tiene sus alarmas.
    m.conoce(2, de('weco-xt'))
    await expect(m.leer({ id: 2, funcion: 3, direccion: 0x3100, cantidad: 13 })).rejects.toThrow('Sin respuesta')
    expect(await salio()).toBe(8)
  })

  it('por Bluetooth solo hay Senergy: tampoco sale lo de su familia', () => {
    for (const z of VEDADOS) for (const [direccion, cantidad] of roces(z)) expect(() => exigirLecturaBluetooth(construirPeticion({ id: 1, funcion: 3, direccion, cantidad }))).toThrow(LecturaVedada)
    expect(() => exigirLecturaBluetooth(construirPeticion({ id: 1, funcion: 3, direccion: 0x2000, cantidad: 40 }))).not.toThrow()
  })

  it.each(perfiles.map((p) => p.id))('%s se lee entero, sin tropezar con ninguna', async (id) => {
    const p = { ...de(id), comunicacion: { ...de(id).comunicacion, pausaMs: 0, esperaMs: 40 } }, todo = ['rapida', 'lenta', 'unica', 'profunda'] as const
    const plan = planificar(p, p.registros)
    expect([...plan, ...p.identificacion.pruebas].filter((b) => vedado(b.funcion, b.direccion, b.cantidad, p))).toEqual([])
    const e = new Esclavo({ registros: imitar(p), huecos: 'cero' })
    const v = await new LectorPerfil(new Maestro(await e.abridor()(AJUSTES), { reintentos: 0 }), p, 1).leer(...todo)
    expect(e.peticiones.map((x) => `${x.funcion}:${x.direccion}+${x.cantidad}`).sort()).toEqual(plan.map((x) => `${x.funcion}:${x.direccion}+${x.cantidad}`).sort())
    expect(v.fallidas.filter((k) => v.motivos[k] === 'Sin respuesta')).toEqual([])
  })
})
