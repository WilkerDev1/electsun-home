/** Fotos, documentos y descargas dentro de la app de Android. En el navegador no cambia nada. */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, test, vi } from 'vitest'
import { almacenDeFotos, esImagenApi, TOPE_BYTES, TOPE_FOTOS } from '../src/nativo/archivos.ts'
import { FotoApi } from '../src/ui/FotoApi.tsx'

afterEach(() => { delete (globalThis as { electsunNativo?: unknown }).electsunNativo; vi.unstubAllGlobals(); vi.resetModules() })
const espera = () => new Promise((r) => setTimeout(r, 0))

test('solo se piden las imágenes de la API: ni otro servidor, ni otra ruta, ni saltos de carpeta', () => {
  for (const bien of ['/api/fotos/9b1f0c3a-1111-2222-3333-444455556666', '/api/documentos/d-1?ver=1', '/api/fotos/f1?ver-como=cliente%3As1', '/api/problemas/p1/foto']) assert.equal(esImagenApi(bien), true, bien)
  for (const mal of ['https://otro.example/api/fotos/1', '//otro.example/api/fotos/1', '/api/fotos/../sesion', '/api/fotos/1/../../yo', '/api/fotos/%2e%2e', '/api/yo', '/api/documentos', '/api/fotos/', '/api/problemas/p1', '/api/problemas/p1/foto/x', '/api/fotos/1#/api/yo', '/api/fotos/1\n', '@otro.example/api/fotos/1', 'blob:https://tauri.localhost/x']) assert.equal(esImagenApi(mal), false, mal)
})

/** Un almacén con fotos de mentira: se ve cuántas se piden, cuáles siguen vivas en memoria y se decide cuándo llega cada una. */
function banco(o: { bytes?: number; tope?: number; cuantas?: number } = {}) {
  const pedidas: string[] = [], vivas = new Set<string>(), por: { url: string; llega: () => void; falla: () => void; senal: AbortSignal }[] = []
  let n = 0
  const A = almacenDeFotos({
    ...o,
    trae: (url, senal) => new Promise<Blob>((si, no) => { pedidas.push(url); por.push({ url, senal, llega: () => si({ size: o.bytes ?? 100 } as Blob), falla: () => no(new Error('no')) }); senal.addEventListener('abort', () => no(new Error('cortada'))) }),
    crea: () => { const u = `blob:${++n}`; vivas.add(u); return u }, suelta: (u) => { assert.ok(vivas.delete(u), `se soltó dos veces ${u}`) },
  })
  const llegan = async () => { while (por.length) { por.shift()!.llega(); await espera(); await espera() } }
  return { A, pedidas, vivas, por, llegan }
}

test('la misma foto se pide una vez, aunque la quieran dos sitios o se vuelva a ella', async () => {
  const b = banco(); let uno = 0, dos = 0
  const a = b.A.quiere('/api/fotos/1', () => uno++), c = b.A.quiere('/api/fotos/1', () => dos++)
  await b.llegan(); assert.deepEqual(b.pedidas, ['/api/fotos/1']); assert.equal(uno, 1); assert.equal(dos, 1); assert.equal(b.A.ver('/api/fotos/1').estado, 'lista')
  a(); c(); b.A.quiere('/api/fotos/1', () => {}); assert.equal(b.pedidas.length, 1, 'seguía guardada'); assert.equal(b.A.ver('/api/fotos/1').blob, 'blob:1')
})

test('pocas a la vez, y las que se van antes de tocarles no se piden', async () => {
  const b = banco(), dejan = Array.from({ length: 30 }, (_, i) => b.A.quiere(`/api/fotos/${i}`, () => {}))
  assert.equal(b.pedidas.length, 4); assert.equal(b.A.medida().enCola, 26)
  for (const d of dejan.slice(4, 29)) d()
  await b.llegan(); assert.deepEqual(b.pedidas.map((u) => u.split('/').at(-1)), ['0', '1', '2', '3', '29'])
  // Una que ya iba de camino y deja de querer alguien se corta.
  const deja = b.A.quiere('/api/fotos/x', () => {}), p = b.por.at(-1)!; deja(); assert.equal(p.senal.aborted, true)
})

