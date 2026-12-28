/**
 * Personalizar con dedos de verdad (eventos táctiles del navegador), con ratón y con teclado, contra una demostración con su API.
 *
 *   node herramientas/recorrido-personalizar.mjs http://127.0.0.1:8474 telefono|ficha|tablero
 *
 * Cada caso entra con una cuenta distinta, así que pueden ir a la vez. Cambia el orden de sus tarjetas y al acabar deja la vista
 * como venía de fábrica. `CAPTURAS` y `NAVEGADOR`, como en `recorrido.mjs`; `ANCHO`, 390 si no se dice.
 */
import { chromium } from 'playwright'
import fs from 'node:fs'
const [APP = 'http://127.0.0.1:8474', cual = 'telefono'] = process.argv.slice(2), { CAPTURAS, NAVEGADOR } = process.env, PC = cual === 'tablero', W = PC ? 1440 : +(process.env.ANCHO || 390), H = PC ? 900 : W < 380 ? 740 : W > 700 ? 1180 : 844
if (CAPTURAS) fs.mkdirSync(CAPTURAS, { recursive: true })
const b = await chromium.launch(NAVEGADOR ? { executablePath: NAVEGADOR } : {}), c = await b.newContext({ viewport: { width: W, height: H }, hasTouch: !PC, isMobile: !PC, deviceScaleFactor: PC ? 1 : 1.5, locale: 'es-DO', timezoneId: 'America/Santo_Domingo' }), p = await c.newPage(), cdp = await c.newCDPSession(p); p.setDefaultTimeout(6000)
let mal = 0; const fallos = [], ok = (t, v, x = '') => { if (!v) mal++; console.log(v ? 'bien' : 'MAL ', t, x) }, foto = (n) => CAPTURAS && p.screenshot({ path: `${CAPTURAS}/${n}-${W}.png` }), pausa = (ms) => p.waitForTimeout(ms)
p.on('pageerror', (e) => fallos.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') fallos.push(m.text()) })
const boton = (t, en = p) => en.getByRole('button', { name: t, exact: true }), entra = async (papel) => { await p.goto(APP); await boton(papel, p.locator('.pu-d')).click(); await p.locator('.esc, .movil, .adm-m').first().waitFor(); await pausa(1500) }
const manda = (type, P) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: P.map(([x, y], id) => ({ x, y, id })) })
/** De un punto a otro en `ms`, sin levantar el dedo. */
const lleva = async (A, B, ms = 300) => { const n = Math.max(4, Math.round(ms / 16)); for (let i = 1; i <= n; i++) { await manda('touchMove', [[A[0] + ((B[0] - A[0]) * i) / n, A[1] + ((B[1] - A[1]) * i) / n]]); await pausa(10) } }
const suelta = async () => { await manda('touchEnd', []); await pausa(450) }
const puestas = () => p.evaluate(() => [...document.querySelectorAll('[data-carta]')].map((q) => q.dataset.carta))
const fichas = () => p.evaluate(() => [...document.querySelectorAll('[data-ficha]')].sort((a, z) => a.dataset.puesto - z.dataset.puesto).map((q) => q.dataset.ficha))
const editando = () => p.locator('.cr[data-edita=true]').count().then((n) => n > 0), igual = (a, z) => a.join() === z.join(), arriba = () => p.evaluate(() => scrollY)
const centro = async (sel) => { const r = await p.locator(sel).first().boundingBox(); return r && [r.x + r.width / 2, r.y + r.height / 2] }, alaVista = (sel) => p.locator(sel).first().evaluate((n) => { n.scrollIntoView({ block: 'center' }) }).then(() => pausa(350))
/** Desde el menú donde lo hay; en la ficha, con el botón del final. */
const menuPersonalizar = async () => { await p.evaluate(() => scrollTo(0, 0)); await pausa(200); const m = boton('Abrir el menú'); if (await m.count()) { await m.first().tap(); await p.locator('.menu-i', { hasText: 'Personalizar' }).first().tap() } else { await p.locator('.or-pie').scrollIntoViewIfNeeded(); await p.locator('.or-pie').tap() } await p.locator('.cr[data-edita=true]').waitFor(); await pausa(600) }
const limpia = async () => { if (!(await editando())) { await p.locator('.or-pie').scrollIntoViewIfNeeded(); await p.locator('.or-pie').tap(); await pausa(400) } const o = boton('Original', p.locator('.cr-barra')); if (await o.isEnabled()) { await o.tap(); await pausa(600) } await boton('Listo', p.locator('.cr-barra')).tap(); await pausa(400) }

