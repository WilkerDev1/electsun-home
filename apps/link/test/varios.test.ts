/** Varios inversores en el mismo cable RS485, leídos por turnos por un solo Link. */
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { createServer, type Server } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as dormir } from 'node:timers/promises'
import { MsgEquipo, MsgEstado, MsgEvento, MsgRespuesta, MsgTelemetria, tema } from '@electsun/contratos'
import { cargarPerfiles } from '@electsun/perfiles'
import { Aedes } from 'aedes'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Esclavo, esclavoEnPty, type ParPty, parPty } from '../../../packages/modbus/test/esclavo.ts'
import { imitar } from '../../../packages/modbus/test/imitadores.ts'
import { Agente } from '../src/agente.ts'
import { cargarIdentidad, enlaceVinculo } from '../src/identidad.ts'

const ESQUEMAS = { estado: MsgEstado, equipo: MsgEquipo, telemetria: MsgTelemetria, evento: MsgEvento, respuesta: MsgRespuesta }
const deye = cargarPerfiles().filter((p) => p.id === 'deye' || p.id === 'solis-s6-gr1p').map((p) => ({ ...p, comunicacion: { ...p.comunicacion, pausaMs: 2, esperaMs: 300 } }))
const hasta = (f: () => unknown, ms = 20_000) => vi.waitFor(() => { if (!f()) throw new Error('aún no') }, { timeout: ms, interval: 30 })

let dir: string, par: ParPty, bus: { cerrar(): Promise<void> }, agente: Agente, b: Awaited<ReturnType<typeof abrirBroker>>
async function abrirBroker() {
  const broker = await Aedes.createBroker()
  const msgs: { canal: string; m: any; llegado: number }[] = []
  broker.on('publish', (p) => {
    const canal = p.topic.split('/').at(-1) as keyof typeof ESQUEMAS
    if (p.topic.startsWith('electsun/') && canal in ESQUEMAS) msgs.push({ canal, m: ESQUEMAS[canal].parse(JSON.parse(p.payload.toString())), llegado: Date.now() })
  })
  const srv: Server = createServer(broker.handle)
  await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok))
  const de = (canal: string) => msgs.filter((x) => x.canal === canal).map((x) => x.m)
  return {
    msgs, de, puerto: (srv.address() as { port: number }).port,
    ordenar: (linkId: string, orden: object) => new Promise<void>((ok) => broker.publish({ cmd: 'publish', topic: tema(linkId, 'orden'), payload: JSON.stringify({ v: 1, ts: new Date().toISOString(), ...orden }), qos: 1, retain: false, dup: false }, () => ok())),
    cerrar: () => new Promise<void>((ok) => broker.close(() => srv.close(() => ok()))),
  }
}

/** Los tres cuelgan del mismo par de hilos: cada uno oye todo y contesta solo a su dirección. */
const esclavos = [1, 2, 3].map(() => null as unknown as Esclavo)
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'electsun-varios-'))
  par = await parPty()
  symlinkSync(par.maestro, join(dir, 'tty'))
  for (const i of [0, 1, 2]) esclavos[i] = new Esclavo({ id: i + 1, registros: imitar(deye[0]!) })
  bus = await esclavoEnPty(esclavos, par.esclavo)
  b = await abrirBroker()
})
afterEach(async () => {
  await agente.parar()
  await bus.cerrar()
  par.cerrar()
  await b.cerrar()
  rmSync(dir, { recursive: true, force: true })
})

const identidad = () => cargarIdentidad(join(dir, 'identidad.json'))
const crear = (extra = {}) => new Agente({ identidad: identidad(), origen: 'emulado', destino: join(dir, 'tty'), perfiles: deye, mqtt: `mqtt://127.0.0.1:${b.puerto}`, datos: dir, ritmoS: 0.1, reintentoMs: 200, graciaS: 0, ids: [1, 2, 3], sondeoMs: 1500, ...extra })
const lecturas = (id: number, desde = 0) => b.msgs.filter((x) => x.canal === 'telemetria' && x.m.idModbus === id && x.llegado >= desde)
const avisos = (id: number | undefined) => b.de('evento').filter((x) => x.tipo === 'comunicacion' && x.idModbus === id && !x.repetido).map((x) => x.activo)
const apagar = (i: number, si: boolean) => { esclavos[i]!.o = { ...esclavos[i]!.o, id: si ? 100 + i : i + 1 } }

