// Lo que cuesta la pantalla quieta: node herramientas/costo.mjs <puerto:ancho:alto:query>…  Da ms de hilo principal y pintados por segundo.
import { createRequire } from 'node:module'
import fs from 'node:fs'
const { chromium } = createRequire(new URL('../../../../apps/app/package.json', import.meta.url))('playwright')
const exe = process.env.CHROMIUM ?? '/home/ishiro/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
const b = await chromium.launch({ executablePath: fs.existsSync(exe) ? exe : undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const S = +(process.env.SEG ?? 5)
for (const x of process.argv.slice(2)) {
  const [puerto, w, h, q = '', modo = ''] = x.split(':'), p = await b.newPage({ viewport: { width: +w, height: +h } }), c = await p.context().newCDPSession(p)
  await p.goto(`http://127.0.0.1:${puerto}/?demo=0&fijo=1&${q}`); await p.waitForTimeout(+(process.env.ESPERA ?? 3500))
  if (modo === 'abajo') { await p.evaluate(() => scrollTo(0, 2600)); await p.waitForTimeout(1500) }
  await c.send('Performance.enable'); const lee = async () => Object.fromEntries((await c.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]))
  const ev = {}; c.on('Tracing.dataCollected', (d) => { for (const e of d.value) if (['Paint', 'UpdateLayoutTree', 'Layout', 'PrePaint', 'Layerize', 'RasterTask'].includes(e.name)) { ev[e.name] ??= [0, 0]; ev[e.name][0]++; ev[e.name][1] += (e.dur ?? 0) / 1000 } })
  const a = await lee(); await c.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline', transferMode: 'ReportEvents' }); await p.waitForTimeout(S * 1000)
  const z = await lee(), fin = new Promise((r) => c.once('Tracing.tracingComplete', r)); await c.send('Tracing.end'); await fin
  const anim = await p.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)
  console.log(x.padEnd(44), `hilo ${(((z.TaskDuration - a.TaskDuration) * 1000) / S).toFixed(0)} ms/s`, ` animaciones ${anim} `, Object.entries(ev).map(([k, [n, t]]) => `${k} ${(n / S).toFixed(0)}/s ${(t / S).toFixed(1)} ms/s`).join('  '))
  await p.close()
}
await b.close()
