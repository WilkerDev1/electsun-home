import { type ChildProcess, spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { type AparatoFalso, BluezFalso, REAL } from '../../../packages/modbus/test/bluez.ts'
import { Esclavo, type OpcionesEsclavo } from '../../../packages/modbus/test/esclavo.ts'
import { imitar } from '../../../packages/modbus/test/imitadores.ts'
import { PRIMER_CONTACTO } from '../src/pasos.ts'
import { XTS } from './xts.ts'

const NODE = fileURLToPath(new URL('../node_modules/.bin/node', import.meta.url)), LAB = fileURLToPath(new URL('../src/index.ts', import.meta.url))
const { sonda, identidad, datos, completa } = PRIMER_CONTACTO['weco-xts']!
const ORDEN = [sonda, ...identidad, ...datos.filter((p) => p.direccion !== sonda.direccion)].map((p) => `3:${p.direccion}+${p.cantidad}`)
const SUELTO = ['StopNotify BLE000000 FF10/FF12', 'Disconnect BLE000000']

/** El inversor de mentira con sus vecinos, y el laboratorio de verdad hablando con ese BlueZ y con ningún otro. */
async function montar(extra: Partial<AparatoFalso> = {}, esclavo: Partial<OpcionesEsclavo> = {}) {
  const e = new Esclavo({ registros: imitar(XTS), funciones: [3], ...esclavo })
  const bz = await BluezFalso.montar([{ nombre: 'WN00000000', rssi: -40, servicios: REAL }, { nombre: 'WB00000000', rssi: -45, servicios: REAL }, { nombre: 'BLE000000', rssi: -61, servicios: REAL, inversor: e, ...extra }])
  const carpeta = mkdtempSync(join(tmpdir(), 'electsun-ble-'))
  return {
    bz, e, carpeta,
    de: (que: string) => bz.llamadas.filter((x) => x.startsWith(que)),
    preguntas: () => e.peticiones.map((p) => `${p.funcion}:${p.direccion}+${p.cantidad}`),
    sesion: () => join(carpeta, readdirSync(carpeta).find((x) => /(contacto|completa)$/.test(x))!),
    async lab(args: string[], alSalir?: (p: ChildProcess, texto: string) => void) {
      const p = spawn(NODE, [LAB, ...args, '--carpeta', carpeta], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DBUS_SYSTEM_BUS_ADDRESS: bz.direccion } })
      let out = ''
      for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { out += d; alSalir?.(p, out) })
      const [codigo] = await once(p, 'exit') as [number]
      return { codigo, out }
    },
    async cerrar() {
      // Pase lo que pase en la prueba: solo se escribe en FF11 y solo se oye FF12, y no queda nada conectado.
      const raras = bz.llamadas.filter((x) => !/^(SetDiscoveryFilter|StartDiscovery|StopDiscovery|(Connect|Disconnect) BLE000000|(StartNotify|StopNotify) BLE000000 FF10\/FF12|WriteValue BLE000000 FF10\/FF11 0103[0-9a-f]{12})$/.test(x))
      const quedan = bz.conectados()
      await bz.desmontar()
      rmSync(carpeta, { recursive: true, force: true })
      expect([raras, quedan]).toEqual([[], 0])
    },
  }
}
const LEER = ['leer', '--puerto', 'ble', '--perfil', 'weco-xts', '--preguntar'], POR_NOMBRE = LEER.with(2, 'ble:BLE000000')

