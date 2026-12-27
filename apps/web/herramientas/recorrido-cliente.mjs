/**
 * El inicio del cliente en un navegador contra una demostración de verdad, en teléfono y en escritorio. Solo mira: no pide revisiones ni anota dinero.
 *
 *   CLAVE=… node herramientas/recorrido-cliente.mjs http://127.0.0.1:8150
 *
 * `CORREO`: otra cuenta de cliente. `CAPTURAS` y `NAVEGADOR`, como en `recorrido.mjs`.
 */
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
const { chromium } = createRequire(path.resolve(import.meta.dirname, '../../app/package.json'))('playwright')
const [APP = 'http://127.0.0.1:8150'] = process.argv.slice(2), { CORREO = 'cliente@demo.electsun.test', CLAVE, CAPTURAS, NAVEGADOR } = process.env
if (!CLAVE) { console.error('Falta CLAVE'); process.exit(2) }
if (CAPTURAS) fs.mkdirSync(CAPTURAS, { recursive: true })
const T0 = Date.now(), malos = [], anota = (q, ok, mas = '') => { console.log(`${ok ? 'bien' : 'MAL '}  ${((Date.now() - T0) / 1000).toFixed(1).padStart(5)} s  ${q}${mas ? `: ${mas}` : ''}`); if (!ok) malos.push(q) }
const b = await chromium.launch(NAVEGADOR ? { executablePath: NAVEGADOR } : {})
for (const [donde, width, height] of [['teléfono', 390, 844], ['escritorio', 1440, 900]]) {
  const movil = width < 1120, c = await b.newContext({ viewport: { width, height }, hasTouch: movil, locale: 'es-DO', timezoneId: 'America/Santo_Domingo' }), p = await c.newPage(), fallos = []; p.setDefaultTimeout(8000)
  p.on('pageerror', (e) => fallos.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') fallos.push(m.text()) })
  const paso = async (q, f) => { try { const r = await f(); anota(`${donde}: ${q}`, r !== false, typeof r === 'string' ? r : '') } catch (e) { anota(`${donde}: ${q}`, false, String(e.message ?? e).split('\n')[0].slice(0, 200)) } if (CAPTURAS) await p.screenshot({ path: `${CAPTURAS}/${donde}-${q.replace(/[^a-záéíóúñ]+/gi, '-')}.png` }) }, cierra = async () => { await p.keyboard.press('Escape'); await p.locator('[role=dialog]').waitFor({ state: 'hidden' }); await p.waitForTimeout(400) }
  await paso('entra y ve su casa', async () => { await p.goto(APP); await p.fill('input[name=correo]', CORREO); await p.fill('input[name=clave]', CLAVE); await p.keyboard.press('Enter'); await p.locator(movil ? '.m-heroe' : '.t-casa').waitFor({ timeout: 15_000 }); await p.waitForTimeout(3500) })
  await paso('ninguna cifra rota ni nada fuera de la pantalla', async () => { const t = await p.evaluate(() => [document.body.innerText.match(/[^\n]*(NaN|undefined|Infinity)[^\n]*/)?.[0], document.documentElement.scrollWidth - innerWidth]); if (t[0]) throw new Error(t[0]); return t[1] <= 0 })
  await paso('los avisos se abren y dejan de contar', async () => { await p.getByRole('button', { name: /^Avisos/ }).click(); await p.getByRole('dialog', { name: 'Avisos' }).waitFor(); await cierra(); return (await p.getByRole('button', { name: /^Avisos: 0/ }).count()) === 1 })
  await paso('cada equipo abre su ficha', async () => { const L = movil ? p.locator('.carrusel button') : p.locator('[data-tj=equipos] tbody tr'), n = await L.count(); for (let i = 0; i < n; i++) { await L.nth(i).scrollIntoViewIfNeeded(); await L.nth(i).click(); await p.locator('.ficha-eq').waitFor(); await p.waitForTimeout(500); await p.keyboard.press('Escape'); await p.locator('.ficha-eq').waitFor({ state: 'hidden' }); await p.waitForTimeout(300) } return n > 1 && `${n} equipos` })
  await paso('el menú lleva a cada pantalla, y a la tarjeta de lo que vive en el inicio', async () => { for (const [d, va] of [['Energía', '/energia'], ['Equipos', '/'], ['Clima', '/clima'], ['Ahorro', '/']]) { await p.evaluate(() => scrollTo(0, 0)); if (movil) await p.getByRole('button', { name: /^(Abrir el menú|Menú)$/ }).first().click(); await p.locator(movil ? '.menu .menu-i' : '.lateral .menu-i', { hasText: d }).first().click(); await p.waitForFunction((r) => location.pathname === r && (r !== '/' || scrollY > 200), va); await p.waitForTimeout(700) } })
  await paso('sin errores en la consola', async () => { if (fallos.length) throw new Error([...new Set(fallos)].slice(0, 3).join(' · ')) })
  await c.close()
}
await b.close(); console.log(malos.length ? `\n${malos.length} mal: ${malos.join('; ')}` : '\nTodo bien'); process.exit(malos.length ? 1 : 0)
