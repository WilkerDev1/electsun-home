import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { MsgEquipo, MsgEstado, MsgEvento, MsgRespuesta, MsgTelemetria, tema } from '@electsun/contratos'
import { cargarPerfiles } from '@electsun/perfiles'
import { Aedes } from 'aedes'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Esclavo, esclavoEnPty, type ParPty, parPty } from '../../../packages/modbus/test/esclavo.ts'
import { imitar } from '../../../packages/modbus/test/imitadores.ts'
import { Agente } from '../src/agente.ts'
import { darDeAlta } from '../src/alta.ts'
import { Cola } from '../src/cola.ts'
import { cargarIdentidad } from '../src/identidad.ts'
import { Alarmas, VigiaRed } from '../src/inversor.ts'

const ESQUEMAS = { estado: MsgEstado, equipo: MsgEquipo, telemetria: MsgTelemetria, evento: MsgEvento, respuesta: MsgRespuesta }
const deye = cargarPerfiles().filter((p) => p.id === 'deye' || p.id === 'solis-s6-gr1p').map((p) => ({ ...p, comunicacion: { ...p.comunicacion, pausaMs: 2, esperaMs: 300 } }))
let dir: string
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'electsun-link-')) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

/** Broker de verdad en memoria. Todo lo que llega se valida contra el contrato. */
async function abrirBroker(puerto = 0) {
  const broker = await Aedes.createBroker()
  const msgs: { canal: string; m: any; qos: number; retain: boolean }[] = []
  broker.authenticate = (_c, u, k, ok) => ok(null, /^EL-/.test(u ?? '') && (k?.length ?? 0) > 20)
  broker.on('publish', (p) => {
    const canal = p.topic.split('/').at(-1) as keyof typeof ESQUEMAS
    if (p.topic.startsWith('electsun/') && canal in ESQUEMAS) msgs.push({ canal, m: ESQUEMAS[canal].parse(JSON.parse(p.payload.toString())), qos: p.qos, retain: p.retain })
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
  const crear = (extra = {}) => new Agente({ identidad: identidad(), origen: 'emulado', destino: join(dir, 'tty'), perfiles: deye, mqtt: `mqtt://127.0.0.1:${b.puerto}`, datos: dir, ritmoS: 0.1, reintentoMs: 200, ...extra })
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
    await hasta(() => b.msgs.some((x) => x.canal === 'telemetria' && x.qos === 0) && b.msgs.filter((x) => x.canal === 'telemetria' && x.qos === 1).length > 5)
    await hasta(() => b.de('estado').at(-1)?.enCola === 0)
    const reenviados = b.msgs.filter((x) => x.canal === 'telemetria' && x.qos === 1).map((x) => x.m.seq as number)
    expect(reenviados).toEqual([...reenviados].sort((x, y) => x - y))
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
    expect(a.revisar({ ...base, avisos: [{ tipo: 'falla', codigo: 'F24', texto: 'x', gravedad: 'critica' }], avisosLeidos: ['falla.2'] }, p)).toHaveLength(1)
    const tras = new Alarmas(a.lista)
    expect(tras.revisar({ ...base, avisos: [], avisosLeidos: [] }, p)).toEqual([])
    expect(tras.revisar({ ...base, avisos: [], avisosLeidos: ['falla.2'] }, p)).toMatchObject([{ codigo: 'F24', activo: false }])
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
    f.mockRejectedValueOnce(new Error('caída'))
    expect(await darDeAlta('http://api', 'x', i, s)).toMatchObject({ ok: false, definitivo: false })
    f.mockRestore()
  })
})
