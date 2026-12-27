// Entrar por partes en un sistema grande y volver, con toques y teclas de verdad: node herramientas/partes.mjs [carpeta]
import { createRequire } from 'node:module'
import fs from 'node:fs'
const { chromium } = createRequire(new URL('../../../../apps/web/package.json', import.meta.url))('playwright')
const exe = process.env.CHROMIUM ?? '/home/ishiro/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell', carpeta = process.argv[2]
const b = await chromium.launch({ executablePath: fs.existsSync(exe) ? exe : undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); let mal = 0
const di = (ok, t) => { console.log(ok ? '  bien' : '  MAL ', t); if (!ok) mal++ }, U = (de) => `http://127.0.0.1:${process.env.PUERTO ?? 8140}/?demo=0&fijo=1&caso=grandes&papel=tecnico&hora=dia&ver=sistema&de=${de}`
if (carpeta) fs.mkdirSync(carpeta, { recursive: true })
const abre = async (w, h, de) => { const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 700, isMobile: w < 700, locale: 'es-DO' }), p = await c.newPage(); p.errores = []; p.on('pageerror', (e) => p.errores.push(e.message)); p.on('console', (m) => m.type() === 'error' && p.errores.push(m.text())); await p.goto(U(de)); await p.waitForTimeout(2200); return p }
const foto = (p, n) => carpeta && p.screenshot({ path: `${carpeta}/${n}.png` }), hay = (p, s) => p.locator(s).filter({ visible: true }).count()
{ console.log('teléfono, 630 paneles'); const p = await abre(390, 844, 's630'), mini = p.locator('.dj.mini'), techo = p.locator('.dj:not(.mini) [data-id="panel"]')
  await mini.scrollIntoViewIfNeeded(); const r = await mini.boundingBox(); await p.touchscreen.tap(r.x + r.width / 2, r.y + 90); await p.waitForTimeout(1100); di((await techo.count()) === 1, 'la miniatura abre el dibujo entero'); await techo.tap(); await p.waitForTimeout(900); await foto(p, 'tel-1-techo'); const I = p.locator('.pt-f').filter({ visible: true }); di((await I.count()) === 5, `el techo enseña sus inversores: ${await I.count()} de 5`)
  await p.locator('.pt-f[aria-label^="Inversor 3"]').tap(); await p.waitForTimeout(700); await foto(p, 'tel-2-inversor'); di((await hay(p, '.pt-f[aria-label^="String 3."]')) === 7, 'el inversor 3 enseña sus 7 strings')
  await p.locator('.pt-f[aria-label^="String 3.4"]').tap(); await p.waitForTimeout(700); await foto(p, 'tel-3-string'); di((await p.getByText('String 3.4').filter({ visible: true }).count()) > 0, 'se llega al string 3.4')
  await p.goBack(); await p.waitForTimeout(600); await foto(p, 'tel-4-atras'); di((await hay(p, '.pt-f[aria-label^="String 3."]')) === 7, 'Atrás vuelve al inversor'); await p.goBack(); await p.waitForTimeout(600); di(!(await hay(p, '.pt-ruta')) && (await hay(p, '.dj:not(.mini)')) === 1, 'otro Atrás, a la planta, con el dibujo abierto'); di(!p.errores.length, `consola: ${p.errores[0] ?? 'limpia'}`); await p.context().close() }
{ console.log('computadora, 630 paneles'); const p = await abre(1440, 900, 's630'), dentro = () => p.locator('.pt-ruta').textContent().catch(() => null)
  await p.locator('[data-id="inversor:inversor:3"]').first().click(); await p.waitForTimeout(700); di((await dentro())?.includes('Inversor 3'), `entra al inversor: ${await dentro()}`)
  await p.locator('.pt-f[aria-label^="String 3.4"]').click(); await p.waitForTimeout(500); di((await dentro())?.includes('String 3.4'), `y al string: ${await dentro()}`)
  await p.keyboard.press('Escape'); await p.waitForTimeout(500); di((await dentro())?.includes('Inversor 3') && !(await dentro())?.includes('String'), `Escape sube uno: ${await dentro()}`)
  await p.keyboard.press('Escape'); await p.waitForTimeout(500); di(!(await hay(p, '.pt-ruta')), 'y otro Escape vuelve a la planta')
  di(!p.errores.length, `consola: ${p.errores[0] ?? 'limpia'}`); await p.context().close() }
{ console.log('elementos del dibujo'); for (const [de, w, h] of [['s0', 1440, 900], ['s96', 1440, 900], ['s216', 1366, 768], ['s630', 1920, 1080], ['s1080', 1440, 900], ['s1800', 2560, 1440], ['s1800', 390, 844]]) { const p = await abre(w, h, de), n = await p.locator('.dg-mundo *').count(); di(n < 800, `${de} a ${w}: ${n} elementos`); await p.context().close() } }
await b.close(); console.log(mal ? `${mal} MAL` : 'todo bien'); process.exit(mal ? 1 : 0)
