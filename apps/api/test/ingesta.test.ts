/** De punta a punta con el broker real: alta, vínculo, telemetría, eventos, escaneo y aislamiento. */
import { request } from 'node:http'
import mqtt, { type MqttClient } from 'mqtt'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { tema } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { eq } from 'drizzle-orm'
import { ALTA, crearEntorno, type Entorno } from './ayuda.ts'

let e: Entorno
let cliente: string, tecnico: string, admin: string
const sistema = idDemo('casa-hibrida')
const A = 'EL-AAAA-0001', B = 'EL-BBBB-0002'
const clientes: MqttClient[] = []

beforeAll(async () => {
  e = await crearEntorno()
  cliente = await e.entrar('cliente')
  tecnico = await e.entrar('tecnico')
  admin = await e.entrar('administrador')
  await e.ctx.bd.delete(t.ultimos)
  await e.ctx.bd.delete(t.crudo)
})
afterAll(async () => {
  for (const c of clientes) c.end(true)
  await e.cerrar()
})

const alta = (linkId: string, codigo: string, claveAlta = ALTA) =>
  e.pedir('POST', '/links/alta', { cuerpo: { linkId, clave: `clave-${linkId}`, codigo }, cabeceras: { 'x-clave-alta': claveAlta } })

async function conectar(linkId: string, clave = `clave-${linkId}`) {
  const c = await mqtt.connectAsync(`mqtt://127.0.0.1:${e.broker.puerto}`, {
    username: linkId, password: clave, clientId: linkId, reconnectPeriod: 0,
    will: { topic: tema(linkId, 'estado'), payload: Buffer.from(JSON.stringify({ v: 1, ts: e.ctx.ahora().toISOString(), enLinea: false })), qos: 1, retain: true },
  })
  clientes.push(c)
  return c
}

const ts = () => new Date(e.reloj.t).toISOString()
async function publicar(c: MqttClient, linkId: string, canal: Parameters<typeof tema>[1], cuerpo: object) {
  await c.publishAsync(tema(linkId, canal), JSON.stringify({ v: 1, ts: ts(), ...cuerpo }), { qos: 1 })
  await e.broker.vaciar()
}
let seq = 0
const telemetria = (c: MqttClient, valores: Record<string, number | string>, fallidas: string[] = []) =>
  publicar(c, A, 'telemetria', { seq: seq++, origen: 'emulado', valores, fallidas })
const alertas = (token = tecnico) => e.ok('GET', `/sistemas/${sistema}/alertas?activas=true`, { token })
const ahora = (token = tecnico) => e.ok('GET', `/sistemas/${sistema}/ahora`, { token })

describe('alta y vinculación', () => {
  it('solo con la clave de alta', async () => {
    expect((await alta(A, '123456', 'otra')).estado).toBe(403)
    expect((await alta(A, '123456')).estado).toBe(200)
    expect((await alta(B, '654321')).estado).toBe(200)
  })
  it('el broker rechaza claves malas y desconocidos', async () => {
    await expect(conectar(A, 'mala-clave-xx')).rejects.toThrow()
    await expect(conectar('EL-ZZZZ-9999')).rejects.toThrow()
  })
  it('lista los conectados sin vincular y vincula con el código, con límite de intentos', async () => {
    const a = await conectar(A), b = await conectar(B)
    await publicar(a, A, 'estado', { enLinea: true, senal: -55 })
    await publicar(b, B, 'estado', { enLinea: true })
    await publicar(a, A, 'equipo', {
      origen: 'emulado', perfil: 'luxpower-lxp', perfilVersion: '0.1.0', marca: 'LuxpowerTek', modelo: 'LXP-LB-US 12K', serie: 'DEMO999999',
      firmware: 'FAAB', puerto: { baudios: 19200, paridad: 'N', idModbus: 1 }, candidatos: [],
    })
    // Los sin vincular solo los ve el equipo de Electsun; el cliente conecta el suyo con el código.
    expect(await e.ok('GET', '/links/cercanos', { token: cliente })).toEqual([])
    const cercanos = await e.ok('GET', '/links/cercanos', { token: tecnico })
    expect(cercanos.find((l: any) => l.linkId === A)).toMatchObject({ senal: -55, inversor: 'LuxpowerTek LXP-LB-US 12K', simulado: true })

    const vincular = (linkId: string, codigo: string, token = cliente) => e.pedir('POST', `/sistemas/${sistema}/vinculo`, { token, cuerpo: { linkId, codigo, metodo: 'qr' } })
    for (let i = 0; i < 5; i++) expect((await vincular(B, '000000')).estado).toBe(400)
    expect((await vincular(B, '654321')).estado).toBe(429)
    expect((await vincular(A, '123456')).cuerpo).toMatchObject({ linkId: A, enLinea: true, origen: 'emulado', metodo: 'qr' })
    e.reloj.t += 3_600_001
    expect((await vincular(B, '654321')).estado).toBe(409)
    expect((await e.ok('GET', '/links/cercanos', { token: tecnico })).map((l: any) => l.linkId)).toEqual([B])
  })
})

