/**
 * Recorrido de punta a punta en un navegador contra una demostración de verdad: API, Links y emulador en marcha.
 *
 *   node herramientas/recorrido.mjs http://127.0.0.1:8150 http://127.0.0.1:8151
 *
 * El primero sirve la app construida (`WEB_DIR`) y la API; el segundo es el emulador, donde se provoca la falla. La cuenta sale
 * de `CORREO` y `CLAVE`; el sistema que se prueba y su emulador, de `SISTEMA` y `PLANTA`. `CAPTURAS`: carpeta donde guardar lo que se ve en cada paso. `NAVEGADOR`: ejecutable de Chromium.
 * Playwright es el de `apps/app`: aquí no se instala otro.
 */
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
const { chromium } = createRequire(path.resolve(import.meta.dirname, '../../app/package.json'))('playwright')
const [APP = 'http://127.0.0.1:8150', EMULADOR = 'http://127.0.0.1:8151'] = process.argv.slice(2), { CORREO = 'tecnico@demo.electsun.test', CLAVE, CAPTURAS, NAVEGADOR, PLANTA = 'casa-deye', SISTEMA = 'Finca Arroyo Hondo' } = process.env
if (!CLAVE) { console.error('Falta CLAVE'); process.exit(2) }
if (CAPTURAS) fs.mkdirSync(CAPTURAS, { recursive: true })

