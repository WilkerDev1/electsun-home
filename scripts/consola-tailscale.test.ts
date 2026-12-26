import { createServer, request, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { crearPaso, deTailscale } from './consola-tailscale.ts'

const vistos: { host?: string; origin?: string; metodo?: string }[] = []
let cerrados = 0
let detras: Server, paso: Server, puerto = 0, ajeno: Server
const abrir = async (s: Server) => { await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok)); return (s.address() as AddressInfo).port }
const pedir = (p: number, metodo: string, headers: Record<string, string>, ruta = '/plantas') => new Promise<{ estado: number; texto: string }>((ok, mal) => {
  const r = request({ host: '127.0.0.1', port: p, method: metodo, path: ruta, headers }, (v) => { let t = ''; v.on('data', (d) => { t += d }).on('end', () => ok({ estado: v.statusCode!, texto: t })) })
  r.on('error', mal).end(metodo === 'POST' ? '{}' : undefined)
})

beforeAll(async () => {
  detras = createServer((req, res) => {
    vistos.push({ host: req.headers.host, origin: req.headers.origin, metodo: req.method })
    if (req.url === '/vivo') { res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write('data: 1\n\n'); res.on('close', () => { cerrados++ }); return }
    res.end('bien')
  })
  const destino = await abrir(detras)
  paso = crearPaso({ destino, nombres: new Set(['100.64.0.1', 'casa']), deLaRed: () => true })
  puerto = await abrir(paso)
  ajeno = crearPaso({ destino, nombres: new Set(['100.64.0.1']) })
  await abrir(ajeno)
})
afterAll(() => { for (const s of [detras, paso, ajeno]) { s.close(); s.closeAllConnections() } })

it('deja pasar a quien usa el nombre bueno y le habla al emulador como si fuera local', async () => {
  const host = `100.64.0.1:${puerto}`
  expect(await pedir(puerto, 'GET', { host })).toEqual({ estado: 200, texto: 'bien' })
  expect((await pedir(puerto, 'POST', { host, origin: `http://${host}` })).estado).toBe(200)
  for (const v of vistos) expect(v.host).toMatch(/^127\.0\.0\.1:/)
  expect(vistos.at(-1)!.origin).toBe(`http://${vistos.at(-1)!.host}`)
})

it('rechaza un dominio ajeno, una orden desde otra página y una orden sin origen', async () => {
  const antes = vistos.length
  const host = `100.64.0.1:${puerto}`
  expect((await pedir(puerto, 'GET', { host: 'malo.example' })).estado).toBe(403)
  expect((await pedir(puerto, 'POST', { host, origin: 'http://malo.example' })).estado).toBe(403)
  expect((await pedir(puerto, 'POST', { host })).estado).toBe(403)
  expect((await pedir((ajeno.address() as AddressInfo).port, 'GET', { host: '100.64.0.1' })).estado).toBe(403)
  expect(vistos).toHaveLength(antes)
})

it('cuando el teléfono cierra el vivo, también lo cierra en el emulador', async () => {
  await new Promise<void>((ok, mal) => {
    const r = request({ host: '127.0.0.1', port: puerto, path: '/vivo', headers: { host: 'casa' } }, (v) => v.once('data', () => { r.destroy(); ok() }))
    r.on('error', (e) => { if ((e as NodeJS.ErrnoException).code !== 'ECONNRESET') mal(e) }).end()
  })
  await expect.poll(() => cerrados).toBe(1)
})

it('sabe qué direcciones son de Tailscale', () => {
  expect(['100.64.0.1', '100.127.255.1', '::ffff:100.70.1.2', 'fd7a:115c:a1e0::1'].every(deTailscale)).toBe(true)
  expect(['192.168.1.5', '100.63.0.1', '100.128.0.1', '10.0.0.1', '', '::1'].some(deTailscale)).toBe(false)
})