describe.concurrent('leer por Bluetooth', () => {
  it('sin permiso no se conecta; con él pregunta primero una cosa, luego el resto, guarda todo y suelta', async () => {
    const b = await montar()
    try {
      const sin = await b.lab(LEER.slice(0, -1))
      expect([sin.codigo, /No pregunto sin permiso/.test(sin.out)]).toEqual([2, true])
      expect(b.bz.llamadas).toEqual([])

      const r = await b.lab(LEER)
      expect([r.codigo, r.out]).toEqual([0, expect.stringMatching(/→ 01 03 13 1a 00 01 [\da-f]{2} [\da-f]{2}\n\s+← 01 03 02 05 0d /i)])
      expect(r.out).toMatch(/Modelo: XTS-8K/)
      expect(r.out).toMatch(/Carga de la batería\s+78 %/)
      expect(r.out).toMatch(/Tensión de red\s+129[.,]3 V/)
      expect(r.out).not.toContain('WX00000000000001')
      expect(b.preguntas()).toEqual(ORDEN)
      expect(b.de('Connect')).toEqual(['Connect BLE000000'])
      expect(b.bz.llamadas.slice(-2)).toEqual(SUELTO)
      // Con calma: al menos medio segundo entre preguntas.
      expect(Math.min(...b.e.peticiones.slice(1).map((p, i) => p.t - b.e.peticiones[i]!.t))).toBeGreaterThan(500)
      expect(readdirSync(b.sesion()).sort()).toEqual(['bus.jsonl', 'lectura.json', 'volcado.json'])
      expect(JSON.parse(readFileSync(join(b.sesion(), 'volcado.json'), 'utf8'))).toMatchObject({ completo: true, puerto: 'bluetooth', baudios: null, registros: { 3: { 8192: 78 } } })
      expect(readFileSync(join(b.sesion(), 'bus.jsonl'), 'utf8').match(/"tx"/g)).toHaveLength(ORDEN.length)
      expect(readFileSync(join(b.sesion(), 'bus.jsonl'), 'utf8') + r.out).not.toContain('BLE000000')
      expect(existsSync(join(b.carpeta, 'ultimo.json'))).toBe(false)
    } finally { await b.cerrar() }
  }, 60_000)

  it.each<[string, Partial<AparatoFalso>, Partial<OpcionesEsclavo>, RegExp]>([
    ['calla', {}, { callaCada: 1 }, /← nada\n[^]*Sin respuesta\. Era la primera/],
    ['contesta con el CRC mal', { estropea: (r) => Buffer.concat([r.subarray(0, -1), Buffer.from([r.at(-1)! ^ 1])]) }, {}, /← 01 03 02 [^]*no forman una respuesta válida\. Era la primera/],
    ['dice que no', {}, { registros: { 3: {} } }, /← 01 83 02 [^]*Era la primera/],
  ])('si a la primera %s, no hay segunda', async (_, extra, esclavo, dice) => {
    const b = await montar(extra, esclavo)
    try {
      const r = await b.lab(POR_NOMBRE)
      expect([r.codigo, r.out]).toEqual([2, expect.stringMatching(dice)])
      expect(b.de('WriteValue')).toHaveLength(1)
      expect(b.bz.llamadas.slice(-2)).toEqual(SUELTO)
      expect(existsSync(join(b.sesion(), 'volcado.json'))).toBe(true)
    } finally { await b.cerrar() }
  }, 40_000)

  it('la lectura completa: una pasada, bloques de 40 como mucho, y ni la serie ni la red del módulo', async () => {
    const b = await montar()
    try {
      const r = await b.lab([...POR_NOMBRE, '--todo'])
      expect([r.codigo, r.out]).toEqual([0, expect.stringMatching(/Lectura completa · 24 lecturas/)])
      expect(b.preguntas()).toEqual([sonda, ...completa].map((p) => `3:${p.direccion}+${p.cantidad}`))
      for (const p of completa) expect([p.que, p.cantidad <= 40, p.direccion + p.cantidad <= 0x1a10 || p.direccion >= 0x1a18, p.direccion + p.cantidad <= 0x3000]).toEqual([p.que, true, true, true])
      expect(b.sesion()).toMatch(/completa$/)
      expect(b.bz.llamadas.slice(-2)).toEqual(SUELTO)
    } finally { await b.cerrar() }
  }, 60_000)

  it('recorrer: zonas enteras en una pasada, solo con la 03, sin serie ni red del módulo, y suelta', async () => {
    const registros = imitar(XTS)
    for (let d = 0x7000; d < 0x7040; d++) registros[3]![d] = 7
    const b = await montar({}, { registros })
    try {
      const RECORRER = ['recorrer', '1A00-1A17', '3000-31FF', '7000-707F', '--puerto', 'ble:BLE000000', '--perfil', 'weco-xts']
      expect([(await b.lab(RECORRER)).codigo, b.bz.llamadas]).toEqual([2, []])
      const r = await b.lab([...RECORRER, '--preguntar'])
      expect([r.codigo, r.out]).toEqual([0, expect.stringMatching(/80 registros con \d+ preguntas[^]*Vacío: 7040-707F/)])
      expect(b.e.peticiones.filter((p) => p.funcion !== 3 || (p.direccion < 0x1a18 && p.direccion + p.cantidad > 0x1a10) || (p.direccion < 0x3200 && p.direccion + p.cantidad > 0x3000))).toEqual([])
      expect(b.bz.llamadas.slice(-2)).toEqual(SUELTO)
      const todo = readdirSync(join(b.carpeta, 'sueltas')).map((x) => readFileSync(join(b.carpeta, 'sueltas', x), 'utf8')).join('')
      expect(todo).not.toContain('BLE000000')
      // La segunda vez ya sabe qué está vacío.
      const antes = b.e.peticiones.length
      expect((await b.lab([...RECORRER, '--preguntar'])).out).toMatch(/1A00-1A0F  7000-703F/)
      expect(b.e.peticiones.slice(antes).filter((p) => p.direccion >= 0x7040)).toEqual([])
    } finally { await b.cerrar() }
  }, 60_000)

  it('si no tiene los servicios esperados, no pregunta ni se suscribe', async () => {
    const { FF10: _, ...otros } = REAL
    const b = await montar({ servicios: otros })
    try {
      const r = await b.lab(POR_NOMBRE)
      expect([r.codigo, r.out]).toEqual([1, expect.stringMatching(/No pruebo a ciegas/)])
      expect([b.de('WriteValue'), b.de('StartNotify')]).toEqual([[], []])
    } finally { await b.cerrar() }
  }, 40_000)

  it('si se corta la conexión a mitad, lo dice y guarda lo leído', async () => {
    const b = await montar({ cortaEn: 4 })
    try {
      expect((await b.lab(POR_NOMBRE)).codigo).not.toBe(0)
      expect(JSON.parse(readFileSync(join(b.sesion(), 'volcado.json'), 'utf8')).registros[3][0x131a]).toBe(1293)
    } finally { await b.cerrar() }
  }, 40_000)

  it('con Ctrl-C, aunque se pulse tres veces, suelta antes de salir', async () => {
    const b = await montar()
    try {
      let veces = 0
      const r = await b.lab(POR_NOMBRE, (p, t) => { if (/←/.test(t) && !veces) for (veces = 0; veces < 3; veces++) setTimeout(() => p.kill('SIGINT'), veces * 60) })
      expect(r.codigo).toBe(130)
      expect(b.bz.llamadas.slice(-2)).toEqual(SUELTO)
      expect(b.preguntas().length).toBeLessThan(5)
    } finally { await b.cerrar() }
  }, 40_000)

  it('mirar no pregunta nada, y las demás órdenes no van por aquí', async () => {
    const b = await montar()
    try {
      const r = await b.lab(['mirar', '--puerto', 'ble:BLE000000'])
      expect([r.codigo, r.out]).toEqual([0, expect.stringMatching(/FF10[^]*FF11 {2}read, write-without-response, write/)])
      expect(b.bz.llamadas.slice(-2)).toEqual(['Connect BLE000000', 'Disconnect BLE000000'])
      const antes = b.bz.llamadas.length
      for (const x of [['crudo', '3', '1'], ['volcar'], ['buscar'], ['escuchar'], ['vigilar']]) expect((await b.lab([...x, '--puerto', 'ble'])).out).toMatch(/Por Bluetooth solo/)
      expect(b.bz.llamadas).toHaveLength(antes)
    } finally { await b.cerrar() }
  }, 40_000)
})
