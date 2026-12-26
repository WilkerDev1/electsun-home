import { cargarPerfiles } from '@electsun/perfiles'
import { afterEach, describe, expect, it } from 'vitest'
import { Esclavo } from '../src/esclavo.ts'
import { Imagen } from '../src/imagen.ts'
import type { Trafico } from '../src/puerto.ts'
import { Radio, SENAL, TIEMPOS, type Tiempos } from '../src/radio.ts'
import { plantaEn, XTS } from './util.ts'

const PERFIL = cargarPerfiles().find((p) => p.id === 'weco-xts')!
/** Los del real, cien veces más deprisa. */
const DEPRISA: Partial<Tiempos> = { conectar: [85, 94], buscar: 60, responder: [1, 2], aire: 0, espacios: [50, 100, 150, 200], lenta: 600, suelto: 40 }
const espera = (ms: number) => new Promise((ok) => setTimeout(ok, ms))
const hasta = async (f: () => boolean, ms = 4000) => { const fin = Date.now() + ms; while (!f()) { if (Date.now() > fin) throw new Error('no llegó'); await espera(4) } }

let radio: Radio | null = null
afterEach(async () => { await radio?.apagar(); radio = null })
function poner(o: { azar?: () => number; tiempos?: Partial<Tiempos> } = {}) {
  const planta = plantaEn('casa-hibrida', '2026-03-15', 12, { ...XTS, apagonesPorDia: 0 }), esclavo = new Esclavo(1, new Imagen(PERFIL, planta), XTS.serie)
  const trafico: Trafico[] = [], x = { encendido: true }
  radio = new Radio({ perfil: PERFIL, esclavo: () => esclavo, encendido: () => x.encendido, alTrafico: (t) => trafico.push(t), tiempos: { ...DEPRISA, ...o.tiempos }, azar: o.azar ?? (() => 0.5) })
  return { r: radio, trafico, x }
}

describe('el Bluetooth simulado', () => {
  it('lleva los tiempos medidos en el equipo real', () => {
    expect(TIEMPOS).toMatchObject({ conectar: [8500, 9400], responder: [70, 110], aire: 300 })
    expect(TIEMPOS.espacios[0]).toBe(5000)
  })

  it('busca, conecta, reconoce al inversor y lo lee; las tramas son Modbus de verdad y solo lectura', async () => {
    const { r, trafico } = poner()
    r.encender()
    expect(r.vista()).toMatchObject({ fase: 'buscando', equipo: null, enlace: { via: 'bluetooth', desde: null } })
    await hasta(() => r.vista().vueltas.buenas >= 3)
    const v = r.vista()
    expect(v).toMatchObject({ fase: 'leyendo', origen: 'emulado', equipo: { marca: 'WeCo', modelo: 'XTS-12K', perfil: 'weco-xts', serie: '…S012' }, enlace: { cortes: 0, senal: { dbm: SENAL.normal } } })
    expect(v.enlace!.preguntas.hechas - v.enlace!.preguntas.contestadas).toBeLessThanOrEqual(1)
    expect(v.enlace!.reciente.length).toBeGreaterThanOrEqual(3)
    expect(v.ultima!.fallidas).toEqual([])
    expect(new Set(trafico.map((t) => t.funcion))).toEqual(new Set([3]))
    expect(trafico.every((t) => t.baudios === 0)).toBe(true)
    expect(trafico.find((t) => t.sentido === 'rx')!.hex).toMatch(/^0103/)
  })

  it('si se corta, lo cuenta y lo vuelve a buscar solo; la señal se mide otra vez al conectar', async () => {
    const { r } = poner()
    r.encender()
    await hasta(() => r.vista().vueltas.buenas >= 1)
    r.senal = -90
    expect(r.vista().enlace!.senal!.dbm).toBe(SENAL.normal) // conectado no se puede medir
    await r.cortar()
    await hasta(() => r.vista().enlace!.cortes === 1)
    expect(r.conectada).toBe(false)
    const buenas = r.vista().vueltas.buenas
    await hasta(() => r.vista().vueltas.buenas > buenas)
    expect(r.vista()).toMatchObject({ fase: 'leyendo', enlace: { cortes: 1, senal: { dbm: -90 } } })
  })

  it('demasiado lejos no lo oye: a la tercera dice que no contesta, y al acercarlo vuelve', async () => {
    const { r } = poner()
    r.senal = SENAL.peor
    r.encender()
    await hasta(() => r.vista().fase === 'no_contesta')
    expect(r.vista()).toMatchObject({ dice: 'No oigo el Bluetooth del inversor', enlace: { cortes: 0, senal: null }, ritmoS: 0.2 })
    r.senal = SENAL.normal
    await hasta(() => r.vista().fase === 'leyendo')
  })

  it('con −97 dBm conecta pero se cae a ratos; con −95, no', async () => {
    let n = 0
    const { r } = poner({ azar: () => (++n % 7 === 0 ? 0.01 : 0.5) })
    r.senal = SENAL.floja
    r.encender()
    await hasta(() => r.vista().vueltas.buenas >= 6)
    expect(r.vista().enlace!.cortes).toBe(0)
    r.senal = -97
    await hasta(() => r.vista().enlace!.cortes >= 1, 6000)
  }, 12_000)

  it('un inversor apagado calla, y al encender vuelve a contestar', async () => {
    const { r, x } = poner({ tiempos: { responder: [1, 1] } })
    r.encender()
    await hasta(() => r.vista().vueltas.buenas >= 1)
    x.encendido = false
    await r.cortar()
    await hasta(() => r.vista().fase === 'no_contesta')
    x.encendido = true
    await hasta(() => r.vista().fase === 'leyendo')
  })

  it('apagado no pregunta nada, y encendido otra vez empieza de cero', async () => {
    const { r, trafico } = poner()
    r.encender()
    await hasta(() => r.vista().vueltas.buenas >= 2)
    await r.apagar()
    const n = trafico.length
    await espera(150)
    expect([trafico.length, r.activa, r.conectada]).toEqual([n, false, false])
    r.encender()
    expect(r.vista()).toMatchObject({ vueltas: { buenas: 0 }, equipo: null })
  })
})
