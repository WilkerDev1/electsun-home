/**
 * Lo que ve quien no puede entrar o se queda sin servidor: clave mala, demasiados intentos, el teléfono sin internet, Electsun caído, un enlace
 * gastado, una dirección que no existe, el servidor de respaldo y la página de fuera de servicio. Contra una demostración de verdad: los fallos
 * se ponen en el camino, no en el servidor.
 *
 *   CLAVE=… node herramientas/recorrido-caidas.mjs http://127.0.0.1:8150 [casos]
 *
 * `casos`: parte de su nombre, separados por comas. `CAPTURAS`, `NAVEGADOR`, `ANCHO`, `ALTO` y `TEMA`, como en `recorrido-validar.mjs`.
 * Hace un enlace de clave para un técnico de la demostración y no lo gasta. Tarda menos de un minuto.
 */
import { chromium } from 'playwright'
import fs from 'node:fs'
const [APP = 'http://127.0.0.1:8150', SOLO] = process.argv.slice(2), { CAPTURAS, NAVEGADOR, ANCHO = 390, ALTO = 844, CLAVE = 'demo', TEMA } = process.env
if (CAPTURAS) fs.mkdirSync(CAPTURAS, { recursive: true })
const CORREO = 'admin@demo.electsun.test', PAGINA = { status: 502, contentType: 'text/html', body: '<html><body>502 Bad Gateway</body></html>' }
const b = await chromium.launch(NAVEGADOR ? { executablePath: NAVEGADOR } : {}), malos = []
const cab = { 'content-type': 'application/json', origin: APP }, sesion = async (quien) => (await fetch(`${APP}/api/sesion`, { method: 'POST', headers: cab, body: JSON.stringify({ correo: `${quien}@demo.electsun.test`, clave: CLAVE }) })).json()
const admin = await sesion('admin'), cliente = await sesion('cliente'); if (!admin.token || !cliente.token) throw new Error('No se pudo entrar: ¿es esta la CLAVE?')
const equipo = await (await fetch(`${APP}/api/cuentas`, { headers: { authorization: `Bearer ${admin.token}` } })).json(), OTRO = (equipo.cuentas ?? equipo).find((u) => u.rol === 'tecnico')
const exige = (ok, que) => { if (!ok) throw new Error(que) }

