/** Cuando no se entra o Electsun no responde: quién falla, qué se dice y cada cuánto se vuelve a probar. */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { atasco, segunFalla, servidorMal, sinRedDe } from '../src/datos/app.ts'
import { verDe } from '../src/fuentes/motor.ts'
import { fuenteApi } from '../src/fuentes/real/api.ts'
import { malDe } from '../src/fuentes/real/entrada.ts'
import { corteDe, ErrorDatos, errorDe, type Fuente } from '../src/fuentes/real/fuente.ts'
import { arrancar, enLinea, leer, parar, refrescar } from '../src/fuentes/real/tienda.ts'
import { crearReintento, esperaDe, type Corte, type EstadoReintento } from '../src/ui/reintento.ts'

afterEach(() => { parar(); vi.useRealTimers(); vi.unstubAllGlobals() })

describe('qué clase de fallo es cada respuesta', () => {
  const PAGINA = '<html><body>502 Bad Gateway</body></html>', json = (c: object) => JSON.stringify(c)
  const con = async (estado: number, cuerpo: string, tipo = 'text/html', cab = {}) => { vi.stubGlobal('fetch', async () => { if (!estado) throw new TypeError('Failed to fetch'); return new Response(cuerpo, { status: estado, headers: { 'content-type': tipo, ...cab } }) }); return fuenteApi('/api').pedir('entrar', { entrada: { correo: 'a@b.co', clave: 'x' } }).then(() => null, (e: unknown) => malDe(e)) }
  const J = 'application/json'
  it.each([502, 503, 504, 520, 521, 522, 523, 524, 525, 526, 530])('%i con una página: es Electsun', async (n) => expect(await con(n, PAGINA)).toMatchObject({ que: 'servidor' }))
  it('el de respaldo esperando, una página en vez de datos y un fallo nuestro: también', async () => {
    expect(await con(503, json({ codigo: 'esperando', mensaje: 'x' }), J)).toMatchObject({ que: 'servidor' }); expect(await con(503, '')).toMatchObject({ que: 'servidor' })
    expect(await con(200, PAGINA)).toMatchObject({ que: 'servidor' }); expect(await con(500, json({ codigo: 'error', mensaje: 'Algo falló en el servidor.' }), J)).toMatchObject({ que: 'servidor' })
  })
  it('sin salir del teléfono, es el internet', async () => { expect(await con(0, '')).toMatchObject({ que: 'internet' }); expect(await con(200, '{"tok', J)).toMatchObject({ que: 'internet' }) })
  it('la clave mala, el correo a medias y la cuenta cerrada son cosas distintas', async () => {
    expect(await con(401, json({ codigo: 'credenciales', mensaje: 'Correo o clave incorrectos.' }), J)).toEqual({ que: 'clave', t: 'Correo o clave incorrectos.' })
    expect(await con(400, json({ codigo: 'datos_invalidos', mensaje: 'correo: Invalid email' }), J)).toEqual({ que: 'correo', t: 'Revisa el correo.' })
    expect(await con(403, json({ codigo: 'sin_acceso', mensaje: 'Tu cuenta ya no tiene acceso.' }), J)).toMatchObject({ que: 'otro' })
  })
  it('demasiados intentos: con cuánto falta si se sabe, y si no, sin inventarlo', async () => {
    const cerca = (m: Awaited<ReturnType<typeof con>>, s: number) => { expect(m!.que).toBe('espera'); expect(Math.abs(m!.hasta! - Date.now() - s * 1000)).toBeLessThan(500) }
    cerca(await con(429, json({ codigo: 'demasiados_intentos', mensaje: 'x', espera: 720 }), J), 720); cerca(await con(429, PAGINA, 'text/html', { 'retry-after': '30' }), 30)
    expect(await con(429, json({ codigo: 'demasiados_intentos', mensaje: 'x' }), J)).toMatchObject({ que: 'espera', hasta: null })
  })
  it('un fallo de la API en una sola cosa no es un corte', () => { expect(corteDe(errorDe(500, { codigo: 'error', mensaje: 'x' }))).toBeNull(); expect(corteDe(errorDe(404, null))).toBeNull() })
})

describe('volver a probar', () => {
  it('cada vez espera más, con azar y con tope', () => {
    expect([1, 2, 3, 4, 5, 50].map((n) => esperaDe(n, () => 0))).toEqual([6000, 12_000, 24_000, 48_000, 60_000, 60_000]); expect(esperaDe(1, () => 1)).toBe(4000)
    expect(new Set(Array.from({ length: 30 }, () => esperaDe(5))).size).toBeGreaterThan(20)
  })
  it('sigue solo hasta que sale, sin dos a la vez, y el botón no reinicia la cuenta', async () => {
    vi.useFakeTimers(); let dice: Corte | null = 'servidor', n = 0, E!: EstadoReintento
    const R = crearReintento(async () => { n++; return dice }, (e) => { E = e }, () => 0)
    await R.ya(); expect([n, E.corte, E.hasta - Date.now()]).toEqual([1, 'servidor', 6000]); await vi.advanceTimersByTimeAsync(5999); expect(n).toBe(1); await vi.advanceTimersByTimeAsync(1); expect(n).toBe(2)
    void R.ya(); void R.ya(); await vi.advanceTimersByTimeAsync(0); expect([n, E.hasta - Date.now()]).toEqual([3, 24_000])
    dice = null; await vi.advanceTimersByTimeAsync(24_000); expect([n, E.corte]).toEqual([4, null]); await vi.advanceTimersByTimeAsync(300_000); expect(n).toBe(4)
  })
  it('al irse de la pantalla no queda nada probando', async () => { vi.useFakeTimers(); let n = 0; const R = crearReintento(async () => { n++; return 'servidor' }, () => {}); await R.ya(); R.para(); await vi.advanceTimersByTimeAsync(300_000); expect(n).toBe(1) })
})

