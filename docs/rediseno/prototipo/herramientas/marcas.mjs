// Que ninguna marca de «Qué revisar» tape a otra, ni una pieza, una cifra o un texto: node herramientas/marcas.mjs   Todos los sistemas con caso, en móvil y en escritorio; con `390` o `1440`, solo uno.
import { createRequire } from 'node:module'
import fs from 'node:fs'
const { chromium } = createRequire(new URL('../../../../apps/app/package.json', import.meta.url))('playwright')
const exe = process.env.CHROMIUM ?? '/home/ishiro/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
const { FLOTA } = await import('../src/datos/flota.ts'), { casoDe } = await import('../src/datos/ficha.ts')
const L = FLOTA.filter((x) => casoDe(x, 11.6)).map((x) => x.id); let mal = 0
const b = await chromium.launch({ executablePath: fs.existsSync(exe) ? exe : undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
await Promise.all([[390, 844], [1440, 900]].filter(([w]) => !process.argv[2] || +process.argv[2] === w).map(async ([width, height]) => {
  const p = await b.newPage({ viewport: { width, height } }), movil = width < 600
  for (const id of L) {
    await p.goto(`http://127.0.0.1:${process.env.PUERTO ?? 8140}/?demo=0&fijo=1&papel=tecnico&ver=sistema&de=${id}`); if (movil) await p.locator('.mini-b').click({ timeout: 20000, noWaitAfter: true }); const caja = movil ? '.dg-todo' : '.esc-d'
    if (!(await p.waitForSelector(`${caja} .dg-e.marca`, { timeout: id === 's29' ? 2500 : 12000 }).catch(() => null))) { if (id !== 's29') mal++; console.log(`${id === 's29' ? 'bien' : 'MAL '} ${width} ${id} sin marcas en el diagrama${id === 's29' ? ': lavar no toca nada' : ''}`); continue } { let a = '', n = 0; for (let i = 0; i < 40 && n < 4; i++) { await p.waitForTimeout(120); const b = await p.evaluate((q) => [...document.querySelectorAll(`${q} .dg-mundo, ${q} .dg-e`)].map((e) => { const r = e.getBoundingClientRect(); return `${r.x.toFixed(1)},${r.y.toFixed(1)}` }).join(' '), caja); n = a === b ? n + 1 : 0; a = b } } // hasta que todo esté en su sitio
    const R = await p.evaluate((q) => { const M = [...document.querySelectorAll(`${q} .dg-e.marca`)].map((n) => { const r = n.getBoundingClientRect(); return { t: n.textContent || (n.classList.contains('es-corta') ? 'cortar' : '?'), x: r.x + r.width / 2, y: r.y + r.height / 2, a: r.width } }), F = []; for (let i = 0; i < M.length; i++) for (let j = 0; j < i; j++) { const d = Math.max(Math.abs(M[i].x - M[j].x), Math.abs(M[i].y - M[j].y)); if (d < 33) F.push(`${M[j].t}–${M[i].t} a ${Math.round(d)} px`) } const L = document.querySelector(q), O = [...L.querySelectorAll('.dg-real .dg-n, .dg-real .dg-string, .dg-real .dg-e')].filter((e) => { const s = getComputedStyle(e); return +s.opacity > 0.1 && s.visibility !== 'hidden' }).map((e) => { const r = e.getBoundingClientRect(); return { n: (e.textContent || e.dataset.id || e.className).slice(0, 22), r } }); for (const m of M) for (const o of O) { const x = Math.min(m.x + m.a / 2, o.r.right) - Math.max(m.x - m.a / 2, o.r.left), y = Math.min(m.y + m.a / 2, o.r.bottom) - Math.max(m.y - m.a / 2, o.r.top); if (x > 2 && y > 2) F.push(`${m.t} tapa ${o.n}`) } return { n: M.length, F, k: +new DOMMatrix(getComputedStyle(document.querySelector(`${q} .dg-mundo`)).transform).a.toFixed(3), w: document.querySelector(`${q} .dg-mundo`).offsetWidth } }, caja)
    if (R.F.length) mal++; console.log(`${R.F.length ? 'MAL ' : 'bien'} ${width} ${id} ${R.n} marcas, escala ${R.k} de ${R.w}  ${R.F.join(', ')}`)
  }
}))
await b.close(); process.exitCode = mal ? 1 : 0
