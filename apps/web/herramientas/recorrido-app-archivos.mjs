/**
 * Fotos, documentos y descargas como en la app de Android, sin Android: las pantallas compiladas para la app se sirven como `https://tauri.localhost`
 * (sin galletas, con su CORS y su sesión de verdad) contra una demostración, y el binario es el de mentira. SUBE documentos a la demostración: que sea tuya.
 *
 *   ELECTSUN_SERVIDOR=http://127.0.0.1:8474 pnpm build:movil
 *   CAPTURAS=… node herramientas/recorrido-app-archivos.mjs http://127.0.0.1:8474
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { abre } from './movil.mjs'

const [API = 'http://127.0.0.1:8474'] = process.argv.slice(2), { CAPTURAS, CUANTAS = '200' } = process.env
const DIST = path.resolve(import.meta.dirname, '../dist-movil'), APP = 'https://tauri.localhost'
const TIPOS = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2', webmanifest: 'application/manifest+json' }
if (CAPTURAS) fs.mkdirSync(CAPTURAS, { recursive: true })

// ── Cuántas fotos quedan en memoria y la sesión que sobrevive a recargar, como en el teléfono ──
const CUENTA = `(() => {
  const vivas = new Map(), crea = URL.createObjectURL.bind(URL), suelta = URL.revokeObjectURL.bind(URL); let max = 0, maxN = 0
  URL.createObjectURL = (b) => { const u = crea(b); vivas.set(u, b.size); max = Math.max(max, [...vivas.values()].reduce((a, b) => a + b, 0)); maxN = Math.max(maxN, vivas.size); return u }
  URL.revokeObjectURL = (u) => { vivas.delete(u); suelta(u) }
  globalThis.__vivas = () => ({ n: vivas.size, mb: +([...vivas.values()].reduce((a, b) => a + b, 0) / 2 ** 20).toFixed(1), max: +(max / 2 ** 20).toFixed(1), maxN })
  const s = globalThis.electsunNativo?.secreto; if (!s) return
  globalThis.electsunNativo.secreto = { lee: async (k) => sessionStorage.getItem('s.' + k), guarda: async (k, v) => sessionStorage.setItem('s.' + k, v), borra: async (k) => sessionStorage.removeItem('s.' + k) }
})()`

const pide = async (ruta, o = {}) => { const r = await fetch(`${API}/api${ruta}`, o); if (!r.ok) throw new Error(`${ruta} ${r.status} ${(await r.text()).slice(0, 120)}`); return r.status === 204 ? null : r.json() }
const sesion = async (rol) => (await pide('/sesion/demo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rol }) })).token
const con = (t) => ({ headers: { authorization: `Bearer ${t}` } })

/** Muchas imágenes en el sistema del cliente, para ver que la memoria no crece con ellas. */
async function llena() {
  const t = await sesion('administrador'), mio = (await pide('/flota', con(await sesion('cliente')))).sistemas[0].id
  const hay = (await pide(`/sistemas/${mio}/documentos`, con(t))), lista = Array.isArray(hay) ? hay : hay.documentos ?? hay.filas
  const faltan = Math.min(200, +CUANTAS) - lista.length
  if (faltan <= 0) return mio
  const sharp = createRequire(path.resolve(import.meta.dirname, '../../api/package.json'))('sharp')
  // Con ruido, para que pese como una foto de verdad.
  const w = 1600, h = 1200, ruido = Buffer.alloc(w * h * 3); for (let i = 0; i < ruido.length; i++) ruido[i] = (i % 7) * 20 + Math.random() * 90
  const jpg = await sharp(ruido, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 70 }).toBuffer()
  for (let i = 0; i < faltan; i++) {
    const d = new FormData(); for (const [k, v] of Object.entries({ nombre: `Foto de prueba ${i + 1}`, tipo: 'otro', ve: 'todos', clienteId: crypto.randomUUID() })) d.append(k, v)
    d.append('archivo', new Blob([jpg], { type: 'image/jpeg' }), 'prueba.jpg')
    await pide(`/sistemas/${mio}/documentos`, { method: 'POST', headers: { authorization: `Bearer ${t}` }, body: d })
  }
  console.log(`subidas ${faltan} imágenes de ${(jpg.length / 1024).toFixed(0)} KB`)
  return mio
}

