import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chmodSync, closeSync, constants, mkdtempSync, openSync, readFileSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs'
import { get } from 'node:http'
import { createServer, type Server } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { setTimeout as dormir } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { MsgEquipo, MsgEstado, MsgEvento, MsgRespuesta, MsgTelemetria, tema } from '@electsun/contratos'
import { construirPeticion } from '@electsun/modbus'
import { cargarPerfiles } from '@electsun/perfiles'
import { Aedes } from 'aedes'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Esclavo, esclavoEnPty, type ParPty, parPty } from '../../../packages/modbus/test/esclavo.ts'
import { imitar } from '../../../packages/modbus/test/imitadores.ts'
import { Agente } from '../src/agente.ts'
import { darDeAlta } from '../src/alta.ts'
import { Cola } from '../src/cola.ts'
import { cargarIdentidad, tomarTurno } from '../src/identidad.ts'
import { Alarmas, puertoUsb, VigiaRed } from '../src/inversor.ts'
import { salidaAInternet } from '../src/red.ts'
import { Ventana, type Vista } from '../src/ventana.ts'

const ESQUEMAS = { estado: MsgEstado, equipo: MsgEquipo, telemetria: MsgTelemetria, evento: MsgEvento, respuesta: MsgRespuesta }
const deye = cargarPerfiles().filter((p) => p.id === 'deye' || p.id === 'solis-s6-gr1p').map((p) => ({ ...p, comunicacion: { ...p.comunicacion, pausaMs: 2, esperaMs: 300 } }))
let dir: string
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'electsun-link-')) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

/** Broker de verdad en memoria. Todo lo que llega se valida contra el contrato. */
async function abrirBroker(puerto = 0) {
  const broker = await Aedes.createBroker()
  const msgs: { canal: string; m: any; qos: number; retain: boolean; llegado: number }[] = []
  // Como exige el servidor de verdad: cada Link entra con su propio nombre.
  broker.authenticate = (c, u, k, ok) => ok(null, /^EL-/.test(u ?? '') && c.id === u && (k?.length ?? 0) > 20)
  broker.on('publish', (p) => {
    const canal = p.topic.split('/').at(-1) as keyof typeof ESQUEMAS
    if (p.topic.startsWith('electsun/') && canal in ESQUEMAS) msgs.push({ canal, m: ESQUEMAS[canal].parse(JSON.parse(p.payload.toString())), qos: p.qos, retain: p.retain, llegado: Date.now() })
  })
  const srv: Server = createServer(broker.handle)
  await new Promise<void>((ok) => srv.listen(puerto, '127.0.0.1', ok))
  const de = (canal: string) => msgs.filter((x) => x.canal === canal).map((x) => x.m)
  return {
    broker, msgs, de, puerto: (srv.address() as { port: number }).port,
    ordenar: (linkId: string, orden: object) => new Promise<void>((ok) => broker.publish({ cmd: 'publish', topic: tema(linkId, 'orden'), payload: JSON.stringify({ v: 1, ts: new Date().toISOString(), ...orden }), qos: 1, retain: false, dup: false }, () => ok())),
    cerrar: () => new Promise<void>((ok) => broker.close(() => srv.close(() => ok()))),
  }
}
const hasta = (f: () => unknown, ms = 15_000) => vi.waitFor(() => { if (!f()) throw new Error('aún no') }, { timeout: ms, interval: 30 })

