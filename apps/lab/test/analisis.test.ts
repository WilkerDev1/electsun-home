import { cargarPerfiles } from '@electsun/perfiles'
import { construirPeticion, construirRespuesta, type Linea, type Volcado } from '@electsun/modbus'
import { describe, expect, it } from 'vitest'
import { imitar } from '../../../packages/modbus/test/imitadores.ts'
import { adivinar, comparar, cruzar, leerRango, leerValor, rangosDe } from '../src/analisis.ts'
import { comprobarLimpio, imagenDeGrabacion, imagenDeVolcado, limpiarGrabacion, limpiarVolcado, registrosSensibles, textosOriginales } from '../src/anonimizar.ts'

const perfiles = cargarPerfiles()
const volcado = (registros: Volcado['registros'], perfil: string | null = null): Volcado => ({ esquema: 1, ts: '', puerto: 'x', baudios: 9600, paridad: 'N', id: 1, dialecto: 'rtu', perfil, registros, huecos: [], completo: true })

describe('adivinar', () => {
  it('entiende lo que se lee en una pantalla', () => {
    expect(leerValor('53,2V')).toEqual({ valor: 53.2, unidad: 'V', margen: 0.1 })
    expect(() => leerValor('hola')).toThrow('No entiendo')
  })
  it.each<[string, number[], string]>([
    ['53.2 V', [532], 'u16'], ['53.21 V', [5321], 'u16'], ['-1200 W', [0xfb50], 's16'], ['25 °C', [1250], 'u16'], ['1234.5 kWh', [12345, 0], 'u16'], ['85 %', [(98 << 8) | 85], 'byte bajo'], ['10000.0 kWh', [0x86a0, 1], '32 bits, baja primero'],
  ])('%s', (texto, w, formato) => {
    const p = adivinar(volcado({ 4: Object.fromEntries(w.map((x, i) => [10 + i, x])) }), texto, null)
    expect(p[0]).toMatchObject({ direccion: 10, formato })
  })
  it('con dos momentos descarta las casualidades', () => {
    const r = cruzar([adivinar(volcado({ 4: { 1: 532, 2: 532 } }), '53.2 V', null), adivinar(volcado({ 4: { 1: 528, 2: 532 } }), '52.8 V', null)])
    expect(r.map((x) => x.direccion)).toEqual([1])
  })
})

it.each(perfiles.map((p) => [p.id, p] as const))('el volcado de %s cubre todo su mapa', (_, p) => {
  const r = rangosDe(p)
  expect(p.registros.filter((x) => !r.some((y) => y.funcion === x.funcion && y.desde <= x.direccion && y.hasta >= x.direccion + x.palabras - 1)).map((x) => x.clave)).toEqual([])
  expect(r.reduce((a, x) => a + x.hasta - x.desde + 1, 0)).toBeLessThan(2500)
})
it('comparar y rangos', () => {
  expect(comparar(volcado({ 3: { 1: 1, 2: 2 } }), volcado({ 3: { 1: 5, 3: 3 } }), null)).toMatchObject([{ direccion: 1, antes: 1, despues: 5 }, { direccion: 2, despues: null }, { direccion: 3, antes: null }])
  expect(leerRango('4:0-99')).toEqual({ funcion: 4, desde: 0, hasta: 99 })
  expect(() => leerRango('6:0-9')).toThrow()
})

describe('anonimizar', () => {
  it.each(perfiles.map((p) => [p.id, p] as const))('%s: tapa la serie, con y sin perfil', (id, p) => {
    const v = volcado(imitar(p), id), imagen = imagenDeVolcado(v)
    for (const q of [p, null]) {
      const s = registrosSensibles(imagen, q)
      const limpio = limpiarVolcado(v, s)
      const quedan = textosOriginales(imagenDeVolcado(limpio), s)
      expect(quedan).toEqual([])
      if (q && p.registros.some((r) => r.clave === 'identidad.serie')) expect(textosOriginales(imagen, s).length).toBeGreaterThan(0)
    }
  })
  it('la trama propia de Luxpower lleva la serie dentro: también se tapa, y se descarta lo que no se entiende', () => {
    const serie = 'AB12345678', p = { id: 1, funcion: 4 as const, direccion: 0, cantidad: 2, dialecto: 'lux' as const, serie }
    const lineas: Linea[] = [
      { ts: 't', s: 'abre', puerto: '/dev/ttyUSB0', ajustes: { baudios: 19200, paridad: 'N', bitsParada: 1 } },
      { ts: 't', s: 'tx', h: construirPeticion(p).toString('hex') },
      { ts: 't', s: 'rx', h: Buffer.concat([Buffer.from(serie), construirRespuesta(p, { palabras: [7, 8] })]).toString('hex') },
    ]
    const imagen = imagenDeGrabacion(lineas), s = registrosSensibles(imagen, null)
    const t = JSON.stringify(limpiarGrabacion(lineas, s))
    expect(() => comprobarLimpio(t, [serie])).not.toThrow()
    expect(t).toContain('Descartados 10 bytes')
    expect(imagenDeGrabacion(limpiarGrabacion(lineas, s))).toEqual(imagen)
    expect(() => comprobarLimpio(JSON.stringify(lineas), [serie])).toThrow()
  })
})
