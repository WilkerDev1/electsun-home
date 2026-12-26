/** Prueba en el navegador el mando del día (ratón, dedo, teclado, reposo y movimiento reducido) y que cada enlace se abra con Intro y en otra pestaña. node herramientas/recorrido.mjs [carpeta de capturas] */
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { chromium } from 'playwright'
import { servir } from './servir.mjs'
const salida = process.argv[2] ?? `${homedir()}/Proyectos/electsun-home-material/capturas/diseno`
mkdirSync(salida, { recursive: true })
const web = await servir()
const nav = await chromium.launch({ executablePath: `${homedir()}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`, args: ['--use-angle=vulkan', '--enable-gpu', '--ignore-gpu-blocklist'] })
let fallos = 0
const ver = (n, bien, dato = '') => { if (!bien) fallos++; console.log(bien ? 'bien ' : 'FALLA', n, dato) }
const abrir = async (o, hora = '21:00', extra = '') => {
  const ctx = await nav.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'America/Santo_Domingo', ...o })
  await ctx.addInitScript(() => {
    localStorage.setItem('electsun.sesion', 'demo-cliente')
    window.cuadros = 0; window.dibujos = 0
    const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => raf((t) => { window.cuadros++; f(t) })
    const d = WebGL2RenderingContext.prototype.drawArrays; WebGL2RenderingContext.prototype.drawArrays = function (...a) { window.dibujos++; return d.apply(this, a) }
  })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => ver('sin errores de página', false, String(e)))
  await p.goto(`${web.url}/inicio?hora=${hora}${extra}`); await p.waitForSelector(extra.includes('sin_monitoreo') ? '[role=heading]' : '[role=slider]'); await p.waitForTimeout(1200)
  return p
}
const h1 = (p) => p.locator('[role=heading][aria-level="1"]').first().innerText()
const centro = async (p) => { const b = await p.locator('[role=slider]').boundingBox(); return [b.x + 24, b.y + 24] }
const fase = (p) => p.evaluate(() => document.documentElement.dataset.fase)

