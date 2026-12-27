/** La web que sirve la API: comprimida, con caché larga solo para lo que lleva huella, y las rutas de la app en index.html. */
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brotliCompressSync, brotliDecompressSync } from 'node:zlib'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { crearEntorno, type Entorno } from './ayuda.ts'

let e: Entorno
const web = mkdtempSync(join(tmpdir(), 'electsun-web-'))
const poner = (ruta: string, texto: string) => { writeFileSync(join(web, ruta), texto); writeFileSync(join(web, `${ruta}.br`), brotliCompressSync(texto)) }
beforeAll(async () => {
  mkdirSync(join(web, 'assets'))
  poner('index.html', '<h1>Electsun</h1>'); poner('sw.js', '// cáscara'); poner('assets/app-abc123.js', 'let sol = 1')
  e = await crearEntorno({ sembrar: false, env: { WEB_DIR: web } })
})
afterAll(async () => { await e.cerrar(); rmSync(web, { recursive: true, force: true }) })
const pedir = (url: string, codificacion = 'br') => e.app.inject({ url, headers: { 'accept-encoding': codificacion } })

it('lo que lleva huella se guarda para siempre y viaja en brotli', async () => {
  const r = await pedir('/assets/app-abc123.js')
  expect(r.headers).toMatchObject({ 'content-encoding': 'br', 'cache-control': expect.stringContaining('immutable'), 'content-type': expect.stringContaining('javascript') })
  expect(brotliDecompressSync(r.rawPayload).toString()).toBe('let sol = 1')
  expect((await pedir('/assets/app-abc123.js', 'identity')).payload).toBe('let sol = 1')
})
it('la página y el trabajador sin señal se preguntan siempre', async () => {
  for (const ruta of ['/', '/index.html', '/sw.js']) expect((await pedir(ruta)).headers['cache-control'], ruta).toBe('public, max-age=0')
})
it('una ruta de la app abre la página; una de la API o un archivo que no existe, no', async () => {
  const r = await pedir('/clientes/nuevo', 'identity')
  expect([r.statusCode, r.payload]).toEqual([200, '<h1>Electsun</h1>'])
  expect((await pedir('/api/nada')).statusCode).toBe(404)
  expect((await pedir('/assets/viejo.js')).statusCode).toBe(404)
})

it('todo sale con las cabeceras de seguridad, y el guion de la página entra solo por su huella', async () => {
  poner('index.html', '<h1>Electsun</h1><script>var cielo = 1</script><script src="/assets/app-abc123.js" defer></script>')
  const huella = createHash('sha256').update('var cielo = 1').digest('base64')
  for (const ruta of ['/', '/index.html', '/clientes/nuevo', '/assets/app-abc123.js', '/sw.js', '/api/soporte', '/api/nada', '/api/yo']) {
    const h = (await pedir(ruta)).headers
    expect(h, ruta).toMatchObject({ 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY' })
    const csp = String(h['content-security-policy'])
    expect(csp, ruta).toContain("frame-ancestors 'none'")
    expect(csp, ruta).toContain(`script-src 'self' 'sha256-${huella}';`)
    // Lo que la app necesita: imágenes en memoria y nada de fuera.
    expect(csp, ruta).toContain("img-src 'self' data: blob:")
    expect(csp, ruta).not.toMatch(/https?:|unsafe-eval|\*/)
  }
})