describe('Link contra un broker real y un inversor por pty', () => {
  let par: ParPty, e: Esclavo, bus: { cerrar(): Promise<void> }, agente: Agente, b: Awaited<ReturnType<typeof abrirBroker>>
  const identidad = () => cargarIdentidad(join(dir, 'identidad.json'))
  const crear = (extra = {}) => new Agente({ identidad: identidad(), origen: 'emulado', destino: join(dir, 'tty'), perfiles: deye, mqtt: `mqtt://127.0.0.1:${b.puerto}`, datos: dir, ritmoS: 0.1, reintentoMs: 200, graciaS: 0, ...extra })
  /** Como en la vida real, el puerto tiene un nombre fijo y detrás aparece un aparato nuevo. */
  const enchufar = async () => {
    par = await parPty()
    rmSync(join(dir, 'tty'), { force: true })
    const { symlinkSync } = await import('node:fs')
    symlinkSync(par.maestro, join(dir, 'tty'))
    bus = await esclavoEnPty(e, par.esclavo)
  }
  beforeEach(async () => { e = new Esclavo({ registros: imitar(deye[0]!) }); await enchufar(); b = await abrirBroker(); agente = crear() })
  afterEach(async () => { await agente.parar(); await bus.cerrar().catch(() => {}); par.cerrar(); await b.cerrar() })

  it('identifica, publica según el contrato y atiende órdenes', async () => {
    agente.arrancar()
    await hasta(() => b.de('telemetria').length >= 3)
    expect(b.de('estado')[0]).toMatchObject({ enLinea: true, plataforma: 'linux' })
    expect(b.de('equipo')[0]).toMatchObject({ origen: 'emulado', perfil: 'deye', marca: 'Deye', serie: '2600000008', puerto: { baudios: 9600, idModbus: 1 } })
    expect(b.msgs.filter((x) => x.canal === 'estado' || x.canal === 'equipo').every((x) => x.retain && x.qos === 1)).toBe(true)
    const [t] = b.de('telemetria')
    expect(t).toMatchObject({ origen: 'emulado', seq: 0, valores: { 'bateria.soc': 78, 'red.potencia': -200, 'inversor.estado': 'en_red' } })
    expect(Object.keys(t.valores).filter((k) => k.startsWith('identidad.'))).toEqual([])
    expect(JSON.stringify(b.de('telemetria'))).not.toContain('2600000008')

    const { linkId } = identidad(), id = [randomUUID(), randomUUID(), randomUUID()] as const
    await b.ordenar(linkId, { id: id[0], orden: 'escaneo_profundo' })
    await b.ordenar(linkId, { id: id[0], orden: 'escaneo_profundo' })
    await b.ordenar(linkId, { id: id[1], orden: 'ritmo', segundos: 2 })
    await b.ordenar(linkId, { orden: 'escribir', registro: 1 })
    await hasta(() => b.de('respuesta').length >= 2)
    const r = b.de('respuesta')
    expect(r.filter((x) => x.id === id[0])).toHaveLength(1)
    expect(r.find((x) => x.id === id[0])).toMatchObject({ ok: true, valores: { 'config.bateria.tipo': 'Litio', 'identidad.serie': '2600000008' } })
    await b.ordenar(linkId, { id: id[2], orden: 'identificar' })
    await hasta(() => b.de('respuesta').some((x) => x.id === id[2] && x.ok))
    expect(e.recibido.every((x) => x[1] === 3 || x[1] === 4)).toBe(true)
  }, 40_000)

  it('«identificar» no lo deja a oscuras: si ya busca o ya lee, no empieza de cero', async () => {
    const dicho: string[] = [], { linkId } = identidad(), id = [randomUUID(), randomUUID(), randomUUID()] as const
    const busquedas = () => dicho.filter((t) => t.startsWith('Buscando')).length
    await agente.parar()
    agente = crear({ aviso: (t: string) => dicho.push(t) })
    agente.arrancar()
    await hasta(() => dicho.includes('Conectado al servidor.'))
    await b.ordenar(linkId, { id: id[0], orden: 'identificar' })
    await hasta(() => b.de('respuesta').some((x) => x.id === id[0] && x.ok))
    await hasta(() => b.de('telemetria').length >= 2)
    const antes = b.de('equipo').length
    await b.ordenar(linkId, { id: id[1], orden: 'identificar' })
    await hasta(() => b.de('respuesta').some((x) => x.id === id[1] && x.ok))
    await hasta(() => b.de('equipo').length > antes)
    expect(busquedas()).toBe(1)
    // Si dejó de contestar, entonces sí: puede que haya otro equipo en el cable.
    e.o = { ...e.o, id: 9 }
    await hasta(() => dicho.includes('Empieza: Sin comunicación con el inversor'))
    e.o = { ...e.o, id: 1 }
    await b.ordenar(linkId, { id: id[2], orden: 'identificar' })
    await hasta(() => b.de('respuesta').some((x) => x.id === id[2] && x.ok))
    expect(busquedas()).toBe(2)
  }, 40_000)

  it('cuenta cómo está él, y el ritmo que se le pone sobrevive a un reinicio', async () => {
    const { linkId } = identidad()
    const nuevo = (extra = {}) => crear({ ritmoS: undefined, estadoS: 0.2, red: () => ({ red: 'wifi' as const, senal: -61 }), ...extra })
    await agente.parar()
    agente = nuevo()
    agente.arrancar()
    await hasta(() => b.de('estado').some((x) => x.fase === 'leyendo' && x.lecturas.buenas >= 1))
    const ultimo = () => b.de('estado').filter((x) => x.enLinea).at(-1)!
    expect(ultimo()).toMatchObject({ firmware: expect.any(String), red: 'wifi', senal: -61, ritmoS: 5, otroEquipo: false, via: 'rs485', adaptador: { puerto: join(dir, 'tty') }, lecturas: { fallidas: 0, ilegibles: 0 } })
    expect(ultimo().respuestaMs).toBeGreaterThanOrEqual(0)
    const id = randomUUID()
    await b.ordenar(linkId, { id, orden: 'ritmo', segundos: 2 })
    await hasta(() => b.de('respuesta').some((x) => x.id === id && x.ok))
    await hasta(() => ultimo().ritmoS === 2)

    await agente.parar()
    const antes = b.de('estado').length
    agente = nuevo()
    agente.arrancar()
    await hasta(() => b.de('estado').length > antes && ultimo().ritmoS === 2)
    // Dicho al arrancar, manda lo que se diga.
    await agente.parar()
    agente = nuevo({ ritmoS: 0.1 })
    agente.arrancar()
    await hasta(() => ultimo().ritmoS === 0.1)
  }, 40_000)

  it('«identificar» pedido por un técnico vuelve a buscar aunque el inversor conteste; y solo lee', async () => {
    const dicho: string[] = [], { linkId } = identidad(), id = randomUUID()
    await agente.parar()
    agente = crear({ aviso: (t: string) => dicho.push(t) })
    agente.arrancar()
    await hasta(() => b.de('telemetria').length >= 2)
    await b.ordenar(linkId, { id, orden: 'identificar', forzar: true })
    await hasta(() => b.de('respuesta').some((x) => x.id === id && x.ok))
    expect(dicho.filter((t) => t.startsWith('Buscando'))).toHaveLength(2)
    // De cero: no da por bueno el que recordaba.
    expect(e.peticiones.filter((p) => p.direccion === 183 && p.cantidad === 1)).toHaveLength(2)
    expect(e.recibido.every((x) => x[1] === 3 || x[1] === 4)).toBe(true)
  }, 40_000)

  /** Para las pruebas en que cambia lo que hay al otro lado del cable. */
  const conAvisos = async (extra: object = {}) => {
    const dicho: string[] = [], vistas: Vista[] = []
    await agente.parar()
    agente = crear({ aviso: (t: string) => dicho.push(t), alCambiar: () => vistas.push(agente.vista()), ...extra })
    agente.arrancar()
    return { dicho, vistas, busquedas: () => dicho.filter((t) => t.startsWith('Buscando')).length }
  }

  it('un inversor en otra dirección lo encuentra solo, después de probar la de fábrica', async () => {
    e.o = { ...e.o, id: 5 }
    const { vistas, busquedas } = await conAvisos()
    await hasta(() => b.de('telemetria').length >= 1, 40_000)
    expect(agente.vista()).toMatchObject({ busqueda: null, equipo: { perfil: 'deye', puerto: { idModbus: 5 } } })
    expect(busquedas()).toBe(2)
    const listas = vistas.flatMap((v) => (v.busqueda ? [v.busqueda.lista] : []))
    // La primera vuelta solo pregunta donde vienen de fábrica; la segunda empieza igual y sigue con las otras.
    expect(listas[0]!.every((d) => d.id === 1)).toBe(true)
    expect(listas.at(-1)!.slice(0, listas[0]!.length)).toEqual(listas[0])
    expect(listas.at(-1)!.some((d) => d.id === 5)).toBe(true)
    expect(e.recibido.every((x) => x[1] === 3 || x[1] === 4)).toBe(true)
  }, 60_000)

  it('callado un rato lo vuelve a buscar sin esperar veinte vueltas, y sigue diciendo de quién son los valores', async () => {
    const { busquedas } = await conAvisos({ silencioS: 1 })
    await hasta(() => b.de('telemetria').length >= 2)
    const antes = agente.vista().equipo!
    e.o = { ...e.o, callaCada: 1 }
    await hasta(() => busquedas() === 2, 8000)
    const v = agente.vista()
    expect(v.equipo).toMatchObject({ perfil: 'deye', serie: antes.serie })
    expect(Date.parse(v.equipo!.visto)).toBeLessThan(Date.now() - 900)
    expect(v.valores['bateria.soc']).toBeDefined()
    e.o = { ...e.o, callaCada: 0 }
    const n = b.de('telemetria').length
    await hasta(() => b.de('telemetria').length > n, 30_000)
  }, 60_000)

  it('un corte corto no lo hace buscar de nuevo: comprueba que es el mismo y sigue', async () => {
    const { busquedas } = await conAvisos()
    await hasta(() => b.de('telemetria').length >= 2)
    e.o = { ...e.o, callaCada: 1 }
    await hasta(() => agente.vista().vueltas.mudas >= 2)
    e.o = { ...e.o, callaCada: 0 }
    const n = b.de('telemetria').length
    await hasta(() => b.de('telemetria').length > n + 1)
    expect(busquedas()).toBe(1)
  }, 40_000)

  /** Las pruebas de reconocer a un Deye son lecturas de un solo registro; para leerlo se pide por bloques. */
  const sueltas = (desde: number) => e.peticiones.slice(desde).filter((p) => p.cantidad === 1).length
  it('si se corta el cable, al volver le basta la serie para saber que es el mismo; si es otro igual, se nota', async () => {
    const { busquedas } = await conAvisos()
    await hasta(() => b.de('telemetria').length >= 2)
    expect(sueltas(0)).toBeGreaterThan(3)
    const cortar = async () => { await bus.cerrar(); par.cerrar(); await hasta(() => agente.vista().fase !== 'leyendo'); const n = e.peticiones.length; await enchufar(); return n }
    let desde = await cortar(), n = b.de('telemetria').length
    await hasta(() => b.de('telemetria').length >= n + 2)
    expect(e.peticiones[desde]).toMatchObject({ funcion: 3, direccion: 3, cantidad: 5 })
    expect(sueltas(desde)).toBe(0)
    expect(b.de('equipo').at(-1)).toEqual({ ...b.de('equipo')[0], ts: expect.any(String) })
    // También recién arrancado.
    await agente.parar()
    desde = e.peticiones.length
    agente = crear()
    n = b.de('telemetria').length
    agente.arrancar()
    await hasta(() => b.de('telemetria').length >= n + 2)
    expect(sueltas(desde)).toBe(0)
    // Con otra serie es otro: se reconoce desde cero y se cuenta.
    desde = await cortar()
    ;[0x3236, 0x3030, 0x3030, 0x3039, 0x3939].forEach((x, i) => { e.o.registros[3]![3 + i] = x })
    await hasta(() => b.de('equipo').at(-1)?.serie === '2600000999')
    expect(sueltas(desde)).toBeGreaterThan(3)
    expect(busquedas()).toBeGreaterThanOrEqual(2)
  }, 60_000)

  it('otro equipo del mismo modelo se distingue por la serie', async () => {
    const { busquedas } = await conAvisos({ lentaS: 0.5 })
    await hasta(() => b.de('telemetria').length >= 2)
    // 2600000999
    ;[0x3236, 0x3030, 0x3030, 0x3039, 0x3939].forEach((x, i) => { e.o.registros[3]![3 + i] = x })
    // Lo que llega al servidor va un momento detrás de lo que ya sabe el Link.
    await hasta(() => b.de('equipo').at(-1)?.serie === '2600000999')
    expect(agente.vista().equipo).toMatchObject({ perfil: 'deye', serie: '…0999' })
    expect(busquedas()).toBe(2)
  }, 40_000)

  it('si pasan el cable a un inversor de otra marca, no cuenta lo que lee con el mapa del anterior', async () => {
    const perfiles = cargarPerfiles().filter((p) => p.id === 'deye' || p.id === 'luxpower-sna').map((p) => ({ ...p, comunicacion: { ...p.comunicacion, pausaMs: 2, esperaMs: 300 } }))
    const { busquedas } = await conAvisos({ perfiles })
    await hasta(() => b.de('telemetria').length >= 2)
    // Contesta a todo, como algunos equipos: con el mapa de Deye se leería la calle a cero.
    e.o = { ...e.o, huecos: 'cero', registros: imitar(perfiles.find((p) => p.id === 'luxpower-sna')!) }
    await hasta(() => agente.vista().equipo?.perfil === 'luxpower-sna', 30_000)
    const n = b.de('telemetria').length
    await hasta(() => b.de('telemetria').length >= n + 3)
    expect(b.de('evento').filter((x) => x.codigo === 'sin_red')).toEqual([])
    expect(b.de('telemetria').map((x) => x.valores['red.tension']).filter((v) => v !== undefined && v < 100)).toEqual([])
    expect(busquedas()).toBe(2)
  }, 60_000)

  it('una alarma avisa al aparecer y al irse, no en cada lectura', async () => {
    agente.arrancar()
    await hasta(() => b.de('telemetria').length >= 2)
    e.o.registros[3]![104] = 1 << 7
    await hasta(() => b.de('evento').length >= 1)
    const n = b.de('telemetria').length
    await hasta(() => b.de('telemetria').length >= n + 4)
    expect(b.de('evento')).toMatchObject([{ tipo: 'falla', codigo: 'F24', texto: 'Aislamiento FV bajo', activo: true }])
    e.o.registros[3]![104] = 0
    await hasta(() => b.de('evento').length >= 2)
    expect(b.de('evento')[1]).toMatchObject({ codigo: 'F24', activo: false })
  }, 40_000)

  it('sin servidor guarda en disco, y al volver lo entrega en orden y sin huecos', async () => {
    agente.arrancar()
    await hasta(() => b.de('telemetria').length >= 2)
    const antes = b.de('telemetria')
    const { puerto } = b
    await b.cerrar()
    await new Promise((ok) => setTimeout(ok, 1500))
    b = await abrirBroker(puerto)
    /** Lo que llega bastante después de medirse viene de la cola. */
    const atrasados = () => b.msgs.filter((x) => x.canal === 'telemetria' && x.llegado - Date.parse(x.m.ts) > 700).map((x) => x.m.seq as number)
    await hasta(() => b.de('estado').at(-1)?.enCola === 0 && atrasados().length > 5)
    expect(atrasados()).toEqual([...atrasados()].sort((x, y) => x - y))
    const seqs = new Set([...antes, ...b.de('telemetria')].map((x) => x.seq as number))
    expect(Array.from({ length: Math.max(...seqs) + 1 }, (_, i) => i).filter((i) => !seqs.has(i))).toEqual([])
  }, 40_000)

  it('si el servidor lo rechaza porque aún no está dado de alta, insiste', async () => {
    let alta = false
    b.broker.authenticate = (_c, _u, _k, ok) => (alta ? ok(null, true) : ok(Object.assign(new Error('no'), { returnCode: 4 as const }), false))
    agente.arrancar()
    await new Promise((ok) => setTimeout(ok, 500))
    expect(b.msgs).toEqual([])
    alta = true
    await hasta(() => b.de('telemetria').length >= 1)
  }, 20_000)

  it('si se desenchufa el USB lo cuenta y se recupera solo', async () => {
    agente.arrancar()
    await hasta(() => b.de('telemetria').length >= 2)
    await bus.cerrar(); par.cerrar()
    await hasta(() => b.de('evento').some((x) => x.tipo === 'comunicacion' && x.activo))
    const n = b.de('telemetria').length
    await enchufar()
    await hasta(() => b.de('telemetria').length > n + 1)
    expect(b.de('evento').at(-1)).toMatchObject({ tipo: 'comunicacion', activo: false })
  }, 40_000)

  it('si el Link muere de golpe, el broker publica su última voluntad', async () => {
    agente.arrancar()
    await hasta(() => b.de('estado').length >= 1)
    for (const c of Object.values((b.broker as unknown as { clients: Record<string, { conn: { destroy(): void } }> }).clients)) c.conn.destroy()
    await hasta(() => b.de('estado').some((x) => x.enLinea === false))
  }, 20_000)

  const eventos = (codigo: string) => b.de('evento').filter((x) => x.codigo === codigo)
  /** Para el Link y arranca otro con la misma carpeta, como tras un reinicio de la máquina. */
  const reiniciar = async () => { await agente.parar(); agente = crear(); agente.arrancar() }

  it('tras reiniciar cuenta también el fin de lo que dejó de estar (apagón y comunicación)', async () => {
    const tension = [150, 151].map((d) => e.o.registros[3]![d]!)
    agente.arrancar()
    await hasta(() => b.de('telemetria').length >= 2)
    for (const d of [150, 151]) e.o.registros[3]![d] = 0
    await hasta(() => eventos('sin_red').length === 1)
    expect(eventos('sin_red')[0]).toMatchObject({ activo: true, clase: 'red', asunto: 'apagon' })
    await bus.cerrar()
    await hasta(() => eventos('inversor_sin_respuesta').length === 1)
    expect(eventos('inversor_sin_respuesta')[0]).toMatchObject({ activo: true, clase: 'comunicacion' })
    await agente.parar()
    ;[150, 151].forEach((d, i) => { e.o.registros[3]![d] = tension[i]! })
    bus = await esclavoEnPty(e, par.esclavo)
    agente = crear(); agente.arrancar()
    await hasta(() => eventos('sin_red').some((x) => !x.activo) && eventos('inversor_sin_respuesta').some((x) => !x.activo))
  }, 40_000)

  it('lo que sigue activo se vuelve a contar, con su hora de inicio: al rato, al reconectar y tras reiniciar', async () => {
    await agente.parar()
    agente = crear({ repetirS: 0.3 })
    agente.arrancar()
    await hasta(() => b.de('telemetria').length >= 2)
    e.o.registros[3]![104] = 1 << 7
    await hasta(() => eventos('F24').length >= 3)
    const [primero, ...resto] = eventos('F24')
    expect(primero).toMatchObject({ activo: true, clase: 'equipo', asunto: 'otro' })
    for (const x of resto) expect(x).toEqual({ ...primero, repetido: true })
    const { puerto } = b
    await b.cerrar()
    b = await abrirBroker(puerto)
    await hasta(() => eventos('F24').length >= 1)
    await agente.parar()
    await b.cerrar()
    b = await abrirBroker(puerto)
    agente = crear(); agente.arrancar()
    await hasta(() => eventos('F24').length >= 1)
    expect(eventos('F24')[0]).toEqual({ ...primero, repetido: true })
    e.o.registros[3]![104] = 0
    await hasta(() => eventos('F24').some((x) => !x.activo))
    const n = eventos('F24').length
    await new Promise((ok) => setTimeout(ok, 800))
    expect(eventos('F24')).toHaveLength(n)
  }, 40_000)

  it('la ventana enseña lo que lee, cada trama y lo que pasa, y no deja cambiar nada', async () => {
    await agente.parar()
    const ventana: Ventana = new Ventana({ vista: () => agente.vista(), perfil: () => agente.perfil })
    const url = `http://127.0.0.1:${await ventana.abrir(0)}`
    const ver = async (): Promise<Vista> => (await fetch(`${url}/estado`)).json() as Promise<Vista>
    const corte = new AbortController()
    try {
      agente = crear({ alCambiar: () => ventana.cambio(), mirar: (t: Parameters<Ventana['trama']>[0]) => ventana.trama(t) })
      expect((await ver()).fase).toBe('arrancando')
      expect((await fetch(`${url}/perfil`)).status).toBe(404)
      const vivo = await fetch(`${url}/vivo`, { signal: corte.signal })
      let oido = ''
      void (async () => { for await (const t of vivo.body!) oido += Buffer.from(t as Uint8Array).toString() })().catch(() => {})
      agente.arrancar()
      await hasta(() => agente.vista().vueltas.buenas >= 2)
      const v = await ver()
      expect(v).toMatchObject({ fase: 'leyendo', origen: 'emulado', equipo: { perfil: 'deye', marca: 'Deye' }, vueltas: { mudas: 0 } })
      expect(v.equipo!.serie).toMatch(/^….{4}$/)
      // Lo de buscar no cuenta: es de cómo se habla con el que se encontró. Por cable no hay señal que medir.
      expect(v.enlace).toMatchObject({ via: 'cable', desde: expect.any(String), cortes: 0, senal: null, preguntas: { ilegibles: 0 }, msPregunta: { ultimo: expect.any(Number) } })
      expect(v.enlace!.reciente.length).toBeGreaterThanOrEqual(2)
      for (const x of v.enlace!.reciente) expect([x.hechas > 0, x.contestadas]).toEqual([true, x.hechas])
      expect(v.maquina).toMatchObject({ arranque: expect.any(String) })
      expect(v.valores['bateria.soc']).toMatchObject({ valor: b.de('telemetria').at(-1).valores['bateria.soc'] })
      expect(Object.keys(v.valores).some((k) => k.startsWith('identidad.'))).toBe(false)
      expect(((await (await fetch(`${url}/perfil`)).json()) as { id: string }).id).toBe('deye')
      // Las tramas llegan enteras y en pares, también las de la búsqueda.
      await hasta(() => (oido.match(/event: trafico/g)?.length ?? 0) >= 2)
      const tramas = oido.split('\n\n').filter((x) => x.startsWith('event: trafico')).flatMap((x) => JSON.parse(x.split('data: ')[1]!))
      expect(tramas[0]).toMatchObject({ sentido: 'rx', baudios: 9600 })
      expect(tramas.filter((t) => t.sentido === 'rx').every((t) => ['03', '04'].includes(t.hex.slice(2, 4)))).toBe(true)
      const i = tramas.findIndex((t) => t.sentido === 'tx' && !t.nota)
      expect(tramas[i].hex).toHaveLength((5 + tramas[i].cantidad * 2) * 2)
      expect(tramas[i - 1]).toMatchObject({ sentido: 'rx', direccion: tramas[i].direccion })
      // Solo se mira, y solo desde aquí.
      expect((await fetch(`${url}/estado`, { method: 'POST', body: '{}' })).status).toBe(405)
      const ajeno = await new Promise<number>((ok, no) => { get(`${url}/estado`, { headers: { host: 'malo.example' } }, (r) => { r.resume(); ok(r.statusCode!) }).on('error', no) })
      expect(ajeno).toBe(403)
      // El inversor calla: lo último se queda con su hora, y se dice.
      await bus.cerrar()
      await hasta(() => agente.vista().fase !== 'leyendo')
      const mudo = agente.vista()
      expect(mudo.valores['bateria.soc']!.ts <= mudo.ts).toBe(true)
      await hasta(() => agente.vista().enlace!.desde === null)
      expect(agente.vista().enlace!.cortes).toBe(1)
      await hasta(() => ['no_contesta', 'sin_adaptador', 'buscando'].includes(agente.vista().fase))
    } finally { corte.abort(); await ventana.cerrar() }
  }, 40_000)

  it('el de inyección callado de noche está dormido, no averiado; de día sí es un fallo', async () => {
    let hora = 22
    await agente.parar()
    const duerme = deye.map((p) => ({ ...p, comunicacion: { ...p.comunicacion, duermeSinSol: true } }))
    e.o.registros[3]![186] = e.o.registros[3]![187] = 0
    const nuevo = () => crear({ perfiles: duerme, ahora: () => new Date(Date.UTC(2026, 0, 15, hora + 4)) })
    agente = nuevo(); agente.arrancar()
    await hasta(() => b.de('telemetria').length >= 2)
    await bus.cerrar()
    await hasta(() => b.de('estado').at(-1)?.inversorDormido === true)
    // También si el Link arranca de noche y aún no ha hablado con nadie.
    await agente.parar()
    agente = nuevo(); agente.arrancar()
    await hasta(() => b.de('estado').at(-1)?.inversorDormido === true)
    expect(eventos('inversor_sin_respuesta')).toEqual([])
    hora = 12
    await hasta(() => eventos('inversor_sin_respuesta').length === 1)
    expect(b.de('estado').at(-1)).toMatchObject({ inversorDormido: false })
    bus = await esclavoEnPty(e, par.esclavo)
    await hasta(() => eventos('inversor_sin_respuesta').length === 2)
  }, 40_000)

  /** Otro equipo que pregunta por el mismo cable, como un dongle: se ven sus preguntas y las respuestas que recibe. */
  const intruso = () => {
    const puerto = openSync(par.esclavo, constants.O_WRONLY | constants.O_NOCTTY)
    const trama = construirPeticion({ id: 1, funcion: 3, direccion: 500, cantidad: 4 })
    const reloj = setInterval(() => writeSync(puerto, trama), 70)
    return () => { clearInterval(reloj); closeSync(puerto) }
  }
  it('si otro equipo ya pregunta, no transmite; cuando se va, empieza', async () => {
    const quitar = intruso()
    const dichos: string[] = []
    agente = crear({ escuchaS: 0.4, aviso: (t: string) => dichos.push(t) }); agente.arrancar()
    await hasta(() => b.de('evento').some((x) => x.activo && x.texto === 'Otro equipo pregunta por el mismo cable'))
    expect(e.recibido).toEqual([])
    expect(dichos.join()).toContain('No pregunto para no estorbar')
    quitar()
    await hasta(() => b.de('telemetria').length >= 2)
    expect(b.de('evento').at(-1)).toMatchObject({ tipo: 'comunicacion', activo: false })
  }, 40_000)
  it('si aparece mientras lee, descarta lo mezclado y suelta el cable', async () => {
    agente = crear({ escuchaS: 0.4 }); agente.arrancar()
    await hasta(() => b.de('telemetria').length >= 2)
    const quitar = intruso()
    await hasta(() => b.de('evento').some((x) => x.activo && x.texto === 'Otro equipo pregunta por el mismo cable'))
    await dormir(300)
    const n = e.recibido.length, lecturas = b.de('telemetria').length
    await dormir(700)
    expect(e.recibido.length).toBe(n)
    expect(b.de('telemetria').length).toBe(lecturas)
    quitar()
    await hasta(() => b.de('telemetria').length > lecturas)
  }, 40_000)
  it('sin servidor y sin poder escribir en disco, lo dice una vez y sigue leyendo', async () => {
    const dichos: string[] = []
    agente = crear({ aviso: (t: string) => dichos.push(t) }); agente.arrancar()
    await hasta(() => b.de('telemetria').length >= 2)
    const { puerto } = b
    await b.cerrar()
    const carpetas = [join(dir, 'cola'), dir]
    for (const c of carpetas) chmodSync(c, 0o500)
    try {
      const n = e.peticiones.length
      await hasta(() => dichos.some((t) => t.startsWith('No puedo guardar en el disco')))
      await hasta(() => e.peticiones.length > n + 20)
      expect(dichos.filter((t) => t.startsWith('No puedo guardar en el disco'))).toHaveLength(1)
    } finally { for (const c of carpetas) chmodSync(c, 0o700) }
    b = await abrirBroker(puerto)
    await hasta(() => b.de('telemetria').length >= 2)
  }, 40_000)

  it('lo que el servidor no confirma no se da por entregado', async () => {
    let falla = false
    const guardados = new Set<number>()
    // La base caída: se corta antes de confirmar. En aedes eso solo se puede al autorizar: el acuse sale antes que «published».
    b.broker.authorizePublish = (_c, p, listo) => {
      if (!p.topic.endsWith('/telemetria')) return listo()
      if (falla) return listo(new Error('sin base de datos'))
      guardados.add(JSON.parse(p.payload.toString()).seq)
      listo()
    }
    agente.arrancar()
    await hasta(() => guardados.size >= 2)
    falla = true
    await new Promise((ok) => setTimeout(ok, 1500))
    falla = false
    await hasta(() => { const max = Math.max(...guardados); return max > 8 && Array.from({ length: max }, (_, i) => i).every((i) => guardados.has(i)) }, 20_000)
  }, 40_000)
})

