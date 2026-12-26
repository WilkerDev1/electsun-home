import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as dormir } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { MsgEquipo, MsgEstado, MsgEvento, MsgRespuesta, MsgTelemetria, tema } from '@electsun/contratos'
import type { TramaVista } from '@electsun/modbus'
import { cargarPerfiles } from '@electsun/perfiles'
import { Aedes } from 'aedes'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type AparatoFalso, BluezFalso, REAL } from '../../../packages/modbus/test/bluez.ts'
import { Esclavo, type OpcionesEsclavo } from '../../../packages/modbus/test/esclavo.ts'
import { imitar } from '../../../packages/modbus/test/imitadores.ts'
import { Agente, type OpcionesAgente } from '../src/agente.ts'
import { cargarIdentidad } from '../src/identidad.ts'

// Pase lo que pase, estas pruebas no pueden llegar al Bluetooth de verdad de la máquina.
const NINGUNO = process.env.DBUS_SYSTEM_BUS_ADDRESS = 'unix:path=/dev/null/ninguno'
const NODE = fileURLToPath(new URL('../node_modules/.bin/node', import.meta.url)), LINK = fileURLToPath(new URL('../src/index.ts', import.meta.url))
const ESQUEMAS = { estado: MsgEstado, equipo: MsgEquipo, telemetria: MsgTelemetria, evento: MsgEvento, respuesta: MsgRespuesta }
const perfiles = cargarPerfiles().filter((p) => p.id === 'weco-xts').map((p) => ({ ...p, comunicacion: { ...p.comunicacion, pausaMs: 5 } }))
/** El inversor inventado: su nombre acaba como su serie, igual que el de verdad. */
const NOMBRE = 'BLE000001', SERIE = 'WX00000000000001'
const hasta = (f: () => unknown, ms = 15_000) => vi.waitFor(() => { if (!f()) throw new Error('aún no') }, { timeout: ms, interval: 20 })

