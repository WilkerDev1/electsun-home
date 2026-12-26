// Revisión en navegador: contraste medido, blancos táctiles, desbordes, textos cortados y movimiento reducido.
// node herramientas/revisa.mjs <ancho:alto:query>…
import { createRequire } from 'node:module'
import fs from 'node:fs'
const { chromium } = createRequire(new URL('../../../../apps/app/package.json', import.meta.url))('playwright')
const exe = process.env.CHROMIUM ?? '/home/ishiro/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
const b = await chromium.launch({ executablePath: fs.existsSync(exe) ? exe : undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
for (const x of process.argv.slice(2)) {
  const [w, h, q = ''] = x.split(':'), p = await b.newPage({ viewport: { width: +w, height: +h } }), mal = []
  p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text()) && mal.push(m.text().slice(0, 160))); p.on('pageerror', (e) => mal.push('ERR ' + e.message.slice(0, 200)))
  await p.goto(`http://127.0.0.1:${process.env.PUERTO ?? 8140}/?demo=0&fijo=1&quieto=1&${q}`); await p.waitForTimeout(1500)
  const t = await p.evaluate(() => document.documentElement.scrollHeight); for (let y = 0; y < t; y += +h * 0.9) { await p.evaluate((y) => scrollTo(0, y), y); await p.waitForTimeout(60) } await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(300)
  const r = await p.evaluate(() => {
    const lee = (s) => { const m = s.match(/color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)/); if (m) return [m[1] * 255, m[2] * 255, m[3] * 255, m[4] === undefined ? 1 : +m[4]]; const n = (s.match(/[\d.]+/g) ?? [0, 0, 0, 0]).map(Number); return [n[0], n[1], n[2], n[3] ?? 1] }
    const pon = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1), L = (c) => { const f = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2] }, C = (a, b) => { const x = L(a), y = L(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
    const bajo = new Map(), chicos = new Map(), cortos = new Map(), letra = new Map(); let n = 0
    for (const e of document.querySelectorAll('body *')) {
      if (e.closest('.oculto, [aria-hidden=true] em, [inert]')) continue
      const s = getComputedStyle(e), c = e.getBoundingClientRect(); if (!c.width || !c.height || s.visibility === 'hidden') continue
      const texto = [...e.childNodes].filter((q) => q.nodeType === 3 && q.data.trim()).map((q) => q.data.trim()).join(' ')
      if (texto) {
        const m = e instanceof SVGGraphicsElement ? e.getScreenCTM() : null, real = parseFloat(s.fontSize) * (m ? Math.hypot(m.a, m.b) : 1); if (real < 11.95) { const u = /^[%°A-Za-zΩ−+\d.,/ ]{1,9}$/.test(texto); if (real < 10.95 || !u) letra.set(`${real.toFixed(1)} .${(e.getAttribute('class') || e.parentElement.getAttribute('class') || e.tagName).slice(0, 26)}`, `${real.toFixed(1)}px «${texto.slice(0, 20)}» .${(e.getAttribute('class') || e.parentElement.getAttribute('class') || e.tagName).slice(0, 26)}`) }
        n++; let op = 1, capas = [], foto = false; for (let q = e; q; q = q.parentElement) { const z = getComputedStyle(q); op *= +z.opacity; const f = lee(z.backgroundColor); if (z.backgroundImage !== 'none' && f[3] < 1 && !q.matches('.e-barra')) { foto = true; break } if (f[3] > 0) capas.push(f); if (f[3] === 1) break }
        if (!foto && op > 0.02) { let f = capas.reverse().reduce((a, c) => pon(c, a), [255, 255, 255, 1]); const tinta = lee(e instanceof SVGElement ? s.fill : s.color), v = C(pon([tinta[0], tinta[1], tinta[2], tinta[3] * op], f), f), g = parseFloat(s.fontSize), grande = g >= 24 || (g >= 18.66 && +s.fontWeight >= 700); if (v < (grande ? 3 : 4.5)) { const k = `${v.toFixed(2)} «${texto.slice(0, 22)}» ${g}px .${(e.getAttribute('class') || e.parentElement.getAttribute('class') || e.tagName).slice(0, 26)}`; bajo.set(k.replace(/«.*»/, ''), k) } }
        if (e.scrollWidth > e.clientWidth + 1 && s.overflow === 'hidden' && s.textOverflow === 'ellipsis') cortos.set(texto, 1)
      }
      if (e.matches('button, [role=slider], a, input')) { let W = c.width, H = c.height; for (const z of ['::before', '::after']) { const q = getComputedStyle(e, z); if (q.content !== 'none' && q.position === 'absolute') { W = Math.max(W, parseFloat(q.width) || 0); H = Math.max(H, parseFloat(q.height) || 0) } } if (Math.min(W, H) < 43.5) chicos.set(`${Math.round(W)}×${Math.round(H)} ${(e.getAttribute('aria-label') || e.textContent).slice(0, 24)}`, 1) }
    }
    const frases = [...document.querySelectorAll('p, small, .etiqueta, h1, h2, h3')].map((e) => e.innerText?.trim()).filter((s) => s && s.split(/\s+/).length >= 6)
    return { n, desborde: document.documentElement.scrollWidth - innerWidth, bajo: [...bajo.values()].slice(0, 14), chicos: [...chicos.keys()].slice(0, 16), cortos: [...cortos.keys()].slice(0, 12), letra: [...letra.values()].slice(0, 12), frases: [...new Set(frases)], anima: document.getAnimations().filter((a) => a.playState === 'running' && (a.effect?.getComputedTiming().duration ?? 0) > 5).length }
  })
  console.log(`\n== ${x}  textos ${r.n}  desborde ${r.desborde}  animando ${r.anima}  consola ${[...new Set(mal)].join(' | ') || 'limpia'}`); for (const k of ['bajo', 'letra', 'chicos', 'cortos', 'frases']) if (r[k].length) console.log(` ${k}:\n   ` + r[k].join('\n   '))
  await p.close()
}
await b.close()
