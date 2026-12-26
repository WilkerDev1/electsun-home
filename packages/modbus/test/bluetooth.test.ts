import { afterEach, describe, expect, it } from 'vitest'
import { conBluetooth, CONTESTAR, elegir, ErrorBluetooth, exigirLecturaBluetooth, mirarBluetooth, PREGUNTAR, puntoDe, SERVICIO, uuidCorto } from '../src/bluetooth.ts'
import { conCrc, construirPeticion, EscrituraBloqueada, Maestro } from '../src/index.ts'
import { type AparatoFalso, BluezFalso, OTRO, REAL } from './bluez.ts'
import { Esclavo } from './esclavo.ts'

let bz: BluezFalso | null = null
// Pase lo que pase, estas pruebas no pueden llegar al Bluetooth de verdad de la máquina.
const NINGUNO = process.env.DBUS_SYSTEM_BUS_ADDRESS = 'unix:path=/dev/null/ninguno'
async function con(...aparatos: AparatoFalso[]) {
  bz = await BluezFalso.montar(aparatos)
  process.env.DBUS_SYSTEM_BUS_ADDRESS = bz.direccion
  return bz
}
afterEach(async () => {
  process.env.DBUS_SYSTEM_BUS_ADDRESS = NINGUNO
  await bz?.desmontar()
  bz = null
})
const rapido = { buscarMs: 400, conectarMs: 1500, reposoMs: 50 }
const xts = (extra: Partial<AparatoFalso> = {}): AparatoFalso => ({ nombre: 'BLE000000', rssi: -61, servicios: REAL, ...extra })
const modulo: AparatoFalso = { nombre: 'WN00000000', rssi: -40, servicios: { '00FF': { FF01: ['read', 'write', 'notify'] } } }
const bateria: AparatoFalso = { nombre: 'WB00000000', rssi: -45, servicios: { '00FF': { FF01: ['read', 'write', 'notify'] } } }

