// Los clientes de la oficina en el navegador: node herramientas/clientes.mjs <carpeta> <lista|fichas|hacer|tableta|movil|vacia>…
import { createRequire } from 'node:module'
import fs from 'node:fs'
const { chromium } = createRequire(new URL('../../../../apps/app/package.json', import.meta.url))('playwright')
const exe = process.env.CHROMIUM ?? '/home/ishiro/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell', [carpeta, ...que] = process.argv.slice(2)
fs.mkdirSync(carpeta, { recursive: true }); let mal = 0
const b = await chromium.launch({ executablePath: fs.existsSync(exe) ? exe : undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const abre = async (nombre, w = 1440, h = 900) => {
  const dedo = w < 1100, c = await b.newContext({ viewport: { width: w, height: h }, locale: 'es-DO', hasTouch: dedo, isMobile: w < 700, reducedMotion: 'reduce' }), p = await c.newPage(), err = [], S = []; p.setDefaultTimeout(9000)
  p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text()) && err.push(m.text().slice(0, 200))); p.on('pageerror', (e) => err.push(e.message.slice(0, 300)))
  const di = (t, ok, x = '') => { if (!ok) mal++; S.push(`${ok ? '  bien ' : '  MAL  '} ${t} ${ok ? '' : x}`) }
  return { p, di, foto: (n) => p.screenshot({ path: `${carpeta}/${n}.png` }), va: async (q) => { await p.goto(`http://127.0.0.1:${process.env.PUERTO ?? 8140}/?demo=0&fijo=1&quieto=1&papel=admin&${q}`); await p.waitForSelector('main, .adm'); await p.waitForTimeout(700) },
    /** Nada se sale de la pantalla ni queda cortado a lo ancho sin puntos suspensivos. */
    cabe: async (t) => { const r = await p.evaluate(() => { const L = [], desliza = (n) => { for (let a = n.parentElement; a && a !== document.body; a = a.parentElement) if (a.scrollWidth > a.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(a).overflowX)) return true; return false }; if (document.documentElement.scrollWidth > innerWidth + 1) L.push(`desborda ${document.documentElement.scrollWidth - innerWidth}`); for (const n of document.querySelectorAll('.adm b, .adm small, .adm .n, .cl-f b, .cl-f small, .cl-f .n, .cl-f .pildora, .adm .pildora, .total')) { const q = n.getBoundingClientRect(); if (!q.width || getComputedStyle(n).textOverflow === 'ellipsis' || n.closest('.corta, .oculto')) continue; if (n.scrollWidth > n.clientWidth + 2 && n.clientWidth) L.push('corta: ' + n.textContent.slice(0, 30)); if (q.right > innerWidth + 1 && !desliza(n)) L.push('fuera: ' + n.textContent.slice(0, 30)) } return [...new Set(L)].slice(0, 6) }); di(`${t}: cabe todo`, !r.length, r.join(' | ')) },
    fin: async () => { if (err.length) { mal++; S.push('  MAL   consola: ' + [...new Set(err)].slice(0, 3).join(' | ')) } else S.push('  bien  consola limpia'); console.log(nombre + '\n' + S.join('\n')); await c.close() } } }
