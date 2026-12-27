/**
 * La reserva de la batería: sin anotar se dice que es supuesta, el técnico la anota, se deshace y se quita. Contra una demostración de verdad.
 *
 *   CLAVE=… node herramientas/recorrido-reserva.mjs http://127.0.0.1:8150
 *
 * Deja Finca Arroyo Hondo como estaba, sin reserva. `CAPTURAS`, `NAVEGADOR`, `ANCHO`, `ALTO` y `TEMA`, como en `recorrido-soltar.mjs`.
 */
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
const { chromium } = createRequire(path.resolve(import.meta.dirname, '../../app/package.json'))('playwright')
const [APP = 'http://127.0.0.1:8150'] = process.argv.slice(2), { CAPTURAS, NAVEGADOR, ANCHO = 390, ALTO = 844, CLAVE = 'demo', TEMA } = process.env
if (CAPTURAS) fs.mkdirSync(CAPTURAS, { recursive: true })
const T0 = Date.now(), malos = [], fallos = []; let n = 0
const cab = { 'content-type': 'application/json', origin: APP }, { token } = await (await fetch(`${APP}/api/sesion`, { method: 'POST', headers: cab, body: JSON.stringify({ correo: 'admin@demo.electsun.test', clave: CLAVE }) })).json(), pide = async (ruta, metodo = 'GET', body) => (await fetch(`${APP}/api${ruta}`, { method: metodo, headers: { ...cab, authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) })).json()
const F = (await pide('/flota')).sistemas, ID = F.find((s) => s.nombre === 'Finca Arroyo Hondo').id, NACO = F.find((s) => s.nombre === 'Villa Naco').id, suya = async () => (await pide(`/sistemas/${ID}/ficha`)).sistema.reservaPct
await pide(`/sistemas/${ID}`, 'PUT', { reservaPct: null })
const b = await chromium.launch(NAVEGADOR ? { executablePath: NAVEGADOR } : {}), c = await b.newContext({ viewport: { width: +ANCHO, height: +ALTO }, locale: 'es-DO', timezoneId: 'America/Santo_Domingo', hasTouch: +ANCHO < 1000, reducedMotion: 'reduce' }), p = await c.newPage(); p.setDefaultTimeout(8000)
p.on('pageerror', (e) => fallos.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') fallos.push(m.text()) })
const foto = async (q) => { if (!CAPTURAS) return; if (TEMA) await p.evaluate((t) => { document.documentElement.dataset.tema = t }, TEMA); await p.waitForTimeout(500); await p.screenshot({ path: `${CAPTURAS}/${String(++n).padStart(2, '0')}-${q}.png` }) }
const paso = async (que, f) => { let ok = true, mas = ''; try { const r = await f(); ok = r !== false; mas = typeof r === 'string' ? r : '' } catch (e) { ok = false; mas = String(e.message ?? e).split('\n')[0].slice(0, 240); await foto('error') } console.log(`${ok ? 'bien' : 'MAL '}  ${((Date.now() - T0) / 1000).toFixed(1).padStart(5)} s  ${que}${mas ? `: ${mas}` : ''}`); if (!ok) malos.push(que) }
const celda = p.locator('.bt-r', { hasText: 'Reserva' }), uso = p.locator('.bt-r', { hasText: 'Para qué se usa' }), llega = async (v) => { for (let i = 0; i < 20; i++) { if ((await suya()) === v) return true; await p.waitForTimeout(300) } throw new Error(`en el servidor hay ${await suya()}`) }
/** Toca un equipo del diagrama. */
const abre = async (id, equipo) => { await p.goto(`${APP}/sistemas/${id}`); await p.locator('.dj-mini, .esc-d .dm-e').first().waitFor({ timeout: 15_000 }); await p.waitForTimeout(1200); const todo = p.getByRole('button', { name: 'Abrir el diagrama a pantalla completa' }); if (await todo.count()) { await todo.first().click(); await p.waitForTimeout(700) } const q = p.locator(`.dj-todo [data-id="${equipo}"], .esc-d [data-id="${equipo}"]`).first(); await q.dispatchEvent('click'); await p.locator('.insp').first().waitFor(); await p.waitForTimeout(700) }
try {
  await paso('el técnico entra', async () => { await p.goto(APP); await p.getByRole('button', { name: 'Técnico', exact: true }).first().click(); await p.locator('.esc, .t-lado, nav.flota').first().waitFor({ timeout: 12_000 }); await p.waitForTimeout(1500) })
  await paso('sin anotar, se dice que es supuesta', async () => { await abre(ID, 'bateria'); await celda.waitFor(); await celda.scrollIntoViewIfNeeded(); await foto('supuesta'); const t = (await celda.innerText()).replace(/\s+/g, ' '); return /≈ 10 %/.test(t) && /Anotar/.test(t) ? t : false })
  await paso('se anota', async () => { await celda.getByRole('button', { name: 'Anotar' }).click(); await p.getByRole('button', { name: '20 %' }).click(); await foto('anotar'); await p.getByRole('button', { name: 'Guardar', exact: true }).click(); await celda.getByText('20 %', { exact: true }).waitFor(); await foto('anotada'); return llega(20) })
  await paso('se deshace', async () => { await p.getByRole('button', { name: 'Deshacer' }).click(); return llega(null) })
  await paso('una cifra que no vale no se guarda', async () => { await celda.getByRole('button').click(); await p.getByLabel('Porcentaje de reserva').fill('97'); await p.getByText('De 0 a 95').waitFor(); if (await p.getByRole('button', { name: 'Guardar', exact: true }).isEnabled()) throw new Error('deja guardarla'); await p.getByLabel('Porcentaje de reserva').fill('33'); await p.getByRole('button', { name: 'Guardar', exact: true }).click(); return llega(33) })
  await paso('se quita', async () => { await celda.getByRole('button', { name: 'Cambiar' }).click(); await p.getByRole('button', { name: 'Quitar', exact: true }).click(); return llega(null) })
  await paso('para qué se usa: se anota, y el inicio del cliente lo dice', async () => {
    const dice = async () => (await pide(`/sistemas/${NACO}/ficha`)).sistema.usoBateria ?? null; await pide(`/sistemas/${NACO}`, 'PUT', { usoBateria: null }); await abre(NACO, 'bateria'); await uso.waitFor(); await uso.scrollIntoViewIfNeeded(); if (!/—/.test(await uso.innerText())) throw new Error('sin anotar no dice «—»'); await foto('uso-sin'); await uso.getByRole('button').click(); await p.waitForTimeout(500); await foto('uso'); await p.getByRole('button', { name: /Para los apagones/ }).click(); await uso.getByText('Para los apagones').waitFor(); await foto('uso-ya'); await p.waitForTimeout(900); if ((await dice()) !== 'respaldo') throw new Error(`en el servidor hay ${await dice()}`)
    const k = await b.newContext({ viewport: { width: +ANCHO, height: +ALTO }, locale: 'es-DO', timezoneId: 'America/Santo_Domingo', reducedMotion: 'reduce' }), q = await k.newPage(); await q.goto(APP); await q.getByRole('button', { name: 'Cliente', exact: true }).first().click(); const t = q.locator('.bat').first(); await t.waitFor({ timeout: 15_000 }); await q.getByText('si se va la luz').first().waitFor(); await t.scrollIntoViewIfNeeded(); await q.waitForTimeout(1500); const r = (await t.innerText()).replace(/\s+/g, ' '); if (CAPTURAS) await q.screenshot({ path: `${CAPTURAS}/${String(++n).padStart(2, '0')}-cliente.png` }); await k.close(); return r
  })
  await paso('cada entrada del inversor, con lo suyo', async () => { await abre(NACO, 'inversor'); const t = p.locator('dl.datos div', { hasText: 'Corriente por entrada' }).locator('dd'); await t.scrollIntoViewIfNeeded(); await foto('entradas'); return (await t.innerText()) === '25, 15 y 15 A' })
  await paso('sin errores en la consola', async () => { if (fallos.length) throw new Error(fallos.slice(0, 3).join(' | ')) })
} finally { await b.close(); await pide(`/sistemas/${ID}`, 'PUT', { reservaPct: null }); await pide(`/sistemas/${NACO}`, 'PUT', { usoBateria: null }) }
console.log(malos.length ? `\n${malos.length} mal: ${malos.join(', ')}` : '\nTodo bien'); process.exit(malos.length ? 1 : 0)
