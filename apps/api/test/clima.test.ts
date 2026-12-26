/** El clima: MET Norway contra un servidor de mentira que respeta sus cabeceras, y el del emulador. */
import { createServer, type IncomingHttpHeaders } from 'node:http'
import type { AddressInfo } from 'node:net'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { condicionMet } from '../src/clima/met.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { crearEntorno, type Entorno } from './ayuda.ts'

const HORA = 3_600_000
const casa = idDemo('casa-hibrida')

describe('MET Norway', () => {
  let e: Entorno
  let cliente: string
  let modo: 'bien' | 'igual' | 'roto' | 'colgado' = 'bien'
  const pedidos: { url: URL; cabeceras: IncomingHttpHeaders }[] = []
  const MODIFICADO = 'Sat, 26 Dec 2026 15:30:00 GMT'

  const respuesta = () => {
    const desde = Math.floor(e.reloj.t / HORA) * HORA
    const una = (i: number, horas: 1 | 6) => ({
      time: new Date(desde + i * HORA).toISOString(),
      data: {
        instant: { details: { air_temperature: 29, relative_humidity: 70, wind_speed: 4, wind_from_direction: 90, cloud_area_fraction: 25, ultraviolet_index_clear_sky: 7 } },
        [horas === 1 ? 'next_1_hours' : 'next_6_hours']: { summary: { symbol_code: 'fair_day' }, details: { precipitation_amount: 0 } },
      },
    })
    return { properties: { timeseries: [...Array.from({ length: 48 }, (_, i) => una(i, 1)), ...Array.from({ length: 20 }, (_, i) => una(48 + i * 6, 6))] } }
  }
  const met = createServer((req, res) => {
    pedidos.push({ url: new URL(req.url!, 'http://met'), cabeceras: req.headers })
    if (modo === 'colgado') return
    if (modo === 'roto') return void res.writeHead(500).end('no')
    const cabeceras = { 'content-type': 'application/json', expires: new Date(e.reloj.t + HORA / 2).toUTCString(), 'last-modified': MODIFICADO }
    if (modo === 'igual') return void res.writeHead(304, cabeceras).end()
    res.writeHead(200, cabeceras).end(JSON.stringify(respuesta()))
  })
  const clima = (sistema = casa, token = cliente) => e.ok<Api.Clima>('GET', `/sistemas/${sistema}/clima`, { token })
  const pasar = (ms: number) => { e.reloj.t += ms }

  beforeAll(async () => {
    await new Promise<void>((ok) => met.listen(0, '127.0.0.1', ok))
    e = await crearEntorno({ env: { CLIMA_FUENTE: 'met', CLIMA_URL: `http://127.0.0.1:${(met.address() as AddressInfo).port}/complete`, CLIMA_ESPERA_MS: '300' } })
    cliente = await e.entrar('cliente')
  })
  afterAll(async () => {
    met.closeAllConnections()
    met.close()
    await e.cerrar()
  })
  beforeEach(() => { modo = 'bien' })

  it('pregunta solo por la casilla, con un nombre neutro y sin nada del cliente', async () => {
    const c = await clima()
    expect(pedidos).toHaveLength(1)
    const [{ url, cabeceras }] = pedidos as [(typeof pedidos)[0]]
    expect([...url.searchParams]).toEqual([['lat', '18.5'], ['lon', '-69.9']])
    expect(cabeceras['user-agent']).toBe('clima-residencial/1.0')
    expect([cabeceras.authorization, cabeceras.cookie, cabeceras.referer]).toEqual([undefined, undefined, undefined])
    expect(JSON.stringify([url.href, cabeceras])).not.toMatch(/electsun|demo|naco|villa|18\.48|69\.93/i)

    expect(c).toMatchObject({ fuente: 'met', atrasado: false, motivo: null, atribucion: expect.stringContaining('MET Norway'), zona: { latitud: 18.5, longitud: -69.9 } })
    expect(c.ahora).toMatchObject({ condicion: 'poco_nublado', temperaturaC: 29, humedadPct: 70, vientoKmh: 14.4, nubes: 0.25, uvDespejado: 7 })
    // La irradiancia la estima el servidor: de día la hay, de noche es cero.
    expect(c.ahora!.irradianciaEstimadaWm2).toBeGreaterThan(400)
    expect(c.horas.find((h) => h.ts.endsWith('T04:00:00.000Z'))!.irradianciaEstimadaWm2).toBe(0)
    expect(c.horas).toHaveLength(48)
    expect(c.dias).toHaveLength(7)
  })

  it('no repite antes de tres horas, aunque la respuesta caduque antes', async () => {
    const antes = pedidos.length
    await clima()
    pasar(2 * HORA)
    await clima()
    expect(pedidos).toHaveLength(antes)
  })

  it('pasado el plazo pregunta con If-Modified-Since y un 304 conserva lo que había', async () => {
    const antes = pedidos.length
    pasar(1.1 * HORA)
    modo = 'igual'
    const c = await clima()
    expect(pedidos).toHaveLength(antes + 1)
    expect(pedidos.at(-1)!.cabeceras['if-modified-since']).toBe(MODIFICADO)
    expect(c).toMatchObject({ atrasado: false, obtenido: new Date(e.reloj.t).toISOString() })
    expect(c.ahora!.temperaturaC).toBe(29)
  })

  it('si falla, sirve lo último con su hora y espera antes de insistir', async () => {
    const bueno = (await clima()).obtenido
    pasar(3.1 * HORA)
    modo = 'roto'
    const antes = pedidos.length
    const c = await clima()
    expect(c).toMatchObject({ fuente: 'met', atrasado: true, obtenido: bueno, motivo: null })
    expect(c.horas.length).toBeGreaterThan(0)
    await clima()
    expect(pedidos).toHaveLength(antes + 1)
    pasar(11 * 60_000)
    modo = 'bien'
    expect((await clima()).atrasado).toBe(false)
    expect(pedidos).toHaveLength(antes + 2)
  })

  it('de una zona de la que nunca llegó nada no inventa nada', async () => {
    await e.ctx.bd.update(t.sistemas).set({ latitud: 19.8, longitud: -70.7 }).where(eq(t.sistemas.id, idDemo('casa-deye')))
    modo = 'colgado'
    const admin = await e.entrar('administrador')
    const antes = Date.now()
    const c = await clima(idDemo('casa-deye'), admin)
    expect(Date.now() - antes).toBeLessThan(3000)
    expect(c).toMatchObject({ fuente: null, obtenido: null, motivo: 'sin_clima', ahora: null, horas: [], dias: [], atribucion: null })
    const p = await e.ok<Api.Pronostico>('GET', `/sistemas/${idDemo('casa-deye')}/pronostico`, { token: admin })
    expect(p).toMatchObject({ motivo: 'sin_clima', horas: [], dias: [] })
    expect(p.hoy.esperadoKwh).toEqual({ valor: null, motivo: 'sin_clima' })
  })

  it('cien sistemas de la misma zona son una sola pregunta', async () => {
    pasar(4 * HORA)
    const antes = pedidos.length
    await Promise.all(Array.from({ length: 20 }, () => clima()))
    expect(pedidos).toHaveLength(antes + 1)
  })

  it('traduce los símbolos a las condiciones propias', () => {
    expect(['clearsky_night', 'partlycloudy_day', 'lightrain', 'heavyrainshowers_day', 'heavyrainandthunder', 'fog', 'algo'].map(condicionMet))
      .toEqual(['despejado', 'parcialmente_nublado', 'llovizna', 'aguaceros', 'tormenta', 'niebla', null])
  })
})

