/** El mapa con calles sale por trozos, solo ese archivo, y la app de Android también lo puede leer. */
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { trozoDe } from '../src/mapa.ts'
import { crearEntorno } from './ayuda.ts'

const APP = 'https://tauri.localhost', N = 'rd-20261227.pmtiles', TODO = '0123456789abcdefghij'
let e: Awaited<ReturnType<typeof crearEntorno>>, carpeta: string

beforeAll(async () => {
  carpeta = mkdtempSync(join(tmpdir(), 'electsun-mapa-'))
  writeFileSync(join(carpeta, 'zz-20260101.pmtiles'), 'viejo')
  writeFileSync(join(carpeta, N), TODO)
  writeFileSync(join(carpeta, 'otro.txt'), 'no')
  writeFileSync(join(carpeta, '.oculto-20261227.pmtiles'), 'no')
  mkdirSync(join(carpeta, 'sub-20271227.pmtiles'))
  symlinkSync('/etc/hostname', join(carpeta, 'enlace-20271227.pmtiles'))
  e = await crearEntorno({ env: { MAPA_DIR: carpeta } })
}, 120_000)
afterAll(async () => { await e.cerrar(); rmSync(carpeta, { recursive: true, force: true }) })

const pide = (url: string, headers: Record<string, string> = {}, method: 'GET' | 'HEAD' | 'OPTIONS' = 'GET') => e.app.inject({ method, url, headers })

describe('qué trozo se pide', () => {
  it('los dos extremos, desde uno, los últimos, y lo que se pasa del final', () => {
    expect(trozoDe('bytes=2-5', 20)).toEqual({ desde: 2, hasta: 5 })
    expect(trozoDe('bytes=15-', 20)).toEqual({ desde: 15, hasta: 19 })
    expect(trozoDe('bytes=-4', 20)).toEqual({ desde: 16, hasta: 19 })
    expect(trozoDe('bytes=-400', 20)).toEqual({ desde: 0, hasta: 19 })
    expect(trozoDe('bytes=0-16383', 20)).toEqual({ desde: 0, hasta: 19 })
  })
  it('fuera del archivo no; lo que no se entiende, entero', () => {
    expect(trozoDe('bytes=20-30', 20)).toBe(false)
    expect(trozoDe('bytes=-0', 20)).toBe(false)
    for (const r of [undefined, '', 'bytes=', 'bytes=-', 'bytes=5-2', 'bytes=0-1,4-5', 'renglones=0-1']) expect(trozoDe(r, 20), r).toBeNull()
  })
})

describe('/mapa', () => {
  it('dice cuál es el de ahora: el de la fecha más nueva, sin carpetas ni enlaces', async () => {
    const r = await pide('/mapa/actual.json')
    expect(r.json()).toEqual({ archivo: N })
    expect(r.headers['cache-control']).toBe('no-cache')
  })
  it('un trozo es 206, con su sitio, y se guarda para siempre', async () => {
    const r = await pide(`/mapa/${N}`, { range: 'bytes=2-5' })
    expect([r.statusCode, r.body, r.headers['content-range'], r.headers['content-length']]).toEqual([206, '2345', 'bytes 2-5/20', '4'])
    expect(r.headers['cache-control']).toBe('public, max-age=31536000, immutable')
    expect(r.headers['accept-ranges']).toBe('bytes')
    expect(r.headers['content-encoding']).toBeUndefined()
    expect((await pide(`/mapa/${N}`, { range: 'bytes=15-9999' })).body).toBe('fghij')
  })
  it('entero, su tamaño sin bajarlo y el 416', async () => {
    const todo = await pide(`/mapa/${N}`), cabeza = await pide(`/mapa/${N}`, {}, 'HEAD'), fuera = await pide(`/mapa/${N}`, { range: 'bytes=20-' })
    expect([todo.statusCode, todo.body]).toEqual([200, TODO])
    expect([cabeza.statusCode, cabeza.body, cabeza.headers['content-length']]).toEqual([200, '', '20'])
    expect([fuera.statusCode, fuera.headers['content-range']]).toEqual([416, 'bytes */20'])
    expect(fuera.headers['cache-control']).toBe('no-store')
  })
  it('con su etiqueta no se repite, y un trozo de otra versión no se mezcla', async () => {
    const etag = String((await pide(`/mapa/${N}`)).headers.etag)
    expect(etag).toMatch(/^"[a-z0-9]+-[a-z0-9]+"$/)
    expect((await pide(`/mapa/${N}`, { 'if-none-match': etag })).statusCode).toBe(304)
    expect((await pide(`/mapa/${N}`, { range: 'bytes=0-1', 'if-range': etag })).statusCode).toBe(206)
    expect((await pide(`/mapa/${N}`, { range: 'bytes=0-1', 'if-range': '"otra"' })).statusCode).toBe(200)
  })
  it('sin listar, sin otros archivos, sin ocultos, sin enlaces y sin salirse', async () => {
    for (const url of ['/mapa/', '/mapa/otro.txt', '/mapa/nada-20261227.pmtiles', '/mapa/.oculto-20261227.pmtiles', '/mapa/sub-20271227.pmtiles', '/mapa/enlace-20271227.pmtiles', '/mapa/..%2f..%2fetc%2fpasswd', '/mapa/%2e%2e%2fx', `/mapa/x/${N}`]) expect((await pide(url)).statusCode, url).toBe(404)
  })
  it('la app de Android lo pide por trozos y puede leer lo que contesta', async () => {
    const previo = await pide(`/mapa/${N}`, { origin: APP, 'access-control-request-method': 'GET', 'access-control-request-headers': 'range' }, 'OPTIONS')
    expect(previo.statusCode).toBe(204)
    expect(previo.headers['access-control-allow-origin']).toBe(APP)
    expect(previo.headers['access-control-allow-headers']).toContain('range')
    for (const r of [await pide(`/mapa/${N}`, { origin: APP, range: 'bytes=0-3' }), await pide('/mapa/actual.json', { origin: APP })]) {
      expect(r.headers['access-control-allow-origin']).toBe(APP)
      expect(r.headers['access-control-expose-headers']).toBe('content-range, content-length, etag')
      expect(r.headers['access-control-allow-credentials']).toBeUndefined()
      expect(r.headers.vary).toBe('Origin')
    }
  })
  it('a otro origen no le dice nada', async () => {
    for (const origin of ['https://malo.example', 'http://tauri.localhost', 'null']) {
      expect((await pide(`/mapa/${N}`, { origin, 'access-control-request-method': 'GET' }, 'OPTIONS')).statusCode).toBe(404)
      expect((await pide(`/mapa/${N}`, { origin, range: 'bytes=0-3' })).headers['access-control-allow-origin']).toBeUndefined()
    }
  })
})
it('sin carpeta, no hay mapa y se dice', async () => {
  const sin = await crearEntorno()
  try {
    expect((await sin.app.inject({ url: '/mapa/actual.json' })).json()).toEqual({ archivo: null })
    expect((await sin.app.inject({ url: `/mapa/${N}` })).statusCode).toBe(404)
  } finally { await sin.cerrar() }
}, 120_000)
