/** La app se abre sin señal: con la red lenta se sirve la copia, y aun así la versión nueva tiene que quedar guardada. */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'

const codigo = readFileSync(fileURLToPath(new URL('../public/sw.js', import.meta.url)), 'utf8')
const html = (t: string) => new Response(`<html>${t}</html>`, { headers: { 'content-type': 'text/html' } })
const turno = () => new Promise((r) => setTimeout(r, 0))

/**
 * Lo justo de un service worker, con sus dos reglas: `waitUntil` falla si el evento ya terminó, y sin un evento vivo el
 * navegador puede matarlo, así que lo que pida a partir de ahí se queda sin contestar.
 */
function montar(red: (r: unknown) => Promise<Response>) {
  const caja = new Map<string, Response>(), oyentes: Record<string, (e: unknown) => void> = {}, plazos: (() => void)[] = []
  const ruta = (k: string | { url: string }) => (typeof k === 'string' ? k : new URL(k.url).pathname)
  let vivos = 0, despachando = false, empezado = false
  const vivo = <T>(f: () => Promise<T>) => (empezado && !despachando && !vivos ? new Promise<T>(() => {}) : f())
  const cache = { match: (k: string) => vivo(async () => caja.get(ruta(k))?.clone()), put: (k: string, r: Response) => vivo(async () => { caja.set(ruta(k), r) }), keys: async () => [], delete: async () => true }
  runInNewContext(codigo, {
    self: { addEventListener: (t: string, f: (e: unknown) => void) => { oyentes[t] = f }, skipWaiting: async () => {}, clients: { claim: async () => {} } },
    caches: { open: async () => cache, keys: async () => [], delete: async () => true }, fetch: (p: unknown) => vivo(() => red(p)), location: { origin: 'https://app.test' }, setTimeout: (f: () => void) => { plazos.push(f) }, URL, Response, Promise, Set,
  })
  const navegar = (url = 'https://app.test/visitas', mode = 'navigate') => {
    let respuesta: Promise<Response> | undefined
    despachando = true; empezado = true
    const alargar = (p: Promise<unknown>) => {
      if (!despachando && !vivos) throw new Error('InvalidStateError: el evento ya terminó')
      vivos++; void p.catch(() => {}).then(() => { vivos-- })
    }
    oyentes.fetch!({ request: { method: 'GET', url, mode }, waitUntil: alargar, respondWith: (p: Promise<Response>) => { respuesta = p; alargar(p) } })
    despachando = false
    return respuesta!
  }
  return { caja, navegar, vencerPlazo: () => plazos.splice(0).forEach((f) => f()) }
}

describe('service worker', () => {
  it('con la red a más de 4 s sirve la copia y, cuando llega, guarda la versión nueva', async () => {
    let llega = () => {}
    const m = montar((pedido) => (typeof pedido === 'string' ? Promise.resolve(html('nueva')) : new Promise<Response>((s) => { llega = () => s(html('nueva')) })))
    m.caja.set('/index.html', html('vieja'))
    const respuesta = m.navegar()
    await turno(); m.vencerPlazo()
    expect(await (await respuesta).text()).toContain('vieja')
    await turno(); llega()
    for (let i = 0; i < 20; i++) await turno()
    expect(await m.caja.get('/index.html')!.clone().text()).toContain('nueva')
  })
  it('sin red sirve la copia', async () => {
    const m = montar(() => Promise.reject(new Error('sin red')))
    m.caja.set('/index.html', html('vieja'))
    expect(await (await m.navegar()).text()).toContain('vieja')
  })
  it('con el servidor caído, un dibujo guardado vale más que su error; sin guardar, se ve el error', async () => {
    const m = montar(async () => new Response('error code: 502', { status: 502 })), foto = 'https://app.test/escenas/equipos/equipos.json'
    expect((await m.navegar(foto, 'cors')).status).toBe(502)
    m.caja.set('/escenas/equipos/equipos.json', new Response('{"piezas":{}}'))
    expect(await (await m.navegar(foto, 'cors')).text()).toContain('piezas')
  })
})
