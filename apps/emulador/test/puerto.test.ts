import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cargarPerfiles } from '@electsun/perfiles'
import modbus from 'modbus-serial'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { crc, Esclavo, reconocer, sellar } from '../src/esclavo.ts'
import { Imagen } from '../src/imagen.ts'
import type { Planta } from '../src/planta.ts'
import { Puerto, type Imperfecciones, type Trafico } from '../src/puerto.ts'
import { plantaEn } from './util.ts'

// Sus tipos anuncian `default` como módulo ES, pero en Node lo importado ya es la clase.
const Cliente = modbus as unknown as typeof modbus.default
type Cliente = InstanceType<typeof Cliente>
const perfil = (id: string) => cargarPerfiles().find((p) => p.id === id)!
const carpeta = mkdtempSync(join(tmpdir(), 'emulador-'))
const espera = (ms: number) => new Promise((ok) => setTimeout(ok, ms))
const abiertos: Puerto[] = []
// serialport 13 atasca lecturas con Node 26 si nada más despierta al proceso.
const latido = setInterval(() => {}, 4)
afterAll(async () => { clearInterval(latido); await Promise.all(abiertos.map((p) => p.cerrar())); rmSync(carpeta, { recursive: true }) })

let n = 0
async function puerto(id: string, planta: Planta, mal: Partial<Imperfecciones> = {}, ritmoMs = 0) {
  const p = perfil(id)
  const trafico: Trafico[] = []
  const x = new Puerto({
    ruta: join(carpeta, `p${n++}`), baudios: p.comunicacion.baudios[0]!, paridad: 'N', exigirVelocidad: true, ritmoMs, imperfecciones: { ruido: 0, perdidas: 0, retrasoMs: 0, eco: false, ...mal },
    esclavo: new Esclavo(1, new Imagen(p, planta), planta.config.serie), encendido: () => planta.foto.encendido, alTrafico: (t) => trafico.push(t),
  })
  abiertos.push(x)
  await x.abrir()
  return { x, trafico, ruta: x.opciones.ruta }
}
async function cliente(ruta: string, baudRate: number, id = 1) {
  const c = new Cliente()
  await c.connectRTUBuffered(ruta, { baudRate })
  c.setID(id)
  c.setTimeout(700)
  return c
}
const cerrar = (c: Cliente) => new Promise<void>((ok) => c.close(() => ok()))

describe('varios en el mismo cable', () => {
  it('cada uno contesta en su dirección, con su serie, y en la de nadie no hay nadie', async () => {
    const p = perfil('deye'), planta = plantaEn('casa-hibrida', '2026-03-15', 12, { serie: '2600000001' })
    const { x, ruta } = await puerto('deye', planta)
    const otra = new Imagen(p, planta)
    Object.assign(otra, { direccion: 2, serie: '2600000002' })
    x.opciones.otros = [new Esclavo(2, otra, '2600000002')]
    const r = p.registros.find((q) => q.clave === 'identidad.serie')!, c = await cliente(ruta, p.comunicacion.baudios[0]!)
    const serie = async (id: number) => { c.setID(id); const w = await c.readHoldingRegisters(r.direccion, r.palabras); return Buffer.from(w.buffer).toString('latin1').replaceAll('\0', '').trim() }
    expect(await serie(1)).toBe('2600000001')
    expect(await serie(2)).toBe('2600000002')
    await expect(serie(3)).rejects.toThrow()
    await cerrar(c)
  })
})

