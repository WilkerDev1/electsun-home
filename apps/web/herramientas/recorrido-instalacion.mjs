/**
 * El dibujo de la instalación con datos reales: los equipos, lo que nadie anotó, los cables y el plano; y que del corte no salga nada. Solo mira.
 *
 *   CLAVE=… node herramientas/recorrido-instalacion.mjs http://127.0.0.1:8150
 *
 * Va en teléfono y en escritorio con tres casas de la demostración: híbrida anotada, de inyección sin batería y trifásica con falla. `CAPTURAS` y `NAVEGADOR`, como en `recorrido.mjs`.
 */
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
const { chromium } = createRequire(path.resolve(import.meta.dirname, '../../app/package.json'))('playwright')
const [APP = 'http://127.0.0.1:8150'] = process.argv.slice(2), { CAPTURAS, NAVEGADOR, CLAVE = 'demo' } = process.env
if (CAPTURAS) fs.mkdirSync(CAPTURAS, { recursive: true })
const T0 = Date.now(), malos = [], cab = { 'content-type': 'application/json', origin: APP }, { token } = await (await fetch(`${APP}/api/sesion`, { method: 'POST', headers: cab, body: JSON.stringify({ correo: 'admin@demo.electsun.test', clave: CLAVE }) })).json()
const F = (await (await fetch(`${APP}/api/flota`, { headers: { authorization: `Bearer ${token}` } })).json()).sistemas, id = (n) => F.find((s) => s.nombre === n).id
const b = await chromium.launch(NAVEGADOR ? { executablePath: NAVEGADOR } : {})
for (const [donde, width, height] of [['escritorio', 1440, 900], ['teléfono', 390, 844]]) {
  const movil = width < 1000, c = await b.newContext({ viewport: { width, height }, hasTouch: movil, locale: 'es-DO', timezoneId: 'America/Santo_Domingo', reducedMotion: 'reduce' }), p = await c.newPage(), fallos = []; p.setDefaultTimeout(8000)
  p.on('pageerror', (e) => fallos.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') fallos.push(m.text()) })
  const paso = async (q, f) => { let ok = true, mas = ''; try { const r = await f(); ok = r !== false; mas = typeof r === 'string' ? r : '' } catch (e) { ok = false; mas = String(e.message ?? e).split('\n')[0].slice(0, 220) } console.log(`${ok ? 'bien' : 'MAL '}  ${((Date.now() - T0) / 1000).toFixed(1).padStart(5)} s  ${donde}: ${q}${mas ? `: ${mas}` : ''}`); if (!ok) malos.push(`${donde}: ${q}`); if (CAPTURAS) await p.screenshot({ path: `${CAPTURAS}/${donde}-${q.replace(/[^a-záéíóúñ]+/gi, '-').slice(0, 60)}.png` }) }
  const mesa = movil ? '.dj-todo' : '.esc-d', pieza = (q) => p.locator(`${mesa} [data-id="${q}"]`).first(), ids = () => p.locator(`${mesa} [data-id]`).evaluateAll((L) => L.map((z) => z.dataset.id)), ficha = p.locator('.insp').last(), igual = (a, z, q = '') => { if (a !== z) throw new Error(`${q} ${JSON.stringify(a)}, no ${JSON.stringify(z)}`) }
  const abre = async (n) => { await p.goto(`${APP}/sistemas/${id(n)}`); await p.locator(movil ? '.dj-mini' : '.esc-d .dm-e').first().waitFor({ timeout: 15_000 }); if (movil) await p.getByRole('button', { name: 'Abrir el diagrama a pantalla completa' }).first().click(); await pieza('inversor').waitFor(); await p.waitForTimeout(900) }
  const toca = async (q) => { await pieza(q).dispatchEvent('click'); await ficha.waitFor(); await p.waitForTimeout(500) }, cierra = async () => { await p.keyboard.press('Escape'); await p.waitForTimeout(400) }
  // El candado de «Qué llevar» sí puede salir: es una herramienta, no un paso.
  const sinCorte = async () => { igual(await p.locator('.marca, .dj-paso, .pasos-c li[class^="es-"]').count(), 0, 'pasos del corte'); const t = await p.evaluate(() => document.body.innerText.match(/[^\n]*(pon\S* (el )?candado|Qué revisar)[^\n]*/i)?.[0]); if (t) throw new Error(t) }
  await paso('entra el técnico', async () => { await p.goto(APP); await p.getByRole('button', { name: 'Técnico', exact: true }).first().click(); await p.locator('.esc, .t-lado, nav.flota').first().waitFor({ timeout: 15_000 }) })
  await paso('la híbrida enseña sus equipos, y el circuito suelto no es otra casa', async () => { await abre('Villa Naco'); const L = await ids(); for (const q of ['inversor', 'bateria', 'medidor', 'tablero-casa', 'calle', 'monitoreo', 'carga', 'aire']) if (!L.includes(q)) throw new Error(`falta ${q}`); if (!movil) igual(await p.locator(`${mesa} .dm-casa`).count(), 1, 'casas') })
  await paso('nada roto ni fuera de la pantalla', async () => { const t = await p.evaluate(() => [document.body.innerText.match(/[^\n]*(NaN|undefined|Infinity)[^\n]*/)?.[0], document.documentElement.scrollWidth - innerWidth]); if (t[0]) throw new Error(t[0]); return t[1] <= 0 })
  await paso('las fotos y los paneles se bajan', async () => { const t = await p.evaluate(async (m) => { const u = getComputedStyle(document.querySelector(`${m} [style*="--panel"]`) ?? document.body).getPropertyValue('--panel').match(/url\("?([^")]+)/)?.[1]; return [u ? (await fetch(u)).headers.get('content-type') : null, [...document.querySelectorAll(`${m} img`)].filter((i) => i.complete && !i.naturalWidth).length] }, mesa); if (!movil && !t[0]?.startsWith('image/')) throw new Error(`el panel da ${t[0]}`); igual(t[1], 0, 'fotos rotas') })
  await paso('lo que nadie anotó se ve a trazos', async () => { if (!(await p.locator(`${mesa} .falta`).count())) throw new Error('nada marcado'); await toca('tablero-casa'); const t = await ficha.innerText(); await cierra(); if (!/De cuánto es\s+—/.test(t)) throw new Error(t.slice(0, 160)) })
  await paso('el medidor dice lo que debe marcar, con «≈»', async () => { await toca('medidor'); const t = await ficha.innerText(); await cierra(); return /≈\s*[\d,]+\s*kWh/.test(t) })
  await paso('el cable de la calle enseña su breaker y quién lo anotó', async () => { const q = (await ids()).find((z) => z.startsWith('medidor>')); await toca(q); const t = await ficha.innerText(); await cierra(); if (!/Breaker principal/.test(t) || !/50 A/.test(t) || !/Rafael Demo/.test(t)) throw new Error(t.slice(0, 200)) })
  await paso('se lee en voltios y el plano sale', async () => { await p.locator(mesa).getByRole('button', { name: 'V', exact: true }).click(); await p.locator(mesa).getByRole('button', { name: movil ? 'Ver el plano' : 'Plano', exact: true }).click(); await p.waitForTimeout(700); return (await p.locator(`${mesa} .simb`).count()) > 5 })
  if (movil) await paso('Atrás cierra la hoja y luego el dibujo, sin salir del sistema', async () => { await toca('medidor'); await p.goBack(); await p.waitForTimeout(600); igual(await p.locator('.dj-todo').count(), 1, 'dibujo'); await p.goBack(); await p.waitForTimeout(600); igual(await p.locator('.dj-todo').count(), 0, 'dibujo'); return p.url().includes(id('Villa Naco')) })
  await paso('sin batería no hay batería', async () => { await abre('Casa Gazcue'); const L = await ids(); return !L.includes('bateria') && L.includes('medidor') && L.includes('inversor') })
  await paso('la trifásica con falla: seis strings y nada del corte', async () => { await abre('Nave Industrial Haina'); if (!movil) igual((await ids()).filter((q) => /^string:[^>]+$/.test(q)).length, 6, 'strings'); await sinCorte(); if (movil) { await p.keyboard.press('Escape'); await p.waitForTimeout(500) } await p.locator('.diag, #sec-diagnostico, .cab-l').first().waitFor(); await sinCorte() })
  await paso('sin señal se ve el dibujo que ya se había abierto', async () => { if (!(await p.evaluate(() => isSecureContext && !!navigator.serviceWorker?.controller))) return 'sin service worker, no se prueba'; await c.setOffline(true); try { await abre('Villa Naco'); const L = await ids(); if (!L.includes('aire') || !L.includes('tablero-casa')) throw new Error('salió el de partida, no el guardado') } finally { await c.setOffline(false) } })
  await paso('sin errores en la consola', async () => { const L = fallos.filter((q) => !/ERR_INTERNET_DISCONNECTED|Failed to fetch|net::/.test(q)); if (L.length) throw new Error([...new Set(L)].slice(0, 3).join(' · ')) })
  await c.close()
}
await b.close(); console.log(malos.length ? `\n${malos.length} mal: ${malos.join('; ')}` : '\nTodo bien'); process.exit(malos.length ? 1 : 0)