describe('varios inversores en un cable', () => {
  it('los lee por turnos, y uno que calla no retrasa a los demás', async () => {
    apagar(2, true)
    agente = crear()
    agente.arrancar()
    await hasta(() => lecturas(1).length >= 3 && lecturas(2).length >= 3 && avisos(3).includes(true))
    expect(b.de('estado').filter((x) => x.enLinea).at(-1)).toMatchObject({ inversores: [1, 2, 3] })
    expect(b.de('equipo').map((x) => x.idModbus)).toEqual(expect.arrayContaining([1, 2]))
    expect(b.de('equipo').every((x) => x.idModbus === x.puerto.idModbus)).toBe(true)
    expect(lecturas(3)).toEqual([])

    // Seis segundos con el tercero callado: se le pregunta de vez en cuando y los otros siguen a su paso.
    const desde = Date.now()
    await dormir(6000)
    const L = lecturas(1, desde).map((x) => x.llegado), huecos = L.slice(1).map((t, i) => t - L[i]!).sort((x, y) => x - y)
    expect(huecos[Math.floor(huecos.length / 2)]).toBeLessThan(700)
    expect(huecos.at(-1)).toBeLessThan(1500)

    // Aparece: se reconoce solo, empieza a leerse y su aviso termina.
    apagar(2, false)
    await hasta(() => lecturas(3).length >= 2 && avisos(3).at(-1) === false)
    expect(b.de('equipo').some((x) => x.idModbus === 3)).toBe(true)

    // Se apaga uno que se estaba leyendo: es suyo, no de todos.
    apagar(1, true)
    await hasta(() => avisos(2).at(-1) === true)
    const antes = lecturas(2).length, otros = lecturas(1).length
    await hasta(() => lecturas(1).length >= otros + 5)
    expect(lecturas(2).length).toBe(antes)
    expect(avisos(undefined)).not.toContain(true)
    apagar(1, false)
    await hasta(() => avisos(2).at(-1) === false && lecturas(2).length > antes)

    const id = randomUUID()
    await b.ordenar(identidad().linkId, { id, orden: 'escaneo_profundo', idModbus: 2 })
    await hasta(() => b.de('respuesta').some((x) => x.id === id))
    expect(b.de('respuesta').find((x) => x.id === id)).toMatchObject({ ok: true, idModbus: 2 })

    // La regla de siempre, con uno o con varios: solo se pregunta.
    for (const e of esclavos) expect(e.recibido.every((x) => x[1] === 3 || x[1] === 4)).toBe(true)
  }, 90_000)

  it('al volver a leer uno solo, cierra lo que quedó de los otros', async () => {
    apagar(2, true)
    agente = crear()
    agente.arrancar()
    await hasta(() => avisos(3).includes(true) && lecturas(1).length >= 1)
    await agente.parar()
    const desde = Date.now()
    agente = crear({ ids: undefined })
    agente.arrancar()
    await hasta(() => avisos(3).at(-1) === false && b.msgs.some((x) => x.canal === 'telemetria' && x.llegado >= desde && x.m.idModbus === undefined))
    const solo = b.msgs.filter((x) => x.llegado >= desde && x.canal === 'telemetria')
    expect(solo.every((x) => x.m.idModbus === undefined)).toBe(true)
    expect(b.msgs.filter((x) => x.llegado >= desde && x.canal === 'estado').every((x) => x.m.inversores === undefined)).toBe(true)
  }, 60_000)
})

describe('el QR del Link', () => {
  it('lleva el código tras la almohadilla, que no viaja al servidor', () => {
    agente = crear()
    const u = enlaceVinculo('http://app.ejemplo', { linkId: 'EL-AAAA-BBBB', codigo: '000000' })
    expect(u).toBe('http://app.ejemplo/vincular?l=EL-AAAA-BBBB#c=000000')
    expect(new URL(u).search).toBe('?l=EL-AAAA-BBBB')
  })
})