const deshaz = (p) => p.locator('.avisos button').first().click().then(() => p.waitForTimeout(350)), filas = (p) => p.locator('.ad-tabla tbody tr[data-id]').count()
const PRUEBAS = {
  async lista() {
    const { p, di, va, cabe, foto, fin } = await abre('Lista'); await va('ver=clientes'); const n = await filas(p); di('están todos', n === 32, n); await cabe('1440'); await foto('lista')
    const celdas = p.locator('.cl-fil button'); for (let i = 0; i < 4; i++) { const c = celdas.nth(i), v = +(await c.locator('.cifra-m').evaluate((n) => n.querySelector('.oculto, [aria-label]')?.getAttribute('aria-label') ?? n.querySelector('.oculto')?.textContent ?? n.textContent)); await c.click(); await p.waitForTimeout(300); const k = await filas(p); di(`filtro «${(await c.locator('.etiqueta').innerText())}»: ${v}`, k === v, `la lista tiene ${k}`); await c.click(); await p.waitForTimeout(200) }
    await p.locator('.ad-tabla tbody tr[tabindex="0"]').focus(); const a = await p.locator('.cl-lado h2').innerText(); await p.keyboard.press('ArrowDown'); await p.waitForTimeout(350); const d = await p.locator('.cl-lado h2').innerText(); di('las flechas pasan de cliente', a !== d, d); await p.keyboard.press('Enter'); await p.waitForTimeout(700); di('Intro abre su ficha', new URL(p.url()).searchParams.get('ver') === 'cliente' && (await p.locator('.cl-con-p').count()) === 1, p.url())
    await p.goBack(); await p.waitForTimeout(500); di('atrás vuelve a la lista con el mismo', (await p.locator('.cl-lado h2').innerText()) === d)
    await p.keyboard.press('Control+k'); await p.waitForTimeout(300); await p.keyboard.type('costa este'); await p.waitForTimeout(400); await foto('buscar'); await p.keyboard.press('Enter'); await p.waitForTimeout(700); di('se encuentra desde el buscador', /k12/.test(p.url()), p.url()); await fin()
  },
  async fichas() {
    const { p, di, va, cabe, foto, fin } = await abre('Fichas a 1440, 1280 y 1024')
    for (const [id, t, s] of [['k25', 'uno', 1], ['k0', 'tres', 3], ['k12', 'cinco', 5], ['k30', 'cotizado', 0], ['k31', 'ninguno', 0]]) for (const w of [1440, 1280, 1024]) { await p.setViewportSize({ width: w, height: w === 1024 ? 768 : 900 }); await va(`ver=cliente&de=${id}`); const k = (await p.locator('.cl-si').count()) || (await p.locator('.cl-uno:not(.cl-lote)').count()); if (w === 1440) di(`${t}: sus sistemas`, k === s, k); await cabe(`${t} a ${w}`); if (w !== 1280) await foto(`ficha-${t}-${w}`) }
    await p.setViewportSize({ width: 1440, height: 900 }); await va('ver=cliente&de=k12'); const m = await p.locator('.cl-cta').count(), txt = await p.locator('.cl-cta').allInnerTexts(); di('dos monedas, dos cuentas', m === 2 && /RD\$/.test(txt[0]) && !/US\$/.test(txt[0]) && /US\$/.test(txt[1]) && !/RD\$/.test(txt[1]), txt.join(' // ').slice(0, 200))
    await p.locator('.ln-c').focus(); await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft'); const u = await p.locator('.ln-c').getAttribute('aria-valuetext'); di('la línea se lee con las flechas', /,/.test(u ?? ''), u); await foto('linea'); await p.keyboard.press('Enter'); await p.waitForTimeout(600); di('e Intro la abre', !/ver=cliente&/.test(p.url() + '&'), p.url()); await fin()
  },
  async hacer() {
    const { p, di, va, foto, fin } = await abre('Hacer y deshacer'); const P = p.locator('.cl-a-pen .cl-pen li')
    await va('ver=cliente&de=k31'); await P.first().locator('button').click(); await p.waitForTimeout(400); di('invitar', /Invitado/.test(await p.locator('.cl-acc').innerText())); await deshaz(p); di('y deshacerlo', /Sin acceso/.test(await p.locator('.cl-acc').innerText()))
    await va('ver=cliente&de=k25'); let n = await P.count(); const r = p.locator('[data-pen="contrato"]').first(); di('tiene un plan que renovar', (await r.count()) === 1); await r.click(); await p.waitForTimeout(400); di('renovar lo quita', (await P.count()) === n - 1, await P.count()); await foto('renovado'); await deshaz(p); di('deshacer lo devuelve', (await P.count()) === n)
    await p.locator('[data-pen="factura"]').first().click(); await p.waitForTimeout(700); di('cobrar lleva a esa factura', /ver=cobros/.test(p.url()) && /de=/.test(p.url()), p.url()); await p.goBack(); await p.waitForTimeout(500); di('y atrás vuelve a la ficha', /ver=cliente/.test(p.url())); await fin()
  },
  async tableta() {
    const { p, di, va, cabe, foto, fin } = await abre('Tableta', 800, 1280)
    for (const [w, h] of [[800, 1280], [1280, 800]]) { await p.setViewportSize({ width: w, height: h }); for (const v of ['inicio', 'sistemas', 'agenda', 'tecnicos', 'alertas', 'rendimiento', 'clientes', 'cliente&de=k12', 'solicitudes', 'cotizaciones', 'cobros', 'contratos', 'catalogo']) { await va(`ver=${v}`); await cabe(`${v} a ${w}×${h}`); await foto(`tableta-${w}-${v.split('&')[0]}`) } }
    await p.setViewportSize({ width: 800, height: 1280 }); await va('ver=cobros'); await p.locator('.ad-tabla tbody tr[data-id]').first().tap(); await p.waitForTimeout(500); di('tocar una factura abre su hoja', (await p.locator('.ad-hoja, [role=dialog]').count()) > 0); await foto('tableta-hoja'); await p.keyboard.press('Escape'); await p.waitForTimeout(500); di('y se cierra', (await p.locator('[role=dialog]').count()) === 0); await fin()
  },
  async movil() {
    const { p, di, va, cabe, foto, fin } = await abre('Teléfono', 360, 780)
    for (const w of [360, 412]) { await p.setViewportSize({ width: w, height: 780 }); for (const q of ['clientes', 'cliente&de=k25', 'cliente&de=k0', 'cliente&de=k12', 'cliente&de=k30', 'cliente&de=k31']) { await va(`ver=${q}`); await cabe(`${q} a ${w}`); if (w === 360) await foto(`movil-${q.replace('cliente&de=', '')}`) } }
    await va('ver=clientes'); await p.locator('.ad-filas button').nth(1).tap(); await p.waitForTimeout(600); di('tocar uno abre su ficha', /ver=cliente&|ver=cliente$/.test(p.url()) || new URL(p.url()).searchParams.get('ver') === 'cliente'); await fin()
  },
  async vacia() {
    const { p, di, va, cabe, foto, fin } = await abre('Oficina sin papeles')
    for (const w of [1440, 390]) { await p.setViewportSize({ width: w, height: w > 500 ? 900 : 844 }); for (const v of ['inicio', 'agenda', 'tecnicos', 'clientes', 'cliente&de=k0', 'solicitudes', 'cotizaciones', 'cobros', 'contratos']) { await va(`oficina=vacia&ver=${v}`); const t = await p.locator('body').innerText(); if (/NaN|undefined|Infinity/.test(t)) di(`${v} a ${w}: sin basura`, false, t.match(/.{0,20}(NaN|undefined|Infinity).{0,20}/)?.[0]); await cabe(`${v} a ${w}`); if (['solicitudes', 'cobros', 'inicio'].includes(v)) await foto(`vacia-${w}-${v}`) } } await fin()
  },
}
await Promise.all((que.length ? que : Object.keys(PRUEBAS)).map((k) => PRUEBAS[k]().catch((e) => { mal++; console.log(k, 'SE CAYÓ', e.message.slice(0, 500)) })))
await b.close(); process.exitCode = mal ? 1 : 0