/** Lo que vale igual para el inicio del cliente y para la ficha. `una`: la que se coge; `propia`: algo que ya tiene su gesto. */
async function conDedos(una, propia, luego) {
  await limpia(); await p.evaluate(() => scrollTo(0, 0)); await pausa(300)
  const antes = await puestas()
  if (propia && (await p.locator(propia).count())) {
    await alaVista(propia); const q = await centro(propia); await manda('touchStart', [q]); await pausa(750); await suelta(); ok('mantener pulsada una gráfica sigue siendo leerla', !(await editando()))
  }
  await alaVista(`[data-carta="${una}"]`); let P = await centro(`[data-carta="${una}"] h2, [data-carta="${una}"] h3, [data-carta="${una}"] .cr-fb b`), y0 = await arriba()
  await manda('touchStart', [P]); await lleva(P, [P[0], P[1] - 160], 260); await suelta(); ok('desplazar con el dedo sobre una tarjeta desplaza y no edita', !(await editando()) && (await arriba()) - y0 > 90, `${Math.round((await arriba()) - y0)} px`)
  await pausa(700); await alaVista(`[data-carta="${una}"]`); P = await centro(`[data-carta="${una}"] h2, [data-carta="${una}"] h3, [data-carta="${una}"] .cr-fb b`)
  await manda('touchStart', [P, [P[0] + 60, P[1] + 40]]); await pausa(700); await suelta(); ok('con dos dedos no se edita', !(await editando()))
  P = await centro(`[data-carta="${una}"] h2, [data-carta="${una}"] h3, [data-carta="${una}"] .cr-fb b`)
  await manda('touchStart', [P]); await pausa(700); const abre = await editando(), cogida = await p.locator('.cr-t[data-lleva=true]').getAttribute('data-ficha').catch(() => null), donde = await p.locator(`[data-ficha="${una}"]`).boundingBox()
  ok('manteniéndola pulsada se edita y ya va en el dedo', abre && cogida === una && P[1] >= donde.y - 4 && P[1] <= donde.y + donde.height + 4, `dedo ${Math.round(P[1])}, ficha ${Math.round(donde.y)}–${Math.round(donde.y + donde.height)}`)
  const F0 = await fichas(); y0 = await arriba(); await lleva(P, [P[0], P[1] - 170], 500); await pausa(120); await foto(`${cual}-llevando`); await suelta(); const F1 = await fichas(); ok('al soltarla queda más arriba, y las demás en su orden', F1.indexOf(una) < F0.indexOf(una) && igual(F1.filter((q) => q !== una), F0.filter((q) => q !== una)), `${F0.indexOf(una)} → ${F1.indexOf(una)}`)
  ok('la página no se fue con el dedo', Math.abs((await arriba()) - y0) < 200)
  await boton('Deshacer', p.locator('.cr-barra')).tap(); await pausa(500); ok('deshacer la devuelve', igual(await fichas(), F0))
  // Autodesplazamiento: el dedo quieto junto al borde de abajo.
  await p.evaluate(() => scrollTo(0, 0)); await pausa(200); await alaVista(`[data-ficha="${una}"]`)
  P = await centro(`[data-ficha="${una}"] .cr-asa`); y0 = await arriba(); const hay = await p.evaluate(() => document.documentElement.scrollHeight - innerHeight - scrollY)
  await manda('touchStart', [P]); await lleva(P, [P[0], H - 92], 300); await pausa(900); const y1 = await arriba(); ok('junto al borde la página corre sola', hay < 30 || (y1 - y0 > Math.min(hay, 120) * 0.8 && y1 - y0 < hay + 40), `${Math.round(y1 - y0)} de ${Math.round(hay)} px`)
  await manda('touchStart', [[P[0], H - 92], [W / 2, H / 2]]); await pausa(150); const suelto = await p.locator('.cr-t[data-lleva=true]').count(); await suelta(); ok('un segundo dedo la deja donde estaba', suelto === 0 && igual(await fichas(), F0))
  // Sin arrastrar: tocar el asa da subir y bajar.
  await alaVista(`[data-ficha="${una}"]`); await p.locator(`[data-ficha="${una}"] .cr-asa`).tap(); await pausa(200); const bajar = p.locator(`[data-ficha="${una}"]`).getByRole('button', { name: /^Subir/ }); await bajar.tap(); await pausa(450); ok('tocando el asa se sube con un botón', (await fichas()).indexOf(una) === F0.indexOf(una) - 1); await foto(`${cual}-elegida`)
  await p.locator(`[data-ficha="${una}"]`).getByRole('button', { name: 'Dejarla aquí' }).tap(); await pausa(200)
  // Quitar, y que siga quitada al volver.
  await p.locator(`[data-ficha="${una}"]`).getByRole('button', { name: /^Quitar/ }).tap(); await pausa(1500); await boton('Listo', p.locator('.cr-barra')).tap(); await p.reload(); await p.locator('[data-carta]').first().waitFor(); await pausa(1500); ok('quitada sigue quitada al volver a entrar', !(await puestas()).includes(una) && (await puestas()).length === antes.length - 1)
  await menuPersonalizar(); await boton('Añadir', p.locator('.cr-barra')).tap(); await p.locator('.gh').waitFor(); await pausa(900); await foto(`${cual}-galeria`); const n = await p.locator('.gh [data-anade]').count(); ok('la galería la ofrece dibujada', (await p.locator(`.gh [data-anade="${una}"]`).count()) === 1, `${n} para añadir`)
  await p.locator(`.gh [data-anade="${una}"]`).scrollIntoViewIfNeeded(); await p.locator(`.gh [data-anade="${una}"]`).tap(); await pausa(900); ok('se añade donde se estaba mirando', (await fichas()).includes(una) && !(await p.locator('.gh').count()))
  await luego?.(); await foto(`${cual}-editando`)
  await boton('Original', p.locator('.cr-barra')).tap(); await pausa(700); await boton('Listo', p.locator('.cr-barra')).tap(); await pausa(700); ok('«Original» deja todo como venía', igual(await puestas(), antes), (await puestas()).join(' '))
}
const casos = {
  async telefono() {
    await entra('Cliente')
    await conDedos('mes', '.gdia [data-tramo]', async () => {
      await boton('Añadir', p.locator('.cr-barra')).tap(); await p.locator('.gh [data-anade="grafica"]').scrollIntoViewIfNeeded(); await p.locator('.gh [data-anade="grafica"]').tap(); await pausa(1100)
      const h = p.getByRole('dialog').last(); ok('una gráfica propia pregunta qué mide', await h.isVisible()); await foto('telefono-grafica'); await h.getByRole('button', { name: /^Listo$/ }).tap(); await pausa(500); ok('y queda puesta', (await fichas()).some((q) => q.startsWith('grafica:')))
    })
  },
  async ficha() {
    await entra('Administración'); const L = await p.evaluate(() => fetch('/api/sistemas').then((r) => r.json())), x = (Array.isArray(L) ? L : L.sistemas).find((q) => q.nombre === 'Villa Naco'); await p.goto(`${APP}/sistemas/${x.id}`); await p.locator('[data-carta="diagrama"]').waitFor(); await pausa(1800)
    await conDedos('equipos', '.hi [data-tramo], .gdia [data-tramo]', async () => { const fijo = p.locator('[data-ficha="diagrama"]'); ok('el diagrama lleva candado y dice por qué', /Siempre a la vista/.test(await fijo.innerText()) && !(await fijo.locator('button.cr-asa').count())) })
  },
  /** El tablero de la computadora con ratón, y una página con teclado. */
  async tablero() {
    await entra('Cliente'); await p.goto(`${APP}/equipos`); await p.locator('[data-carta]').first().waitFor(); await pausa(1200); await boton('Personalizar').click(); await p.locator('.cr[data-edita=true]').waitFor(); await pausa(500); const o = p.getByRole('button', { name: /^Original/ }).first(); if (await o.isEnabled()) { await o.click(); await pausa(600) }
    const F0 = await fichas(), a = F0.at(-1), asa = p.locator(`[data-ficha="${a}"] .cr-asa`); await asa.focus(); await p.keyboard.press('ArrowLeft'); await pausa(500); const F1 = await fichas(); ok('con la flecha se mueve un puesto y no pierde el foco', F1.indexOf(a) === F0.length - 2 && (await p.evaluate(() => document.activeElement.closest('[data-ficha]')?.dataset.ficha)) === a, F1.join(' '))
    ok('lo dice a quien no ve', /puesto/.test(await p.locator('.cr [role=status]').innerText())); await p.keyboard.press('Control+z'); await pausa(500); ok('control Z deshace', igual(await fichas(), F0)); await p.keyboard.press('Control+Shift+Z'); await pausa(500); ok('y con mayúsculas rehace', igual(await fichas(), F1)); await p.keyboard.press('Control+z'); await pausa(400)
    const r = await p.locator(`[data-ficha="${a}"] .cr-asa`).boundingBox(), d = await p.locator(`[data-ficha="${F0[0]}"]`).boundingBox(); await p.mouse.move(r.x + 20, r.y + 20); await p.mouse.down(); await p.mouse.move(d.x + 60, d.y + 40, { steps: 14 }); await foto('tablero-arrastre'); await p.mouse.up(); await pausa(500); ok('con el ratón va al primer puesto', (await fichas())[0] === a, (await fichas()).join(' '))
    await p.keyboard.press('Control+z'); await pausa(400); await p.keyboard.press('Escape'); await pausa(500); ok('Escape sale', !(await editando()))
    await p.goto(APP); await p.locator('.tj').first().waitFor(); await pausa(1500); const orden = () => p.evaluate(() => [...document.querySelectorAll('[data-tj]')].map((n) => n.dataset.tj)); const T0 = await orden(); await boton('Personalizar').click(); await pausa(900); await foto('tablero-editando'); ok('el inicio se edita en su rejilla', T0.length > 4 && (await p.locator('html[data-personaliza]').count()) === 1, T0.join(' ')); await p.keyboard.press('Escape')
  },
}
try { await casos[cual]() } catch (e) { mal++; console.log('MAL ', String(e.stack ?? e).slice(0, 700)); await foto(`${cual}-fallo`) }
ok('sin errores en la consola', !fallos.length, [...new Set(fallos)].slice(0, 4).join(' | ')); await b.close(); console.log(mal ? `${mal} mal` : 'todo bien'); process.exit(mal ? 1 : 0)
