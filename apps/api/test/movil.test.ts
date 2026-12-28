/** La app de Android pide desde su origen y solo desde ese; `/movil` sirve los archivos publicados y nada más. */
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { crearEntorno } from './ayuda.ts'

const APP = 'https://tauri.localhost'
let e: Awaited<ReturnType<typeof crearEntorno>>, carpeta: string, token: string, sistema: string

beforeAll(async () => {
  carpeta = mkdtempSync(join(tmpdir(), 'electsun-movil-'))
  writeFileSync(join(carpeta, 'pruebas-pantallas.json'), '{"numero":1}')
  writeFileSync(join(carpeta, 'pruebas-pantallas.json.minisig'), 'firma')
  for (const capa of [2, 3]) { writeFileSync(join(carpeta, `pruebas-pantallas-${capa}.json`), `{"capa":${capa}}`); writeFileSync(join(carpeta, `pruebas-pantallas-${capa}.json.minisig`), `firma ${capa}`) }
  writeFileSync(join(carpeta, 'pantallas-pruebas-1.tar.gz'), 'paquete')
  writeFileSync(join(carpeta, 'electsun-home-0.1.0-x86_64.apk'), 'apk')
  writeFileSync(join(carpeta, '.oculto'), 'no')
  mkdirSync(join(carpeta, 'sub'))
  writeFileSync(join(carpeta, 'sub', 'x.json'), 'no')
  symlinkSync('/etc/hostname', join(carpeta, 'enlace.json'))
  e = await crearEntorno({ env: { MOVIL_DIR: carpeta } })
  token = await e.entrar('cliente')
  sistema = (await e.ok<{ id: string }[]>('GET', '/sistemas', { token }))[0]!.id
}, 120_000)
afterAll(async () => { await e.cerrar(); rmSync(carpeta, { recursive: true, force: true }) })

