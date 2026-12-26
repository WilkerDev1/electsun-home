import { cargarPerfiles } from '@electsun/perfiles'
import { describe, expect, it } from 'vitest'
import { Esclavo, reconocer } from '../../emulador/src/esclavo.ts'
import { Imagen } from '../../emulador/src/imagen.ts'
import type { Trafico } from '../../emulador/src/puerto.ts'
import { crc } from '../../emulador/src/esclavo.ts'
import { plantaEn } from '../../emulador/test/util.ts'
import { decodificar } from '../../../packages/modbus/src/decodificar.ts'
import { planificar } from '../../../packages/modbus/src/lector.ts'
import { anotar, CINTA_VACIA, LARGO } from '../src/bus/cinta'
import { juntar, preguntaDe, respuestaDe, valorDe } from '../src/bus/palabras'
import { bytes, lecturasDe, partesDe } from '../src/bus/trama'

const PLANTA = { 'luxpower-lxp': 'casa-hibrida', 'huawei-sun2000': 'casa-inyeccion', deye: 'casa-deye' } as Record<string, string>
const perfiles = cargarPerfiles().filter((p) => PLANTA[p.id])
const T0 = Date.parse('2026-01-01T12:00:00Z')
const nada = { direccion: null, cantidad: null, funcion: null, claves: [] as string[], nota: null }
let reloj = T0
const trama = (sentido: 'rx' | 'tx', hex: string, x: Partial<Trafico> = {}): Trafico => ({ ...nada, ts: new Date(reloj += 60).toISOString(), sentido, hex, ...x })

/** Una vuelta entera del Link contra el inversor emulado, tal como pasa por el cable. */
function vuelta(id: string, hora = 12) {
  const perfil = perfiles.find((p) => p.id === id)!, planta = plantaEn(PLANTA[id]!, '2026-03-15', hora), imagen = new Imagen(perfil, planta), e = new Esclavo(1, imagen, planta.config.serie)
  return { perfil, pares: planificar(perfil, perfil.registros).map((b) => {
    const cuerpo = Buffer.from([1, b.funcion, b.direccion >> 8, b.direccion & 255, b.cantidad >> 8, b.cantidad & 255]), s = crc(cuerpo), pide = Buffer.concat([cuerpo, Buffer.from([s & 255, s >> 8])])
    const r = e.responder(reconocer(pide, false)!.peticion)!, comun = { direccion: b.direccion, cantidad: b.cantidad, funcion: b.funcion, claves: b.registros.map((x) => x.clave) }
    return { b, pide: trama('rx', pide.toString('hex'), comun), responde: trama('tx', r.trama.toString('hex'), comun) }
  }) }
}

