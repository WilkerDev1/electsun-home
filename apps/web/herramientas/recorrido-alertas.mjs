/**
 * Las alertas usadas de verdad contra una demostración (`MODO_DEMO=1`): quitar una de lo que se ve de un vistazo, deshacer, abrir su ficha, ir a su momento y volver, y la línea de tiempo.
 *
 *   node herramientas/recorrido-alertas.mjs http://127.0.0.1:8150 <sistema con una alerta de hoy>
 *
 * Lo deja todo como estaba, y quien entra no puede tener ninguna oculta de antes. `ANCHO`: 360, 412, 1440… `NAVEGADOR`, como en `recorrido.mjs`.
 */
import { chromium } from 'playwright'
const [APP = 'http://127.0.0.1:8150', ID] = process.argv.slice(2), { NAVEGADOR } = process.env, width = +(process.env.ANCHO ?? 412), movil = width < 1000, malos = [], fallos = []
const b = await chromium.launch(NAVEGADOR ? { executablePath: NAVEGADOR } : {}), c = await b.newContext({ viewport: { width, height: 844 }, hasTouch: movil, isMobile: movil, locale: 'es-DO', timezoneId: 'America/Santo_Domingo', reducedMotion: 'reduce', serviceWorkers: 'block' }), p = await c.newPage(); p.setDefaultTimeout(8000)
p.on('pageerror', (e) => fallos.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') fallos.push(m.text()) })
const que = (ok, t) => { if (!ok) throw new Error(t); return t }, quieta = (ms = 700) => p.waitForTimeout(ms), ruta = () => new URL(p.url()).pathname
const paso = async (q, f) => { let ok = true, mas = ''; try { mas = (await f()) ?? '' } catch (e) { ok = false; mas = String(e.message ?? e).split('\n')[0].slice(0, 220); malos.push(q) } console.log(`${ok ? 'bien' : 'MAL '}  ${q}${mas ? `  (${mas})` : ''}`) }
const barras = p.locator('.suc'), hoja = p.getByRole('dialog', { name: 'Alerta' }), ficha = async () => { await p.goto(`${APP}/sistemas/${ID}`); await barras.first().waitFor({ timeout: 15_000 }); await quieta() }
await p.goto(APP); await p.locator('.pu-d').getByRole('button', { name: 'Técnico', exact: true }).click(); await p.locator('.esc, .movil').first().waitFor(); await ficha()
const cuantas = await barras.count()
await paso('la X mide 44 px con el dedo y no abre la ficha', async () => { const q = await p.locator('.suc-x').first().boundingBox(); await p.locator('.suc-x').first().click(); await quieta(400); que(!movil || (q.width >= 44 && q.height >= 44), `${q.width} × ${q.height}`); que(!(await hoja.count()), 'se abrió'); que((await barras.count()) === cuantas - 1, 'sigue ahí'); return `${q.width} × ${q.height}` })
await paso('al recargar sigue oculta, y se dice cuántas hay', async () => { await ficha().catch(() => {}); return que(/1 oculta/.test(await p.locator('.sucs').innerText()), '1 oculta') })
await paso('se ven y se devuelven', async () => { await p.locator('.suc-p button', { hasText: 'oculta' }).click(); await quieta(300); await p.locator('.suc.tapada .suc-x').first().click(); await quieta(900); return que((await barras.count()) === cuantas && !(await p.locator('.suc.tapada').count()), `${cuantas} otra vez`) })
await paso('«Deshacer» la devuelve', async () => { await p.locator('.suc-x').first().click(); await p.getByRole('button', { name: 'Deshacer' }).click(); await quieta(900); return que((await barras.count()) === cuantas, `${cuantas}`) })
await paso('tocar la barra abre la ficha, con qué significa y su curva', async () => { await p.locator('.suc-a').first().click(); await hoja.locator('.alt-s').waitFor(); const t = (await hoja.locator('.alt-s').innerText()).replace(/\s+/g, ' '); que(await hoja.locator('.rato svg').count(), 'sin curva'); return t.slice(0, 90) })
await paso('«Ver en la gráfica» lleva al momento', async () => { await hoja.getByRole('button', { name: 'Ver en la gráfica' }).click(); await p.locator('[data-seguida]').first().waitFor(); await quieta(900); que(/^\/momento\/.+\/\d{4}-\d\d-\d\d-\d{6}-[0-9a-f]{8}$/.test(ruta()), ruta()); return p.locator('[data-seguida]').first().getAttribute('data-tramo') })
await paso('la anterior, y atrás vuelve a la ficha del sistema', async () => { const antes = ruta(); await p.locator('.alt-mh .ic').first().click(); await quieta(1200); que(ruta() !== antes, 'no cambió'); await p.goBack(); await quieta(900); return que(ruta() === `/sistemas/${ID}`, ruta()) })
await paso('la cabeza de la marca, en la gráfica, abre su ficha', async () => { await p.locator('.asa-s').first().waitFor(); await p.locator('.asa-s').last().scrollIntoViewIfNeeded(); await p.locator('.asa-s circle').last().click(); await hoja.waitFor(); await p.keyboard.press('Escape'); await quieta(500) })
await paso('la línea de tiempo: del mes al año, y tocar uno abre algo', async () => {
  const l = p.locator('.lt').first(); await l.scrollIntoViewIfNeeded(); await l.locator('.lt-e').first().waitFor(); const n = await l.locator('.lt-e').count(); await l.getByText('Año', { exact: true }).click(); await l.locator('.lt-e').first().waitFor(); await quieta(500)
  const g = l.locator('.lt-e.varios').first(); if (await g.count()) { await g.click(); await quieta(900); que((await l.locator('.lt-v').count()) || (await l.locator('.lt-l').count()) || (await p.locator('.lt-l').count()), 'el grupo no hace nada') }
  await l.getByText('Día', { exact: true }).click(); await l.locator('.lt-e:not(.varios), .lt-e').first().click(); await quieta(900); que((await hoja.count()) || (await p.locator('.lt-l').count()) || (await l.locator('.lt-v').count()), 'no abre nada'); return `${n} en el mes` })
await paso('la consola, limpia, y nada se sale de ancho', async () => { que(!fallos.length, [...new Set(fallos)].join(' | ')); const s = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); que(s <= 0, `se sale ${s}`) })
await b.close(); console.log(malos.length ? `${malos.length} mal: ${malos.join(' · ')}` : 'todo bien'); process.exitCode = malos.length ? 1 : 0