const malos = []
const paso = async (p, q, f) => { let ok = false, mas = ''; try { const r = await f(); ok = r !== false; if (typeof r === 'string') mas = r } catch (e) { mas = String(e.message ?? e).split('\n')[0].slice(0, 240) } console.log(`${ok ? 'bien' : 'MAL '}  ${q}${mas ? `: ${mas}` : ''}`); if (!ok) malos.push(q); if (CAPTURAS) await p.screenshot({ path: path.join(CAPTURAS, `${q.replace(/[^a-z0-9áéíóúñ]+/gi, '-')}.png`) }) }

async function app(tema) {
  const x = await abre({ bordes: { arriba: 36, abajo: 24 } })
  await x.c.addInitScript((t) => localStorage.setItem('electsun-tema', t), tema)
  // Chromium no deja que una página «pública» pida a esta máquina; en el teléfono la API es otra dirección.
  await x.c.grantPermissions(['local-network-access'], { origin: APP })
  await x.c.addInitScript(CUENTA)
  await x.c.route(`${APP}/**`, (r) => { let f = path.join(DIST, decodeURIComponent(new URL(r.request().url()).pathname)); if (!f.startsWith(DIST) || !fs.statSync(f, { throwIfNoEntry: false })?.isFile()) f = path.join(DIST, 'index.html'); return r.fulfill({ path: f, contentType: TIPOS[f.split('.').at(-1)] ?? 'application/octet-stream' }) })
  const archivos = []
  x.c.on('request', (r) => { const u = new URL(r.url()); if (/^\/api\/(fotos|documentos|problemas\/[^/]+\/foto)/.test(u.pathname) && r.method() === 'GET') archivos.push({ ruta: u.pathname + u.search, token: r.headers().authorization?.slice(7), galleta: r.headers().cookie }) })
  const p = x.p
  const ordenes = () => p.evaluate(() => globalThis.__movil.ordenes.filter((q) => q.orden.startsWith('archivo_')).map((q) => ({ orden: q.orden, ...q.con, datos: q.con.datos?.length })))
  const vivas = () => p.evaluate(() => globalThis.__vivas())
  const ve = async (ruta) => { await p.goto(`${APP}${ruta}`); await x.pausa(1800) }
  const entra = async (papel) => { await p.goto(APP + '/'); await p.locator('.pu-d').getByRole('button', { name: papel, exact: true }).tap(); await p.locator('.esc, .movil, .adm-m').first().waitFor({ timeout: 20_000 }); await x.pausa(1500) }
  const atras = async () => { await x.atras('empieza'); for (const q of [0.2, 0.5, 0.8]) { await x.atras('avanza', q); await x.pausa(40) } await x.atras('hecho', 1); await x.pausa(900) }
  const pintadas = () => p.locator('img[data-foto-api=lista]').count()
  const sana = async () => p.evaluate(() => [...document.querySelectorAll('img[data-foto-api=lista]')].every((i) => i.src.startsWith('blob:') && i.complete && i.naturalWidth > 0))
  return { ...x, archivos, ordenes, vivas, ve, entra, atras, pintadas, sana }
}

const sistema = await llena()

