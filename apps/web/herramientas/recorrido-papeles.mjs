/**
 * Ahorro y los papeles del cliente en un navegador contra una demostración de verdad. ESCRIBE en ella: anota y deshace el costo, acepta la
 * cotización que espera, le pone día desde la oficina y contesta la visita. Que sea la tuya, nunca la publicada.
 *
 *   CLAVE=… node herramientas/recorrido-papeles.mjs http://127.0.0.1:8150 [390|1440]
 *
 * `CORREO` y `OFICINA`: otras cuentas, con la misma clave. `CAPTURAS` y `NAVEGADOR`, como en `recorrido.mjs`.
 */
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
const { chromium } = createRequire(path.resolve(import.meta.dirname, '../../app/package.json'))('playwright')
const [APP = 'http://127.0.0.1:8150', ANCHO = '390'] = process.argv.slice(2), { CORREO = 'cliente@demo.electsun.test', OFICINA = 'admin@demo.electsun.test', CLAVE, CAPTURAS, NAVEGADOR } = process.env
if (!CLAVE) { console.error('Falta CLAVE'); process.exit(2) }
if (CAPTURAS) fs.mkdirSync(CAPTURAS, { recursive: true })
const w = +ANCHO, movil = w < 1120, malos = [], b = await chromium.launch(NAVEGADOR ? { executablePath: NAVEGADOR } : {}), c = await b.newContext({ viewport: { width: w, height: movil ? 844 : 900 }, hasTouch: movil, isMobile: movil, locale: 'es-DO', timezoneId: 'America/Santo_Domingo', serviceWorkers: 'block' }), p = await c.newPage(), fallos = [], P = []; p.setDefaultTimeout(8000)
p.on('pageerror', (e) => fallos.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') fallos.push(m.text()) })
p.on('response', (r) => { const q = r.request(); if (q.method() !== 'GET' && !/sesion|entrar/.test(r.url())) P.push(`${q.method()} ${new URL(r.url()).pathname.replace(/[0-9a-f-]{36}/g, ':id')} ${r.status()}`) })
const paso = async (q, f) => { let ok = false, mas = ''; try { const r = await f(); ok = r !== false; if (typeof r === 'string') mas = r } catch (e) { mas = String(e.message ?? e).split('\n')[0].slice(0, 220) } console.log(`${ok ? 'bien' : 'MAL '}  ${w}: ${q}${mas ? `: ${mas}` : ''}`); if (!ok) malos.push(q); if (CAPTURAS) await p.screenshot({ path: `${CAPTURAS}/${w}-${q.replace(/[^a-záéíóúñ]+/gi, '-')}.png` }) }
const boton = (n) => p.getByRole('button', { name: n }).filter({ visible: true }).first(), texto = (t) => p.getByText(t).filter({ visible: true }).first().waitFor(), ve = async (r) => { await p.goto(`${APP}/${r}`); await p.waitForTimeout(1500) }, pidio = (r) => P.some((q) => q.startsWith(r) && / 20\d$/.test(q))
await paso('entra', async () => { await p.goto(APP); await p.fill('input[name=correo]', CORREO); await p.fill('input[name=clave]', CLAVE); await p.keyboard.press('Enter'); await p.locator(movil ? '.m-heroe' : '.t-casa').waitFor({ timeout: 15_000 }) })
await paso('el costo se cambia y se deshace', async () => { await ve('dinero'); await texto('Mes a mes'); await boton('Cambiar lo que costó').click(); await p.getByLabel('Todo lo que pagaste por el sistema').fill('900,000'); await p.keyboard.press('Enter'); await texto('RD$ 900,000'); await boton('Deshacer').click(); await texto('RD$ 1,180,000'); return P.filter((q) => /dinero 200/.test(q)).length === 2 })
await paso('en la lista no cuenta como vista', async () => { P.length = 0; await ve('cotizaciones'); await p.locator('.pp-f.sol').waitFor(); return movil ? !pidio('POST /api/cotizaciones/:id/vista') : pidio('POST /api/cotizaciones/:id/vista') && 'en escritorio se abre al lado' })
await paso('al abrirla sí', async () => { if (movil) { await p.locator('.pp-f.sol').click(); await p.waitForTimeout(900) } return pidio('POST /api/cotizaciones/:id/vista') })
await paso('aceptar pide confirmar el total', async () => { await boton('Aceptar').click(); await texto(/¿Aceptas RD\$ 10,620\?/); return !pidio('POST /api/cotizaciones/:id/respuesta') })
await paso('y queda aceptada', async () => { await p.waitForTimeout(500); await boton('Sí, aceptar').click(); await texto('Aceptada'); await texto(/Falta poner el día|¿Te viene bien\?/); return pidio('POST /api/cotizaciones/:id/respuesta') })
await paso('la oficina le pone día', async () => {
  const o = await b.newContext({ extraHTTPHeaders: { origin: APP } }), va = async (m, r, data) => { const q = await o.request.fetch(`${APP}/api${r}`, { method: m, data }); if (!q.ok()) throw new Error(`${r} ${q.status()} ${(await q.text()).slice(0, 160)}`); return q.json() }
  await va('POST', '/sesion', { correo: OFICINA, clave: CLAVE }); const casa = (await (await c.request.get(`${APP}/api/flota`)).json()).sistemas[0].id, L = await va('POST', '/agenda/propuestas', { casa }); if (!L.length) throw new Error('no cabe en ningún sitio'); await va('POST', '/agenda/decisiones', L[0].decision); await o.close(); return L[0].razon
})
await paso('la visita espera su día o su respuesta', async () => { await p.waitForTimeout(1200); await ve('visitas'); const v = p.locator('.pp-prox').first(); await v.waitFor(); return (await v.innerText()).replace(/\s*\n\s*/g, ' · ') })
await paso('se confirma o se pasa a otro día', async () => {
  if (!(await boton(/^Otro día$/).count())) return 'sin día todavía: no hay nada que contestar'
  if (await boton('Me viene bien').count()) { await boton('Me viene bien').click(); await texto('Confirmada'); await p.waitForTimeout(700); if (await boton('Me viene bien').count()) return false }
  await boton(/^Otro día$/).click(); const D = p.locator('.pp-dias button:not(:disabled)'); await D.first().waitFor({ timeout: 15_000 }); const n = await D.count(); await D.first().click(); await p.waitForTimeout(300); if (CAPTURAS) await p.screenshot({ path: `${CAPTURAS}/${w}-otro-dia.png` }); await boton(/^Pasarla a/).click(); await texto(/Puesta para /); return `${n} ratos`
})
await paso('el informe se abre con su dirección', async () => { await p.locator('.pp-lista .pp-f').first().click(); await p.locator('.informe').waitFor(); await p.waitForTimeout(900); return /visitas\/|de=/.test(p.url()) })
await paso('una factura dice cuándo y cómo se pagó', async () => { await ve('facturas'); await p.locator('.pp-f.pagada').first().click(); await texto('Cómo') })
await paso('una foto se abre y Atrás la cierra; un PDF tiene su enlace', async () => { await ve('documentos'); const D = p.locator('button.pp-doc').first(); await D.click(); await p.getByRole('dialog').waitFor(); await p.waitForTimeout(500); if (CAPTURAS) await p.screenshot({ path: `${CAPTURAS}/${w}-documento.png` }); await p.goBack(); await p.getByRole('dialog').waitFor({ state: 'hidden' }); const h = await p.locator('a.pp-doc').first().getAttribute('href'), r = await c.request.get(APP + h); return r.status() === 200 && r.headers()['content-type'] })
await paso('sin conexión se mira, pero no se manda', async () => { await ve('dinero'); await c.setOffline(true); await p.waitForTimeout(500); await boton('Cambiar').click(); await texto('Sin conexión'); await c.setOffline(false); await p.keyboard.press('Escape') })
await paso('ninguna cifra rota', async () => { for (const r of ['dinero', 'visitas', 'cotizaciones', 'facturas', 'garantias', 'documentos']) { await ve(r); const t = await p.evaluate(() => [document.body.innerText.match(/[^\n]*(NaN|undefined|Infinity)[^\n]*/)?.[0], document.documentElement.scrollWidth - innerWidth]); if (t[0] || t[1] > 0) throw new Error(`${r}: ${t}`) } })
await paso('sin errores en la consola', async () => { const F = fallos.filter((f) => !/ERR_INTERNET_DISCONNECTED/.test(f)); if (F.length) throw new Error([...new Set(F)].slice(0, 3).join(' · ')) })
await b.close(); console.log(malos.length ? `\n${malos.length} mal: ${malos.join('; ')}` : '\nTodo bien'); process.exit(malos.length ? 1 : 0)
