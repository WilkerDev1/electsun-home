// Todas las tarjetas de un papel en una misma talla: node herramientas/tallas.mjs <carpeta> <papel:talla[:ancho[:hora]]>…   Mira qué se corta dentro de cada una.
import { createRequire } from 'node:module'
import fs from 'node:fs'
const { chromium } = createRequire(new URL('../../../../apps/app/package.json', import.meta.url))('playwright')
const exe = process.env.CHROMIUM ?? '/home/ishiro/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell', [carpeta, ...L] = process.argv.slice(2); fs.mkdirSync(carpeta, { recursive: true })
const b = await chromium.launch({ executablePath: fs.existsSync(exe) ? exe : undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
await Promise.all(L.map(async (x) => {
  const [papel, t, w = '1440', hora = '11.6'] = x.split(':'), c = await b.newContext({ viewport: { width: +w, height: 900 }, locale: 'es-DO' }), p = await c.newPage()
  await p.goto(`http://127.0.0.1:${process.env.PUERTO ?? 8140}/?demo=0&fijo=1&papel=${papel}&hora=${hora}&todas=${t}`); await p.waitForSelector('.tj'); await p.waitForTimeout(2500); await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 220)) } scrollTo(0, 0) }); await p.waitForTimeout(1500)
  const malas = await p.evaluate(() => [...document.querySelectorAll('.tj')].flatMap((n) => { const L = [], r = n.getBoundingClientRect(), id = n.dataset.tj
    for (const e of n.querySelectorAll('*')) { if (e.closest('svg, .corta, [aria-hidden=true], .oculto, .escena, canvas, .vista, .viva, .cifra')) continue; const q = getComputedStyle(e); if (/hidden|clip/.test(q.overflowY) && e.scrollHeight > e.clientHeight + 2 && e.clientHeight > 20) L.push(`${id}: .${[...e.classList].join('.')} corta ${e.scrollHeight - e.clientHeight} px de alto`); if (/hidden|clip/.test(q.overflowX) && e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 20) L.push(`${id}: .${[...e.classList].join('.')} corta ${e.scrollWidth - e.clientWidth} px de ancho`)
      if ([...e.childNodes].some((k) => k.nodeType === 3 && k.data.trim())) { const g = document.createRange(); g.selectNodeContents(e); const a = g.getBoundingClientRect(); let z = e.parentElement; let rueda = false; while (z && z !== n) { if (/auto|scroll/.test(getComputedStyle(z).overflow)) rueda = true; z = z.parentElement } if (!rueda && a.width && (a.right > r.right + 1 || a.bottom > r.bottom + 1 || a.left < r.left - 1 || a.top < r.top - 1)) L.push(`${id}: «${e.textContent.slice(0, 24)}» se sale`) } }
    return [...new Set(L)].slice(0, 5) }))
  console.log(x, malas.length ? '\n  ' + malas.join('\n  ') : 'nada se corta'); await p.screenshot({ path: `${carpeta}/${papel}-t${t}-${w}-${hora}.png`, fullPage: true }); await c.close()
}))
await b.close()