await Promise.all([
  (async () => {
    const p = await abrir({}), antes = await h1(p), [x, y] = await centro(p)
    await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x - 40, y, { steps: 4 }); await p.mouse.move(x - 290, y, { steps: 14 }); await p.waitForTimeout(900)
    ver('ratón: arrastrar muestra la hora', /^\d+:\d\d [ap]m$/.test(await h1(p)), await h1(p)); ver('ratón: el tema sigue al sol', (await fase(p)) === 'dia', await fase(p))
    await p.screenshot({ path: `${salida}/arrastre-portatil.png` })
    await p.mouse.up(); await p.waitForTimeout(1500)
    ver('ratón: al soltar vuelve al presente', (await h1(p)) === antes && (await fase(p)) === 'noche', `${await h1(p)} / ${await fase(p)}`)
    await p.context().close()
  })(),
  (async () => {
    const p = await abrir({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }), antes = await h1(p), [x, y] = await centro(p), c = await p.context().newCDPSession(p)
    const t = (type, px, py) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: px, y: py }] })
    await t('touchStart', x, y); for (let i = 1; i <= 16; i++) { await t('touchMove', x - i * 9, y); await p.waitForTimeout(16) }
    await p.waitForTimeout(900); ver('dedo: arrastrar muestra la hora', /^\d+:\d\d [ap]m$/.test(await h1(p)), await h1(p)); await p.screenshot({ path: `${salida}/arrastre-movil.png` })
    await t('touchEnd'); await p.waitForTimeout(1500); ver('dedo: al soltar vuelve', (await h1(p)) === antes, await h1(p))
    // Deslizar en vertical desde el cielo debe desplazar la página, no el sol.
    await t('touchStart', 200, 330); for (let i = 1; i <= 14; i++) { await t('touchMove', 200, 330 - i * 14); await p.waitForTimeout(16) } await t('touchEnd'); await p.waitForTimeout(700)
    const s = await p.evaluate(() => document.querySelector('[role=main]').scrollTop); ver('dedo: en vertical se desplaza la página', s > 60, `${Math.round(s)} px`)
    await p.context().close()
  })(),
  (async () => {
    const p = await abrir({}), antes = await h1(p)
    await p.locator('[role=slider]').focus(); await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(250); const uno = await h1(p)
    ver('teclado: flecha retrocede 15 min', uno === '8:45 pm', uno)
    for (let i = 0; i < 8; i++) await p.keyboard.press('PageDown'); await p.waitForTimeout(700)
    const voz = await p.locator('[role=slider]').getAttribute('aria-valuetext'); ver('teclado: lo lee en voz', /12:45 pm\. Paneles .*kW/.test(voz), voz)
    await p.screenshot({ path: `${salida}/teclado-portatil.png` }); await p.keyboard.press('Escape'); await p.waitForTimeout(1500); ver('teclado: Esc vuelve', (await h1(p)) === antes)
    // Tabular: cada parada tiene nombre y foco visible.
    await p.evaluate(() => document.activeElement.blur()); const paradas = []
    for (let i = 0; i < 18; i++) { await p.keyboard.press('Tab'); paradas.push(await p.evaluate(() => { const a = document.activeElement, r = a.getBoundingClientRect(), c = getComputedStyle(a); return { n: (a.getAttribute('aria-label') || a.innerText || '').replace(/\s+/g, ' ').slice(0, 40), foco: c.outlineStyle !== 'none', w: r.width, h: r.height, rol: a.getAttribute('role') || a.tagName } })) }
    const malas = paradas.filter((q) => q.rol !== 'BODY' && (!q.n || !q.foco || q.h < 43.5 || q.w < 43.5)); ver('teclado: paradas con nombre, foco y 44 px', malas.length === 0, malas.length ? JSON.stringify(malas) : paradas.map((q) => q.n).join(' | '))
    await p.context().close()
  })(),
  (async () => {
    const p = await abrir({}, '21:00', '&estado=sin_monitoreo'); await p.waitForTimeout(2500)
    const a = await p.evaluate(() => window.dibujos); await p.waitForTimeout(2000); const b = await p.evaluate(() => window.dibujos); ver('reposo: sin flujo no se dibuja', b === a, `${b - a} dibujos en 2 s`)
    await p.context().close()
    const q = await abrir({ reducedMotion: 'reduce' }); await q.waitForTimeout(2500); const c = await q.evaluate(() => window.dibujos); await q.waitForTimeout(2000); const d = await q.evaluate(() => window.dibujos)
    ver('movimiento reducido: quieto entre lecturas', d - c <= 14, `${d - c} dibujos en 2 s`); await q.screenshot({ path: `${salida}/reducido-portatil.png` }); await q.context().close()
  })(),
  (async () => {
    const p = await abrir({}, '12:00'); await p.waitForTimeout(1500)
    const f = await p.evaluate(() => new Promise((r) => { let n = 0, peor = 0, prev = performance.now(), ini = prev; const t = (x) => { n++; peor = Math.max(peor, x - prev); prev = x; x - ini < 2500 ? requestAnimationFrame(t) : r({ fps: Math.round((n * 1000) / (x - ini)), peor: Math.round(peor) }) }; requestAnimationFrame(t) }))
    console.log('dato  con flujo, en esta máquina y con otros navegadores a la vez:', JSON.stringify(f))
    // Pestaña oculta: se simula el evento que manda el navegador.
    await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')) }); await p.waitForTimeout(300)
    const a = await p.evaluate(() => window.dibujos); await p.waitForTimeout(1500); const b = await p.evaluate(() => window.dibujos); ver('pestaña oculta: no dibuja', b - a <= 1, `${b - a}`)
    await p.context().close()
  })(),
  (async () => {
    // Los toques: el astro se mece, la casa se acerca, una cifra acerca a su equipo, y otra vez lo suelta.
    const p = await abrir({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, '12:00'), antes = await h1(p), [x, y] = await centro(p), casa = await p.getByRole('img', { name: /./ }).first().boundingBox()
    await p.touchscreen.tap(x, y); await p.waitForTimeout(260); const mece = await h1(p); ver('toque: el sol se mece', /^\d+:\d\d [ap]m$/.test(mece), mece); await p.waitForTimeout(1900); ver('toque: y vuelve', (await h1(p)) === antes)
    const pulsada = () => p.locator('[aria-pressed=true]').count(), foto = async () => (await p.screenshot({ clip: { x: 0, y: casa.y, width: 390, height: Math.min(casa.height, 844 - casa.y) } })).toString('base64')
    const lejos = await foto(), bat = p.getByLabel(/^Batería: /).first(); await bat.tap(); await p.waitForTimeout(1100); ver('toque: la cifra queda elegida y la casa se acerca', (await pulsada()) === 1 && (await foto()) !== lejos); await p.screenshot({ path: `${salida}/cerca-movil.png` })
    await bat.tap(); await p.waitForTimeout(900); ver('toque: otra vez la suelta', (await pulsada()) === 0)
    await p.context().close()
  })(),
  (async () => {
    // Arrastrar «Hoy» recorre el mismo día que el cielo; en los grupos, las flechas eligen y solo hay una parada.
    const p = await abrir({}, '21:00'), rio = await p.getByRole('img', { name: /^Hoy|kWh/ }).last().boundingBox()
    await p.mouse.move(rio.x + rio.width * 0.8, rio.y + rio.height / 2); await p.mouse.down(); await p.mouse.move(rio.x + rio.width * 0.4, rio.y + rio.height / 2, { steps: 12 }); await p.waitForTimeout(500)
    ver('río: arrastrar recorre el día', /^\d+:\d\d [ap]m$/.test(await h1(p)), await h1(p)); await p.screenshot({ path: `${salida}/rio-portatil.png` }); await p.mouse.up()
    await p.goto(`${web.url}/muestrario`); const g = p.getByRole('radiogroup', { name: 'Periodo' }).first(); await g.waitFor(); ver('grupos: una sola parada', (await g.locator('[role=radio][tabindex="0"]').count()) === 1, `${await g.locator('[role=radio]').count()} opciones`)
    const el = g.locator('[role=radio][tabindex="0"]'); await el.focus(); const uno = await el.innerText(); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(150); const dos = await g.locator('[aria-checked=true]').innerText(); ver('grupos: la flecha elige la siguiente', uno !== dos, `${uno} → ${dos}`)
    await p.context().close()
  })(),
  (async () => {
    // Sin internet se avisa, y lo que se ve no se borra.
    const p = await abrir({ viewport: { width: 390, height: 844 } }, '12:00'), antes = await h1(p); await p.context().setOffline(true); await p.waitForTimeout(1500); ver('sin internet: la última frase sigue', (await h1(p)) === antes); await p.context().close()
  })(),
])

