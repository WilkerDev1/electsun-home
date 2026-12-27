/**
 * Todas las entradas del menú de los tres papeles, tocadas: cada una abre su pantalla, sin nada roto ni vacío. Solo mira.
 *
 *   node herramientas/recorrido-menus.mjs http://127.0.0.1:8150
 *
 * Va en teléfono y en escritorio con las cuentas de la demostración, a la vez. `CAPTURAS` (una por entrada) y `NAVEGADOR`, como en `recorrido.mjs`; `TEMA=noche` y `ANCHO=1024`, para mirarlas.
 */
import { chromium } from 'playwright'
import fs from 'node:fs'
const [APP = 'http://127.0.0.1:8150'] = process.argv.slice(2), { CAPTURAS, NAVEGADOR, TEMA, ANCHO } = process.env, malos = []; let abiertas = 0
if (CAPTURAS) fs.mkdirSync(CAPTURAS, { recursive: true })
const b = await chromium.launch(NAVEGADOR ? { executablePath: NAVEGADOR } : {}), llano = (t) => t.replace(/\s+/g, ' ').trim()
async function papel(cuenta, donde, width, height) {
  const movil = width < height, c = await b.newContext({ viewport: { width, height }, hasTouch: movil, isMobile: movil, locale: 'es-DO', timezoneId: 'America/Santo_Domingo', reducedMotion: 'reduce', serviceWorkers: 'block' }), p = await c.newPage(), fallos = []; p.setDefaultTimeout(4000)
  if (TEMA) await p.addInitScript((t) => localStorage.setItem('electsun-tema', t), TEMA)
  p.on('pageerror', (e) => fallos.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') fallos.push(m.text()) })
  const quien = `${cuenta}, ${donde}`, quieta = (ms = 500) => p.waitForTimeout(ms), dir = () => new URL(p.url()).pathname, que = (v, t) => { if (!v) throw new Error(t) }
  const paso = async (q, f) => { try { await f(); abiertas++ } catch (e) { const t = String(e.message ?? e).split('\n')[0].slice(0, 220); console.log(`MAL   ${quien}: ${q} — ${t}`); malos.push(`${quien}: ${q}`) } }
  const va = (r = '') => p.goto(APP + r).catch(() => quieta(800).then(() => p.goto(APP + r)))
  const abre = async () => { if (movil && !(await p.locator('.sobre .menu-i').count())) { await p.getByRole('button', { name: /^(Abrir el menú|Menú)$/ }).first().click(); await quieta(400) } }, menu = () => p.locator(movil ? '.sobre .menu-i' : '.menu-i')
  /** Hay pantalla: contenido propio, sin desborde ni valores rotos, y sin el aviso de que falta. */
  const sana = async () => { await p.waitForFunction(() => document.body.innerText.trim().length > 25 && !document.querySelector('.ca-nada .carga')); await quieta(200); const m = await p.evaluate(() => ({ sobra: document.documentElement.scrollWidth - innerWidth, roto: document.body.innerText.match(/NaN|undefined|Infinity|próxima entrega|Nos vemos/)?.[0], largo: document.body.innerText.trim().length })); que(m.sobra <= 0, `se sale ${m.sobra} px`); que(!m.roto, `dice «${m.roto}»`); que(m.largo > 25, 'está vacía') }
  await p.goto(APP); await p.getByRole('button', { name: cuenta, exact: true }).first().click(); await quieta(2000)
  await abre(); const entradas = (await menu().allInnerTexts()).map((t) => llano(t).replace(/ ?\d+$/, '')).filter((t) => !/^(Inicio|Ordenar el inicio|Reportar problema)$/.test(t)); que(entradas.length > 5, `${quien}: el menú no se abre`)
  const rutas = new Set()
  for (const t of entradas) await paso(`«${t}» del menú`, async () => {
    await abre(); const antes = dir(); await menu().filter({ hasText: t }).filter({ hasText: new RegExp(`^\\s*${t}\\s*\\d*\\s*$`) }).first().click(); await quieta(500)
    que(dir() !== '/' && dir() !== antes, `se queda en ${dir()}`); que(!rutas.has(dir()), `lleva a ${dir()}, como otra`); rutas.add(dir()); await sana()
    if (CAPTURAS) await p.screenshot({ path: `${CAPTURAS}/${cuenta}-${width}${dir().replace(/\//g, '-')}.png` })
  })
  await paso('recargar una dirección abre la misma', async () => { const r = [...rutas].at(-1); await va(r); await quieta(900); que(dir() === r, `${r} acaba en ${dir()}`); await sana() })
  // No es una pantalla: se abre encima de donde se esté. El cliente pide servicio.
  await paso('«Reportar problema» abre su hoja sin irse de la pantalla', async () => {
    await abre(); const antes = dir(), boton = menu().filter({ hasText: 'Reportar problema' })
    if (cuenta === 'Cliente') { que(!(await boton.count()), 'al cliente le sale'); if (movil) await p.keyboard.press('Escape'); return }
    await boton.first().click(); await quieta(600); que(await p.getByRole('dialog', { name: 'Reportar problema' }).getByRole('button', { name: 'Enviar' }).count(), 'no se abre'); que(dir() === antes, `se va a ${dir()}`); await p.keyboard.press('Escape'); await quieta(500)
  })
  // El inicio de la oficina en el teléfono no lleva campana.
  if (!movil || cuenta !== 'Administración') await paso('la campana', async () => { await va(); await quieta(700); await p.getByRole('button', { name: /^Avisos/ }).first().click(); await quieta(600); que(cuenta === 'Cliente' ? await p.getByRole('dialog').count() : dir() === '/alertas', dir()); await sana() })
  if (!movil) await paso('el buscador lleva a las mismas pantallas', async () => {
    for (const t of entradas.slice(-3)) { await p.keyboard.press('Control+k'); await quieta(300); await p.keyboard.type(t); await quieta(400); await p.getByRole('dialog').getByText(t, { exact: true }).first().click(); await quieta(700); que(rutas.has(dir()), `«${t}» acaba en ${dir()}`) }
  })
  await paso('la consola, limpia', () => { const F = [...new Set(fallos)].filter((q) => !/ERR_NETWORK_CHANGED/.test(q)); que(!F.length, F.join(' | ').slice(0, 200)) })
  console.log(`bien  ${quien}: ${entradas.join(', ')}`); await c.close()
}
const CUENTAS = ['Cliente', 'Técnico', 'Administración'], A = ANCHO ? [[ANCHO, +ANCHO, ANCHO === '1024' ? 1366 : 900]] : [['teléfono', 390, 844], ['escritorio', 1440, 900]]
// De tres en tres: un papel por ventana.
for (const a of A) await Promise.all(CUENTAS.map((q) => papel(q, ...a).catch((e) => { console.log(`MAL   ${q}, ${a[0]}: ${e.message}`); malos.push(q) })))
await b.close(); console.log(malos.length ? `${malos.length} mal: ${malos.join(' · ')}` : `todo bien, ${abiertas} pasos`); process.exitCode = malos.length ? 1 : 0