describe('el programa', () => {
  it('un segundo Link con la misma identidad no arranca, y lo explica', async () => {
    const b = await abrirBroker()
    const link = () => {
      const p = spawn(fileURLToPath(new URL('../node_modules/.bin/node', import.meta.url)), [fileURLToPath(new URL('../src/index.ts', import.meta.url)), '--origen', 'emulado', '--puerto', join(dir, 'nada')], {
        env: { ...process.env, DATOS_DIR: dir, MQTT_URL: `mqtt://127.0.0.1:${b.puerto}`, CLAVE_ALTA: '' },
      })
      const x = { p, out: '' }
      p.stdout.on('data', (d) => { x.out += d }); p.stderr.on('data', (d) => { x.out += d })
      return x
    }
    const uno = link()
    let dos: ReturnType<typeof link> | undefined
    try {
      await hasta(() => /Conectado al servidor/.test(uno.out))
      dos = link()
      const [codigo] = await once(dos.p, 'exit')
      expect(codigo).toBe(1)
      expect(dos.out).toMatch(/Ya hay otro Link en marcha/)
      expect(uno.p.exitCode).toBeNull()
    } finally {
      dos?.p.kill('SIGKILL')
      uno.p.kill('SIGTERM')
      await once(uno.p, 'exit')
      await b.cerrar()
    }
  }, 30_000)
})