/** Un aparato: su página, cómo se corta y vuelve el servidor, y su captura. */
async function aparato(caso, de) {
  const c = await b.newContext({ viewport: { width: +ANCHO, height: +ALTO }, locale: 'es-DO', timezoneId: 'America/Santo_Domingo', reducedMotion: 'reduce', serviceWorkers: 'block', colorScheme: TEMA === 'noche' ? 'dark' : 'light' }), p = await c.newPage(), errores = []; let n = 0, falla = null, pedidas = 0
  p.setDefaultTimeout(9000); p.on('pageerror', (e) => errores.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errores.push(m.text()) })
  if (TEMA) await p.addInitScript((t) => { try { localStorage.setItem('electsun-tema', t) } catch { /* sin almacén */ } }, TEMA)
  if (de) await p.addInitScript((s) => { localStorage.setItem('electsun.sesion', s.token); localStorage.setItem('electsun.usuario', JSON.stringify(s.usuario)) }, de)
  await p.route('**/api/**', (r) => { if (!falla) return r.continue(); pedidas++; return falla(r) })
  const texto = (t) => p.getByText(t).filter({ visible: true }).first().waitFor()
  return {
    p, c, errores, texto, cae: (f = (r) => r.fulfill(PAGINA)) => { falla = f }, vuelve: () => { falla = null }, pedidas: () => pedidas,
    foto: async (q) => { if (!CAPTURAS) return; if (TEMA) await p.evaluate((t) => { document.documentElement.dataset.tema = t }, TEMA); await p.waitForTimeout(450); await p.screenshot({ path: `${CAPTURAS}/${caso}-${++n}-${q}.png` }) },
    escribe: async (clave = CLAVE) => { await p.locator('input[name=correo]').fill(CORREO); await p.locator('input[name=clave]').fill(clave) },
    /** Ningún campo en rojo, y lo escrito en su sitio. */
    intacto: async (clave = CLAVE) => { exige(!(await p.locator('[aria-invalid=true]').count()), 'marca los campos'); exige((await p.locator('input[name=correo]').inputValue()) === CORREO && (await p.locator('input[name=clave]').inputValue()) === clave, 'se perdió lo escrito') },
    dentro: () => p.locator('.flota, .esc').first().waitFor(),
  }
}
const manda = (p) => p.keyboard.press('Enter')
const CASOS = {
  'entrar-clave-mala': async ({ p, escribe, texto, foto }) => { await p.goto(APP); await escribe('otra-clave'); await manda(p); await texto('Correo o clave incorrectos.'); await foto('mala'); exige((await p.locator('[aria-invalid=true]').count()) === 2, 'no marca los campos'); await p.locator('input[name=clave]').pressSequentially('x'); exige(!(await p.locator('[aria-invalid=true]').count()), 'sigue en rojo al corregir') },
  'entrar-demasiados': async ({ p, escribe, texto, foto, cae, intacto }) => { await p.goto(APP); await escribe(); cae((r) => (/sesion$/.test(r.request().url()) ? r.fulfill({ status: 429, json: { codigo: 'demasiados_intentos', mensaje: 'x', espera: 700 } }) : r.continue())); await manda(p); await texto('Prueba en 12 min.'); await intacto(); await foto('espera') },
  'entrar-caido': async ({ p, escribe, texto, foto, cae, vuelve, intacto, dentro }) => { await p.goto(APP); await escribe(); cae(); await manda(p); await texto('Electsun no responde'); await texto('Entras en cuanto vuelva.'); await intacto(); await foto('caido'); vuelve(); await dentro() },
  'entrar-caido-corrige': async ({ p, escribe, cae, vuelve, texto }) => { await p.goto(APP); await escribe('a-medias'); cae(); await manda(p); await texto('Entras en cuanto vuelva.'); const k = p.locator('input[name=clave]'); await k.focus(); await k.pressSequentially('-sigo'); vuelve(); await p.getByText('Electsun no responde').waitFor({ state: 'detached' }); exige((await k.inputValue()) === 'a-medias-sigo' && (await k.evaluate((x) => x === document.activeElement)), 'saltó el foco o se perdió lo escrito'); exige(await p.getByRole('button', { name: 'Entrar', exact: true }).isEnabled(), 'no deja entrar') },
  'abrir-caido': async ({ p, texto, foto, cae, vuelve, pedidas }) => { cae(); await p.goto(APP); await texto('Electsun no responde'); await foto('abrir'); const antes = pedidas(); await p.getByRole('button', { name: 'Probar ahora' }).click(); await p.waitForTimeout(300); exige(pedidas() === antes + 1, `el botón pidió ${pedidas() - antes} veces`); vuelve(); await p.getByRole('button', { name: 'Probar ahora' }).click(); await p.getByText('Electsun no responde').waitFor({ state: 'detached' }) },
  'sin-internet': async ({ p, c, escribe, texto, foto, intacto, dentro }) => { await p.goto(APP); await escribe(); await c.setOffline(true); await texto('Sin internet'); await manda(p); await texto('Entras en cuanto vuelva.'); await intacto(); await foto('sin-internet'); await c.setOffline(false); await dentro() },
  'enlace-gastado': async ({ p, texto, foto }) => { await p.goto(`${APP}/acceso?c=un-codigo-que-no-existe`); await texto('Ese enlace ya no sirve'); exige(!(await p.locator('input').count()), 'deja escribir una clave'); exige(!p.url().includes('c='), 'el código sigue en la dirección'); await foto('gastado') },
  'enlace-bueno': async ({ p, texto, foto, cae, vuelve }) => {
    const { enlace } = await (await fetch(`${APP}/api/cuentas/${OTRO.id}/acceso`, { method: 'POST', headers: { origin: APP, authorization: `Bearer ${admin.token}` } })).json(), codigo = new URL(enlace).searchParams.get('c'), pedido = []; p.on('request', (r) => { if (r.url().includes('/api/')) pedido.push(r.url()) })
    cae(); await p.goto(`${APP}/acceso?c=${codigo}`); await texto('No cierres esta página'); await foto('caido'); vuelve(); await texto(`Para la cuenta de ${OTRO.nombre}.`); await foto('de-quien'); exige(!(await p.locator('body').innerText()).includes('@'), 'enseña el correo'); exige(!pedido.some((u) => u.includes(codigo)), 'el código va en la dirección')
    // Al guardar, caído: la clave se queda. El enlace no se gasta: se corrige antes de que vuelva.
    cae(); const k = p.locator('input[name=clave-nueva]'); await k.fill('una-clave-de-prueba'); await manda(p); await texto('Se guarda en cuanto vuelva.'); await foto('guardar-caido'); await k.press('Backspace'); await p.getByText('Se guarda en cuanto vuelva.').waitFor({ state: 'detached' }); exige((await k.inputValue()) === 'una-clave-de-prueb', 'se perdió la clave')
  },
  'dentro-caido': [admin, async ({ p, texto, foto, cae, vuelve, dentro }) => {
    await p.goto(APP); await dentro(); cae(); await p.goto(`${APP}/solicitudes`); await texto('Electsun no responde'); await foto('lista'); exige(!(await p.getByText(/Hace falta señal|Sin conexión/).filter({ visible: true }).count()), 'culpa a la señal')
    vuelve(); await p.getByText('Electsun no responde').filter({ visible: true }).first().waitFor({ state: 'detached', timeout: 14_000 }); await foto('volvio')
  }],
  'dentro-escribiendo': [admin, async ({ p, texto, foto, cae, vuelve }) => {
    await p.goto(`${APP}/alta`); const k = p.locator('input:visible').first(); await k.waitFor(); await p.waitForTimeout(800); cae(); await k.fill('Persona'); await p.evaluate(() => dispatchEvent(new Event('online'))); await texto('Electsun no responde'); await k.pressSequentially(' Demo'); await foto('escribiendo')
    vuelve(); await p.getByText('Electsun no responde').filter({ visible: true }).first().waitFor({ state: 'detached', timeout: 14_000 }); exige((await k.inputValue()) === 'Persona Demo' && (await k.evaluate((x) => x === document.activeElement)), 'saltó el foco o se perdió lo escrito')
  }],
  'dentro-sin-internet': [admin, async ({ p, c, texto, foto, dentro }) => { await p.goto(APP); await dentro(); await p.waitForTimeout(800); await c.setOffline(true); await texto(/Sin conexión/); await foto('sin-internet'); exige(!(await p.getByText('Electsun no responde').count()), 'culpa a Electsun') }],
  'pagina-que-no-existe': [admin, async ({ p, texto, foto }) => { await p.goto(`${APP}/no/existe`); await texto('Esa página no existe'); await foto('no-existe'); exige(new URL(p.url()).pathname === '/', p.url()) }],
  respaldo: [admin, async ({ p, texto, foto, cae, dentro }) => { cae((r) => (/soporte$/.test(r.request().url()) ? r.fulfill({ json: { whatsapp: null, telefono: null, demo: true, respaldo: { desde: new Date().toISOString(), copia: '2026-12-26T07:30:00Z' } } }) : r.continue())); await p.goto(APP); await dentro(); await texto('Servidor de respaldo'); await texto('Puede faltar lo de después de las 3:30 am del 26 dic'); await foto('oficina') }],
  'respaldo-cliente': [cliente, async ({ p, foto, cae }) => { cae((r) => (/soporte$/.test(r.request().url()) ? r.fulfill({ json: { whatsapp: null, telefono: null, demo: true, respaldo: { desde: new Date().toISOString(), copia: null } } }) : r.continue())); await p.goto(APP); await p.locator('.flota, .esc').first().waitFor(); await p.waitForTimeout(1200); await foto('cliente'); exige(!(await p.getByText('Servidor de respaldo').count()), 'el cliente lo ve') }],
  'fuera-de-servicio': async ({ p, texto, foto, cae, vuelve }) => { cae(); await p.goto(`${APP}/fuera.html`); await texto('Electsun no responde'); await foto('fuera'); await p.getByRole('button').click(); await p.waitForTimeout(400); await texto('Probar ahora'); await p.evaluate(() => { window.esta = 1 }); vuelve(); const carga = p.waitForEvent('load'); await p.getByRole('button').click(); await carga; exige(!(await p.evaluate(() => window.esta)), 'no recargó') },
}
const L = Object.entries(CASOS).filter(([n]) => !SOLO || SOLO.split(',').some((q) => n.includes(q)))
await Promise.all([0, 1, 2].map(async () => { for (let q; (q = L.shift()); ) {
  const [n, x] = q, [de, f] = Array.isArray(x) ? x : [null, x], a = await aparato(n, de); let mal = ''
  try { await f(a); if (a.errores.length) throw new Error(`en la consola: ${a.errores.slice(0, 2).join(' | ')}`) } catch (e) { mal = String(e.message ?? e).split('\n')[0].slice(0, 240); await a.foto('error').catch(() => {}); malos.push(n) }
  console.log(`${mal ? 'MAL ' : 'bien'}  ${n}${mal ? `: ${mal}` : ''}`); await a.c.close()
} }))
await b.close()
console.log(malos.length ? `\n${malos.length} mal: ${malos.join(', ')}` : '\nTodo bien'); process.exit(malos.length ? 1 : 0)