// Los enlaces del contenido: con dirección, se abren con Intro y con Ctrl van a otra pestaña.
const uno = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const PANTALLAS = [['cliente', '/inicio?hora=12:00'], ['cliente', '/inicio?hora=12:00&estado=falla'], ['cliente', '/ayuda?estado=falla'], ['cliente', '/sistema'], ['cliente', '/sistema/salud'], ['cliente', `/sistema/alerta/${uno(9004)}?estado=falla`], ['cliente', `/sistema/visita/${uno(501)}`], ['tecnico', '/visitas?hora=12:00'], ['tecnico', '/clientes?hora=12:00']]
const enlaces = (p) => p.locator('[role=main] [role=link], [role=complementary] [role=link]').filter({ visible: true })
const pendientes = [...PANTALLAS]
await Promise.all(Array.from({ length: 5 }, async () => {
  for (let x; (x = pendientes.shift());) {
    const [rol, ruta] = x, ctx = await nav.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'America/Santo_Domingo' }), p = await ctx.newPage(), malos = []
    await ctx.addInitScript((r) => localStorage.setItem('electsun.sesion', `demo-${r}`), rol)
    const abrir = async () => { await p.goto(web.url + ruta); await enlaces(p).first().waitFor({ timeout: 10_000 }).catch(() => {}); await p.waitForTimeout(900) }
    await abrir(); const n = await enlaces(p).count()
    for (let i = 0; i < n; i++) {
      if (i) await abrir()
      const el = enlaces(p).nth(i), nombre = ((await el.getAttribute('aria-label')) || (await el.innerText())).replace(/\s+/g, ' ').slice(0, 50), href = await el.getAttribute('href')
      if (!href) malos.push(`sin dirección: ${nombre}`)
      if (href && !href.startsWith('/')) continue // WhatsApp y teléfono salen de la app
      const antes = p.url(); await el.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(350)
      if (p.url() === antes) malos.push(`Intro no lo abre: ${nombre}`)
      else if (href && !p.url().endsWith(href)) malos.push(`lleva a otra parte: ${nombre} (${href} / ${new URL(p.url()).pathname})`)
    }
    if (n) { await abrir(); const [otra] = await Promise.all([ctx.waitForEvent('page', { timeout: 4000 }).catch(() => null), enlaces(p).first().click({ modifiers: ['Control'] })]); if (!otra || new URL(p.url()).pathname !== ruta.split('?')[0]) malos.push('Ctrl y clic no abre otra pestaña') }
    ver(`enlaces: ${ruta}`, n > 0 && !malos.length, malos.length ? malos.join(' | ') : `${n} con dirección, Intro y otra pestaña`)
    await ctx.close()
  }
}))
await nav.close(); web.cerrar(); console.log(fallos ? `${fallos} fallos` : 'todo bien'); process.exit(fallos ? 1 : 0)