test('con quinientas fotos, lo guardado no pasa del tope y lo que ya no se ve se suelta', async () => {
  const b = banco({ bytes: 400 * 1024 }); let ventana: (() => void)[] = [], masBytes = 0, masVivas = 0
  // Como al desplazar: seis a la vista cada vez.
  for (let i = 0; i < 500; i += 6) {
    const nuevas = Array.from({ length: 6 }, (_, k) => b.A.quiere(`/api/fotos/${i + k}`, () => {}))
    for (const d of ventana) d(); ventana = nuevas
    await b.llegan(); masBytes = Math.max(masBytes, b.A.medida().bytes); masVivas = Math.max(masVivas, b.vivas.size)
  }
  assert.equal(b.pedidas.length, 504)
  console.log(`504 fotos de 400 KB: como mucho ${(masBytes / 2 ** 20).toFixed(1)} MB y ${masVivas} en memoria`)
  assert.ok(masBytes <= TOPE_BYTES, `${masBytes}`); assert.ok(masVivas <= TOPE_FOTOS, `${masVivas}`); assert.equal(b.vivas.size, b.A.medida().fotos)
})

test('lo que se está viendo no se suelta aunque pase del tope', async () => {
  const b = banco({ bytes: 1000, tope: 2000, cuantas: 2 }), dejan = Array.from({ length: 5 }, (_, i) => b.A.quiere(`/api/fotos/${i}`, () => {}))
  await b.llegan(); assert.equal(b.vivas.size, 5); for (const d of dejan) d(); assert.equal(b.vivas.size, 2)
})

test('al cambiar de cuenta se suelta todo, y lo que venía de camino no entra', async () => {
  const b = banco(); const avisos: (boolean | undefined)[] = []
  const deja = b.A.quiere('/api/fotos/1', (o) => avisos.push(o)); await b.llegan()
  b.A.quiere('/api/fotos/2', () => {}); const deCamino = b.por.at(-1)!
  b.A.olvida(); assert.equal(b.vivas.size, 0); assert.equal(deCamino.senal.aborted, true); assert.deepEqual(avisos, [undefined, true])
  deCamino.llega(); await espera(); await espera(); assert.equal(b.vivas.size, 0); assert.equal(b.A.ver('/api/fotos/2').blob, undefined)
  // Soltar lo de antes no rompe nada, y quien sigue mirando la vuelve a pedir.
  deja(); b.A.quiere('/api/fotos/1', () => {}); assert.equal(b.pedidas.filter((u) => u.endsWith('/1')).length, 2)
})

test('si falla se dice, y se puede repetir', async () => {
  const b = banco(); let veces = 0
  b.A.quiere('/api/fotos/1', () => veces++); b.por.shift()!.falla(); await espera(); await espera()
  assert.equal(b.A.ver('/api/fotos/1').estado, 'mal'); assert.equal(veces, 1)
  b.A.reintenta('/api/fotos/1'); assert.equal(b.A.ver('/api/fotos/1').estado, 'espera'); await b.llegan(); assert.equal(b.A.ver('/api/fotos/1').estado, 'lista'); assert.equal(b.pedidas.length, 2)
})

/** Los módulos como se cargan dentro de la app, con el binario de mentira. */
async function enApp() {
  vi.stubGlobal('addEventListener', () => {}); vi.stubGlobal('document', { body: null, documentElement: null }); vi.resetModules()
  ;(await import('../src/nativo/mentira.ts')).mentira({ pinta: false })
  return { archivos: await import('../src/nativo/archivos.ts'), M: (globalThis as unknown as { __movil: { ordenes: { orden: string; con: Record<string, unknown> }[] } }).__movil }
}