describe('aislamiento', () => {
  it('un Link no publica ni escucha fuera de su rama, y no puede dar órdenes', async () => {
    const b = await conectar(B)
    const negada = await b.subscribeAsync(tema(A, 'orden')).catch((x) => x)
    expect(negada instanceof Error || negada[0].qos === 128).toBe(true)
    await expect(b.subscribeAsync('electsun/v1/#').then((r) => { if (r[0]!.qos === 128) throw new Error('negada') })).rejects.toThrow()
    const antes = (await e.ctx.bd.select().from(t.crudo)).length
    // Publicar en la rama ajena: el broker corta la conexión sin entregar nada.
    b.publish(tema(A, 'telemetria'), JSON.stringify({ v: 1, ts: ts(), seq: 1, origen: 'emulado', valores: { 'pv.potencia': 1 } }), { qos: 1 })
    await new Promise((ok) => setTimeout(ok, 200))
    await e.broker.vaciar()
    expect((await e.ctx.bd.select().from(t.crudo)).length).toBe(antes)

    const b2 = await conectar(B)
    let cortado = false
    b2.on('close', () => { cortado = true })
    b2.publish(tema(B, 'orden'), '{}', { qos: 1 })
    await new Promise((ok) => setTimeout(ok, 200))
    expect(cortado).toBe(true)
  })
})

