/** Auditoría interna 1: C2, I14, I15, I16 e I17. */
import { request } from 'node:http'
import { eq, sql } from 'drizzle-orm'
import mqtt from 'mqtt'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { tema } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { ALTA, crearEntorno, linkDePrueba, type Entorno } from './ayuda.ts'

let e: Entorno
let admin: string
const sistema = idDemo('casa-hibrida')
const esperar = (ms: number) => new Promise((ok) => setTimeout(ok, ms))
const hasta = async (f: () => boolean | Promise<boolean>, ms = 4000) => {
  for (const fin = Date.now() + ms; Date.now() < fin; await esperar(25)) if (await f()) return true
  return false
}

beforeAll(async () => {
  e = await crearEntorno()
  admin = await e.entrar('administrador')
})
afterAll(() => e.cerrar())

describe('I14: la clave de alta no basta para robar un Link', () => {
  const alta = (linkId: string, clave: string, token?: string) =>
    e.pedir('POST', '/links/alta', { token, cuerpo: { linkId, clave, codigo: '111111' }, cabeceras: { 'x-clave-alta': ALTA } })

  it('un Link que ya existe solo se vuelve a registrar con su misma clave, o por un administrador', async () => {
    expect((await alta('EL-AAAA-0014', 'clave-original-1')).estado).toBe(200)
    expect((await alta('EL-AAAA-0014', 'clave-original-1')).estado).toBe(200)
    expect((await alta('EL-AAAA-0014', 'clave-del-ladron')).estado).toBe(403)
    expect((await alta('EL-AAAA-0014', 'clave-del-ladron', await e.entrar('tecnico'))).estado).toBe(403)
    await expect(mqtt.connectAsync(`mqtt://127.0.0.1:${e.broker.puerto}`, { username: 'EL-AAAA-0014', password: 'clave-del-ladron', clientId: 'EL-AAAA-0014', reconnectPeriod: 0 })).rejects.toThrow()
    expect((await alta('EL-AAAA-0014', 'clave-nueva-equipo', admin)).estado).toBe(200)
  })
})

describe('I15: un Link no expulsa a otro', () => {
  it('el identificador de conexión tiene que ser el suyo', async () => {
    const victima = await linkDePrueba(e, 'EL-AAAA-0015')
    let cortada = false
    victima.cliente.on('close', () => { cortada = true })
    await linkDePrueba(e, 'EL-BBBB-0015')
    await expect(mqtt.connectAsync(`mqtt://127.0.0.1:${e.broker.puerto}`, { username: 'EL-BBBB-0015', password: 'clave-EL-BBBB-0015', clientId: 'EL-AAAA-0015', reconnectPeriod: 0 })).rejects.toThrow()
    await esperar(150)
    expect(cortada).toBe(false)
    await victima.cerrar()
  })
})

describe('I16: el vivo se corta al salir o al perder el acceso', () => {
  async function abrir(token: string, puerto: number) {
    const x = { texto: '', cerrado: false }
    const p = request({ host: '127.0.0.1', port: puerto, path: `/api/sistemas/${sistema}/vivo`, headers: { authorization: `Bearer ${token}` } })
    p.on('response', (r) => r.on('data', (d) => { x.texto += d }).on('close', () => { x.cerrado = true }))
    p.on('error', () => { x.cerrado = true })
    p.end()
    // La lectura sale antes que la situación, y pueden llegar por separado.
    await hasta(() => x.texto.includes('event: situacion'))
    return Object.assign(x, { fin: () => p.destroy() })
  }
  it('cerrar sesión corta la conexión; quitar la asignación también', async () => {
    await e.app.listen({ host: '127.0.0.1', port: 0 })
    const { port } = e.app.server.address() as { port: number }
    const cliente = await e.entrar('cliente')
    const c = await abrir(cliente, port)
    expect(c.texto).toContain('event: situacion')
    await e.ok('DELETE', '/sesion', { token: cliente })
    expect(await hasta(() => c.cerrado)).toBe(true)

    const tecnico = await e.entrar('tecnico')
    const t2 = await abrir(tecnico, port)
    await e.ok('PUT', `/sistemas/${sistema}/tecnico`, { token: await e.entrar('administrador'), cuerpo: { tecnicoId: null } })
    expect(await hasta(() => t2.cerrado)).toBe(true)
    c.fin()
    t2.fin()
  })
})

