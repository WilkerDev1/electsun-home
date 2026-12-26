/** Cuánto tarda en verse algo con un teléfono modesto y mala señal: 1.6 Mb/s, 150 ms y CPU 4 veces más lenta. node herramientas/red.mjs [carpeta de capturas] */
import { homedir } from 'node:os'
import { chromium } from 'playwright'
import { servir } from './servir.mjs'
const web = await servir(), salida = process.argv[2]
const nav = await chromium.launch({ executablePath: `${homedir()}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`, args: ['--use-angle=vulkan', '--enable-gpu', '--ignore-gpu-blocklist'] })
const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Santo_Domingo' })
await ctx.addInitScript(() => localStorage.setItem('electsun.sesion', 'demo-cliente'))
for (const vez of ['primera visita', 'segunda visita']) {
  const p = await ctx.newPage(), c = await ctx.newCDPSession(p), pesos = []
  await c.send('Network.enable'); await c.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 90_000 }); await c.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  const urls = new Map(); c.on('Network.responseReceived', (r) => urls.set(r.requestId, r.response.url)); c.on('Network.loadingFinished', (r) => pesos.push([r.encodedDataLength, urls.get(r.requestId) ?? '']))
  const t0 = Date.now(), pasos = {}, cuando = (n, q) => q.then(() => { pasos[n] = ((Date.now() - t0) / 1000).toFixed(1) + ' s' }, (e) => { pasos[n] = `no: ${String(e).slice(0, 60)}` })
  void p.goto(`${web.url}/inicio?hora=12:00`).catch(() => {})
  if (salida && vez[0] === 'p') for (const s of [1, 3, 5, 8]) setTimeout(() => void p.screenshot({ path: `${salida}/red-${s}s.png` }).catch(() => {}), s * 1000)
  await Promise.all([
    cuando('cielo y logo', p.waitForSelector('#arranque svg', { timeout: 40_000 })),
    cuando('la frase', p.waitForSelector('[role=heading][aria-level="1"]:not(:empty)', { timeout: 40_000 })),
    cuando('la casa', p.waitForFunction(() => [...document.images].some((i) => i.src.includes('casa') && i.complete && i.naturalWidth) || !!document.querySelector('canvas[data-lista]'), null, { timeout: 40_000 })),
    cuando('se puede tocar el día', p.waitForSelector('[role=slider]', { timeout: 40_000 })),
  ])
  await p.waitForLoadState('networkidle').catch(() => {})
  const suma = (x) => Math.round(pesos.filter(([, u]) => x.test(u)).reduce((a, [n]) => a + n, 0) / 1024)
  console.log(vez, pasos, `código ${suma(/\.js/)} KB, letra ${suma(/\.ttf/)} KB, imágenes ${suma(/\.(webp|svg|png)/)} KB`)
  console.log('  ', pesos.sort((a, b) => b[0] - a[0]).slice(0, 7).map(([n, u]) => `${u.split('/').at(-1).slice(0, 24)} ${Math.round(n / 1024)}`).join(', '))
  await p.close()
}
await nav.close(); web.cerrar()
