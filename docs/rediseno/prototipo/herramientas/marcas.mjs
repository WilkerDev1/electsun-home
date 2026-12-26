// Que ninguna marca de «Qué revisar» tape a otra: node herramientas/marcas.mjs   Todos los sistemas con caso, en móvil y en escritorio.
import { createRequire } from 'node:module'
import fs from 'node:fs'
const { chromium } = createRequire(new URL('../../../../apps/app/package.json', import.meta.url))('playwright')
const exe = process.env.CHROMIUM ?? '/home/ishiro/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
const { FLOTA } = await import('../src/datos/flota.ts'), { casoDe } = await import('../src/datos/ficha.ts')
const L = FLOTA.filter((x) => casoDe(x, 11.6)).map((x) => x.id); let mal = 0
const b = await chromium.launch({ executablePath: fs.existsSync(exe) ? exe : undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
await Promise.all([[390, 844], [1440, 900]].map(async ([width, height]) => {
  const p = await b.newPage({ viewport: { width, height } }), movil = width < 600
  for (const id of L) {
    await p.goto(`http://127.0.0.1:${process.env.PUERTO ?? 8140}/?demo=0&fijo=1&papel=tecnico&ver=sistema&de=${id}`); if (movil) await p.locator('.mini-b').click({ timeout: 8000 }); const caja = movil ? '.dg-todo' : '.esc-d'
    if (!(await p.waitForSelector(`${caja} .dg-e.marca`, { timeout: 2500 }).catch(() => null))) { console.log(`     ${width} ${id} sin marcas en el diagrama`); continue } await p.waitForTimeout(500)
    const R = await p.evaluate((q) => { const M = [...document.querySelectorAll(`${q} .dg-e.marca`)].map((n) => { const r = n.getBoundingClientRect(); return { t: n.textContent || (n.classList.contains('es-corta') ? 'cortar' : '?'), x: r.x + r.width / 2, y: r.y + r.height / 2, a: r.width } }), F = []; for (let i = 0; i < M.length; i++) for (let j = 0; j < i; j++) { const d = Math.max(Math.abs(M[i].x - M[j].x), Math.abs(M[i].y - M[j].y)); if (d < 33) F.push(`${M[j].t}–${M[i].t} a ${Math.round(d)} px`) } return { n: M.length, F, k: +new DOMMatrix(getComputedStyle(document.querySelector(`${q} .dg-mundo`)).transform).a.toFixed(3), w: document.querySelector(`${q} .dg-mundo`).offsetWidth } }, caja)
    if (R.F.length) mal++; console.log(`${R.F.length ? 'MAL ' : 'bien'} ${width} ${id} ${R.n} marcas, escala ${R.k} de ${R.w}  ${R.F.join(', ')}`)
  }
}))
await b.close(); process.exitCode = mal ? 1 : 0