test('se piden con la sesión, sin guardar copia y sin seguir a otro sitio; sin sesión no se pide nada', async () => {
  const { archivos: A } = await enApp()
  const pide: [string, RequestInit][] = []; let tipo = 'image/jpeg', estado = 200
  vi.stubGlobal('fetch', async (u: string, o: RequestInit) => { pide.push([u, o]); return new Response('jpg', { status: estado, headers: { 'content-type': tipo } }) })
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:1', revokeObjectURL: () => {} }))
  const { fuenteApi } = await import('../src/fuentes/real/api.ts'), f = A.conArchivos(fuenteApi('https://app.example/api'))
  const llega = async (url: string) => { const deja = A.fotos.quiere(url, () => {}); for (let i = 0; i < 20 && A.fotos.ver(url).estado === 'espera'; i++) await espera(); const v = A.fotos.ver(url); deja(); return v }
  assert.equal((await llega('/api/fotos/sin')).estado, 'mal'); assert.equal(pide.length, 0, 'sin sesión no sale nada')
  f.ponerToken('t-ana'); assert.equal((await llega('/api/fotos/1')).estado, 'lista')
  const [u, o] = pide.at(-1)!
  assert.equal(u, 'https://app.example/api/fotos/1'); assert.equal((o.headers as Record<string, string>).authorization, 'Bearer t-ana'); assert.equal(o.cache, 'no-store'); assert.equal(o.credentials, 'omit'); assert.equal(o.redirect, 'error')
  assert.equal((await llega('/api/yo')).estado, 'mal'); assert.equal(pide.length, 1, 'fuera de la lista no sale')
  // Una página en vez de la foto no es una foto.
  tipo = 'text/html'; assert.equal((await llega('/api/fotos/2')).estado, 'mal'); tipo = 'image/jpeg'; estado = 404; assert.equal((await llega('/api/fotos/3')).estado, 'mal'); estado = 200
  // Otra cuenta en el mismo teléfono: la que ya estaba se vuelve a pedir, con su sesión.
  assert.equal(A.fotos.medida().fotos, 1); f.ponerToken(null); assert.equal(A.fotos.medida().fotos, 0); f.ponerToken('t-berto')
  const antes = pide.length; await llega('/api/fotos/1'); assert.equal(pide.length, antes + 1); assert.equal((pide.at(-1)![1].headers as Record<string, string>).authorization, 'Bearer t-berto')
  // Mirando como otro, lo de antes se suelta y se pide con esa cabecera.
  f.mirar('cliente:s1', () => {}); assert.equal(A.fotos.medida().fotos, 0); await llega('/api/fotos/1'); assert.equal((pide.at(-1)![1].headers as Record<string, string>)['ver-como'], 'cliente:s1')
})

test('en el navegador la pieza es el <img> de siempre, con su dirección', () => {
  const p = { src: '/api/fotos/1', alt: 'Antes', loading: 'lazy' as const, draggable: false }
  assert.equal(renderToStaticMarkup(createElement(FotoApi, p)), renderToStaticMarkup(createElement('img', p)))
  assert.match(renderToStaticMarkup(createElement(FotoApi, p)), /src="\/api\/fotos\/1"/)
})