describe('el del emulador', () => {
  let e: Entorno
  let cliente: string
  let forzadas: { horaSimulada: string; nubes: number } | null = null
  const emulador = createServer((_req, res) => {
    if (!forzadas) return void res.writeHead(404).end()
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(forzadas))
  })
  beforeAll(async () => {
    await new Promise<void>((ok) => emulador.listen(0, '127.0.0.1', ok))
    e = await crearEntorno({ env: { EMULADOR_URL: `http://127.0.0.1:${(emulador.address() as AddressInfo).port}` } })
    cliente = await e.entrar('cliente')
  })
  afterAll(async () => {
    emulador.close()
    await e.cerrar()
  })
  const clima = () => e.ok<Api.Clima>('GET', `/sistemas/${casa}/clima`, { token: cliente })

  it('es el de la demostración, con su reloj y sus nubes', async () => {
    const sin = await clima()
    expect(sin).toMatchObject({ fuente: 'emulador', atribucion: null, atrasado: false, motivo: null })
    expect(sin.horas).toHaveLength(48)
    expect(sin.dias).toHaveLength(7)
    expect(sin.ahora!.ts).toBe('2026-12-26T16:00:00.000Z')
    // El mismo sitio y la misma hora dan el mismo cielo.
    expect((await clima()).horas).toEqual(sin.horas)

    // La consola adelanta el reloj y nubla: el clima la sigue.
    forzadas = { horaSimulada: '2026-12-28T17:00:00.000Z', nubes: 0.98 }
    e.reloj.t += 10_000
    const con = await clima()
    expect(con.ahora!.ts).toBe('2026-12-28T17:00:00.000Z')
    expect(con.ahora!.nubes).toBe(0.98)
    expect(con.ahora!.condicion).toBe('nublado')
    expect(con.ahora!.irradianciaEstimadaWm2!).toBeLessThan(sin.ahora!.irradianciaEstimadaWm2!)
  })
})
