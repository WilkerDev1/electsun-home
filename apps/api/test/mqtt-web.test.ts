/** Un Link que llega por la dirección de la app, por WebSocket, en vez de por el puerto de MQTT. */
import { once } from 'node:events'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import mqtt from 'mqtt'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { tema, type Api } from '@electsun/contratos'
import { idDemo } from '../src/datos/sembrar.ts'
import { ipDe } from '../src/mqtt-web.ts'
import { crearEntorno, linkDePrueba, type Entorno } from './ayuda.ts'

let e: Entorno, base: string, puerto: number
const casa = idDemo('casa-hibrida'), LINK = 'EL-AAAA-0310'
beforeAll(async () => {
  e = await crearEntorno()
  await e.app.listen({ port: 0, host: '127.0.0.1' })
  puerto = (e.app.server.address() as AddressInfo).port
  base = `ws://127.0.0.1:${puerto}/mqtt`
  const l = await linkDePrueba(e, LINK)
  await l.vincular(casa); await l.cerrar()
})
afterAll(() => e.cerrar())

const conectar = (clave = `clave-${LINK}`, ip = '198.51.100.7', linkId = LINK) =>
  mqtt.connectAsync(base, { username: linkId, password: clave, clientId: linkId, reconnectPeriod: 0, wsOptions: { headers: { 'x-forwarded-for': ip } } })

describe('MQTT en la dirección de la app', () => {
  it('lo que manda queda guardado, y al irse se nota', async () => {
    const c = await conectar()
    await c.publishAsync(tema(LINK, 'telemetria'), JSON.stringify({ v: 1, ts: new Date(e.reloj.t).toISOString(), seq: 1, origen: 'emulado', valores: { 'red.tension': 121.5, 'carga.potencia': 640 }, fallidas: [] }), { qos: 1 })
    await e.broker.vaciar()
    const token = await e.entrar('tecnico'), ahora = await e.ok<Api.Lectura>('GET', `/sistemas/${casa}/ahora`, { token })
    expect(ahora.valores).toMatchObject({ 'red.tension': 121.5, 'carga.potencia': 640 })
    await c.endAsync()
  })
  it('una clave mala no entra, y a la misma dirección se le acaban los intentos; a otra, no', async () => {
    for (let i = 0; i < 20; i++) await expect(conectar('otra')).rejects.toThrow(/not authorized|bad user/i)
    await expect(conectar()).rejects.toThrow(/server unavailable/i)
    const c = await conectar(undefined, '198.51.100.8')
    await c.endAsync()
  })
  it('muchas a la vez no pasan todas por delante del tope', async () => {
    const dichos = await Promise.all(Array.from({ length: 30 }, () => conectar('otra', '198.51.100.9').then(() => 'entró', (x: Error) => (/unavailable/i.test(x.message) ? 'tope' : 'no'))))
    expect([dichos.filter((x) => x === 'no').length, dichos.filter((x) => x === 'tope').length]).toEqual([20, 10])
  }, 60_000)
  it('por otra ruta no hay nada, y el saludo cortado a medias no tumba el servidor', async () => {
    const pide = async (path: string) => {
      const r = request({ port: puerto, path, headers: { connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'AAAAAAAAAAAAAAAAAAAAAA==' } }).end()
      return ((await once(r, 'response')) as [{ statusCode: number }])[0].statusCode
    }
    expect(await pide('/api/yo')).toBe(404)
    const r = request({ port: puerto, path: '/mqtt', headers: { connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'AAAAAAAAAAAAAAAAAAAAAA==' } }).end()
    r.on('error', () => {})
    const [, enchufe] = await once(r, 'upgrade')
    enchufe.write(Buffer.from([0xff, 0xff, 0xff])); enchufe.destroy()
    expect((await e.pedir('GET', '/yo')).estado).toBe(401)
  })
  it('cierra aunque quede un Link conectado', async () => {
    const otro = await crearEntorno({ sembrar: false })
    await otro.app.listen({ port: 0, host: '127.0.0.1' })
    const l = await linkDePrueba(otro, 'EL-AAAA-0311'); await l.cerrar()
    const c = await mqtt.connectAsync(`ws://127.0.0.1:${(otro.app.server.address() as AddressInfo).port}/mqtt`, { username: 'EL-AAAA-0311', password: 'clave-EL-AAAA-0311', clientId: 'EL-AAAA-0311', reconnectPeriod: 0 })
    const fuera = once(c, 'close')
    await otro.cerrar(); await fuera
  }, 15_000)
  it('la dirección de cada quien: la del paso de esta máquina, y a los de fuera no se les cree', () => {
    const de = (remoteAddress: string, xff?: string) => ipDe({ headers: xff ? { 'x-forwarded-for': xff } : {}, socket: { remoteAddress } as never })
    expect([de('127.0.0.1', '1.2.3.4, 198.51.100.7'), de('::ffff:127.0.0.1', '198.51.100.7, 127.0.0.1'), de('127.0.0.1'), de('203.0.113.9', '198.51.100.7')])
      .toEqual(['198.51.100.7', '198.51.100.7', '127.0.0.1', '203.0.113.9'])
  })
})
