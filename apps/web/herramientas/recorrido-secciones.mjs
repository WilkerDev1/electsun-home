/**
 * Energía, La calle y Clima del cliente, usadas: tocar una barra, entrar al día, volver, flechas y pantalla completa. Solo mira.
 *
 *   node herramientas/recorrido-secciones.mjs http://127.0.0.1:8150
 *
 * Va en teléfono y en escritorio con la cuenta «Cliente» de la demostración. `CAPTURAS` y `NAVEGADOR`, como en `recorrido.mjs`.
 */
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
const { chromium } = createRequire(path.resolve(import.meta.dirname, '../../app/package.json'))('playwright')
const [APP = 'http://127.0.0.1:8150'] = process.argv.slice(2), { CAPTURAS, NAVEGADOR } = process.env, malos = []
if (CAPTURAS) fs.mkdirSync(CAPTURAS, { recursive: true })
const b = await chromium.launch(NAVEGADOR ? { executablePath: NAVEGADOR } : {})
for (const [donde, width, height] of [['escritorio', 1440, 900], ['teléfono', 390, 844]]) {
  const movil = width < 1000, c = await b.newContext({ viewport: { width, height }, hasTouch: movil, isMobile: movil, locale: 'es-DO', timezoneId: 'America/Santo_Domingo', reducedMotion: 'reduce', serviceWorkers: 'block' }), p = await c.newPage(), fallos = []; p.setDefaultTimeout(8000)
  p.on('pageerror', (e) => fallos.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') fallos.push(m.text()) })
  const paso = async (q, f) => { let ok = true, mas = ''; try { const r = await f(); ok = r !== false; mas = typeof r === 'string' ? r : '' } catch (e) { ok = false; mas = String(e.message ?? e).split('\n')[0].slice(0, 220) } console.log(`${ok ? 'bien' : 'MAL '}  ${donde}: ${q}${mas ? ` — ${mas}` : ''}`); if (!ok) malos.push(`${donde}: ${q}`); if (CAPTURAS && !ok) await p.screenshot({ path: `${CAPTURAS}/mal-${malos.length}.png` }) }
  const quieta = (ms = 700) => p.waitForTimeout(ms), dir = () => new URL(p.url()).pathname, texto = async (l) => (await l.first().innerText()).replace(/\s+/g, ' ').trim(), igual = (a, z) => { if (a !== z) throw new Error(`${JSON.stringify(a)}, y debía ser ${JSON.stringify(z)}`) }, que = (v, t) => { if (!v) throw new Error(t); return t }
  const ve = async (r, espera) => { await p.goto(`${APP}${r}`); await p.locator(espera).first().waitFor({ timeout: 15_000 }); await quieta(900) }
  const toca = async (l, x, y = 0.4) => { await l.scrollIntoViewIfNeeded(); if (movil) await p.evaluate(() => scrollBy(0, 120)); const q = await l.boundingBox(); await (movil ? p.touchscreen.tap(q.x + q.width * x, q.y + q.height * y) : p.mouse.click(q.x + q.width * x, q.y + q.height * y)); await quieta(400) }
  const titulo = p.locator('.sc-paso b'), graf = p.locator('.sc-pral .gs').first()
  await p.goto(APP); await p.getByRole('button', { name: 'Cliente', exact: true }).first().click(); await quieta(2500)

  if (movil) await paso('la barra de abajo lleva a Energía', async () => { await p.locator('.flota button').nth(1).click(); await quieta(); igual(dir(), '/energia') })
  await paso('el menú lleva a La calle', async () => { if (movil) { await p.getByRole('button', { name: 'Menú', exact: true }).first().click(); await quieta() } await p.getByRole('button', { name: 'La calle', exact: true }).last().click(); await quieta(); igual(dir(), '/calle') })
  let t1 = '', t2 = ''
  await paso('en el mes, tocar una barra la lee', async () => { await ve('/energia/mes', '.sc-pral .gs'); const antes = await texto(titulo); await toca(graf, 0.5); t1 = await texto(titulo); return que(t1 !== antes && /\d/.test(t1), t1) })
  await paso('las flechas pasan a la de al lado', async () => { await graf.focus(); await p.keyboard.press('ArrowLeft'); await quieta(300); t2 = await texto(titulo); return que(t2 !== t1 && /\d/.test(t2), t2) })
  await paso('«Ver el día» entra a ese mismo', async () => { await p.getByRole('button', { name: 'Ver el día' }).click(); await quieta(1500); igual((await texto(titulo)).slice(0, 8), t2.slice(0, 8)); return dir() })
  await paso('Atrás vuelve al mes', async () => { await p.goBack(); await quieta(900); igual(dir(), '/energia/mes') })
  await paso('el mes anterior, y recargar se queda en él', async () => { await p.getByRole('button', { name: 'Antes' }).click(); await quieta(1500); igual(dir(), '/energia/mes/1'); const t = await texto(titulo); await ve('/energia/mes/1', '.sc-pral .gs'); igual(await texto(titulo), t); return t })
  await paso('la gráfica a pantalla completa, y Atrás la cierra', async () => { await p.locator('.sc-pral [aria-label$="pantalla completa"]').first().click(); await p.locator('.gr-llena').waitFor(); /* La entrada del historial llega un instante después de abrirse. */ await p.waitForFunction(() => history.state?.encima); await p.goBack(); await quieta(); igual(await p.locator('.gr-llena').count(), 0); igual(dir(), '/energia/mes/1') })
  await paso('el reloj lee la hora que se toca', async () => { const m = p.locator('.reloj-m'), a = await texto(m); await toca(p.locator('.reloj-c .gs'), 0.86, 0.62); const z = await texto(m); return que(z !== a, z) })
  await paso('cada periodo, sin nada roto', async () => { for (const q of ['', '/semana', '/anio']) { await ve(`/energia${q}`, '.sc-paso b'); const t = await p.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.body.innerText.match(/NaN|undefined|Infinity/)?.[0]]); que(t[0] <= 0 && !t[1], `${q}: sobra ${t[0]}, ${t[1]}`) } })
  await paso('La calle dice cómo está ahora', async () => { await ve('/calle', '.sc-lista button'); return que(/Hay luz|Sin luz|Sin lectura|Suelto/i.test(await p.locator('main, body').first().innerText()), 'estado a la vista') })
  await paso('un corte de la lista se lee en la gráfica, con su hora y lo que duró', async () => { await p.locator('.sc-lista button').first().click(); await quieta(400); const t = await texto(p.locator('.sc-pral .sc-lees')); return que(/[ap]m/.test(t) && /\d (h|min)/.test(t), t) })
  await paso('de la tensión a la frecuencia', async () => { await p.locator('.sc-med').first().getByText('Frecuencia', { exact: true }).click(); await quieta(500); return que(/Hz/.test(await texto(p.locator('.sc-med .sc-lees'))), 'en Hz') })
  await paso('en Clima, tocar una hora la lee', async () => { await ve('/clima', '.sc-cl-b .gs'); const l = p.locator('.sc-cl-b .sc-lees'), a = await texto(l); await toca(p.locator('.sc-cl-b .gs'), 0.6); const z = await texto(l); return que(z !== a, z) })
  await paso('un día pasado dice lo que se dijo y lo que dio', async () => { await toca(p.locator('.sc-cl-c .gs'), 0.3); const t = await texto(p.locator('.sc-cl-c .sc-lees')); return que(/Dio/.test(t) && /Se dijo/.test(t), t) })
  await paso('sin conexión sigue lo que ya se vio, y lo que no, lo dice', async () => { await ve('/energia/mes', '.sc-pral .gs'); await c.setOffline(true); await quieta(800); await p.getByText('Semana', { exact: true }).first().click(); await quieta(1200); const t = await p.evaluate(() => document.body.innerText); await c.setOffline(false); return que(/Producido|conexión/i.test(t), /Producido/.test(t) ? 'guardado' : 'lo dice') })
  await paso('la consola, limpia', () => { const F = [...new Set(fallos)].filter((q) => !/ERR_INTERNET_DISCONNECTED/.test(q)); if (F.length) throw new Error(F.join(' | ')) })
  await c.close()
}
await b.close(); console.log(malos.length ? `${malos.length} mal: ${malos.join(' · ')}` : 'todo bien'); process.exitCode = malos.length ? 1 : 0
