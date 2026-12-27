/**
 * Nada tapa una pieza, una cifra ni un texto. Abre el dibujo en un navegador de verdad, a varios anchos, y mide las cajas de todo lo que se lee.
 * Uso: node herramientas/cajas.mjs [ancho,ancho…] [s0,s5…]    Sin sistemas, los 36; las plantas (s96, s203, s216, s630, s1080, s1800) se piden por su nombre. Con `PUERTO=8140`.
 * Desde 900 px se mide el montaje: además de no taparse, los cables llegan a sus bornas, los equipos son grandes y el lienzo se llena.
 */
import fs from 'node:fs'
import { createRequire } from 'node:module'
const { chromium } = createRequire(new URL('../../../../apps/app/package.json', import.meta.url))('playwright')
const exe = process.env.CHROMIUM ?? '/home/ishiro/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
const [anchos = '360,390,412', cuales] = process.argv.slice(2), base = `http://127.0.0.1:${process.env.PUERTO ?? 8140}/`, S = cuales ? cuales.split(',') : Array.from({ length: 36 }, (_, i) => `s${i}`)
const nav = await chromium.launch({ executablePath: fs.existsSync(exe) ? exe : undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); let vistas = 0, mal = 0; const malas = []
const mide = () => {
  const D = [...document.querySelectorAll('.dg.dj:not(.mini)')].at(-1), r = (n) => { const q = n.getBoundingClientRect(); return { x: q.x, y: q.y, X: q.right, Y: q.bottom } }, M = [], vis = (n) => n.offsetWidth > 0
  const pisa = (a, b, e = 0.6) => a.x < b.X - e && b.x < a.X - e && a.y < b.Y - e && b.y < a.Y - e, T = [...D.querySelectorAll('.dj-t, .dj-s')].map((n) => ({ n, c: r(n), id: n.dataset.id }))
  for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) if (pisa(T[i].c, T[j].c)) M.push(`${T[i].id} pisa ${T[j].id}`)
  const k = D.querySelector('.dg-mundo').getBoundingClientRect().width / D.querySelector('.dg-mundo').offsetWidth
  for (const t of D.querySelectorAll('.dj-t')) {
    const c = r(t), L = [...t.querySelectorAll('.dj-n > *, .dj-v, .dj-tx, .dj-num, .dj-paso, .dj-tira > *')].filter(vis).map((n) => ({ n, c: r(n), t: n.textContent || 'panel' }))
    for (const q of L) { if (q.c.x < c.x + 2.4 * k || q.c.X > c.X - 2.4 * k || q.c.Y > c.Y + 0.6) M.push(`«${q.t}» se sale de ${t.dataset.id}`); if (q.n.closest('.dj-tira')) continue; const z = parseFloat(getComputedStyle(q.n).fontSize) * k; if (z < 11.95) M.push(`«${q.t}» mide ${z.toFixed(1)}`); if (q.n.scrollWidth > q.n.clientWidth + 1 && getComputedStyle(q.n).overflow !== 'visible') M.push(`«${q.t}» cortado en ${t.dataset.id}`) }
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) if (!L[i].n.contains(L[j].n) && !L[j].n.contains(L[i].n) && pisa(L[i].c, L[j].c, 1.5)) M.push(`«${L[i].t}» sobre «${L[j].t}» en ${t.dataset.id}`)
  }
  if (document.documentElement.scrollWidth > innerWidth) M.push('la página se desborda')
  return M
}
/** El montaje: equipos sueltos, pastillas, símbolos, pasos y cables. */
const montaje = () => {
  const D = [...document.querySelectorAll('.dg.dm:not(.mini)')].at(-1), M = [], r = (n) => { const q = n.getBoundingClientRect(); return { x: q.x, y: q.y, X: q.right, Y: q.bottom } }, pisa = (a, b, e = 1) => a.x < b.X - e && b.x < a.X - e && a.y < b.Y - e && b.y < a.Y - e, k = D.querySelector('.dg-mundo').getBoundingClientRect().width / D.querySelector('.dg-mundo').offsetWidth
  const E = [...D.querySelectorAll('.dm-u, .dm-string, .dj-t')].map((n) => ({ c: r(n), id: n.dataset.id ?? n.closest('[data-id]').dataset.id, carta: n.matches('.dj-t') })), S = [...D.querySelectorAll('.dm-s')].map((n) => ({ c: r(n), id: `símbolo ${n.dataset.id}` })), P = [...D.querySelectorAll('.dg-e')].map((n) => ({ n, c: r(n), id: `«${n.textContent}»`, de: n.dataset.e, dentro: n.matches('.dato') })), lienzo = r(D)
  E.forEach((a, i) => E.slice(0, i).forEach((b) => { if (a.id !== b.id && pisa(a.c, b.c)) M.push(`${a.id} pisa ${b.id}`) }))
  const L = [...S, ...P]; L.forEach((a, i) => L.slice(0, i).forEach((b) => { if (pisa(a.c, b.c, 1.2)) M.push(`${a.id} pisa ${b.id}`) }))
  for (const a of L) for (const b of E) if (!(a.dentro && a.de.replace(/\d$/, '') === b.id) && pisa(a.c, b.c, 1.6)) M.push(`${a.id} tapa ${b.id}`)
  const UI = [...D.querySelectorAll('.dg-bar > *, .dg-z, .dg-tiempo, .tiempo')].filter((n) => n.offsetWidth).map(r); for (const a of [...L, ...E]) { if (a.c.x < lienzo.x || a.c.X > lienzo.X || a.c.y < lienzo.y || a.c.Y > lienzo.Y) M.push(`${a.id} se sale del lienzo`); if (UI.some((u) => u.X - u.x < (lienzo.X - lienzo.x) * 0.98 && pisa(a.c, u, 2))) M.push(`${a.id} bajo los mandos`) }
  for (const p of P) for (const n of [p.n, ...p.n.querySelectorAll('b, small, span')]) { if (![...n.childNodes].some((q) => q.nodeType === 3 && q.textContent.trim())) continue; const z = parseFloat(getComputedStyle(n).fontSize) * (p.n.getBoundingClientRect().width / p.n.offsetWidth); if (z < 11.7) M.push(`${p.id} mide ${z.toFixed(1)}`) }
  // Los cables: por dentro de una pieza que no unen, no (varios iguales van en un solo grupo: cada trazo une la suya); y las dos puntas, en un equipo y no en el aire.
  for (const g of D.querySelectorAll('.dm-h')) { const [a, b] = g.dataset.une.split(' '), t = g.ownerSVGElement.getScreenCTM(), suyo = (e) => [a, b].includes(e.id) || (a === 'panel' && e.id.startsWith('string:')) || (e.id === 'panel'), /** Varias baterías se juntan por el camino: basta con que uno de sus trazos llegue a cada punta. */ llega = new Set(); for (const c of new Set([...g.querySelectorAll('.c-funda')].map((q) => q.getAttribute('d')))) { const p = [...g.querySelectorAll('.c-funda')].find((q) => q.getAttribute('d') === c), l = p.getTotalLength(), en = (d) => { const q = p.getPointAtLength(d).matrixTransform(t); return { x: q.x, y: q.y } }; const dentro = (q, x) => q.x > x.c.x - 5 && q.x < x.c.X + 5 && q.y > x.c.y - 5 && q.y < x.c.Y + 5, puntas = [en(0), en(l)]; for (let d = 0; d <= l; d += 6) { const q = en(d), e = E.find((x) => !suyo(x) && !puntas.some((z) => dentro(z, x)) && q.x > x.c.x + 3 && q.x < x.c.X - 3 && q.y > x.c.y + 3 && q.y < x.c.Y - 3); if (e) { M.push(`${g.dataset.hilo} pasa por ${e.id}`); break } }
    for (const [d, id] of [[0, a], [l, b]]) { const q = en(d), U = E.filter((x) => x.id === id || (id === 'panel' && x.id.startsWith('string:'))); if (!U.length || U.some((x) => q.x > x.c.x - 5 && q.x < x.c.X + 5 && q.y > x.c.y - 5 && q.y < x.c.Y + 5)) llega.add(id) } }
    for (const id of [a, b]) if (!llega.has(id)) M.push(`${g.dataset.hilo} no llega a ${id}`) }
  // Lo que ocupa: el inversor manda y no quedan zonas muertas.
  const todo = [...E, ...L].map((x) => x.c), X = [Math.min(...todo.map((c) => c.x)), Math.max(...todo.map((c) => c.X))], Y = [Math.min(...todo.map((c) => c.y)), Math.max(...todo.map((c) => c.Y))], abajo = D.querySelector('.dg-tiempo, .tiempo'), alto = (abajo ? r(abajo).y : lienzo.Y) - lienzo.y - 60, ancho = lienzo.X - lienzo.x, inv = E.filter((e) => e.id === 'inversor').at(-1)
  if ((X[1] - X[0]) / ancho < 0.92 && (Y[1] - Y[0]) / alto < 0.9) M.push(`el dibujo llena ${(((X[1] - X[0]) / ancho) * 100).toFixed(0)} % de ancho y ${(((Y[1] - Y[0]) / alto) * 100).toFixed(0)} % de alto`)
  if (inv && (inv.c.Y - inv.c.y) / Math.min(alto, ancho / 1.75) < 0.24) M.push(`el inversor mide solo ${(((inv.c.Y - inv.c.y) / alto) * 100).toFixed(0)} % del alto`)
  if (document.documentElement.scrollWidth > innerWidth) M.push('la página se desborda')
  return M
}
/** Antes de fiarse de un cero: se rompe el dibujo a propósito, de tres maneras, y cada una tiene que saltar. */
const ROTO = { 'cifras enormes': ['.dj-v { font-size: 60px !important; }', /se sale|sobre/], 'letra pequeña': ['.dj-n > * { font-size: 7px !important; }', /mide 7/], 'tarjetas encima': ['.dj-t { left: 40px !important; top: 40px !important; transform: none !important; translate: none !important; }', /pisa/] }
const ROTO_M = { 'pastilla sobre un equipo': ['.dg-e.val { margin: -70px 0 0 -110px !important; }', /tapa|pisa/], 'letra pequeña': ['.dm .dg-e .dj-v { font-size: 8px !important; }', /mide 8/], 'equipos pequeños': ['.dm-e { scale: .3 !important; }', /mide solo|no llega/], 'equipos encima': ['.dm-e { left: 300px !important; top: 60px !important; }', /pisa/] }
const probado = {}
for (const w of anchos.split(',').map(Number)) {
  const p = await nav.newPage({ viewport: { width: w, height: w > 700 ? 900 : 800 } }); p.on('pageerror', (e) => malas.push(`${w} error: ${e.message}`)); let ancha = w >= 960, real = false
  for (const s of S) for (const [caso, hora] of [[+s.slice(1) > 35 ? 'grandes' : '', ''], ...(s === 's0' ? [['suelto', '']] : []), ...(s === 's31' ? [['inversor', '']] : []), ...(s === 's35' ? [['sinlink', '']] : []), ...(['s0', 's2', 's4'].includes(s) ? [['', 'noche']] : [])]) {
    const abre = async () => { await p.goto(`${base}?papel=tecnico&ver=sistema&de=${s}&todo=1&fijo=1&demo=0${caso && `&caso=${caso}`}${hora && `&hora=${hora}`}`); await p.waitForSelector('.esc-d :is(.dm-u, .dj-t), .dj-todo :is(.dm-u, .dj-t)'); ancha = await p.evaluate(() => !!document.querySelector('.esc-d')); real = await p.evaluate(() => !!document.querySelector('.dg.dm:not(.mini)')) }
    // Con la máquina cargada una carga puede no llegar: se repite una vez. A la segunda, es un fallo.
    await abre().catch(abre); await p.waitForTimeout(650)
    const D = p.locator(ancha ? '.esc-d' : '.dj-todo')
    const tipo = real ? 'montaje' : 'tarjetas'; if (!probado[tipo] && +s.slice(1) < 36) { probado[tipo] = true; console.log(tipo); for (const [n, [css, re]] of Object.entries(real ? ROTO_M : ROTO)) { const t = await p.addStyleTag({ content: css }); await p.waitForTimeout(150); const M = await p.evaluate(real ? montaje : mide); await t.evaluate((q) => q.remove()); await p.waitForTimeout(150); const ve = M.some((m) => re.test(m)); console.log(ve ? 'lo ve ' : 'NO VE ', n); if (!ve) mal = 1 } }
    for (const modo of ['real', 'plano']) {
      if (modo === 'plano') { await (ancha ? D.locator('.dg-bar').getByText('Plano', { exact: true }) : D.getByRole('button', { name: 'Ver el plano' })).first().click({ timeout: 5000 }); await p.waitForTimeout(120) }
      for (const l of ['kW', 'V', 'A', '°C']) { await D.locator(ancha ? '.dg-bar' : '.dg-arriba').getByText(l, { exact: true }).first().click(); await p.waitForTimeout(140); vistas++; for (const m of await p.evaluate(real && modo === 'real' ? montaje : mide)) malas.push(`${w} ${s}${caso && ` ${caso}`}${hora && ` ${hora}`} ${modo} ${l}: ${m}`) }
    }
  }
  await p.close(); console.log(`${w}: ${vistas} vistas, ${malas.length} fallos`); for (const m of malas.splice(0).slice(0, 80)) { mal = 1; console.log('  ' + m) } vistas = 0
}
await nav.close(); process.exit(mal)