describe('mirar', () => {
  it('conecta con el inversor y no con sus vecinos, apunta lo que hay y suelta, sin tocar nada', async () => {
    const b = await con(modulo, bateria, xts())
    const m = await mirarBluetooth(rapido)
    expect(m).toMatchObject({ nombre: 'BLE000000', emparejado: false })
    expect(m.servicios.map((s) => s.uuid)).toEqual(['1800', '1801', 'FF10', OTRO])
    expect(m.servicios[2]!.caracteristicas).toEqual([{ uuid: 'FF11', permisos: ['read', 'write-without-response', 'write'], descriptores: [] }, { uuid: 'FF12', permisos: ['read', 'notify'], descriptores: ['2902'] }])
    expect(b.llamadas).toEqual(['SetDiscoveryFilter', 'StartDiscovery', 'StopDiscovery', 'Connect BLE000000', 'Disconnect BLE000000'])
    expect(b.conectados()).toBe(0)
  })
  it('al módulo o a la batería solo se va si se piden por su nombre', async () => {
    const b = await con(modulo, bateria)
    await expect(mirarBluetooth(rapido)).rejects.toThrow(/No se oye ningún inversor/)
    expect(b.llamadas.filter((x) => x.startsWith('Connect'))).toEqual([])
    expect((await mirarBluetooth({ ...rapido, nombre: 'WN00000000' })).servicios[0]!.uuid).toBe('00FF')
    expect(b.llamadas.filter((x) => x.startsWith('Connect'))).toEqual(['Connect WN00000000'])
  })
  it('un inversor que BlueZ recuerda pero no se oye ahora no cuenta', async () => {
    const { rssi: _, ...lejos } = xts()
    const b = await con(lejos)
    await expect(mirarBluetooth(rapido)).rejects.toThrow(/Acércate/)
    expect(b.llamadas.at(-1)).toBe('StopDiscovery')
  })
  it('con dos inversores no elige', () => {
    expect(() => elegir([{ ruta: 'a', nombre: 'BLE000000', rssi: -50 }, { ruta: 'b', nombre: 'BLE000001', rssi: -60 }])).toThrow(/Di cuál/)
  })
  it.each(['conectar', 'servicios', 'cuelga'] as const)('si falla al %s, suelta igual', async (falla) => {
    const b = await con(xts({ falla }))
    await expect(mirarBluetooth({ ...rapido, conectarMs: 600 })).rejects.toThrow(ErrorBluetooth)
    expect(b.llamadas.at(-1)).toBe('Disconnect BLE000000')
    expect(b.conectados()).toBe(0)
  })
  it('si el primer intento se cancela solo, prueba una vez más', async () => {
    const b = await con(xts({ falla: 'una vez' }))
    expect((await mirarBluetooth(rapido)).nombre).toBe('BLE000000')
    expect(b.llamadas.filter((x) => x.startsWith('Connect'))).toHaveLength(2)
    expect(b.conectados()).toBe(0)
  })
  it('si lo cortan a mitad, suelta igual', async () => {
    const b = await con(xts({ falla: 'servicios' })), corte = new AbortController()
    setTimeout(() => corte.abort(), 900)
    await expect(mirarBluetooth({ ...rapido, conectarMs: 5000, senal: corte.signal })).rejects.toThrow()
    expect(b.llamadas.at(-1)).toBe('Disconnect BLE000000')
    expect(b.conectados()).toBe(0)
  })
  it('una sola conexión a la vez: si ya hay una, ni la usa ni la corta', async () => {
    const b = await con(xts({ yaConectado: true }))
    await expect(mirarBluetooth(rapido)).rejects.toThrow(/solo una a la vez/)
    expect(b.llamadas).toEqual(['SetDiscoveryFilter', 'StartDiscovery', 'StopDiscovery'])
    expect(b.conectados()).toBe(1)
  })
  it('con el Bluetooth apagado lo dice', async () => {
    const b = await con(xts()); b.encendido = false
    await expect(mirarBluetooth(rapido)).rejects.toThrow(/apagado/)
  })
  it('los nombres cortos son solo los de la norma', () => {
    expect(uuidCorto('0000ff10-0000-1000-8000-00805f9b34fb')).toBe('FF10')
    expect(uuidCorto('6E400001-B5A3-F393-E0A9-E50E24DCCA9E')).toBe('6e400001-b5a3-f393-e0a9-e50e24dcca9e')
  })
})

