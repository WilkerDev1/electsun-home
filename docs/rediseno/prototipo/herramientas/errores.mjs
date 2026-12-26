// Abre cada dirección y enseña lo que se queja en la consola: node herramientas/errores.mjs "390:844:papel=cliente&caso=inversor" …
import { createRequire } from 'node:module'
import fs from 'node:fs'
const { chromium } = createRequire(new URL('../../../../apps/app/package.json', import.meta.url))('playwright')
const exe = process.env.CHROMIUM ?? '/home/ishiro/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
const b = await chromium.launch({ executablePath: fs.existsSync(exe) ? exe : undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); let mal = 0
for (const x of process.argv.slice(2)) { const [w, h, q] = x.split(':'), p = await b.newPage({ viewport: { width: +w, height: +h } }), L = []; p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text()) && L.push(m.text().slice(0, 300))); p.on('pageerror', (e) => L.push(e.stack.slice(0, 400))); await p.goto(`http://127.0.0.1:${process.env.PUERTO ?? 8140}/?demo=0&fijo=1&${q}`); await p.waitForTimeout(1800); if ((await p.screenshot()).length < 18000) L.push("sale casi en blanco: algo tapa la pantalla"); const t = await p.evaluate(() => [document.body.innerText.length, document.documentElement.scrollWidth - innerWidth]); if (L.length || t[0] < 80 || t[1] > 0) mal++; console.log(L.length || t[0] < 80 || t[1] > 0 ? 'MAL ' : 'bien', x, `${t[0]} letras, desborde ${t[1]}`, L.slice(0, 2).join('\n   ')); await p.close() }
await b.close(); process.exitCode = mal ? 1 : 0
