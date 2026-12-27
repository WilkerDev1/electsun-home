/**
 * Recorrido de la oficina en un navegador contra una demostración de verdad (`MODO_DEMO=1`): entra con los botones de la demo.
 *
 *   node herramientas/recorrido-oficina.mjs http://127.0.0.1:8150
 *
 * Mueve, agenda y renueva, y lo deshace todo: la demostración queda como estaba. `COBRA=1` además marca una factura como cobrada, y eso no
 * se deshace. `ANCHO`: 390, 820, 1440… `CAPTURAS` y `NAVEGADOR`, como en `recorrido.mjs`.
 */
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
const { chromium } = createRequire(path.resolve(import.meta.dirname, '../../app/package.json'))('playwright')
const [APP = 'http://127.0.0.1:8150'] = process.argv.slice(2), { CAPTURAS, NAVEGADOR, COBRA } = process.env, width = +(process.env.ANCHO ?? 1440), chico = width < 1120
if (CAPTURAS) fs.mkdirSync(CAPTURAS, { recursive: true })
const T0 = Date.now(), malos = [], fallos = []; let n = 0
const b = await chromium.launch(NAVEGADOR ? { executablePath: NAVEGADOR } : {}), c = await b.newContext({ viewport: { width, height: width < 700 ? 844 : 900 }, hasTouch: chico, locale: 'es-DO', timezoneId: 'America/Santo_Domingo' }), p = await c.newPage(); p.setDefaultTimeout(10_000)
p.on('pageerror', (e) => fallos.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') fallos.push(m.text()) })
const paso = async (que, f) => { let ok = true, mas = ''; try { const r = await f(); ok = r !== false; mas = typeof r === 'string' ? r : '' } catch (e) { ok = false; mas = String(e.message ?? e).split('\n')[0].slice(0, 200) } if (CAPTURAS) await p.screenshot({ path: `${CAPTURAS}/${String(++n).padStart(2, '0')}-${width}.png` }); console.log(`${ok ? 'bien' : 'MAL '}  ${((Date.now() - T0) / 1000).toFixed(1).padStart(5)} s  ${que}${mas ? `: ${mas}` : ''}`); if (!ok) malos.push(que) }
const boton = (t, en = p) => en.getByRole('button', { name: t, exact: true }), dentro = () => p.locator('.esc, .movil, .adm-m').first().waitFor(), va = async (r) => { await p.goto(`${APP}/${r}`); await dentro(); await p.waitForTimeout(1200) }
const entra = async (papel) => { await p.goto(APP); await boton(papel, p.locator('.pu-d')).click(); await dentro() }, api = (r) => p.evaluate(async (r) => { const x = await fetch('/api' + r); return x.ok ? x.json() : x.status }, r)
const aviso = p.locator('.aviso-f'), deshace = async () => { await boton('Deshacer', aviso).click(); await p.waitForTimeout(1300) }, primera = async () => { if (chico) await p.locator('.ad-filas button').first().click() }
try {
  await paso('entra como administración', async () => { await entra('Administración'); await p.waitForTimeout(1200) })
  const antes = await api('/flota')
  for (const r of ['', 'sistemas', 'clientes', 'agenda', 'tecnicos', 'rendimiento', 'solicitudes', 'cotizaciones', 'cobros', 'contratos']) await paso(`«${r || 'inicio'}» abre, sin huecos del programa`, async () => { await va(r); const t = await p.evaluate(() => document.body.innerText.match(/.*(undefined|NaN|Infinity|\[object).*/g)); if (new URL(p.url()).pathname !== `/${r}`) return false; if (t) throw new Error(t.join(' | ')) })
  await paso('la agenda del equipo abre con sus técnicos y lo que espera día', async () => { await va('agenda'); const S = await api('/agenda'); return (await p.locator(chico ? '.as-dias' : '.as-f').count()) === (chico ? 1 : S.tecnicos.length) })
  await paso('mueve una visita y la devuelve a su sitio', async () => { await va(''); await p.locator(chico ? '.ad-eq-m' : '.ad-vis').last().click(); const h = p.locator('.ad-hoja'); await h.waitFor(); await boton('Mover', h).click(); await boton('Elegir día y técnico', h).click(); await h.locator('.as-d14 button:not(.no)').nth(5).click(); await boton('Mover aquí', h).click(); await aviso.waitFor(); await p.waitForTimeout(900); const t = await aviso.innerText(); await deshace(); const d = await api('/flota'), f = (q) => JSON.stringify(q.agenda.map((v) => [v.id, /* la de hoy sin empezar se corre con el reloj */ Date.parse(v.programada) < Date.parse(d.ts) + 36e5 ? 'hoy' : v.programada, v.tecnicoId]).sort()); return f(d) === f(antes) ? t.split('\n')[0] : false })
  await paso('agenda una solicitud y la deja otra vez esperando', async () => { await va('solicitudes'); const q = await api('/flota'); if (!q.solicitudes.length) return 'no hay ninguna'; if (chico) await p.locator('.ad-sol button').first().click(); await boton('Otra fecha').dispatchEvent('click'); /* a media altura queda debajo de la pantalla */ const h = p.locator('.ad-hoja'); await h.waitFor(); if (!(await h.locator('.as-ops, .as-cli').first().waitFor().then(() => h.locator('.as-ops').count()))) { return 'esa casa ya tiene visita, y sale la suya' } await h.locator('.as-ops button').first().click(); if (await h.locator('.as-con').count()) await boton('Aceptar', h).click(); await aviso.waitFor(); await p.waitForTimeout(900); const m = (await api('/flota')).solicitudes.length; await deshace(); return m === q.solicitudes.length - 1 && (await api('/flota')).solicitudes.length === q.solicitudes.length })
  await paso('renueva un contrato y lo deja como estaba', async () => { await va('contratos'); await primera(); await boton('Renovar un año').click(); await aviso.waitFor(); const t = await aviso.innerText(); await deshace(); return t.split('\n')[0] })
  if (COBRA) await paso('marca una factura como cobrada', async () => { await va('cobros'); await primera(); await boton('Marcar cobrada').click(); await aviso.waitFor(); await p.waitForTimeout(900); return (await api('/flota')).facturas.length === antes.facturas.length - 1 })
  await paso('un técnico no llega a nada de la oficina, ni por su dirección ni por la API', async () => {
    await p.evaluate(() => dispatchEvent(new Event('cuenta'))); await boton('Salir').click(); await p.locator('.pu-d').waitFor(); await entra('Técnico')
    for (const r of ['cobros', 'contratos', 'cotizaciones', 'solicitudes', 'tecnicos', 'rendimiento']) { await p.goto(`${APP}/${r}`); await dentro(); await p.waitForTimeout(300); if ((await p.locator('.adm').count()) || /RD\$|US\$/.test(await p.evaluate(() => document.body.innerText))) throw new Error(r) }
    const R = await Promise.all(['/listas/facturas', '/listas/cotizaciones', '/tecnicos'].map(api)); return R.every((x) => x === 403)
  })
  await paso('sin errores en la consola', () => { const F = [...new Set(fallos.filter((t) => !/status of 403/.test(t)))]; if (F.length) throw new Error(F.join(' | ')) })
} finally { await b.close() }
console.log(malos.length ? `\n${malos.length} mal` : '\nTodo bien'); process.exit(malos.length ? 1 : 0)