describe('preguntar', () => {
  const registros = { 3: Object.fromEntries(Array.from({ length: 60 }, (_, i) => [100 + i, i * 7])) }

  it('lee a trozos de 20 bytes, solo con la función 03, y suelta', async () => {
    const e = new Esclavo({ registros }), b = await con(modulo, xts({ inversor: e }))
    const w = await conBluetooth(rapido, async (t) => new Maestro(t, { pausaMs: 0, esperaMs: 1000 }).leer({ id: 1, funcion: 3, direccion: 100, cantidad: 40 }))
    expect(w).toEqual(Array.from({ length: 40 }, (_, i) => i * 7))
    expect(b.llamadas.slice(3)).toEqual(['Connect BLE000000', 'StartNotify BLE000000 FF10/FF12', `WriteValue BLE000000 FF10/FF11 ${construirPeticion({ id: 1, funcion: 3, direccion: 100, cantidad: 40 }).toString('hex')}`, 'StopNotify BLE000000 FF10/FF12', 'Disconnect BLE000000'])
    expect(b.conectados()).toBe(0)
  })
  it.each<[string, AparatoFalso['servicios']]>([
    ['sin FF10', { '1800': { '2A00': ['read'] }, '00FF': { FF11: ['write'], FF12: ['notify'] } }],
    ['sin FF12', { FF10: { FF11: ['write'] } }],
    ['FF11 no admite preguntas', { FF10: { FF11: ['read'], FF12: ['notify'] } }],
    ['los nombres buenos, pero en el servicio prohibido', { [OTRO]: { FF11: ['write'], FF12: ['notify'] } }],
    ['FF10 con las del servicio prohibido', { FF10: REAL[OTRO]! }],
    ['FF12 no avisa', { FF10: { FF11: ['write'], FF12: ['read'] } }],
  ])('se niega si no es como sus gemelos: %s', async (_, servicios) => {
    const b = await con(xts({ servicios: servicios! }))
    let usado = false
    await expect(conBluetooth(rapido, async () => { usado = true })).rejects.toThrow(/No pruebo a ciegas/)
    expect(usado).toBe(false)
    expect(b.llamadas.slice(3)).toEqual(['Connect BLE000000', 'Disconnect BLE000000'])
  })
  it('si la respuesta llega estropeada o no llega, no la da por buena y suelta', async () => {
    const pedir = () => conBluetooth(rapido, (t) => new Maestro(t, { pausaMs: 0, esperaMs: 300, reintentos: 0 }).leer({ id: 1, funcion: 3, direccion: 100, cantidad: 30 }))
    const b = await con(xts({ inversor: new Esclavo({ registros }), estropea: (r) => Buffer.concat([r.subarray(0, -1), Buffer.from([r.at(-1)! ^ 1])]) }))
    await expect(pedir()).rejects.toMatchObject({ fallo: 'ruido', message: expect.stringMatching(/65 bytes/) })
    expect(b.llamadas.at(-1)).toBe('Disconnect BLE000000')
    await b.desmontar()
    const c = await con(xts({ inversor: new Esclavo({ registros, callaCada: 1 }) }))
    await expect(pedir()).rejects.toMatchObject({ fallo: 'silencio' })
    expect(c.llamadas.filter((x) => x.startsWith('WriteValue'))).toHaveLength(1)
    expect(c.conectados()).toBe(0)
  })
  it('cuenta como ocupado solo lo que estuvo conectado, no lo que tardó en conectar', async () => {
    const cuentas: number[][] = [], alSoltar = (...x: number[]) => { cuentas.push(x) }
    await con(xts({ tarda: { conectar: 900, soltar: 300 } }))
    const t0 = Date.now()
    await conBluetooth({ ...rapido, alSoltar }, async () => {})
    const [[conectado, espera]] = cuentas as [[number, number]]
    expect(espera).toBeGreaterThanOrEqual(890)
    expect(conectado).toBeGreaterThanOrEqual(400)
    expect(conectado + espera).toBeLessThanOrEqual(Date.now() - t0)
    expect(conectado).toBeLessThan(Date.now() - t0 - 890)
  })
  it('si no llega a conectar, no cuenta nada', async () => {
    const cuentas: number[] = []
    await con(xts({ falla: 'conectar' }))
    await expect(conBluetooth({ ...rapido, alSoltar: (x) => { cuentas.push(x) } }, async () => {})).rejects.toThrow()
    expect(cuentas).toEqual([])
  })
  it('si se corta a mitad, falla pronto y suelta', async () => {
    const b = await con(xts({ inversor: new Esclavo({ registros }), cortaEn: 2 }))
    const t0 = Date.now()
    await expect(conBluetooth(rapido, async (t) => {
      const m = new Maestro(t, { pausaMs: 0, esperaMs: 8000, reintentos: 0 })
      await m.leer({ id: 1, funcion: 3, direccion: 100, cantidad: 2 })
      await m.leer({ id: 1, funcion: 3, direccion: 102, cantidad: 2 })
    })).rejects.toThrow()
    expect(Date.now() - t0).toBeLessThan(4000)
    expect(b.conectados()).toBe(0)
  })
})