describe('tramas', () => {
  const lux = plantaEn('casa-hibrida', '2026-03-15', 12, { serie: 'XX00000000' })
  const e = new Esclavo(1, new Imagen(perfil('luxpower-lxp'), lux), 'XX00000000')
  const pide = (hex: string) => { const r = reconocer(Buffer.from(hex.replaceAll(' ', ''), 'hex'), true); return r && e.responder(r.peticion) }

  it('calcula el CRC de los ejemplos publicados', () => {
    expect(sellar(Buffer.from('010400050001', 'hex')).toString('hex')).toBe('01040005000121cb')
    expect(crc(Buffer.from('123456789'))).toBe(0x4b37)
  })
  it('responde a la trama estándar y a la propia de Luxpower con el mismo dato', () => {
    const a = pide('01 04 00 05 00 01 21 CB')!.trama
    const b = pide('01 04 58 58 30 30 30 30 30 30 30 30 05 00 01 00 61 E2')!.trama
    expect(a.subarray(0, 3).toString('hex')).toBe('010402')
    expect(b.subarray(0, 15).toString('hex')).toBe('01045858303030303030303005000' + '2')
    expect(b.readUInt16LE(15)).toBe(a.readUInt16BE(3))
    expect(b.length).toBe(19)
    expect(crc(b.subarray(0, -2))).toBe(b.readUInt16LE(b.length - 2))
  })
  it('con dirección 0 y serie en ceros dice quién es; con la serie de otro, calla', () => {
    const r = pide('00 04 00 00 00 00 00 00 00 00 00 00 73 00 05 00 A3 27')!.trama
    expect(r[0]).toBe(1)
    expect(r.subarray(15, 25).toString('latin1')).toBe('XX00000000')
    const otra = sellar(Buffer.concat([Buffer.from([1, 4]), Buffer.from('ZZ99999999'), Buffer.from([5, 0, 1, 0])]))
    expect(pide(otra.toString('hex'))).toBeNull()
  })
  it('rechaza las escrituras en las dos tramas', () => {
    for (const f of [0x05, 0x06]) expect(pide(sellar(Buffer.from([1, f, 0, 21, 0, 1])).toString('hex'))).toMatchObject({ excepcion: 1, escritura: true })
    expect(pide(sellar(Buffer.from([1, 0x10, 0, 21, 0, 1, 2, 0, 1])).toString('hex'))).toMatchObject({ excepcion: 1, escritura: true })
    expect(pide(sellar(Buffer.concat([Buffer.from([1, 6]), Buffer.from('XX00000000'), Buffer.from([21, 0, 1, 0])])).toString('hex'))).toMatchObject({ excepcion: 1, escritura: true })
  })
})

