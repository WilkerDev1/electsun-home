/**
 * Arrastra por la gráfica principal de 3 pm a 9 pm y vuelve, cruzando el anochecer, en las tres pantallas donde más se mira: la ficha del
 * administrador, la del técnico y el inicio del cliente. La demostración tiene que ir de noche, para que haya lecturas hasta las 9.
 *
 *   node herramientas/recorrido-tema.mjs http://127.0.0.1:8150            comprueba que la app no cambia de color con la hora que se mira
 *   node herramientas/recorrido-tema.mjs http://127.0.0.1:8150 medir      con la CPU a 4×: cuadros largos y cuánto se vuelve a pintar
 *
 * `PAPEL`: admin, tecnico o cliente, para ir por partes. `ANCHO`: 1440 o 390. `CAPTURAS` y `NAVEGADOR`, como en `recorrido.mjs`. Solo mira.
 */
import { chromium } from 'playwright'
import fs from 'node:fs'
const [APP = 'http://127.0.0.1:8150', que = 'tema'] = process.argv.slice(2), { CAPTURAS, NAVEGADOR, PAPEL, ANCHO } = process.env, medir = que === 'medir'
if (CAPTURAS) fs.mkdirSync(CAPTURAS, { recursive: true })
const BOTON = { admin: 'Administración', tecnico: 'Técnico', cliente: 'Cliente' }, b = await chromium.launch(NAVEGADOR ? { executablePath: NAVEGADOR } : {})
let mal = 0; const ok = (t, v, x = '') => { if (!v) mal++; console.log(v ? 'bien' : 'MAL ', t, x) }, filas = []
for (const papel of PAPEL ? [PAPEL] : Object.keys(BOTON)) for (const W of ANCHO ? [+ANCHO] : [1440, 390]) {
  const chica = W < 1000, H = chica ? 844 : 900, c = await b.newContext({ viewport: { width: W, height: H }, hasTouch: chica, isMobile: chica, locale: 'es-DO', timezoneId: 'America/Santo_Domingo' }), p = await c.newPage(), cdp = await c.newCDPSession(p), fallos = []; p.setDefaultTimeout(9000)
  p.on('pageerror', (e) => fallos.push(e.message)); const que1 = `${papel} a ${W}`
  await p.goto(APP); await p.locator('.pu-d').getByRole('button', { name: BOTON[papel], exact: true }).click(); await p.locator('.esc, .movil, .adm-m').first().waitFor()
  if (papel !== 'cliente') { const id = await p.evaluate(async () => { const L = (await (await fetch('/api/flota')).json()).sistemas; return (L.find((s) => s.estado === 'bien') ?? L[0]).id }); await p.goto(`${APP}/sistemas/${id}`) }
  const g = p.locator(papel === 'cliente' ? '.gdia [data-tramo]' : '.anal [data-tramo]').first(), izq = papel === 'cliente' ? (chica ? 4 : 118) : 38, der = papel === 'cliente' ? 6 : 8
  await g.waitFor(); await g.evaluate((n) => { const r = n.getBoundingClientRect(); scrollBy({ top: r.top - (innerHeight - r.height) / 2, behavior: 'instant' }) }); await p.waitForTimeout(1500)
  const r = await g.boundingBox(), x = (h) => r.x + izq + ((r.width - izq - der) * h) / 24, y = r.y + r.height / 2, tema = () => p.evaluate(() => document.documentElement.dataset.tema)
  const toca = (type, h) => (chica ? cdp.send('Input.dispatchTouchEvent', { type: { baja: 'touchStart', va: 'touchMove', sube: 'touchEnd' }[type], touchPoints: type === 'sube' ? [] : [{ x: x(h), y }] }) : type === 'sube' ? p.mouse.move(r.x + r.width / 2, 2) : p.mouse.move(x(h), y))
  /** De 3 pm a 9 pm y vuelta. Por tiempo, como una mano: si la página se atrasa, el dedo no la espera. */
  const DURA = 2200, hora = (k) => (k < 1 ? 15 + 6 * k : 21 - 6 * (k - 1)), vuelta = async () => { await toca('baja', 15); if (chica) await toca('va', 15.4); const t0 = performance.now(); for (let k = 0; k < 2; k = (performance.now() - t0) / DURA) await Promise.all([toca('va', hora(k)), p.waitForTimeout(12)]); await toca('va', 15) }
  /** El mismo camino en 24 pasos contados, para contar lo que cambia en cada uno. */
  const pasos = async (en) => { await toca('baja', 15); if (chica) await toca('va', 15.4); for (let i = 0; i <= 24; i++) { await toca('va', hora(i / 12)); await p.evaluate(() => new Promise((s) => requestAnimationFrame(() => requestAnimationFrame(s)))); await en?.(hora(i / 12), i) } }
  if (!medir) {
    const antes = await tema(), vistos = new Set(), horas = new Set(); await p.evaluate(() => { window.__c = 0; new MutationObserver((L) => { window.__c += L.length }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] }) })
    await pasos(async (h, i) => { vistos.add(await tema()); horas.add(await g.getAttribute('aria-valuenow')); if (CAPTURAS && (i === 3 || i === 10)) await p.screenshot({ path: `${CAPTURAS}/${papel}-${W}-${Math.round(h)}h.png` }) })
    ok(`${que1}: la hora que se mira cambia`, horas.size > 8, `${horas.size} horas`); ok(`${que1}: data-tema no cambia`, vistos.size === 1 && vistos.has(antes) && (await p.evaluate(() => window.__c)) === 0, [...vistos].join(', '))
    await toca('sube'); await p.waitForTimeout(300); ok(`${que1}: ni al soltar`, (await tema()) === antes); ok(`${que1}: sin errores`, !fallos.length, fallos.join(' | '))
    // La foto se revela al llegar: si la ficha cambia de tamaño mientras carga, tiene que salir igual.
    if (papel === 'admin') for (const id of await p.evaluate(async () => { const L = (await (await fetch('/api/flota')).json()).sistemas; return ['bien', 'falla', 'aviso'].flatMap((e) => L.find((s) => s.estado === e)?.id ?? []) })) { await p.goto(`${APP}/sistemas/${id}`); await p.locator('.pano canvas, .sm-foto canvas, .vista canvas').first().waitFor({ state: 'attached' }); ok(`${que1}: la foto de la casa sale`, await p.waitForFunction(() => !document.querySelector('canvas[data-lista=false]')).then(() => true, () => false)) }
  } else {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); await vuelta() // la primera calienta: fotos y texturas
    await toca('sube'); await p.waitForTimeout(600)
    await p.evaluate(() => { window.__q = []; let a = performance.now(); const f = (t) => { window.__q.push(t - a); a = t; window.__r = requestAnimationFrame(f) }; window.__r = requestAnimationFrame(f) })
    const T = []; cdp.on('Tracing.dataCollected', (e) => T.push(...e.value)); await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['devtools.timeline'] } }); await vuelta()
    const Q = (await p.evaluate(() => { cancelAnimationFrame(window.__r); return window.__q })).slice(1), fin = new Promise((s) => cdp.once('Tracing.tracingComplete', s)); await cdp.send('Tracing.end'); await fin
    const suma = (...n) => T.filter((e) => n.includes(e.name) && e.dur).reduce((a, e) => a + e.dur, 0) / 1000
    // Contar no mide tiempo: sin freno.
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); await p.evaluate(() => { window.__n = 0; window.__o = new MutationObserver((L) => { window.__n += L.length }); window.__o.observe(document, { subtree: true, childList: true, attributes: true, characterData: true }) }); await pasos(); const n = await p.evaluate(() => window.__n), O = [...Q].sort((a, z) => a - z)
    filas.push({ pantalla: que1, 'más largo (ms)': Math.round(O.at(-1)), 'de más de 50 ms': Q.filter((q) => q > 50).length, cuadros: Q.length, 'mediana (ms)': Math.round(O[O.length >> 1]), 'guiones (ms)': Math.round(suma('FunctionCall', 'FireAnimationFrame', 'EventDispatch')), 'estilo (ms)': Math.round(suma('UpdateLayoutTree', 'RecalculateStyles', 'Layout')), 'pintar (ms)': Math.round(suma('Paint', 'PrePaint', 'Layerize')), 'cambios por paso': Math.round(n / 25) }); await toca('sube')
  }
  await c.close()
}
await b.close(); if (medir) console.table(filas); else console.log(mal ? `${mal} mal` : 'todo bien'); process.exit(mal ? 1 : 0)
