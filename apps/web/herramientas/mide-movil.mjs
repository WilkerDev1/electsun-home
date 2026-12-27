/**
 * Lo que cuesta cada cosa en un teléfono modesto: la app con el binario de mentira y la CPU frenada.
 *
 *   node herramientas/mide-movil.mjs http://127.0.0.1:8150 [carpeta dist]      `APPS=0`: como en el navegador. `CPU`: 4. `VECES`: 3.
 *
 * Con la carpeta, la web sale de ella y los datos de la demostración: así se comparan dos versiones con lo mismo. Por cada acción: ms de hilo principal, el peor
 * hueco entre cuadros y cuántos pasan de 25 ms, lo mejor de las veces: lo que sobra lo pone la máquina. Chromium sin pantalla va a 60: dice cuál de dos es más ligera, no si un teléfono llega a 120.
 */
import fs from 'node:fs'
import path from 'node:path'
import { abre } from './movil.mjs'
const [APP = 'http://127.0.0.1:8150', DIST] = process.argv.slice(2), app = process.env.APPS !== '0', CPU = +(process.env.CPU ?? 4), VECES = +(process.env.VECES ?? 3), TIPO = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/json' }, R = {}
const med = (L) => Math.min(...L)
for (let v = 0; v < VECES; v++) {
  const m = await abre({ app, bordes: { pinta: false } }), { p, cdp, manda, pausa } = m
  if (DIST) await p.route((u) => !u.pathname.startsWith('/api'), (r) => { const f = path.join(DIST, decodeURIComponent(new URL(r.request().url()).pathname)), hay = fs.existsSync(f) && fs.statSync(f).isFile(); if (!hay && r.request().resourceType() !== 'document') return r.continue(); const q = hay ? f : path.join(DIST, 'index.html'); return r.fulfill({ body: fs.readFileSync(q), contentType: TIPO[path.extname(q)] ?? 'application/octet-stream' }) })
  await cdp.send('Performance.enable'); const mira = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((q) => [q.name, q.value]))
  const mide = async (que, f) => {
    await p.evaluate(() => { const L = (globalThis.__h = []); let a = performance.now(); const g = (t) => { L.push(t - a); a = t; if (globalThis.__h === L) requestAnimationFrame(g) }; requestAnimationFrame(g) }); const a = await mira(); await f(); const b = await mira(), H = await p.evaluate(() => { const L = globalThis.__h; globalThis.__h = null; return L.slice(2) })
    ;(R[que] ??= []).push([(b.TaskDuration - a.TaskDuration) * 1000, Math.max(...H), H.filter((h) => h > 25).length])
  }
  const dedo = async (y0, y1, n = 14) => { await manda('touchStart', [[195, y0]]); for (let i = 1; i <= n; i++) { await manda('touchMove', [[195, y0 + ((y1 - y0) * i) / n]]); await pausa(12) } await manda('touchEnd', []) }
  await m.entra(APP, 'Administración'); await p.goto(APP); await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU }); const t0 = Date.now(); await p.reload(); await p.locator('.adm-mb').waitFor(); (R['abrir (hasta verse)'] ??= []).push([Date.now() - t0, 0, 0]); await pausa(3500)
  await mide('desplazar el inicio', async () => { for (let i = 0; i < 3; i++) await dedo(700, 200); await pausa(500) }); await p.evaluate(() => scrollTo(0, 0)); await pausa(600)
  await mide('ir a Sistemas', async () => { await p.locator('.flota button[aria-label=Sistemas]').tap(); await pausa(1600) })
  await mide('desplazar la lista', async () => { for (let i = 0; i < 3; i++) await dedo(700, 200); await pausa(500) }); await p.evaluate(() => scrollTo(0, 0)); await pausa(600)
  await mide('ir a Cobros', async () => { await p.locator('.flota button[aria-label=Cobros]').tap(); await pausa(1600) })
  await mide('abrir el menú', async () => { await p.locator('.adm-mb [aria-label="Menú"]').tap(); await pausa(900) })
  await mide('cerrarlo', async () => { await p.keyboard.press('Escape'); await pausa(900) })
  await mide('abrir una hoja', async () => { await p.locator('.adm-mc li button, .adm-mc [data-mini]').first().tap(); await pausa(1200) }); await p.keyboard.press('Escape'); await pausa(900)
  if (app) await mide('gesto de volver', async () => { await m.atras('empieza', 0); for (let i = 1; i <= 20; i++) { await m.atras('avanza', i / 20); await pausa(12) } await m.atras('hecho'); await pausa(1200) })
  await m.b.close()
}
for (const [q, L] of Object.entries(R)) console.log(q.padEnd(22), ...[0, 1, 2].map((i) => String(Math.round(med(L.map((x) => x[i])))).padStart(6)))
process.exit(0)