const T0 = Date.now(), malos = []; let n = 0
const anota = (que, ok, mas = '') => { console.log(`${ok ? 'bien' : 'MAL '}  ${((Date.now() - T0) / 1000).toFixed(1).padStart(5)} s  ${que}${mas ? `: ${mas}` : ''}`); if (!ok) malos.push(que) }
const paso = async (que, f) => { try { const r = await f(); anota(que, r !== false, typeof r === 'string' ? r : '') } catch (e) { anota(que, false, String(e.message ?? e).split('\n')[0].slice(0, 200)) } }
const planta = (x) => fetch(`${EMULADOR}/plantas/${PLANTA}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(x) }).then((r) => { if (!r.ok) throw new Error(`emulador ${r.status}`) })

const b = await chromium.launch(NAVEGADOR ? { executablePath: NAVEGADOR } : {}), c = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'es-DO', timezoneId: 'America/Santo_Domingo' }), p = await c.newPage(), fallos = []
p.on('pageerror', (e) => fallos.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET/.test(m.text())) fallos.push(m.text()) })
const foto = (q) => (CAPTURAS ? p.screenshot({ path: `${CAPTURAS}/${String(++n).padStart(2, '0')}-${q}.png` }) : null), hay = (t, ms = 8000) => p.getByText(t).first().waitFor({ timeout: ms }), boton = (t) => p.getByRole('button', { name: t, exact: true }).first()
const entra = async (clave) => { await p.fill('input[name=clave]', clave); await p.keyboard.press('Enter') }

try {
  await paso('una clave mala se dice y no entra', async () => { await p.goto(APP); await p.fill('input[name=correo]', CORREO); await entra('no-es-esta'); await p.locator('.pu-m svg').waitFor({ timeout: 8000 }); await foto('clave-mala'); return (await p.locator('.pu-m').innerText()).trim() })
  await paso('entra con su cuenta y ve su inicio', async () => { await entra(CLAVE); await p.locator('.esc').waitFor({ timeout: 10_000 }); await hay('Te necesitan', 1).catch(() => {}); await p.waitForTimeout(1500); await foto('inicio'); return `${await p.locator('.t-lado h2, .fsis h2').first().innerText().catch(() => '')}`.trim() })
  const flota = await p.evaluate(() => fetch('/api/flota').then((r) => r.json())), sistema = flota.sistemas.find((s) => s.nombre === SISTEMA)
  await paso('abre un sistema desde la lista y la dirección es la suya', async () => { const f = p.getByText(sistema.nombre).first(); await f.click(); await boton('Abrir la ficha').click(); await p.locator('.cabina').waitFor({ timeout: 10_000 }); if (new URL(p.url()).pathname !== `/sistemas/${sistema.id}`) return false; await foto('ficha'); return new URL(p.url()).pathname })
  await paso('«atrás» vuelve a la lista y «adelante» a la ficha', async () => { await p.goBack(); await p.locator('.t-lado').waitFor(); await p.goForward(); await p.locator('.cabina').waitFor() })
  // Se mira todo lo que cambia, no una cifra: con un decimal, dos lecturas seguidas pueden escribirse igual. «hace 2 s» y la hora no cuentan.
  const cifras = async () => (await p.locator('body').innerText()).replace(/hace [^\n]*|\d+:\d\d\s[ap]m/g, ''), cambia = async (veces, ms) => { const t0 = Date.now(); let n = 0, antes = await cifras(); while (n < veces && Date.now() - t0 < ms) { await p.waitForTimeout(300); const q = await cifras(); if (q !== antes) { n++; antes = q } } return n >= veces && `${veces} cambios en ${((Date.now() - t0) / 1000).toFixed(0)} s` }
  await paso('la lectura llega en vivo', () => cambia(2, 40_000))
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await paso('sin red: lo dice y lo que había sigue', async () => { await c.setOffline(true); await p.locator('.pu-red').waitFor({ timeout: 40_000 }); const t = (await p.locator('.pu-red').innerText()).trim(); await foto('sin-red'); return !(await p.locator('.cabina').count()) ? false : t })
  await paso('sin red, al recargar se abre igual, con la última copia', async () => { await p.reload(); await p.locator('.cabina').waitFor({ timeout: 15_000 }); await p.locator('.pu-red').waitFor({ timeout: 5000 }); await p.waitForTimeout(800); await foto('recargada-sin-red'); return (await p.locator('.s-n').innerText()) === sistema.nombre && (await p.locator('.pu-red').innerText()).trim() })
  await paso('vuelve la red y vuelve el vivo', async () => { await c.setOffline(false); await p.locator('.pu-red').waitFor({ state: 'detached', timeout: 40_000 }); await p.waitForTimeout(1500); return cambia(2, 40_000) })
  await paso('marca y quita «averiado»', async () => { await boton('Marcar averiado').click(); await p.locator('.burbuja-c').getByRole('button', { name: 'Marcar', exact: true }).click(); await p.locator('.s-t .pildora.mal').waitFor({ timeout: 6000 }); await p.waitForTimeout(2500); const queda = await p.locator('.s-t .pildora.mal').count(); await boton('Quitar la marca de averiado').click(); await p.locator('.burbuja-c').getByRole('button', { name: 'Quitar', exact: true }).click(); await p.locator('.s-t .pildora.mal').filter({ hasText: 'Averiado' }).waitFor({ state: 'detached', timeout: 8000 }); return queda === 1 })
  await paso('escanea y los valores salen', async () => { await boton('Escanear').click(); await p.getByText(/^Leyendo$/).first().waitFor({ timeout: 6000 }); await p.waitForFunction(() => !/Leyendo|Sin leer/.test(document.querySelector('.escan .etiqueta')?.textContent ?? 'Leyendo'), null, { timeout: 60_000 }); await p.waitForTimeout(2500); await foto('escaneo'); return (await p.locator('.escan').innerText()).replace(/\s+/g, ' ').slice(0, 90) })
  const titulo = () => p.locator('.cab-l h2').first(), sale = async (t, ms) => { const t0 = Date.now(); await titulo().getByText(t).waitFor({ timeout: ms }); return `${Math.round((Date.now() - t0) / 1000)} s después` }
  await p.evaluate(() => scrollTo(0, 0))
  await paso('se va la luz y la ficha lo dice sola', async () => { await planta({ redPresente: false }); const r = await sale(/Se fue la luz/, 60_000); await p.waitForTimeout(900); await foto('sin-luz'); return r })
  await paso('vuelve la luz y el aviso se va', async () => { await planta({ redPresente: true }); const t0 = Date.now(); await titulo().getByText(/Se fue la luz/).waitFor({ state: 'detached', timeout: 60_000 }); return `${Math.round((Date.now() - t0) / 1000)} s después` })
  await paso('una falla del inversor aparece sola, con lo que dice el equipo', async () => { await planta({ fallas: ['aislamiento'] }); const r = await sale(/islamiento/, 60_000); await p.waitForTimeout(900); await foto('falla'); return `${r}: ${await titulo().innerText()}` })
  await planta({ fallas: [] })
  await paso('al vencer la sesión se pide la clave encima, sin perder el sitio', async () => { await p.evaluate(() => fetch('/api/sesion', { method: 'DELETE' })); await p.evaluate(() => dispatchEvent(new Event('online'))); await p.locator('.pu-v').waitFor({ timeout: 40_000 }); await foto('sesion-vencida'); await entra(CLAVE); await p.locator('.pu-v').waitFor({ state: 'detached', timeout: 10_000 }); return new URL(p.url()).pathname === `/sistemas/${sistema.id}` })
  await paso('la falla se va sola cuando se arregla', async () => { const t0 = Date.now(); await titulo().getByText(/islamiento/).waitFor({ state: 'detached', timeout: 90_000 }); await foto('arreglada'); return `${Math.round((Date.now() - t0) / 1000)} s después` })
  await paso('un enlace a un sistema abre ese sistema al entrar', async () => { await p.evaluate(() => dispatchEvent(new Event('cuenta'))); await p.getByRole('button', { name: 'Salir', exact: true }).click(); await p.locator('input[name=correo]').waitFor({ timeout: 8000 }); const otro = flota.sistemas.find((s) => s.nombre === 'Casa Gazcue'); await p.goto(`${APP}/sistemas/${otro.id}`); await p.fill('input[name=correo]', CORREO); await entra(CLAVE); await p.locator('.s-n').waitFor({ timeout: 10_000 }); return (await p.locator('.s-n').innerText()) === otro.nombre })
  await paso('la pestaña sigue a la sección que se ve', async () => { await p.locator('#sec-historial').waitFor({ timeout: 8000 }); await boton('Historial').click(); await p.locator('.secs [aria-current]').getByText('Historial').waitFor({ timeout: 6000 }) })
  await paso('en el teléfono: inicio, sistemas, ficha y vuelta, sin nada del administrador', async () => {
    await p.setViewportSize({ width: 390, height: 844 }); await p.goto(APP); const barra = p.locator('nav.flota'); await barra.waitFor({ timeout: 10_000 })
    await barra.getByRole('button', { name: 'Sistemas', exact: true }).click(); await p.locator('.adm-m').waitFor(); await foto('movil-sistemas')
    if (new URL(p.url()).pathname !== '/sistemas' || (await barra.getByRole('button', { name: 'Cobros' }).count())) return false
    const primero = flota.sistemas.find((s) => s.estado === 'falla') ?? flota.sistemas[0]; await p.locator('.adm-mc').getByText(primero.nombre).first().click({ timeout: 6000 }); await p.locator('#sec-diagnostico').waitFor({ timeout: 10_000 }); await foto('movil-ficha'); const en = new URL(p.url()).pathname
    await p.goBack(); await p.locator('.adm-m').waitFor(); await p.setViewportSize({ width: 1440, height: 900 }); return en === `/sistemas/${primero.id}` })
  await paso('un enlace a un sistema que no es suyo no enseña otro', async () => { await p.goto(`${APP}/sistemas/00000000-0000-4000-8000-000000000000`); await hay('Ese sistema no está en tu lista'); return new URL(p.url()).pathname === '/' })
  await paso('al salir no queda nada de los clientes en el navegador', async () => { await p.evaluate(() => dispatchEvent(new Event('cuenta'))); await p.getByRole('button', { name: 'Salir', exact: true }).click(); await p.locator('input[name=correo]').waitFor({ timeout: 8000 }); await p.waitForTimeout(800); const q = await p.evaluate(async () => { const r = [JSON.stringify(localStorage), JSON.stringify(sessionStorage)]; for (const d of await indexedDB.databases()) { const bd = await new Promise((ok) => { const o = indexedDB.open(d.name); o.onsuccess = () => ok(o.result) }); for (const s of bd.objectStoreNames) r.push(JSON.stringify(await new Promise((ok) => { const g = bd.transaction(s).objectStore(s).getAll(); g.onsuccess = () => ok(g.result) }))); bd.close() } return r.join('\n') }); return !flota.sistemas.some((s) => q.includes(s.nombre) || (s.sector && q.includes(s.sector))) && `quedan ${q.length} letras, ninguna de un cliente` })
  anota('sin errores en la consola', !fallos.length, [...new Set(fallos)].slice(0, 4).join(' | ').slice(0, 500))
} finally { await planta({ redPresente: true, fallas: [] }).catch(() => {}); await b.close() }
console.log(malos.length ? `\n${malos.length} mal` : '\nTodo bien'); process.exit(malos.length ? 1 : 0)
