import { lstatSync, mkdtempSync, readlinkSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as dormir } from 'node:timers/promises'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { arrancar, type Emulador } from '../src/emulador.ts'
import { Real } from '../src/enlace.ts'
import { Operacion } from '../src/operacion.ts'
import { config } from './util.ts'

const haceDias = (n: number) => new Date(Date.now() - (n * 24 + 4) * 3_600_000).toISOString().slice(0, 10)

const datos = mkdtempSync(join(tmpdir(), 'electsun-arranque-'))
const plantas = [config('casa-deye', { instalada: haceDias(5) })]
afterAll(() => rmSync(datos, { recursive: true, force: true }))

describe('un segundo emulador', () => {
  let e: Emulador
  beforeAll(async () => { e = await arrancar({ plantas, datos: join(datos, 'a'), puerto: 0 }) }, 20_000)
  afterAll(() => e.parar())
  const ruta = join(datos, 'a', 'puertos', 'casa-deye'), sigue = () => [lstatSync(ruta).ino, readlinkSync(ruta)]

  it('con la misma carpeta se va sin tocar los puertos del primero, aunque pida otro puerto', async () => {
    const antes = sigue()
    await expect(arrancar({ plantas, datos: join(datos, 'a'), puerto: 0 })).rejects.toThrow(/Ya hay otro emulador/)
    await expect(arrancar({ plantas, datos: join(datos, 'a'), puerto: e.puerto })).rejects.toThrow(/Ya hay otro emulador/)
    expect(sigue()).toEqual(antes)
    expect((await fetch(`http://127.0.0.1:${e.puerto}/plantas`)).status).toBe(200)
  })

  it('con otra carpeta y el mismo puerto falla antes de montar nada, y su carpeta queda libre', async () => {
    const suya = join(datos, 'b')
    await expect(arrancar({ plantas, datos: suya, puerto: e.puerto })).rejects.toThrow(/EADDRINUSE/)
    expect(() => lstatSync(join(suya, 'puertos'))).toThrow(/ENOENT/)
    const otro = await arrancar({ plantas, datos: suya, puerto: 0 })
    await otro.parar()
    await (await arrancar({ plantas, datos: suya, puerto: 0 })).parar()
  }, 30_000)
})

describe('mover la hora', () => {
  const c = config('casa-hibrida', { instalada: haceDias(200) }), hora = Math.floor(Date.now() / 1000) - 86400

  it('no deja a nadie esperando, y mientras viaja se sigue viendo el momento de antes', async () => {
    // Como al arrancar con una historia guardada: solo se recuerda la última medianoche, y a ayer se llega viviéndolo todo otra vez.
    const archivo = join(datos, 'hora.json')
    new Operacion(c, archivo)
    const o = new Operacion(c, archivo), antes = o.planta.estado.t, vistos = new Set<string>()
    let peor = 0, ultimo = performance.now(), fin = false
    const latido = (async () => { while (!fin) { await dormir(1); const ya = performance.now(); peor = Math.max(peor, ya - ultimo); ultimo = ya; vistos.add(o.planta.estado.t >= antes ? 'antes' : Math.abs(o.planta.estado.t - hora) < 5 ? 'destino' : 'de paso'); o.tic() } })()
    const t0 = performance.now()
    const primero = o.ajustarSinParar({ hora, pausado: true }), segundo = o.ajustarSinParar({ velocidad: 60 })
    await primero
    const tardo = performance.now() - t0
    await segundo
    fin = true
    await latido
    // Con 200 días de historia por vivir son muchos trozos: el peor parón no se acerca al viaje entero.
    expect(tardo).toBeGreaterThan(200)
    expect(peor).toBeLessThan(tardo / 3)
    expect(vistos.has('de paso')).toBe(false)
    expect([o.velocidad, o.pausado, o.enHoraReal]).toEqual([60, true, false])
    expect(Math.abs(o.planta.estado.t - hora)).toBeLessThan(5)
  }, 60_000)

  it('acaba igual que de un tirón', async () => {
    const corta = { ...c, instalada: haceDias(20) }, a = new Operacion(corta, null), b = new Operacion(corta, null)
    b.planta.estado = structuredClone(a.planta.estado)
    for (const h of [hora, hora + 3 * 86400, hora - 2 * 86400]) {
      a.ajustar({ hora: h, pausado: true })
      await b.ajustarSinParar({ hora: h, pausado: true })
      expect(b.planta.estado).toEqual(a.planta.estado)
      expect(b.puntos).toEqual(a.puntos)
    }
    await expect(b.ajustarSinParar({ hora: 0 })).rejects.toThrow(RangeError)
    await b.ajustarSinParar({ hora: null })
    expect(b.enHoraReal).toBe(true)
  }, 60_000)
})

it('una ventana del Link que se queda callada a medias se suelta y se vuelve a pedir', async () => {
  let veces = 0
  const link: Server = createServer((_, res) => { veces++; res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write('event: estado\ndata: {"v":1}\n\nevent: esta') })
  await new Promise<void>((ok) => link.listen(0, '127.0.0.1', ok))
  const real = new Real(`http://127.0.0.1:${(link.address() as AddressInfo).port}`, { calladoMs: 150 })
  const consola: Server = createServer((req, res) => real.vivo(req, res))
  await new Promise<void>((ok) => consola.listen(0, '127.0.0.1', ok))
  const corte = new AbortController(), r = await fetch(`http://127.0.0.1:${(consola.address() as AddressInfo).port}/`, { signal: corte.signal })
  let texto = ''
  const leer = (async () => { try { for await (const d of r.body!.pipeThrough(new TextDecoderStream())) texto += d } catch { /* se cerró */ } })()
  await dormir(3200)
  expect(veces).toBeGreaterThanOrEqual(2)
  // Lo que llegó entero pasa, y luego se dice que ya no hay Link.
  expect(texto.indexOf('{"v":1}')).toBeLessThan(texto.indexOf('data: null'))
  corte.abort()
  await leer
  for (const s of [link, consola]) { s.closeAllConnections(); s.close() }
}, 15_000)
