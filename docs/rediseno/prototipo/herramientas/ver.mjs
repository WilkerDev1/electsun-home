// ENTERA=1 captura la página completa. Capturas rápidas mientras se diseña: node herramientas/ver.mjs <carpeta> <nombre|ancho|alto|query|espera|js>…  Sin esperar al lienzo 3D.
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
  // La casa de la cabecera, dibujada del todo.
  await p.waitForFunction(() => [...document.querySelectorAll('.pano-e canvas')].every((c) => c.dataset.lista === 'true' && getComputedStyle(c).opacity === '1'), null, { timeout: 20000 }).catch(() => console.log(n, 'la escena no terminó de cargar'))
  if (js) { await p.evaluate(js); await p.waitForTimeout(+(process.env.LUEGO ?? 1400)) }
  if (process.env.ENTERA) await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 160)) } scrollTo(0, 0); await new Promise((r) => setTimeout(r, 500)) })
  await p.screenshot({ path: `${carpeta}/${n}.png`, fullPage: !!process.env.ENTERA }); console.log(n, 'desborde', await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), [...new Set(mal)].slice(0, 4).join(' | ')); await c.close()
}))
await b.close()