// ── Como cliente ──
const c = await app('dia'), P = c.p
await paso(P, 'cliente entra', () => c.entra('Cliente'))
await paso(P, 'los documentos se ven, pedidos con la sesión y sin galletas', async () => {
  await c.ve('/documentos'); await P.locator('img[data-foto-api=lista]').first().waitFor(); await c.pausa(800)
  if (!(await c.sana())) return false
  const mal = c.archivos.filter((q) => !q.token || q.galleta); if (mal.length) throw new Error(`sin cabecera o con galleta: ${mal[0].ruta}`)
  return `${await P.locator('a.pp-doc, button.pp-doc').count()} documentos, ${await c.pintadas()} miniaturas pintadas, ${c.archivos.length} pedidas`
})
await paso(P, 'al recorrer cientos, la memoria se queda en su tope', async () => {
  const total = await P.evaluate(() => document.documentElement.scrollHeight)
  for (let y = 0; y < total; y += 500) { await P.evaluate((y) => scrollTo(0, y), y); await c.pausa(60) }
  await c.pausa(1500)
  const v = await c.vivas(), unicas = new Set(c.archivos.map((q) => q.ruta)).size
  if (v.max > 40 || v.n > 48) return false
  return `${unicas} fotos pedidas, ${c.archivos.length} peticiones; en memoria ahora ${v.n} (${v.mb} MB), como mucho ${v.maxN} (${v.max} MB)`
})
await paso(P, 'arriba otra vez, se ven', async () => { await P.evaluate(() => scrollTo(0, 0)); await c.pausa(1500); return (await c.sana()) && (await c.pintadas()) > 0 })
await paso(P, 'una foto se abre en su hoja', async () => { await P.locator('button.pp-doc').filter({ hasText: 'Plano del techo' }).scrollIntoViewIfNeeded(); await P.locator('button.pp-doc').filter({ hasText: 'Plano del techo' }).tap(); await P.locator('.pp-v-i img[data-foto-api=lista]').waitFor(); await c.pausa(600) })
await paso(P, 'tocándola, a pantalla completa', async () => { await P.locator('.pp-v-i').tap(); await P.locator('.ver-foto img[data-foto-api=lista]').waitFor(); await c.pausa(500); return (await P.evaluate(() => globalThis.__movil.atiende)) && c.c.pages().length === 1 })
await paso(P, 'tocando otra vez se acerca', async () => { await P.locator('.ver-foto img').tap(); await c.pausa(300); const si = await P.locator('.ver-foto[data-cerca=true]').count(); await P.locator('.ver-foto img').tap(); return si === 1 })
await paso(P, 'el gesto de atrás la cierra y la hoja sigue', async () => { await c.atras(); return (await P.locator('.ver-foto').count()) === 0 && (await P.locator('.pp-v-i').count()) === 1 })
await paso(P, 'descargar un documento va a compartir', async () => { await P.locator('.pp-v header a[download]').tap(); await c.pausa(500); const o = (await c.ordenes()).at(-1); if (o?.orden !== 'archivo_abre' || o.para !== 'compartir') return false; return `${o.ruta}` })
await paso(P, 'otro atrás cierra la hoja', async () => { await c.atras(); return (await P.locator('.pp-v-i').count()) === 0 })
await paso(P, 'un PDF lo abre el teléfono', async () => { const a = P.locator('a.pp-doc').filter({ hasText: 'Garantía del inversor' }); await a.scrollIntoViewIfNeeded(); await a.tap(); await c.pausa(600); const o = (await c.ordenes()).at(-1); if (o?.orden !== 'archivo_abre' || o.para !== 'abrir' || c.c.pages().length !== 1 || !P.url().endsWith('/documentos')) return false; return o.ruta })
await paso(P, 'las fotos de una visita', async () => { await c.ve('/visitas'); await P.locator('.pp-lista .pp-f').first().tap(); await P.locator('.informe').waitFor(); await c.pausa(1500); const F = P.locator('.informe img[data-foto-api]'); if (!(await F.count())) return 'esta visita no lleva fotos'; await F.first().scrollIntoViewIfNeeded(); await c.pausa(1200); return (await c.sana()) && `${await F.count()} fotos, ${await c.pintadas()} pintadas` })
let suyas
await paso(P, 'al salir no queda ninguna', async () => {
  suyas = c.archivos.at(-1).token; await c.ve('/yo')
  if (!(await P.getByRole('button', { name: 'Salir' }).count())) { await c.ve('/ajustes') }
  await P.getByRole('button', { name: 'Salir' }).filter({ visible: true }).first().tap(); await P.locator('.pu-d').waitFor(); await c.pausa(800)
  const v = await c.vivas(), quedan = await P.evaluate(() => [...document.querySelectorAll('img')].filter((i) => i.src.startsWith('blob:')).length)
  const s = await P.evaluate(() => sessionStorage.getItem('s.electsun.sesion') ?? localStorage.getItem('electsun.sesion'))
  return v.n === 0 && quedan === 0 && !s
})