describe('Link por Bluetooth', () => {
  let dir: string, bz: BluezFalso, e: Esclavo, broker: Aedes, srv: Server, agente: Agente | null, msgs: { canal: string; m: any; t: number }[], dicho: string[], tramas: TramaVista[]
  const de = (canal: string) => msgs.filter((x) => x.canal === canal).map((x) => x.m)
  const veces = (que: string) => bz.llamadas.filter((x) => x.startsWith(que)).length
  const identidad = () => cargarIdentidad(join(dir, 'identidad.json'))

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'electsun-link-ble-'))
    msgs = []; dicho = []; tramas = []; agente = null
    broker = await Aedes.createBroker()
    broker.on('publish', (p) => { const canal = p.topic.split('/').at(-1) as keyof typeof ESQUEMAS; if (p.topic.startsWith('electsun/') && canal in ESQUEMAS) msgs.push({ canal, m: ESQUEMAS[canal].parse(JSON.parse(p.payload.toString())), t: Date.now() }) })
    srv = createServer(broker.handle)
    await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok))
  })
  afterEach(async () => {
    await agente?.parar()
    const raras = bz.llamadas.filter((x) => !/^(SetDiscoveryFilter|StartDiscovery|StopDiscovery|(Connect|Disconnect) BLE000001|(StartNotify|StopNotify) BLE000001 FF10\/FF12|WriteValue BLE000001 FF10\/FF11 0103[0-9a-f]{12})$/.test(x)), quedan = bz.conectados()
    process.env.DBUS_SYSTEM_BUS_ADDRESS = NINGUNO
    await bz.desmontar()
    await new Promise<void>((ok) => broker.close(() => srv.close(() => ok())))
    rmSync(dir, { recursive: true, force: true })
    // En ninguna prueba sale otra cosa que una lectura 03 por FF11, ni queda el inversor cogido.
    expect([raras, quedan]).toEqual([[], bz.ajeno ? 1 : 0])
  })
  async function arrancar(aparato: Partial<AparatoFalso> = {}, esclavo: Partial<OpcionesEsclavo> = {}, extra: Partial<OpcionesAgente> = {}) {
    e = new Esclavo({ registros: imitar(perfiles[0]!), funciones: [3], huecos: 'cero', ...esclavo })
    bz = await BluezFalso.montar([{ nombre: 'WN00000000', rssi: -40, servicios: REAL }, { nombre: NOMBRE, rssi: -61, servicios: REAL, inversor: e, ...aparato }])
    process.env.DBUS_SYSTEM_BUS_ADDRESS = bz.direccion
    agente = new Agente({
      identidad: identidad(), origen: 'emulado', destino: `ble:${NOMBRE}`, perfiles, mqtt: `mqtt://127.0.0.1:${(srv.address() as { port: number }).port}`, datos: dir, ritmoS: 2, graciaS: 0,
      bluetooth: { minimoS: 1, buscarMs: 300, conectarMs: 800, reposoMs: 20 }, aviso: (t) => dicho.push(t), mirar: (t) => tramas.push(t), ...extra,
    })
    agente.arrancar()
    return agente
  }

  it('conecta, lee, suelta y repite; quién es lo pregunta una vez, y la serie no sale por ningún lado', async () => {
    const a = await arrancar()
    await hasta(() => de('telemetria').length >= 1)
    await hasta(() => bz.conectados() === 0)
    const primera = e.peticiones.length
    await hasta(() => de('telemetria').length >= 3)
    expect(de('telemetria')[0]).toMatchObject({ fallidas: [], valores: { 'carga.potencia': 460, 'bateria.soc': 78, 'red.potencia': 60, 'energia.hoy.pv': 7.4, 'inversor.estado': 'en_red' } })
    expect(de('equipo')[0]).toMatchObject({ perfil: 'weco-xts', marca: 'WeCo', modelo: 'XTS-8K', serie: null, puerto: null })
    // 4 de identidad y 7 de datos la primera vez; después, solo las 7.
    expect([primera, (e.peticiones.length - primera) / (veces('Connect') - 1)]).toEqual([11, 7])
    expect(e.peticiones.every((p) => p.funcion === 3 && p.cantidad <= 40)).toBe(true)
    // Entre una vuelta y la siguiente el inversor queda libre, y pasan los segundos pedidos.
    const t = msgs.filter((x) => x.canal === 'telemetria').map((x) => x.t)
    for (let i = 1; i < t.length; i++) expect(t[i]! - t[i - 1]!).toBeGreaterThan(1500)
    expect(veces('Disconnect')).toBeGreaterThanOrEqual(veces('Connect') - 1)
    expect(a.vista()).toMatchObject({ fase: 'leyendo', adaptador: { ruta: 'bluetooth' }, equipo: { modelo: 'XTS-8K', serie: null } })
    expect(dicho.join('\n')).toMatch(/Vuelta 1: [\d.]+ s conectado/)
    // Ni entera, ni sus últimas cifras, ni dentro de una trama en hexadecimal.
    for (const x of [SERIE, NOMBRE, SERIE.slice(-6)]) expect([x, JSON.stringify([msgs, dicho, a.vista()]).includes(x)]).toEqual([x, false])
    expect(tramas.filter((x) => x.hex.includes(Buffer.from(SERIE.slice(-6)).toString('hex')) || (x.direccion <= 0x1a17 && x.direccion + x.cantidad > 0x1a10))).toEqual([])
    expect(tramas.length).toBeGreaterThan(10)
  }, 30_000)

  it('si se va la señal no publica nada, espera cada vez más, lo cuenta a la tercera, y al volver sigue', async () => {
    const a = await arrancar({}, {}, { ritmoS: 1 as number })
    await hasta(() => de('telemetria').length >= 1 && bz.conectados() === 0)
    bz.senal(NOMBRE)
    await dormir(300)
    const antes = de('telemetria').length, t0 = bz.llamadas.length
    await hasta(() => de('evento').length >= 1)
    expect(de('evento')[0]).toMatchObject({ tipo: 'comunicacion', codigo: 'inversor_sin_respuesta', texto: expect.stringMatching(/Sin alcance por Bluetooth/), activo: true })
    expect(a.vista().fase).toBe('no_contesta')
    expect(de('telemetria')).toHaveLength(antes)
    expect(bz.llamadas.slice(t0).filter((x) => /^(Connect|WriteValue)/.test(x))).toEqual([])
    // Lo último leído sigue en la ventana con su hora: se ve viejo, no nuevo ni a cero.
    expect(Date.parse(a.vista().valores['bateria.soc']!.ts)).toBeLessThan(Date.now() - 2500)
    bz.senal(NOMBRE, -70)
    await hasta(() => de('telemetria').length > antes)
    await hasta(() => de('evento').at(-1)!.activo === false)
    expect(a.vista().fase).toBe('leyendo')
  }, 40_000)

  it('si se corta a mitad, tira la vuelta entera y la siguiente va bien', async () => {
    await arrancar({ cortaEn: 14 })
    await hasta(() => dicho.some((x) => /a mitad: descarto/.test(x)))
    expect(de('telemetria')).toHaveLength(1)
    await hasta(() => de('telemetria').length >= 2)
    expect(de('evento')).toEqual([])
    for (const t of de('telemetria')) expect(t.fallidas).toEqual([])
  }, 30_000)

  it('si conecta pero calla, no lo confunde con falta de alcance', async () => {
    await arrancar({}, { callaCada: 1 }, { bluetooth: { minimoS: 0.2, buscarMs: 300, conectarMs: 800, reposoMs: 20 } })
    await hasta(() => dicho.some((x) => /conecta por Bluetooth, pero no contesta/.test(x)), 20_000)
    expect([de('telemetria'), de('equipo')]).toEqual([[], []])
  }, 30_000)

  it('si otro programa ya está conectado, ni lo usa ni lo corta', async () => {
    await arrancar({ yaConectado: true })
    await hasta(() => dicho.some((x) => /Otro programa de esta máquina/.test(x)))
    expect(bz.llamadas.filter((x) => /Connect|Disconnect|Write/.test(x))).toEqual([])
    bz.ajeno = true
  }, 20_000)

  it('un aparato cuya serie no acaba como su nombre no se da por bueno', async () => {
    const registros = imitar(perfiles[0]!)
    registros[3]![0x1a17] = 0x3939
    await arrancar({}, { registros })
    await hasta(() => dicho.some((x) => /no es como se esperaba/.test(x)))
    expect([de('telemetria'), de('equipo')]).toEqual([[], []])
  }, 20_000)

  it('nunca va más rápido que el mínimo, se le pida como se le pida; y las órdenes no abren conexiones', async () => {
    const a = await arrancar({}, {}, { ritmoS: 5, bluetooth: { buscarMs: 300, conectarMs: 800, reposoMs: 20 } })
    expect(a.vista().ritmoS).toBe(60)
    await hasta(() => de('telemetria').length >= 1 && bz.conectados() === 0)
    const antes = bz.llamadas.length
    const ordenar = (x: object) => new Promise<void>((ok) => broker.publish({ cmd: 'publish', topic: tema(identidad().linkId, 'orden'), payload: JSON.stringify({ v: 1, ts: new Date().toISOString(), ...x }), qos: 1, retain: false, dup: false }, () => ok()))
    await ordenar({ id: '00000000-0000-4000-8000-000000000001', orden: 'ritmo', segundos: 2 })
    await ordenar({ id: '00000000-0000-4000-8000-000000000002', orden: 'escaneo_profundo' })
    await ordenar({ id: '00000000-0000-4000-8000-000000000003', orden: 'identificar' })
    await hasta(() => de('respuesta').length === 3)
    expect(de('respuesta').map((x) => x.ok)).toEqual([true, false, true])
    await dormir(1500)
    expect(a.vista().ritmoS).toBe(60)
    expect(bz.llamadas.slice(antes)).toEqual([])
  }, 30_000)

  it('el programa entero: con Ctrl-C a mitad, aunque se insista, suelta antes de salir', async () => {
    e = new Esclavo({ registros: imitar(perfiles[0]!), funciones: [3], huecos: 'cero' })
    bz = await BluezFalso.montar([{ nombre: NOMBRE, rssi: -61, servicios: REAL, inversor: e }])
    const p = spawn(NODE, [LINK, '--origen', 'emulado', '--puerto', 'ble', '--ventana', '0'], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, DBUS_SYSTEM_BUS_ADDRESS: bz.direccion, DATOS_DIR: dir, MQTT_URL: `mqtt://127.0.0.1:${(srv.address() as { port: number }).port}`, CLAVE_ALTA: '', API_URL: 'http://127.0.0.1:1/api' },
    })
    let out = ''
    for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { out += d })
    const fin = once(p, 'exit')
    await hasta(() => e.peticiones.length >= 2, 25_000)
    for (let i = 0; i < 3; i++) { p.kill('SIGINT'); await dormir(50) }
    expect(await fin).toEqual([0, null])
    expect(bz.llamadas.at(-1)).toBe(`Disconnect ${NOMBRE}`)
    expect(out).not.toContain('000001')
  }, 40_000)

  it('al pararlo a mitad de una lectura, suelta el inversor', async () => {
    const a = await arrancar({}, { retrasoMs: 400 })
    await hasta(() => e.peticiones.length >= 2)
    expect(bz.conectados()).toBe(1)
    await a.parar()
    expect(bz.conectados()).toBe(0)
    expect(bz.llamadas.at(-1)).toBe(`Disconnect ${NOMBRE}`)
    expect(de('telemetria')).toEqual([])
  }, 20_000)
})
