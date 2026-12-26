// Capturas del prototipo: node herramientas/fotos.mjs <carpeta> <nombre:ancho:alto:query[:entera|:tira|:desplaza=N|:js=…]>…
import { createRequire } from 'node:module'
import fs from 'node:fs'
const require = createRequire(new URL('../../../../apps/app/package.json', import.meta.url))
const { chromium } = require('playwright')
const exe = process.env.CHROMIUM ?? '/home/ishiro/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
const [carpeta, ...lista] = process.argv.slice(2); fs.mkdirSync(carpeta, { recursive: true })
const b = await chromium.launch({ executablePath: fs.existsSync(exe) ? exe : undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
for (const x of lista) {
  const [nombre, w, h, q = '', modo = ''] = x.split(':'), movil = +w < 700
  const c = await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: +(process.env.DPR ?? (movil ? 2 : 1)), hasTouch: movil, isMobile: movil, locale: 'es-DO' }), p = await c.newPage(), mal = []
  p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text()) && mal.push(m.text().slice(0, 200))); p.on('pageerror', (e) => mal.push('ERR ' + e.message.slice(0, 300)))
  await p.goto('http://127.0.0.1:' + (process.env.PUERTO ?? 8140) + '/?demo=0&fijo=1&' + q, { waitUntil: 'load' })
  await p.waitForFunction(() => { const c = [...document.querySelectorAll('canvas')].filter((x) => x.getBoundingClientRect().top < innerHeight); return c.length && c.every((x) => x.style.opacity === '1') }, null, { timeout: 25000 }).catch(() => mal.push('escena sin llegar'))
  if (modo.startsWith('desplaza=')) await p.evaluate((y) => scrollTo(0, y), +modo.slice(9))
  if (modo === 'entera') { const t = await p.evaluate(() => document.documentElement.scrollHeight); for (let y = 0; y < t; y += +h * 0.8) { await p.evaluate((y) => scrollTo(0, y), y); await p.waitForTimeout(120) } await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(900) }
  if (modo === 'tira') { // La página entera por tramos: evita el tope de textura del navegador a doble densidad.
    const mide = () => p.evaluate(() => document.documentElement.scrollHeight), t0 = await mide(); for (let y = 0; y < t0; y += +h * 0.7) { await p.evaluate((y) => scrollTo(0, y), y); await p.waitForTimeout(220) }
    await p.waitForTimeout(900); const t = await mide(), n = Math.ceil(t / +h)
    for (let i = 0; i < n; i++) { await p.evaluate(([y, i]) => { scrollTo(0, y); for (const e of document.querySelectorAll('.flota, .m-barra')) e.style.visibility = i ? 'hidden' : '' }, [i * +h, i]); await p.waitForTimeout(500); await p.screenshot({ path: `${carpeta}/${nombre}_${i}.png` }) }
    console.log(nombre, 'tramos', n, 'resto', t - (n - 1) * +h, [...new Set(mal)].slice(0, 5).join(' | ')); await c.close(); continue }
  if (modo.startsWith('js=')) await p.evaluate(decodeURIComponent(modo.slice(3)))
  await p.waitForTimeout(1300)
  await p.screenshot({ path: carpeta + '/' + nombre + '.png', fullPage: modo === 'entera' })
  console.log(nombre, await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), [...new Set(mal)].slice(0, 5).join(' | '))
  await c.close()
}
await b.close()