describe('dentro, con el servidor caído', () => {
  let responde: (n: string) => Promise<unknown>, pedidas: string[]
  const caido = () => Promise.reject(errorDe(502, null)), vacia = () => Promise.resolve({ filas: [], totalFilas: 0 }), Q = (i: number) => ({ consulta: { pagina: i, porPagina: 200 } })
  beforeEach(() => { vi.useFakeTimers(); pedidas = []; arrancar({ pedir: (n: string) => { pedidas.push(n); return responde(n) }, escuchar: () => () => {} } as unknown as Fuente) })
  const pasa = (ms = 50) => vi.advanceTimersByTimeAsync(ms)
  it('se dice que es Electsun, no la señal; con el teléfono sin red, al revés', async () => {
    responde = caido; leer('listaFacturas', Q(1)); await pasa()
    expect([enLinea(), atasco(), segunFalla('Sin conexión'), servidorMal()]).toEqual([false, 'servidor', 'Electsun no responde', null]); expect(sinRedDe()).toMatch(/^las /)
    refrescar(); responde = () => Promise.reject(new ErrorDatos(0, 'sin_internet', 'x')); leer('listaFacturas', Q(1)); await pasa(); expect([atasco(), segunFalla('Sin conexión')]).toEqual(['senal', 'Sin conexión'])
  })
  it('cien listas no son cien peticiones, y cada una dice por qué está vacía', async () => {
    responde = caido; const mira = () => { for (let i = 1; i <= 100; i++) leer('listaFacturas', Q(i)) }
    mira(); await pasa(); expect(pedidas.length).toBeLessThanOrEqual(8); const antes = pedidas.length; mira(); await pasa(1000); expect(pedidas).toHaveLength(antes); expect(atasco()).toBe('servidor')
    for (let t = 0; t < 600; t++) { mira(); await pasa(1000) } expect(pedidas.length).toBeLessThan(120)
  })
  it('al volver se pide solo, sin tocar nada', async () => {
    responde = caido; leer('listaFacturas', Q(1)); await pasa(); responde = vacia
    for (let t = 0; t < 7; t++) { leer('listaFacturas', Q(1)); await pasa(1000) }
    expect(leer('listaFacturas', Q(1))).toEqual({ filas: [], totalFilas: 0 }); expect([enLinea(), atasco()]).toEqual([true, null])
  })
  it('una sola que no sale mientras las demás llegan no apaga la app', async () => {
    responde = (n) => (n === 'listaFacturas' ? new Promise((_, no) => setTimeout(() => no(errorDe(524, null)), 500)) : vacia()); leer('listaFacturas', Q(1)); await pasa(100); leer('listaSolicitudes', Q(1)); await pasa(1000)
    expect(enLinea()).toBe(true); expect(servidorMal()).toBe('No se pudo cargar')
  })
})

it('una dirección mal copiada no tumba la pantalla', () => expect(verDe({ pathname: '/%zz' })).toEqual({ id: '%zz', de: undefined, eq: undefined }))

describe('la página de fuera de servicio', () => {
  const T = fs.readFileSync(path.join(import.meta.dirname, '../public/fuera.html'), 'utf8')
  it('pesa poco y no pide nada de fuera', () => { expect(Buffer.byteLength(T)).toBeLessThan(40 * 1024); expect(T).not.toMatch(/<script[^>]+src=|<link|@import|url\((?!["']?(?:#|data:))|\son\w+=/i); expect(T.replace(/http:\/\/www\.w3\.org\/\S+/g, '')).not.toMatch(/https?:/) })
  /** Corre su guion con un servidor que contesta `estado`. */
  const corre = async (estado: number) => { vi.useFakeTimers(); const recarga = vi.fn(), pide = vi.fn(async () => { if (!estado) throw new TypeError('x'); return { status: estado } }); new Function('fetch', 'location', 'document', 'addEventListener', /<script>([\s\S]*)<\/script>/.exec(T)![1]!)(pide, { reload: recarga }, { hidden: false, getElementById: () => ({}), addEventListener() {} }, () => {}); await vi.advanceTimersByTimeAsync(50_000); return { recarga: recarga.mock.calls.length, pide } }
  it.each([200, 401])('con un %i ha vuelto: recarga', async (n) => { const r = await corre(n); expect(r.recarga).toBeGreaterThan(0); expect((r.pide.mock.calls as unknown[][])[0]![0]).toBe('/api/yo') })
  it.each([0, 404, 502, 503, 530])('con un %i, no', async (n) => { const r = await corre(n); expect(r.recarga).toBe(0); expect(r.pide.mock.calls.length).toBeGreaterThan(1) })
})