describe('por el puerto, con modbus-serial', () => {
  it('lee lo mismo que mide la planta', async () => {
    const pl = plantaEn('casa-deye', '2026-03-15', 12)
    const { ruta, trafico, x } = await puerto('deye', pl)
    const c = await cliente(ruta, 9600)
    const t0 = performance.now()
    const r = await c.readHoldingRegisters(181, 16)
    // 8 + 37 bytes a 9600 baudios son 47 ms de cable.
    expect(performance.now() - t0).toBeGreaterThan(55)
    expect(r.data[3]).toBe(Math.round(pl.estado.bateria!.soc * 100))
    expect(r.data[2]).toBe(Math.round(pl.foto.pila!.v * 100))
    expect(r.data[5]).toBe(Math.round(pl.foto.pv[0]!.p))
    const serie = await c.readHoldingRegisters(3, 5)
    expect(serie.buffer.toString('latin1')).toBe(pl.config.serie)
    await cerrar(c)
    // El enlace sobrevive a que el lector cierre y vuelva a abrir.
    const d = await cliente(ruta, 9600)
    expect((await d.readHoldingRegisters(184, 1)).data).toHaveLength(1)
    await cerrar(d)
    expect(trafico.filter((q) => q.sentido === 'tx')).toHaveLength(3)
    expect(trafico[0]).toMatchObject({ sentido: 'rx', funcion: 3, direccion: 181, cantidad: 16 })
    expect(trafico[0]!.claves).toContain('bateria.soc')
    expect(x.cuentas).toMatchObject({ peticiones: 3, respuestas: 3, escrituras: 0 })
  })

  it('da las excepciones de un equipo real, calla ante otro ID y rechaza escrituras', async () => {
    const { ruta, x } = await puerto('luxpower-lxp', plantaEn('casa-hibrida', '2026-03-15', 12))
    const grito = vi.spyOn(console, 'error').mockImplementation(() => {})
    const c = await cliente(ruta, 19200)
    await expect(c.readInputRegisters(9000, 1)).rejects.toMatchObject({ modbusCode: 2 })
    await expect(c.readInputRegisters(0, 41)).rejects.toMatchObject({ modbusCode: 3 })
    expect((await c.readInputRegisters(0, 40)).data).toHaveLength(40)
    c.setID(7)
    await expect(c.readInputRegisters(0, 1)).rejects.toMatchObject({ name: 'TransactionTimedOutError' })
    c.setID(1)
    await expect(c.writeRegister(21, 1)).rejects.toMatchObject({ modbusCode: 1 })
    await expect(c.writeRegisters(21, [1, 2])).rejects.toMatchObject({ modbusCode: 1 })
    expect(x.cuentas).toMatchObject({ escrituras: 2, ajenas: 1 })
    expect(grito).toHaveBeenCalledTimes(2)
    grito.mockRestore()
    await cerrar(c)
  })

  it('a otra velocidad no entiende nada', async () => {
    const { ruta, x } = await puerto('luxpower-lxp', plantaEn('casa-hibrida', '2026-03-15', 12))
    const c = await cliente(ruta, 9600)
    await expect(c.readInputRegisters(0, 1)).rejects.toMatchObject({ name: 'TransactionTimedOutError' })
    expect(x.cuentas).toMatchObject({ peticiones: 0, ilegibles: 1 })
    await cerrar(c)
  })

  it('ignora la consulta que no respeta el ritmo del equipo', async () => {
    const { ruta, x } = await puerto('luxpower-lxp', plantaEn('casa-hibrida', '2026-03-15', 12), {}, 1000)
    const c = await cliente(ruta, 19200)
    await c.readInputRegisters(0, 1)
    await expect(c.readInputRegisters(0, 1)).rejects.toMatchObject({ name: 'TransactionTimedOutError' })
    await espera(1000)
    expect((await c.readInputRegisters(0, 1)).data).toHaveLength(1)
    expect(x.cuentas.apuradas).toBe(1)
    await cerrar(c)
  })

  it('el de inyección no contesta de noche', async () => {
    const pl = plantaEn('casa-inyeccion', '2026-03-15', 22)
    const { ruta } = await puerto('huawei-sun2000', pl)
    const c = await cliente(ruta, 9600)
    await expect(c.readHoldingRegisters(32080, 2)).rejects.toMatchObject({ name: 'TransactionTimedOutError' })
    await cerrar(c)
  })

  it('las imperfecciones pierden respuestas o las dañan, y el CRC lo delata', async () => {
    const pl = plantaEn('casa-deye', '2026-03-15', 12)
    const [mudo, sucio] = await Promise.all([puerto('deye', pl, { perdidas: 1 }), puerto('deye', pl, { ruido: 1 })])
    const [a, b] = await Promise.all([cliente(mudo.ruta, 9600), cliente(sucio.ruta, 9600)])
    await Promise.all([expect(a.readHoldingRegisters(184, 1)).rejects.toThrow(), expect(b.readHoldingRegisters(184, 1)).rejects.toThrow()])
    await Promise.all([cerrar(a), cerrar(b)])
  })
})

describe('limpieza', () => {
  it('al cerrar no deja ni enlace ni socat', async () => {
    const { x, ruta } = await puerto('deye', plantaEn('casa-deye', '2026-03-15', 12))
    expect(existsSync(ruta)).toBe(true)
    await x.cerrar()
    expect(existsSync(ruta)).toBe(false)
    expect(execFileSync('ps', ['-eo', 'args']).toString()).not.toContain(ruta)
  })
})