describe('piezas', () => {
  it('la identidad se crea una vez, es privada y no se reemplaza si se daña', () => {
    const f = join(dir, 'identidad.json'), a = cargarIdentidad(f)
    expect(a).toMatchObject({ linkId: expect.stringMatching(/^EL-[A-Z0-9]{4}-[A-Z0-9]{4}$/), codigo: expect.stringMatching(/^\d{6}$/) })
    expect(cargarIdentidad(f)).toEqual(a)
    expect(statSync(f).mode & 0o777).toBe(0o600)
    writeFileSync(f, '{')
    expect(() => cargarIdentidad(f)).toThrow('dañado')
    expect(readFileSync(f, 'utf8')).toBe('{')
  })
  it('la cola respeta el orden y el tope, sobrevive a un reinicio y a una línea a medias', async () => {
    const d = join(dir, 'cola'), c = new Cola(d, 30, 10)
    for (let i = 0; i < 45; i++) c.meter({ canal: 'telemetria', carga: String(i) })
    writeFileSync(join(d, '000000005.jsonl'), readFileSync(join(d, '000000005.jsonl'), 'utf8') + '{"canal":')
    const otra = new Cola(d, 30, 10)
    otra.meter({ canal: 'evento', carga: 'fin' })
    const v: string[] = []
    expect(await otra.vaciar(async (p) => { v.push(p.carga); return v.length < 5 })).toBe(false)
    v.length = 0
    expect(await otra.vaciar(async (p) => { v.push(p.carga); return true })).toBe(true)
    expect(v).toEqual([...Array.from({ length: v.length - 1 }, (_, i) => String(46 - v.length + i)), 'fin'])
    expect(v.length).toBeGreaterThanOrEqual(16)
    expect(otra.largo).toBe(0)
  })
  it('un fallo de lectura no apaga una alarma', () => {
    const p = deye[0]!, base = { valores: {}, fallidas: [], ausentes: [], motivos: {}, huboRespuesta: true }
    const a = new Alarmas()
    expect(a.revisar({ ...base, avisos: [{ tipo: 'falla', codigo: 'F24', texto: 'x', gravedad: 'critica', clase: 'equipo', asunto: 'otro', registro: 'falla.2' }], avisosLeidos: ['falla.2'] }, p)).toHaveLength(1)
    const tras = new Alarmas(a.lista)
    expect(tras.revisar({ ...base, avisos: [], avisosLeidos: [] }, p)).toEqual([])
    expect(tras.revisar({ ...base, avisos: [], avisosLeidos: ['falla.2'] }, p)).toMatchObject([{ codigo: 'F24', activo: false }])
  })
  it('recién arrancado espera al inversor antes de dar la comunicación por perdida', async () => {
    const b = await abrirBroker()
    const a = new Agente({ identidad: cargarIdentidad(join(dir, 'identidad.json')), origen: 'emulado', destino: join(dir, 'nada'), perfiles: deye, mqtt: `mqtt://127.0.0.1:${b.puerto}`, datos: dir, reintentoMs: 100, graciaS: 1 })
    a.arrancar()
    await new Promise((ok) => setTimeout(ok, 500))
    expect(b.de('evento')).toEqual([])
    await hasta(() => b.de('evento').length === 1)
    await a.parar()
    await b.cerrar()
  })
  it('solo elige solo un conversor conocido; otro USB con puerto lo nombra y no lo toca', () => {
    const a = (ruta: string, conversor: boolean) => ({ ruta, conductor: '', chip: 'X', conversor })
    expect(puertoUsb([a('/dev/ttyUSB0', true), a('/dev/ttyACM0', false)])).toEqual({ ruta: '/dev/ttyUSB0' })
    expect(puertoUsb([a('/dev/ttyACM0', false)])).toEqual({ ruta: null, dudoso: '/dev/ttyACM0 (X)' })
    expect(puertoUsb([])).toEqual({ ruta: null })
  })
  it('el turno de un Link que murió no estorba', () => {
    const f = join(dir, 'turno')
    writeFileSync(f, '999999999 123')
    expect(tomarTurno(f)).toBe(true)
    expect(tomarTurno(f)).toBe(false)
  })
  it('el apagón necesita dos lecturas y sin dato no se opina', () => {
    const v = new VigiaRed()
    expect([120, 120, 0, undefined, 0, 0, 120, 120].map((x) => v.revisar(x)?.activo ?? null)).toEqual([null, null, null, null, true, null, null, false])
  })
  it('el alta manda la clave en la cabecera y distingue lo que no tiene arreglo', async () => {
    const i = cargarIdentidad(join(dir, 'i.json')), f = vi.spyOn(globalThis, 'fetch'), s = new AbortController().signal
    f.mockResolvedValueOnce(Response.json({ linkId: i.linkId }))
    expect(await darDeAlta('http://api', 'secreta', i, s)).toMatchObject({ ok: true })
    expect(f.mock.calls[0]).toMatchObject(['http://api/links/alta', { method: 'POST', headers: { 'x-clave-alta': 'secreta' }, body: JSON.stringify(i) }])
    f.mockResolvedValueOnce(Response.json({ mensaje: 'Alta no permitida.' }, { status: 403 }))
    expect(await darDeAlta('http://api', 'mala', i, s)).toEqual({ ok: false, definitivo: true, motivo: 'Alta no permitida.' })
    // Otro equipo ya tiene este identificador: insistir no lo arregla.
    f.mockResolvedValueOnce(Response.json({ mensaje: 'Ese equipo ya existe.' }, { status: 409 }))
    expect(await darDeAlta('http://api', 'x', i, s)).toMatchObject({ ok: false, definitivo: true })
    f.mockRejectedValueOnce(new Error('caída'))
    expect(await darDeAlta('http://api', 'x', i, s)).toMatchObject({ ok: false, definitivo: false })
    f.mockRestore()
  })
})

