/**
 * Un cliente real entra por primera vez: el técnico o la oficina le dan su enlace, pone su clave y ve su sistema. Contra una demostración de verdad.
 *
 *   CLAVE=… node herramientas/recorrido-acceso.mjs http://127.0.0.1:8150
 *
 * Crea un cliente de prueba sin correo, y no lo borra. `CAPTURAS`, `NAVEGADOR`, `ANCHO`, `ALTO` y `TEMA`, como en `recorrido-validar.mjs`.
 */
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
const { chromium } = createRequire(path.resolve(import.meta.dirname, '../../app/package.json'))('playwright')
const [APP = 'http://127.0.0.1:8150'] = process.argv.slice(2), { CAPTURAS, NAVEGADOR, ANCHO = 390, ALTO = 844, CLAVE = 'demo', TEMA } = process.env
if (CAPTURAS) fs.mkdirSync(CAPTURAS, { recursive: true })
const malos = [], fallos = []; let n = 0, p
const paso = async (que, f) => { let ok = true, mas = ''; try { const r = await f(); ok = r !== false; mas = typeof r === 'string' ? r : '' } catch (e) { ok = false; mas = String(e.message ?? e).split('\n')[0].slice(0, 240); await foto('error') } console.log(`${ok ? 'bien' : 'MAL '}  ${que}${mas ? `: ${mas}` : ''}`); if (!ok) malos.push(que) }
const foto = async (q) => { if (CAPTURAS && p) { if (TEMA) await p.evaluate((t) => { document.documentElement.dataset.tema = t }, TEMA); await p.waitForTimeout(500); await p.screenshot({ path: `${CAPTURAS}/${String(++n).padStart(2, '0')}-${q}.png` }) } }
async function cuenta(quien) {
  const cab = { 'content-type': 'application/json', origin: APP }, r = await fetch(`${APP}/api/sesion`, { method: 'POST', headers: cab, body: JSON.stringify({ correo: `${quien}@demo.electsun.test`, clave: CLAVE }) }), { token, usuario } = await r.json()
  return { usuario, pide: async (ruta, metodo = 'GET', body) => { const x = await fetch(`${APP}/api${ruta}`, { method: metodo, headers: { ...cab, authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) }), j = x.status === 204 ? null : await x.json(); if (!x.ok) throw new Error(`${metodo} ${ruta}: ${x.status} ${j?.mensaje ?? ''}`); return j } }
}
const oficina = await cuenta('admin'), tec = await cuenta('tecnico'), SUYO = `nuevo-${Date.now().toString(36)}@demo.electsun.test`, SECRETA = 'una-clave-de-prueba'
const PANEL = (await oficina.pide('/catalogo')).find((e) => e.type === 'panel')
const alta = await oficina.pide('/sistemas', 'POST', { cliente: { nombre: 'Persona Demo Nueva', correo: null, telefono: '809-555-0100' }, nombre: `Casa de prueba ${Date.now().toString(36).slice(-4)}`, tipo: 'hibrido', sector: 'Piantini', latitud: 18.47, longitud: -69.94, equipos: [{ catalogoId: PANEL.id, cantidad: 1 }], tecnicoId: tec.usuario.id }), ID = alta.sistema?.id ?? alta.id
const b = await chromium.launch(NAVEGADOR ? { executablePath: NAVEGADOR } : {}), nuevo = async () => {
  const c = await b.newContext({ viewport: { width: +ANCHO, height: +ALTO }, locale: 'es-DO', timezoneId: 'America/Santo_Domingo', reducedMotion: 'reduce' }), q = await c.newPage(); q.setDefaultTimeout(10_000)
  await q.addInitScript(() => { window.abiertas = []; window.open = (u) => { window.abiertas.push(String(u)); return null } }); q.on('pageerror', (e) => fallos.push(e.message)); q.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) fallos.push(m.text()) }); return q
}
const fila = () => p.locator('.ac-f:visible').first(), ficha = async (papel) => { p = await nuevo(); await p.goto(APP); await p.getByRole('button', { name: papel, exact: true }).first().click(); await p.locator('.t-lado, .esc, nav.flota, .t-ini').first().waitFor({ timeout: 15_000 }).catch(() => {}); await p.goto(`${APP}/sistemas/${ID}`); await p.waitForTimeout(1500); const s = p.getByRole('button', { name: 'Servicio', exact: true }).first(); if (await s.count()) await s.click(); await fila().waitFor(); await fila().scrollIntoViewIfNeeded() }
const crea = async () => { await p.getByRole('button', { name: 'Crear enlace' }).click(); await p.locator('.ac-v').waitFor() }, enlace = async () => { await p.locator('.ac-h').getByRole('button', { name: 'WhatsApp' }).click(); const u = new URL((await p.evaluate(() => window.abiertas)).at(-1)); return { a: u.pathname.slice(1), url: /https?:\/\/\S+\/acceso\?c=\S+/.exec(u.searchParams.get('text'))[0].replace(/^https?:\/\/[^/]+/, APP), texto: u.searchParams.get('text') } }
const guardado = (q) => q.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + location.href + JSON.stringify(history.state))
let L1, L2
try {
  await paso('el técnico le da acceso: falta el correo y se pide ahí mismo', async () => { await ficha('Técnico'); await foto('ficha'); await fila().click(); await p.locator('.ac-h input').waitFor(); await foto('sin-correo'); if (!(await p.getByRole('button', { name: 'Crear enlace' }).isDisabled())) throw new Error('deja seguir sin correo'); await p.locator('.ac-h input').fill(SUYO); await crea(); await foto('enlace'); L1 = await enlace(); if (L1.a !== '18095550100') throw new Error(L1.a); return (await p.locator('.ac-v').innerText()).trim() })
  await paso('copiar', async () => { await p.context().grantPermissions(['clipboard-read', 'clipboard-write']); await p.locator('.ac-h').getByRole('button', { name: 'Copiar' }).click(); await p.getByText('Enlace copiado').waitFor(); return /\/acceso\?c=/.test(await p.evaluate(() => navigator.clipboard.readText())) })
  await paso('el enlace no se queda en el aparato de quien lo hizo', async () => { const t = await guardado(p); return !t.includes(new URL(L1.url).searchParams.get('c')) })
  await paso('la oficina hace otro', async () => { await ficha('Administración'); await fila().click(); await crea(); L2 = await enlace(); return L2.url !== L1.url })
  await paso('el primero ya no sirve, y se dice', async () => { p = await nuevo(); await p.goto(L1.url); await p.locator('input[name=clave-nueva]').fill(SECRETA); await p.getByRole('button', { name: 'Guardar y entrar' }).click(); await p.getByText('Ese enlace ya no sirve').waitFor(); await foto('gastado') })
  await paso('con el bueno, el código sale de la dirección en el acto', async () => { p = await nuevo(); await p.goto(L2.url); await p.locator('input[name=clave-nueva]').waitFor(); await foto('pon-tu-clave'); if (p.url() !== `${APP}/acceso`) throw new Error(p.url().replace(/c=.*/, 'c=…')); return !(await guardado(p)).includes(new URL(L2.url).searchParams.get('c')) })
  await paso('una clave corta no pasa', async () => { await p.locator('input[name=clave-nueva]').fill('corta'); await p.getByRole('button', { name: 'Guardar y entrar' }).click(); await p.getByText('Usa 8 caracteres').waitFor() })
  await paso('pone la clave y entra a lo suyo', async () => { await p.locator('input[name=clave-nueva]').fill(SECRETA); await p.getByRole('button', { name: 'Guardar y entrar' }).click(); await p.getByText(alta.sistema?.nombre ?? alta.nombre).first().waitFor(); await p.getByText(`Para entrar: ${SUYO}`).waitFor(); await foto('dentro'); return new URL(p.url()).pathname === '/' })
  await paso('sale y vuelve a entrar con su correo y su clave', async () => { const q = p.context(); await q.clearCookies(); await p.evaluate(() => localStorage.clear()); await p.goto(APP); await p.locator('input[name=correo]').fill(SUYO); await p.locator('input[name=clave]').fill(SECRETA); await p.keyboard.press('Enter'); await p.getByText(alta.sistema?.nombre ?? alta.nombre).first().waitFor() })
  await paso('recargar la página del enlace pide abrirlo otra vez', async () => { p = await nuevo(); await p.goto(`${APP}/acceso`); await p.getByText('Falta el enlace').waitFor(); await foto('falta'); await p.getByRole('button', { name: 'Entrar', exact: true }).click(); await p.locator('input[name=correo]').waitFor() })
  await paso('con la clave puesta, el técnico ya no puede; la oficina sí', async () => { await ficha('Técnico'); await p.getByText('Entra a la app').waitFor(); if (!(await fila().isDisabled())) throw new Error('el técnico puede'); await foto('ya-entra'); await ficha('Administración'); await fila().click(); await p.getByRole('heading', { name: 'Clave nueva' }).waitFor(); await foto('clave-nueva') })
  await paso('sin errores en la consola', async () => { if (fallos.length) throw new Error(fallos.slice(0, 3).join(' | ')) })
} finally { await b.close() }
console.log(malos.length ? `\n${malos.length} mal: ${malos.join(', ')}` : '\nTodo bien'); process.exit(malos.length ? 1 : 0)
