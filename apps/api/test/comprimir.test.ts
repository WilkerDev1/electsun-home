/** Las respuestas JSON grandes salen comprimidas, y solo ellas. */
import { brotliDecompressSync, gunzipSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { codificacion, DESDE } from '../src/comprimir.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { CLAVE, crearEntorno, type Entorno } from './ayuda.ts'

const casa = idDemo('casa-hibrida')
let e: Entorno, admin: string
beforeAll(async () => {
  e = await crearEntorno()
  admin = await e.entrar('administrador')
}, 120_000)
afterAll(() => e.cerrar())

const pide = (url: string, acepta?: string) => e.app.inject({ url: `/api${url}`, headers: { authorization: `Bearer ${admin}`, ...(acepta !== undefined && { 'accept-encoding': acepta }) } })

describe('comprimir', () => {
  it('elige lo que el cliente entiende', () => {
    for (const [acepta, sale] of [['gzip, deflate, br', 'br'], ['gzip, deflate', 'gzip'], ['br;q=0, gzip;q=0.5', 'gzip'], ['br;q=0', null], ['identity', null], ['', null], [undefined, null]] as const) {
      expect(codificacion(acepta), String(acepta)).toBe(sale)
    }
  })

  it('una respuesta grande llega entera, con menos de la mitad del peso', async () => {
    const igual = await pide('/flota')
    expect(igual.headers['content-encoding']).toBeUndefined()
    expect(igual.payload.length).toBeGreaterThan(DESDE)
    for (const [acepta, abrir] of [['br', brotliDecompressSync], ['gzip', gunzipSync]] as const) {
      const r = await pide('/flota', acepta)
      expect(r.headers).toMatchObject({ 'content-encoding': acepta, vary: expect.stringContaining('accept-encoding'), 'cache-control': 'no-store' })
      expect(Number(r.headers['content-length'])).toBe(r.rawPayload.length)
      expect(r.rawPayload.length).toBeLessThan(igual.rawPayload.length / 2)
      expect(abrir(r.rawPayload).toString()).toBe(igual.payload)
    }
  })

  it('lo pequeño, lo de la sesión, las fotos y lo que no es JSON salen como estaban', async () => {
    const chica = await pide('/soporte', 'br')
    expect([chica.statusCode, chica.headers['content-encoding']]).toEqual([200, undefined])
    // Aunque pesaran: entrar y sus enlaces nunca.
    const s = await e.app.inject({ method: 'POST', url: '/api/sesion', headers: { 'accept-encoding': 'br', 'content-type': 'application/json' }, payload: JSON.stringify({ correo: 'cliente@demo.electsun.test', clave: CLAVE }) })
    expect([s.statusCode, s.headers['content-encoding']]).toEqual([200, undefined])
    const sistema = (await pide(`/sistemas/${casa}`)).json() as { foto?: string | null }
    const galeria = (await pide(`/sistemas/${casa}/fotos`)).json() as { filas: { url: string }[] }
    const foto = await pide((sistema.foto ?? galeria.filas[0]!.url).replace('/api', ''), 'br')
    expect([foto.statusCode, foto.headers['content-type'], foto.headers['content-encoding']]).toEqual([200, 'image/jpeg', undefined])
    const csv = await pide('/listas/sistemas?formato=csv', 'br')
    expect([csv.statusCode, csv.headers['content-encoding']]).toEqual([200, undefined])
    // Un error también se lee tal cual.
    const no = await pide(`/sistemas/${idDemo('no-existe')}`, 'br')
    expect([no.statusCode, no.headers['content-encoding']]).toEqual([404, undefined])
  })
})