// ── Otra cuenta en el mismo teléfono ──
await paso(P, 'entra la oficina y pide con su sesión, no con la de antes', async () => {
  const desde = c.archivos.length; await c.entra('Administración'); await c.ve('/solicitudes')
  await P.getByText('Por validar').filter({ visible: true }).first().tap(); await c.pausa(900)
  if (!(await P.locator('.ad-val-f').count())) { await P.locator('.ad-sol-c [aria-current], .ad-sol-c .fsis, .ad-sol-c li button, .ad-sol-c ul button').first().tap(); await c.pausa(1200) }
  await P.locator('.ad-val-f img[data-foto-api=lista]').first().waitFor({ timeout: 10_000 }); await c.pausa(800)
  const mal = c.archivos.slice(desde).filter((q) => q.token === suyas); if (mal.length) throw new Error('pidió con la sesión anterior')
  return (await c.sana()) && `${await P.locator('.ad-val-f img[data-foto-api]').count()} fotos por validar`
})
await paso(P, 'validar: una foto grande y atrás', async () => { await P.locator('.ad-val-f a').first().tap(); await P.locator('.ver-foto img[data-foto-api=lista]').waitFor(); await c.pausa(600); if (CAPTURAS) await P.screenshot({ path: path.join(CAPTURAS, 'validar-foto-grande.png') }); await c.atras(); return (await P.locator('.ver-foto').count()) === 0 && (await P.locator('.ad-val-f').count()) > 0 })
const ultimo = async () => { await c.pausa(1200); const o = (await c.ordenes()).at(-1); return o?.orden === 'archivo_comparte' && `${o.nombre}, ${o.tipo}, ${o.datos} letras` }
await paso(P, 'compartir un dibujo en PNG', async () => { await c.ve(`/sistemas/${sistema}`); const b = P.getByRole('button', { name: /como imagen/ }).first(); await b.scrollIntoViewIfNeeded(); await b.tap(); return ultimo() })
await paso(P, 'compartir un CSV', async () => { await c.ve(`/sistemas/${sistema}/energia`); const b = P.getByRole('button', { name: 'Descargar en una hoja de cálculo' }).filter({ visible: true }).first(); await b.scrollIntoViewIfNeeded(); await b.tap(); return ultimo() })
await paso(P, 'los documentos de un sistema: foto dentro, PDF fuera', async () => {
  await c.ve(`/sistemas/${sistema}`); const L = P.locator('.doc-a'); await L.first().waitFor({ state: 'attached', timeout: 10_000 })
  const pdf = P.locator('.doc-a').filter({ hasText: 'Garantía del inversor' }); await pdf.scrollIntoViewIfNeeded(); await pdf.tap(); await c.pausa(500); const o = (await c.ordenes()).at(-1); if (o?.para !== 'abrir') return false
  const foto = P.locator('.doc-a[data-foto]').first(); await foto.scrollIntoViewIfNeeded(); await foto.tap(); await P.locator('.ver-foto img[data-foto-api=lista]').waitFor(); await c.pausa(500); if (CAPTURAS) await P.screenshot({ path: path.join(CAPTURAS, 'ficha-foto-grande.png') }); await c.atras(); return (await P.locator('.ver-foto').count()) === 0
})
await paso(P, 'sin errores en la consola', async () => { const F = c.fallos.filter((f) => !/favicon/.test(f)); if (F.length) throw new Error([...new Set(F)].slice(0, 3).join(' · ')) })
await c.b.close()

// ── De noche, con la red que falla ──
const n = await app('noche'), Q = n.p
await paso(Q, 'de noche: técnico, documentos de un sistema', async () => { await n.entra('Técnico'); await n.ve(`/sistemas/${sistema}`); const d = Q.locator('.doc-a[data-foto]').first(); await d.scrollIntoViewIfNeeded(); await d.tap(); await Q.locator('.ver-foto img[data-foto-api=lista]').waitFor(); await n.pausa(500) })
await paso(Q, 'de noche: cliente, documentos', async () => { await n.atras(); await n.ve('/ajustes'); await Q.getByRole('button', { name: 'Salir' }).filter({ visible: true }).first().tap(); await n.entra('Cliente'); await n.ve('/documentos'); await Q.locator('img[data-foto-api=lista]').first().waitFor(); await n.pausa(800); return Q.evaluate(() => document.documentElement.dataset.tema) })
let corta = true
await n.c.route(`${API}/api/documentos/**`, (r) => (corta ? r.abort() : r.continue()))
await paso(Q, 'si una foto falla, se dice', async () => { await n.ve('/documentos'); await Q.locator('img.foto-mal').first().waitFor(); await n.pausa(600); return `${await Q.locator('img.foto-mal').count()} avisos` })
await paso(Q, 'y al tocarla se repite sin abrir nada', async () => { corta = false; const antes = Q.url(); await Q.locator('img.foto-mal').first().tap(); await n.pausa(1200); return Q.url() === antes && (await n.pintadas()) > 0 && (await Q.locator('[role=dialog]').count()) === 0 })
await n.b.close()

console.log(malos.length ? `\n${malos.length} MAL` : '\nTodo bien')
process.exit(malos.length ? 1 : 0)