describe('telemetría', () => {
  let a: MqttClient
  beforeAll(async () => {
    a = await conectar(A)
    await publicar(a, A, 'estado', { enLinea: true })
  })

  it('llega a /ahora y descarta lo imposible; lo no leído no aparece', async () => {
    await telemetria(a, { 'pv.potencia': 4200, 'carga.potencia': 900, 'red.potencia': -800, 'bateria.soc': 150, 'pv.1.tension': 9999, 'inventada': 1, 'bateria.soh': 98 }, ['bateria.potencia'])
    const l = await ahora()
    expect(l.valores).toEqual({ 'pv.potencia': 4200, 'carga.potencia': 900, 'red.potencia': -800, 'bateria.soh': 98 })
    expect(l).toMatchObject({ antigua: false, fallidas: ['bateria.potencia'] })
    expect((await e.ok('GET', `/sistemas/${sistema}`, { token: cliente })).situacion.frase).toBe('Con energía solar y exportando a la red')
  })

  it('no disfraza el valor anterior; lo de ritmo lento vale unos minutos', async () => {
    e.reloj.t += 10_000
    await telemetria(a, { 'pv.potencia': 4100 })
    const l = await ahora()
    expect(l.valores).toEqual({ 'pv.potencia': 4100, 'bateria.soh': 98 })
  })

  it('a partir de tres ritmos sin datos es antigua, y a los diez minutos hay alerta', async () => {
    e.reloj.t += 20_000
    expect((await ahora()).antigua).toBe(false)
    e.reloj.t += 15_000
    expect((await ahora()).antigua).toBe(true)
    expect((await e.ok('GET', `/sistemas/${sistema}`, { token: cliente })).situacion.frase).toMatch(/^Sin datos desde las? \d{1,2}:\d\d [ap]m$/)
    e.reloj.t += 11 * 60_000
    await e.vigilar()
    await e.vigilar()
    expect((await alertas()).filter((x: any) => x.codigo === 'sin_comunicacion')).toHaveLength(1)
    await telemetria(a, { 'pv.potencia': 100 })
    expect((await alertas()).some((x: any) => x.codigo === 'sin_comunicacion')).toBe(false)
  })

  it('reglas propias con histéresis y sin duplicados', async () => {
    const baja = async () => (await alertas()).filter((x: any) => x.codigo === 'bateria_baja').length
    // Sin luz de la calle: se abre al 20 % y se cierra al 30 %.
    for (const [soc, abiertas] of [[25, 0], [20, 1], [12, 1], [25, 1], [29, 1], [30, 0], [25, 0]] as const) {
      e.reloj.t += 10_000
      await telemetria(a, { 'bateria.soc': soc, 'red.tension': 0 })
      expect(await baja(), `soc ${soc}`).toBe(abiertas)
    }
    // Con la calle puesta, una batería baja no avisa.
    e.reloj.t += 10_000
    await telemetria(a, { 'bateria.soc': 12, 'red.tension': 121 })
    expect(await baja()).toBe(0)
  })

  it('los apagones son informativos, no bajan la salud y se agrupan', async () => {
    const salud = async () => (await e.ok('GET', `/sistemas/${sistema}/salud`, { token: cliente })).puntaje
    await e.ctx.bd.delete(t.alertas).where(eq(t.alertas.codigo, 'red.apagon'))
    const antes = await salud()
    const evento = (activo: boolean) => publicar(a, A, 'evento', { tipo: 'red', codigo: 'sin_red', texto: 'Sin red', gravedad: 'critica', clase: 'red', asunto: 'apagon', activo })
    for (let i = 0; i < 3; i++) {
      e.reloj.t += 60_000
      await evento(true)
      await evento(true)
      await telemetria(a, { 'pv.potencia': 2000, 'carga.potencia': 700 })
      expect((await alertas(cliente))[0]).toMatchObject({ gravedad: 'info', tecnico: null })
      expect((await e.ok('GET', `/sistemas/${sistema}`, { token: cliente })).situacion.frase).toContain('Sin red eléctrica')
      expect(await salud()).toBe(antes)
      e.reloj.t += 60_000
      await evento(false)
    }
    const todas = await e.ok('GET', `/sistemas/${sistema}/alertas`, { token: tecnico })
    const hoy = todas.filter((x: any) => x.codigo === 'red.apagon' && x.titulo.includes('veces'))
    expect(hoy).toHaveLength(1)
    expect(hoy[0].titulo).toBe('Corte de red 3 veces hoy')
  })

  it('una falla del inversor sí pesa, con texto claro para el cliente y código para el técnico', async () => {
    const falla = (activo: boolean) => publicar(a, A, 'evento', { tipo: 'falla', codigo: 'E031', texto: 'Bus over voltage', gravedad: 'critica', activo })
    await falla(true)
    const [del] = await alertas(cliente)
    expect(del).toMatchObject({ titulo: 'El inversor reporta una falla', accion: 'contactar', tecnico: null })
    expect((await alertas(tecnico))[0].tecnico).toBe('E031: Bus over voltage')
    const salud = await e.ok('GET', `/sistemas/${sistema}/salud`, { token: cliente })
    expect(salud.componentes.find((c: any) => c.clave === 'equipos').puntaje).toBe(0)
    expect(salud.puntaje).toBeLessThanOrEqual(74)
    await falla(false)
  })

  it('el vivo llega por SSE, con la cookie o el token', async () => {
    await e.app.listen({ host: '127.0.0.1', port: 0 })
    const { port } = e.app.server.address() as { port: number }
    let texto = ''
    const peticion = request({ host: '127.0.0.1', port, path: `/api/sistemas/${sistema}/vivo`, headers: { cookie: `sesion=${cliente}` } })
    peticion.on('response', (r) => r.on('data', (d) => { texto += d }))
    peticion.end()
    const hasta = async (trozo: string) => {
      for (let i = 0; i < 100 && !texto.includes(trozo); i++) await new Promise((ok) => setTimeout(ok, 30))
      expect(texto).toContain(trozo)
    }
    await hasta('event: lectura')
    e.reloj.t += 10_000
    await telemetria(a, { 'pv.potencia': 3333, 'inversor.temperatura': 80, 'inversor.bus.tension': 391 })
    await hasta('3333')
    await hasta('event: alerta')
    // Lo de su casa lo ve todo; lo interno del inversor, no.
    expect(texto).toContain('inversor.temperatura')
    expect(texto).not.toContain('inversor.bus.tension')
    peticion.destroy()
  })

  it('escanea por orden de solo lectura y propone completar el perfil', async () => {
    await a.subscribeAsync(tema(A, 'orden'), { qos: 1 })
    let contestado: Promise<void> | undefined
    a.once('message', (_t, carga) => {
      const orden = JSON.parse(carga.toString())
      expect(orden.orden).toBe('escaneo_profundo')
      contestado = publicar(a, A, 'respuesta', {
        id: orden.id, ok: true, duracionMs: 1234,
        valores: { 'pv.1.tension': 310.5, 'pv.2.tension': 290, 'pv.3.tension': 0, 'bateria.tension': 52.4, 'inversor.temperatura': 41, 'identidad.serie': 'DEMO999999', 'falla.E031': 1 },
        fallidas: ['red.tension'],
      })
    })
    const r = await e.ok('POST', `/sistemas/${sistema}/escaneos`, { token: tecnico })
    await contestado
    expect(r).toMatchObject({ estado: 'listo', duracionMs: 1234 })
    expect(r.secciones.map((s: any) => s.titulo)).toEqual(['Paneles', 'Batería', 'Red', 'Inversor', 'Alarmas y fallas', 'Identidad'])
    expect(r.secciones[2].filas[0]).toMatchObject({ etiqueta: 'Tensión de red', valor: null })
    expect(r.secciones[4].filas[0].nivel).toBe('critica')
    const de = (campo: string) => r.deducido.find((d: any) => d.campo === campo)
    expect(de('Modelo del inversor').coincide).toBe(true)
    expect(de('Strings con tensión')).toMatchObject({ valor: '2', coincide: false })
    expect(de('Serie del inversor')).toMatchObject({ coincide: false, aplicable: true })
    expect((await e.ok('GET', `/escaneos/${r.id}`, { token: tecnico })).id).toBe(r.id)

    const s = await e.ok('POST', `/escaneos/${r.id}/aplicar`, { token: tecnico, cuerpo: { campos: ['Serie del inversor'] } })
    expect(s.equipos.find((x: any) => x.tipo === 'inversor').serie).toBe('DEMO999999')
    expect((await e.pedir('POST', `/escaneos/${r.id}/aplicar`, { token: tecnico, cuerpo: { campos: ['Batería'] } })).estado).toBe(400)
  })

  it('al cortarse, la última voluntad lo marca sin conexión y el escaneo lo dice', async () => {
    a.stream.destroy()
    for (let i = 0; i < 50; i++) {
      const [l] = await e.ctx.bd.select().from(t.links).where(eq(t.links.linkId, A))
      if (!l!.enLinea) break
      await new Promise((ok) => setTimeout(ok, 30))
    }
    expect((await e.ok('GET', `/sistemas/${sistema}`, { token: admin })).monitoreo.enLinea).toBe(false)
    const r = await e.ok('POST', `/sistemas/${sistema}/escaneos`, { token: tecnico })
    expect(r).toMatchObject({ estado: 'error', error: 'El monitoreo está sin conexión.', secciones: [] })
    await e.ok('DELETE', `/sistemas/${sistema}/vinculo`, { token: tecnico })
    expect((await e.ok('GET', `/sistemas/${sistema}`, { token: cliente })).situacion.frase).toBe('Tu sistema aún no está conectado')
  })
})