describe('I17: si la base falla, el dato no se da por recibido', () => {
  it('no se confirma y se corta; al volver, el Link lo reenvía y queda', async () => {
    const l = await linkDePrueba(e, 'EL-AAAA-0017')
    await l.vincular(sistema)
    await e.ctx.bd.execute(sql`alter table crudo rename to crudo_fuera`)
    let cortado = false
    l.cliente.on('close', () => { cortado = true })
    let confirmado = false
    const carga = JSON.stringify({ v: 1, ts: new Date(e.reloj.t).toISOString(), seq: 1, origen: 'emulado', valores: { 'pv.potencia': 4321 }, fallidas: [] })
    l.cliente.publish(tema('EL-AAAA-0017', 'telemetria'), carga, { qos: 1 }, (err) => { if (!err) confirmado = true })
    expect(await hasta(() => cortado)).toBe(true)
    expect(confirmado).toBe(false)
    await e.ctx.bd.execute(sql`alter table crudo_fuera rename to crudo`)
    await l.reconectar()
    await l.cliente.publishAsync(tema('EL-AAAA-0017', 'telemetria'), carga, { qos: 1 })
    await e.broker.vaciar()
    const ahora = await e.ok('GET', `/sistemas/${sistema}/ahora`, { token: await e.entrar('administrador') })
    expect(ahora.valores['pv.potencia']).toBe(4321)
    await l.cerrar()
  })
  it('con varios en vuelo, al volver no falta ni se repite ninguno', async () => {
    const id = 'EL-AAAA-0019'
    const l = await linkDePrueba(e, id)
    await e.ok('DELETE', `/sistemas/${sistema}/vinculo`, { token: await e.entrar('administrador') })
    await l.vincular(sistema)
    await e.ctx.bd.delete(t.crudo).where(eq(t.crudo.sistemaId, sistema))
    await e.ctx.bd.delete(t.alertas).where(eq(t.alertas.sistemaId, sistema))
    // Como el Link: reconecta solo y reenvía lo que no le confirmaron, en orden.
    const c = await mqtt.connectAsync(`mqtt://127.0.0.1:${e.broker.puerto}`, { username: id, password: `clave-${id}`, clientId: id, reconnectPeriod: 100 })
    const ts = (s: number) => new Date(e.reloj.t - (10 - s) * 1000).toISOString()
    const telemetria = (s: number) => ['telemetria', { v: 1, ts: ts(s), seq: s, origen: 'emulado', valores: { 'pv.potencia': 100 + s }, fallidas: [] }] as const
    const falla = (s: number, activo: boolean) => ['evento', { v: 1, ts: ts(s), tipo: 'falla', codigo: 'E031', texto: 'Bus', gravedad: 'critica', activo }] as const
    await e.ctx.bd.execute(sql`alter table crudo rename to crudo_fuera`)
    let confirmados = 0
    const enviados = [telemetria(1), falla(2, true), telemetria(3), falla(4, false), telemetria(5)]
    const todos = enviados.map(([canal, cuerpo]) => c.publishAsync(tema(id, canal), JSON.stringify(cuerpo), { qos: 1 }).then(() => confirmados++))
    await esperar(500)
    expect(confirmados).toBe(0)
    await e.ctx.bd.execute(sql`alter table crudo_fuera rename to crudo`)
    await Promise.all(todos)
    await e.broker.vaciar()
    const filas = await e.ctx.bd.select({ v: t.crudo.valores }).from(t.crudo).where(eq(t.crudo.sistemaId, sistema))
    expect(filas.map((f) => f.v['pv.potencia']).sort()).toEqual([101, 103, 105])
    const avisos = await e.ctx.bd.select().from(t.alertas).where(eq(t.alertas.codigo, 'falla.E031'))
    expect(avisos.filter((a) => a.sistemaId === sistema)).toMatchObject([{ hasta: new Date(ts(4)) }])
    await c.endAsync(true)
    await l.cerrar()
  })
  it('un mensaje inválido sí se descarta, sin cortar', async () => {
    const l = await linkDePrueba(e, 'EL-AAAA-0018')
    let cortado = false
    l.cliente.on('close', () => { cortado = true })
    await l.cliente.publishAsync(tema('EL-AAAA-0018', 'telemetria'), '{"v":1', { qos: 1 })
    await l.publicar('telemetria', { seq: -4 })
    await esperar(100)
    expect(cortado).toBe(false)
    await l.cerrar()
  })
})

describe('C2: reiniciar PostgreSQL no tumba la API', () => {
  it.skipIf(!process.env.PRUEBAS_PG)('aguanta que le corten todas las conexiones y vuelve sola', async () => {
    await e.ok('GET', '/yo', { token: await e.entrar('cliente') })
    const c = new pg.Client({ connectionString: process.env.PRUEBAS_PG })
    await c.connect()
    await c.query('select pg_terminate_backend(pid) from pg_stat_activity where datname = $1', [new URL(e.config.databaseUrl!).pathname.slice(1)])
    await c.end()
    await esperar(300)
    expect((await e.pedir('GET', '/yo', { token: await e.entrar('cliente') })).estado).toBe(200)
  })
})