describe('leer el cable', () => {
  it('hay un perfil por cada inversor emulado', () => expect(perfiles).toHaveLength(3))

  it.each(perfiles.map((p) => p.id))('%s: cada registro vale lo que leería el Link, y sus bytes son los suyos', (id) => {
    const { perfil, pares } = vuelta(id)
    let vistos = 0
    for (const { b, pide, responde } of pares) {
      if (bytes(responde.hex)[1]! & 0x80) continue
      const l = lecturasDe(pide, responde, perfil), datos = bytes(responde.hex).slice(3)
      expect(l.length).toBeGreaterThanOrEqual(b.registros.length)
      for (const x of l) {
        const r = perfil.registros.find((y) => y.clave === x.clave && y.direccion === x.direccion)!, i = (r.direccion - b.direccion) * 2
        const w = Array.from({ length: r.palabras }, (_, k) => (datos[i + k * 2]! << 8) | datos[i + k * 2 + 1]!), d = decodificar(r, w)
        expect([x.desde, x.hasta]).toEqual([3 + i, 3 + i + r.palabras * 2])
        if (r.tipo !== 'ascii') expect(x.valor, x.clave).toEqual(d.ok ? d.valor : null)
        expect(valorDe(x)).not.toMatch(/undefined|NaN|null/)
        vistos++
      }
    }
    expect(vistos).toBeGreaterThan(20)
  })

  it('las partes cubren la trama entera, sin huecos', () => {
    for (const { pares } of perfiles.map((p) => vuelta(p.id))) for (const t of pares.flatMap((x) => [x.pide, x.responde])) {
      const p = partesDe(t, false)
      expect(p[0]!.desde).toBe(0)
      expect(p.at(-1)!.hasta).toBe(t.hex.length / 2)
      p.slice(1).forEach((x, i) => expect(x.desde).toBe(p[i]!.hasta))
    }
  })

  it('la trama propia de Luxpower, con su serie en medio y los bytes al revés', () => {
    const { perfil, pares } = vuelta('luxpower-lxp'), { b, pide, responde } = pares.find((x) => x.b.registros.some((r) => r.clave === 'pv.1.potencia'))!
    const serie = Buffer.from('XX00000000').toString('hex'), datos = responde.hex.slice(6, -4).match(/..../g)!.map((w) => w.slice(2) + w.slice(0, 2)).join(''), le = (n: number) => Buffer.from([n & 255, n >> 8]).toString('hex')
    const p2 = { ...pide, hex: `0104${serie}${le(b.direccion)}${le(b.cantidad)}0000` }, r2 = { ...responde, hex: `0104${serie}${le(b.direccion)}${(b.cantidad * 2).toString(16).padStart(2, '0')}${datos}0000` }
    expect(lecturasDe(p2, r2, perfil).map((l) => l.valor)).toEqual(lecturasDe(pide, responde, perfil).map((l) => l.valor))
    expect(partesDe(r2, true).map((x) => x.parte)).toEqual(['equipo', 'funcion', 'serie', 'direccion', 'largo', 'datos', 'sello'])
  })

  it('una respuesta a medias o un rechazo no se convierten en valores', () => {
    const { perfil, pares } = vuelta('luxpower-lxp'), { pide, responde } = pares[0]!
    expect(lecturasDe(pide, null, perfil)).toEqual([])
    expect(lecturasDe(pide, { ...responde, hex: responde.hex.slice(0, 20) }, perfil)).toEqual([])
    expect(lecturasDe(pide, { ...responde, hex: '018402c2c1' }, perfil)).toEqual([])
    expect(partesDe({ ...responde, hex: '018402c2c1' }, false).map((x) => x.parte)).toEqual(['equipo', 'funcion', 'error', 'sello'])
  })
})

describe('la cinta', () => {
  const { perfil, pares } = vuelta('luxpower-lxp'), otra = vuelta('luxpower-lxp', 15).pares
  const { pide, responde } = pares.find((x) => x.b.registros.some((r) => r.clave === 'pv.1.potencia'))!, despues = otra.find((x) => x.b.registros.some((r) => r.clave === 'pv.1.potencia'))!

  it('casa cada respuesta con su pregunta y señala lo que cambió', () => {
    let c = anotar(CINTA_VACIA, [responde], perfil) // empezó antes de mirar
    expect(c.lista).toHaveLength(0)
    c = anotar(c, [pide], perfil)
    expect(respuestaDe(c.lista[0]!)).toEqual({ partes: ['Esperando respuesta'], mal: false })
    c = anotar(c, [responde], perfil)
    expect(c.lista[0]).toMatchObject({ n: 1, ms: 60 })
    expect(c.lista[0]!.cambios.size).toBe(0)
    c = anotar(c, [despues.pide, despues.responde], perfil)
    expect(c.lista).toHaveLength(2)
    expect(c.lista[0]!.cambios).toContain('pv.1.potencia')
    expect(c.lista[0]!.bloque).toBe(c.lista[1]!.bloque)
  })

  it('no crece sin fin', () => {
    let c = CINTA_VACIA
    for (let i = 0; i < 100; i++) c = anotar(c, [pide, responde], perfil)
    expect(c.lista).toHaveLength(LARGO)
    expect(c.lista[0]!.n).toBe(100)
  })

  it('lo dice como lo diría una persona', () => {
    const c = anotar(CINTA_VACIA, [pide, responde], perfil).lista[0]!
    expect(preguntaDe(c)).toMatch(/^Paneles/)
    expect(respuestaDe(c).partes.join()).toMatch(/W string 1/)
    const sola = (x: Partial<Trafico>) => anotar(CINTA_VACIA, [{ ...pide, ...x }], perfil).lista[0]!
    expect(respuestaDe(sola({ nota: 'el inversor está apagado' }))).toEqual({ partes: ['Dormido, no contesta'], mal: false })
    expect(respuestaDe(sola({ nota: 'preguntó demasiado pronto' })).mal).toBe(true)
    expect(preguntaDe(sola({ funcion: null }))).toBe('Ruido en el cable')
    expect(preguntaDe(sola({ funcion: 6 }))).toBe('Quiso cambiar algo')
    expect([juntar(['calle']), juntar(['casa', 'inversor']), juntar(['paneles', 'batería', 'calle'])]).toEqual(['calle', 'casa e inversor', 'paneles, batería y calle'])
  })
})