describe('bloqueo de escritura por Bluetooth', () => {
  const rtu = (id: number, f: number, resto = [0, 1, 0, 1]) => conCrc(Buffer.from([id, f, ...resto]))
  const lectura = rtu(1, 3)
  const raras: [string, Buffer][] = [
    ...[0x05, 0x06, 0x0f, 0x10, 0x16, 0x17, 0x2b].map((f): [string, Buffer] => [`función 0x${f.toString(16)}`, rtu(1, f)]),
    ['escritura múltiple con datos', conCrc(Buffer.from([1, 0x10, 0, 1, 0, 1, 2, 0, 9]))],
    ['trama de Luxpower', conCrc(Buffer.from([1, 3, ...Buffer.from('AAAA000000'), 1, 0, 1, 0]))],
    ['Modbus TCP', Buffer.from([0, 1, 0, 0, 0, 6, 1, 3, 0, 1, 0, 1])],
    ['a todos (ID 0)', rtu(0, 3)],
    ['CRC malo', Buffer.concat([lectura.subarray(0, 7), Buffer.from([0])])],
    ['lectura con una escritura pegada', Buffer.concat([lectura, rtu(1, 6)])],
    ['orden de texto', Buffer.from('AT+RST\r\n')],
    ['vacía', Buffer.alloc(0)],
  ]
  it('nada de esto llega al aire', async () => {
    const b = await con(xts({ inversor: new Esclavo({ registros: { 3: { 1: 5 } } }) }))
    await conBluetooth(rapido, async (t) => {
      for (const [que, trama] of raras) await expect(t.enviar(trama), que).rejects.toThrow(EscrituraBloqueada)
      expect(b.llamadas.filter((x) => x.startsWith('WriteValue'))).toEqual([])
      await t.enviar(lectura)
    })
    expect(b.llamadas.filter((x) => x.startsWith('WriteValue'))).toEqual([`WriteValue BLE000000 FF10/FF11 ${lectura.toString('hex')}`])
  })
  it('tampoco la función 04, que por cable sí sale', async () => {
    const b = await con(xts({ inversor: new Esclavo({ registros: {} }) }))
    await conBluetooth(rapido, async (t) => { await expect(t.enviar(rtu(1, 4))).rejects.toThrow(/solo se lee con la función 03/) })
    expect(b.llamadas.filter((x) => x.startsWith('WriteValue'))).toEqual([])
  })
  it('de las 256 funciones, solo la 03', () => {
    for (let f = 0; f < 256; f++) if (f !== 3) expect(() => exigirLecturaBluetooth(rtu(1, f))).toThrow(EscrituraBloqueada)
    expect(() => exigirLecturaBluetooth(lectura)).not.toThrow()
  })
  it('del equipo entero solo se puede escribir en un sitio, y nunca en el servicio prohibido', async () => {
    const b = await con(xts()), aqui = '/org/bluez/hci0/dev_00_00_00_00_00_00'
    const objetos = b.comoSiEstuvieraConectado()
    const escribibles = Object.entries(objetos).filter(([, i]) => (i['org.bluez.GattCharacteristic1']?.Flags?.value as string[] | undefined)?.some((p) => p.startsWith('write')))
    expect(escribibles).toHaveLength(6)
    expect(puntoDe(objetos, aqui, PREGUNTAR, ['write'])).toBe(`${aqui}/service2/charFF11`)
    expect(puntoDe(objetos, aqui, CONTESTAR, ['notify'])).toBe(`${aqui}/service2/charFF12`)
    // Aunque se le pidiera por su nombre, ninguna del otro servicio sale; ni la buena, si es de otro aparato o está repetida.
    for (const u of Object.keys(REAL[OTRO]!)) expect(puntoDe(objetos, aqui, u, ['read', 'write', 'notify'])).toBeNull()
    expect(puntoDe(objetos, aqui.replace(/0$/, '1'), PREGUNTAR, ['write'])).toBeNull()
    expect(puntoDe({ ...objetos, '/otra': objetos[`${aqui}/service2/charFF11`]! }, aqui, PREGUNTAR, ['write'])).toBeNull()
    expect([SERVICIO, PREGUNTAR, CONTESTAR]).toEqual(['ff10', 'ff11', 'ff12'].map((x) => `0000${x}-0000-1000-8000-00805f9b34fb`))
  })
})