describe('por dónde sale a internet', () => {
  const montar = async (interfaz: string, o: { inalambrica?: boolean; tipo?: string } = {}) => {
    const { mkdirSync } = await import('node:fs')
    const interfaces = join(dir, 'net')
    mkdirSync(join(interfaces, interfaz, ...(o.inalambrica ? ['wireless'] : [])), { recursive: true })
    writeFileSync(join(interfaces, interfaz, 'uevent'), `INTERFACE=${interfaz}\n${o.tipo ? `DEVTYPE=${o.tipo}\n` : ''}`)
    writeFileSync(join(dir, 'route'), 'Iface\tDestination\tGateway\tFlags\tRefCnt\tUse\tMetric\tMask\n'
      + `otra0\t00000000\t0101A8C0\t0003\t0\t0\t900\t00000000\n${interfaz}\t00000000\t0101A8C0\t0003\t0\t0\t100\t00000000\n`)
    writeFileSync(join(dir, 'wireless'), 'Inter-| sta-|   Quality\n face | tus | link level noise\n  wlan0: 0000   54.  -56.  -256        0      0      0      0      0        0\n')
    return salidaAInternet({ rutas: join(dir, 'route'), interfaces, inalambrico: join(dir, 'wireless') })
  }
  it('por Wi-Fi, con su señal si el sistema la da', async () => {
    expect(await montar('wlan0', { inalambrica: true })).toEqual({ red: 'wifi', senal: -56 })
    expect(await montar('wlp2s0', { inalambrica: true })).toEqual({ red: 'wifi' })
  })
  it('por cable o por red móvil, sin señal inventada', async () => {
    expect(await montar('enp1s0')).toEqual({ red: 'ethernet' })
    expect(await montar('wwan0')).toEqual({ red: 'movil' })
    expect(await montar('usb0', { tipo: 'wwan' })).toEqual({ red: 'movil' })
  })
  it('sin ruta por defecto no dice nada', () => {
    expect(salidaAInternet({ rutas: join(dir, 'no-hay'), interfaces: dir, inalambrico: dir })).toEqual({})
  })
})