const previo = (url: string, origin = APP) => e.app.inject({ method: 'OPTIONS', url, headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization,content-type,ver-como' } })

describe('CORS para la app', () => {
  it('contesta el permiso previo sin sesión, con las cabeceras justas y sin credenciales', async () => {
    for (const url of ['/api/sesion', `/api/sistemas/${sistema}/vivo`, `/api/sistemas/${sistema}/documentos`, `/api/sistemas?ver-como=cliente:${sistema}`]) {
      const r = await previo(url)
      expect(r.statusCode, url).toBe(204)
      expect(r.headers['access-control-allow-origin']).toBe(APP)
      expect(r.headers['access-control-allow-headers']).toBe('authorization, content-type, accept, ver-como')
      expect(r.headers['access-control-allow-methods']).toBe('GET, POST, PUT, DELETE')
      expect(r.headers['access-control-allow-credentials']).toBeUndefined()
    }
  })
  it('a otro origen no le dice nada', async () => {
    for (const origin of ['https://malo.example', 'http://tauri.localhost', 'https://tauri.localhost.malo.example', 'null']) {
      const p = await previo('/api/sesion', origin)
      expect(p.statusCode, origin).not.toBe(204)
      expect(p.headers['access-control-allow-origin']).toBeUndefined()
      const r = await e.pedir('GET', '/sistemas', { token, cabeceras: { origin } })
      expect(r.respuesta.headers['access-control-allow-origin']).toBeUndefined()
    }
  })
  it('las respuestas, también las de error, se dejan leer por la app; y la compresión no pisa `vary`', async () => {
    const bien = await e.pedir('GET', '/sistemas', { token, cabeceras: { origin: APP, 'accept-encoding': 'gzip' } })
    expect(bien.estado).toBe(200)
    expect(bien.respuesta.headers['access-control-allow-origin']).toBe(APP)
    expect(String(bien.respuesta.headers.vary)).toContain('Origin')
    const sin = await e.pedir('GET', '/sistemas', { cabeceras: { origin: APP } })
    expect(sin.estado).toBe(401)
    expect(sin.respuesta.headers['access-control-allow-origin']).toBe(APP)
  })
  it('la galleta no hace falta: entra con `Authorization`', async () => {
    const s = await e.pedir<{ token: string }>('POST', '/sesion/demo', { cuerpo: { rol: 'cliente' }, cabeceras: { origin: APP } })
    expect(s.estado).toBe(200)
    expect(s.cuerpo.token).toBeTruthy()
    expect(s.respuesta.headers['access-control-allow-credentials']).toBeUndefined()
  })
  it('el vivo (SSE) lleva el origen aunque la respuesta se escriba a mano', async () => {
    await e.app.listen({ host: '127.0.0.1', port: 0 })
    const puerto = (e.app.server.address() as { port: number }).port
    const corta = new AbortController()
    const r = await fetch(`http://127.0.0.1:${puerto}/api/sistemas/${sistema}/vivo`, { headers: { origin: APP, authorization: `Bearer ${token}` }, signal: corta.signal })
    expect(r.status).toBe(200)
    expect(r.headers.get('access-control-allow-origin')).toBe(APP)
    expect(r.headers.get('content-type')).toBe('text/event-stream')
    corta.abort()
    const otro = new AbortController()
    const o = await fetch(`http://127.0.0.1:${puerto}/api/sistemas/${sistema}/vivo`, { headers: { origin: 'https://malo.example', authorization: `Bearer ${token}` }, signal: otro.signal })
    expect(o.headers.get('access-control-allow-origin')).toBeNull()
    otro.abort()
  })
})

describe('/movil', () => {
  const pide = (url: string, method: 'GET' | 'HEAD' = 'GET') => e.app.inject({ method, url })
  it('sirve los archivos con su tipo y su caché', async () => {
    for (const [n, tipo, cache] of [
      ['pruebas-pantallas.json', 'application/json', 'no-store'],
      ['pruebas-pantallas.json.minisig', 'text/plain', 'no-store'],
      ['pantallas-pruebas-1.tar.gz', 'application/gzip', 'immutable'],
      ['electsun-home-0.1.0-x86_64.apk', 'application/vnd.android.package-archive', 'no-cache'],
    ] as const) {
      const r = await pide(`/movil/${n}`)
      expect(r.statusCode, n).toBe(200)
      expect(r.headers['content-type']).toContain(tipo)
      expect(r.headers['cache-control']).toContain(cache)
    }
    expect((await pide('/movil/pruebas-pantallas.json')).body).toBe('{"numero":1}')
  })
  it('cada capa recibe su manifiesto, y la que no está no recibe otro', async () => {
    for (const capa of [2, 3]) {
      const m = await pide(`/movil/pruebas-pantallas-${capa}.json`), f = await pide(`/movil/pruebas-pantallas-${capa}.json.minisig`)
      expect([m.json(), f.body]).toEqual([{ capa }, `firma ${capa}`])
      for (const r of [m, f]) expect(r.headers['cache-control']).toBe('no-store')
    }
    expect((await pide('/movil/pruebas-pantallas-4.json')).statusCode).toBe(404)
  })
  it('sin listar, sin carpetas, sin ocultos, sin enlaces y sin salirse', async () => {
    for (const url of ['/movil', '/movil/', '/movil/nada.json', '/movil/.oculto', '/movil/sub', '/movil/sub/x.json', '/movil/enlace.json', '/movil/..%2f..%2fetc%2fpasswd', '/movil/%2e%2e%2fx', '/movil/../movil.test.ts']) {
      const r = await pide(url)
      expect(r.statusCode, url).toBe(404)
    }
  })
})

describe('los enlaces que abren la app', () => {
  const de = '/.well-known/assetlinks.json', huella = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, '0').toUpperCase()).join(':')
  it('sin huellas no existe, y tampoco cae en la página de la app', async () => {
    const r = await e.app.inject({ method: 'GET', url: de })
    expect(r.statusCode).toBe(404)
    expect(r.headers['content-type']).toMatch(/json/)
  })
  it('con ellas dice qué app y qué certificados, sin sesión; las que no lo parecen se quedan fuera', async () => {
    const otra = huella.replace(/:/g, '').toLowerCase().replace(/^00/, 'ff')
    const con = await crearEntorno({ env: { MOVIL_HUELLAS: ` ${huella}, ${otra} ,no-es, AA:BB ,` } })
    try {
      const r = await con.app.inject({ method: 'GET', url: de })
      expect(r.statusCode).toBe(200)
      expect(r.headers['content-type']).toMatch(/^application\/json/)
      expect(r.json()).toEqual([{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: 'net.electsun.home', sha256_cert_fingerprints: [huella, `FF${huella.slice(2)}`] } }])
    } finally { await con.cerrar() }
  }, 120_000)
})