test('ningún <img> nuevo se salta la pieza: en la app no llevaría la sesión y saldría roto', () => {
  // Los que hay y no pintan nada de la API: dibujos de la app, o una foto que aún está en el aparato.
  const PERMITIDOS: Record<string, number> = { 'ui/FotoApi.tsx': 2, 'ui/Marca.tsx': 1, 'escena/Escena.tsx': 1, 'pantallas/estudio.tsx': 2, 'pantallas/problemas/Contar.tsx': 1, 'pantallas/visita/Guardado.tsx': 1 }
  const src = path.join(import.meta.dirname, '../src'), hay: Record<string, number> = {}
  for (const f of fs.readdirSync(src, { recursive: true, encoding: 'utf8' })) {
    if (!/\.tsx?$/.test(f) || f.startsWith('fuentes/ficticia')) continue
    const texto = fs.readFileSync(path.join(src, f), 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '').replace(/`<img`/g, '')
    const n = [...texto.matchAll(/<img\b|new Image\(|createElement\(['"]img['"]/g)].length
    if (n) hay[f.replaceAll(path.sep, '/')] = n
  }
  // `diagrama/Unifilar.tsx` usa una imagen suelta para convertir su propio SVG en PNG.
  assert.deepEqual(hay, { ...PERMITIDOS, 'diagrama/Unifilar.tsx': 1 }, 'una imagen de la API va con <FotoApi> (ui/FotoApi.tsx)')
})

test('en la app, los enlaces a la API no abren otra pestaña: imagen dentro, documento por el visor, «descargar» por compartir', async () => {
  const { M } = await enApp(), E = await import('../src/ui/enlaces.tsx')
  const pulsa = async (href: string | null, o: { download?: boolean; foto?: boolean; img?: string; yaAtendido?: boolean } = {}) => {
    let frenado = false
    const a = { getAttribute: () => href, hasAttribute: (n: string) => (n === 'download' ? !!o.download : n === 'data-foto' ? !!o.foto : false), querySelector: () => (o.img ? { getAttribute: () => o.img! } : null), textContent: 'Plano' }
    E.alPulsar({ defaultPrevented: !!o.yaAtendido, target: { closest: () => (href === null ? null : a) }, preventDefault: () => { frenado = true } } as unknown as MouseEvent)
    await espera(); await espera(); return frenado
  }
  const ordenes = () => M.ordenes.filter((q) => q.orden.startsWith('archivo_'))
  assert.equal(await pulsa('https://fabricante.example/ficha.pdf'), false, 'lo de fuera lo abre el teléfono'); assert.equal(await pulsa(null), false); assert.equal(await pulsa('/api/documentos/1', { yaAtendido: true }), false); assert.equal(ordenes().length, 0)
  assert.equal(await pulsa('/api/documentos/1?ver=1'), true); assert.deepEqual(ordenes().at(-1), { orden: 'archivo_abre', con: { ruta: '/api/documentos/1?ver=1', para: 'abrir' } })
  await pulsa('/api/documentos/1', { download: true }); assert.equal(ordenes().at(-1)!.con.para, 'compartir')
  const n = ordenes().length
  await pulsa('/api/documentos/2?ver=1', { foto: true }); assert.deepEqual(E.loVisto().foto, { url: '/api/documentos/2?ver=1', nombre: 'Plano' })
  await pulsa('/api/fotos/3', { img: 'Antes' }); assert.deepEqual(E.loVisto().foto, { url: '/api/fotos/3', nombre: 'Antes' }); assert.equal(ordenes().length, n, 'las imágenes no salen de la app')
})

test('lo que se baja: en el navegador como siempre; en la app, a la hoja de compartir', async () => {
  const bajado: { href: string; download: string }[] = []
  vi.stubGlobal('document', { createElement: () => { const a = { href: '', download: '', click: () => void bajado.push({ href: a.href, download: a.download }) }; return a } })
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:csv', revokeObjectURL: () => {} }))
  vi.resetModules(); (await import('../src/ui/descarga.ts')).descarga(new Blob(['a,b'], { type: 'text/csv;charset=utf-8' }), 'sistemas.csv')
  assert.deepEqual(bajado, [{ href: 'blob:csv', download: 'sistemas.csv' }])
  const { M } = await enApp(); (await import('../src/ui/descarga.ts')).descarga(new Blob(['\uFEFFaño,1'], { type: 'text/csv;charset=utf-8' }), 'sistemas.csv')
  for (let i = 0; i < 20 && !M.ordenes.some((q) => q.orden === 'archivo_comparte'); i++) await espera()
  const c = M.ordenes.find((q) => q.orden === 'archivo_comparte')!.con as { nombre: string; tipo: string; datos: string }
  assert.equal(c.nombre, 'sistemas.csv'); assert.equal(c.tipo, 'text/csv'); assert.equal(Buffer.from(c.datos, 'base64').toString(), '\uFEFFaño,1'); assert.equal(bajado.length, 1)
})

test('en la app la sesión va cifrada, no en el almacén del navegador; en el navegador, donde siempre', async () => {
  const caja = new Map<string, string>(); vi.stubGlobal('localStorage', { getItem: (k: string) => caja.get(k) ?? null, setItem: (k: string, v: string) => caja.set(k, v), removeItem: (k: string) => caja.delete(k) })
  vi.resetModules(); const web = (await import('../src/fuentes/real/disco.ts')).disco
  await web.setItem('electsun.sesion', 't'); assert.equal(caja.get('electsun.sesion'), 't'); await web.removeItem('electsun.sesion')
  const { M } = await enApp(), app = (await import('../src/fuentes/real/disco.ts')).disco
  await app.setItem('electsun.sesion', 't-ana'); await app.setItem('electsun.porCerrar', '["x"]'); await app.setItem('electsun.usuario', '{}')
  assert.deepEqual([...caja.keys()], ['electsun.usuario']); assert.equal(await app.getItem('electsun.sesion'), 't-ana'); assert.ok(M.ordenes.some((q) => q.orden === 'secreto_guarda' && q.con.clave === 'electsun.sesion'))
  await app.removeItem('electsun.sesion'); assert.equal(await app.getItem('electsun.sesion'), null)
})
