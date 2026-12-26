// ENTERA=1 captura la página completa; TIRAS=1, pantalla a pantalla (los tableros miden sus filas con el alto de la ventana y ENTERA lo cambia). Capturas rápidas mientras se diseña: node herramientas/ver.mjs <carpeta> <nombre|ancho|alto|query|espera|js>…  Sin esperar al lienzo 3D.
import { createRequire } from 'node:module'
import fs from 'node:fs'
const { chromium } = createRequire(new URL('../../../../apps/app/package.json', import.meta.url))('playwright')
const exe = process.env.CHROMIUM ?? '/home/ishiro/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
const b = await chromium.launch({ executablePath: fs.existsSync(exe) ? exe : undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), [carpeta, ...L] = process.argv.slice(2)
fs.mkdirSync(carpeta, { recursive: true })
await Promise.all(L.map(async (x) => {
  const [n, w, h, q, ms = 2500, js = ''] = x.split('|'), movil = +w < 700, c = await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: +(process.env.DPR ?? 1), hasTouch: movil, isMobile: movil, locale: 'es-DO' }), p = await c.newPage(), mal = []
  p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text()) && mal.push(m.text().slice(0, 220))); p.on('pageerror', (e) => mal.push('ERR ' + e.message.slice(0, 300)))
  await p.goto(`http://127.0.0.1:${process.env.PUERTO ?? 8140}/?demo=0&fijo=1&${q}`); await p.waitForTimeout(+ms)
  // Todas las casas a la vista, dibujadas del todo. Con ENTERA se recorre antes la página para que también carguen las de abajo.
  const listas = (todas = false) => p.waitForFunction((todas) => [...document.querySelectorAll('canvas[data-lista]')].every((c) => { const r = c.getBoundingClientRect(); return !r.width || (!todas && (r.top > innerHeight || r.bottom < 0)) || (c.dataset.lista === 'true' && getComputedStyle(c).opacity === '1') }), todas, { timeout: 20000 }).catch(() => console.log(n, 'alguna escena no terminó de cargar'))
  await listas()
  if (js) { await p.evaluate(js); await p.waitForTimeout(+(process.env.LUEGO ?? 1400)); await listas() }
  if (process.env.ENTERA) await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 160)) } scrollTo(0, 0); await new Promise((r) => setTimeout(r, 500)) }), await listas(true)
  if (process.env.TIRAS) { const alto = await p.evaluate(() => document.documentElement.scrollHeight); for (let i = 0, y = 0; y < alto - 60 && i < 9; i++, y += +h - 80) { await p.evaluate((y) => scrollTo(0, y), y); await p.waitForTimeout(+(process.env.PASO ?? 600)); await p.screenshot({ path: `${carpeta}/${n}-${i + 1}.png` }) } }
  else await p.screenshot({ path: `${carpeta}/${n}.png`, fullPage: !!process.env.ENTERA }); console.log(n, 'desborde', await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), [...new Set(mal)].slice(0, 4).join(' | ')); await c.close()
}))
await b.close()
