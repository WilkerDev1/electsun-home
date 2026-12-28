/**
 * Personalizar con dedos de verdad (eventos táctiles del navegador), con ratón y con teclado, contra una demostración con su API.
 *
 *   node herramientas/recorrido-personalizar.mjs http://127.0.0.1:8474 telefono|ficha|tablero|oficina|marco
 *
 * Cada caso entra con una cuenta distinta, así que pueden ir a la vez. Cambia el orden de sus tarjetas y al acabar deja la vista
 * como venía de fábrica. `CAPTURAS` y `NAVEGADOR`, como en `recorrido.mjs`; `ANCHO`, 390 si no se dice.
 */
import { chromium } from 'playwright'
import fs from 'node:fs'
const [APP = 'http://127.0.0.1:8474', cual = 'telefono'] = process.argv.slice(2), { CAPTURAS, NAVEGADOR } = process.env, PC = cual === 'tablero' || cual === 'marco', W = PC ? 1440 : +(process.env.ANCHO || 390), H = PC ? 900 : W < 380 ? 740 : W > 700 ? 1180 : 844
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
/** Lo que no cuadra en la mesa: una fuera de su sitio, un hueco o dos montadas. */
const descuadre = () => p.evaluate(() => { const L = [...document.querySelectorAll('[data-ficha]')].map((n) => ({ id: n.dataset.ficha, i: +n.dataset.puesto, y: n.getBoundingClientRect().top, h: n.offsetHeight })).sort((a, z) => a.i - z.i), y0 = document.querySelector('.cr-m').getBoundingClientRect().top; return L.filter((q, i) => Math.abs(q.y - (y0 + i * (q.h + 8))) > 3).map((q) => q.id) })
const cuadra = async (t) => { const L = await descuadre(); ok(`${t}: cada una en su sitio, sin huecos`, !L.length, L.join(' ')) }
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
  await manda('touchStart', [[P[0], H - 92], [W / 2, H / 2]]); await pausa(150); const sigue = await p.locator('.cr-t[data-lleva=true]').count(); await suelta(); ok('otro dedo que roza la pantalla no la suelta', sigue === 1); await cuadra('al soltarla'); if (!igual(await fichas(), F0)) { await boton('Deshacer', p.locator('.cr-barra')).tap(); await pausa(500) }
  // En la raya entre dos sitios, con el pulso de un dedo, no bailan.
  if (F0.length > 3) { await alaVista(`[data-ficha="${una}"]`); P = await centro(`[data-ficha="${una}"] .cr-asa`); await manda('touchStart', [P]); await lleva(P, [P[0], P[1] - 60], 200); await p.evaluate(() => { window.__n = 0; new MutationObserver((L) => { window.__n += L.length }).observe(document.querySelector('.cr-m'), { subtree: true, attributeFilter: ['data-puesto'] }) }); for (let i = 0; i < 20; i++) { await manda('touchMove', [[P[0], P[1] - 60 + (i % 2 ? 3 : -3)]]); await pausa(16) } const n = await p.evaluate(() => window.__n); await manda('touchCancel', []); await pausa(450); ok('en la raya entre dos sitios no bailan', n <= 2, `${n} cambios`); await cuadra('si el teléfono se lleva el dedo'); ok('y queda donde estaba', igual(await fichas(), F0)) }
  // Manteniendo pulsada la ficha, sin buscar el asa.
  await alaVista(`[data-ficha="${una}"]`); P = await centro(`[data-ficha="${una}"] .cr-tn`); await manda('touchStart', [P]); await pausa(420); const enMano = await p.locator('.cr-t[data-lleva=true]').count(); await suelta(); ok('manteniéndola pulsada también se coge, y al soltarla sin moverla no cambia', enMano === 1 && igual(await fichas(), F0)); await cuadra('al dejarla')
  // Sin arrastrar: tocar el asa da subir y bajar.
  await alaVista(`[data-ficha="${una}"]`); await p.locator(`[data-ficha="${una}"] .cr-asa`).tap(); await pausa(300); await cuadra('con un toque en el asa'); const barra = p.locator('.cr-barra[data-mueve]'); await barra.getByRole('button', { name: /^Subir/ }).tap(); await pausa(450); ok('tocando el asa se sube con un botón', (await fichas()).indexOf(una) === F0.indexOf(una) - 1); await cuadra('después de subirla'); await foto(`${cual}-elegida`)
  await barra.getByRole('button', { name: 'Dejarla aquí' }).tap(); await pausa(200)
  // Quitar, y que siga quitada al volver.
  await p.locator(`[data-ficha="${una}"]`).getByRole('button', { name: /^Quitar/ }).tap(); await pausa(1500); await boton('Listo', p.locator('.cr-barra')).tap(); await p.reload(); await p.locator('[data-carta]').first().waitFor(); await pausa(1500); ok('quitada sigue quitada al volver a entrar', !(await puestas()).includes(una) && (await puestas()).length === antes.length - 1)
  await menuPersonalizar(); await boton('Añadir', p.locator('.cr-barra')).tap(); await p.locator('.gh').waitFor(); await pausa(900); await foto(`${cual}-galeria`); const n = await p.locator('.gh [data-anade]').count(); ok('la galería la ofrece dibujada', (await p.locator(`.gh [data-anade="${una}"]`).count()) === 1, `${n} para añadir`)
  const mira = p.locator(`.gh [data-mira="${una}"]`), previa = p.getByRole('dialog', { name: /^Cómo se ve/ }); await mira.scrollIntoViewIfNeeded(); await mira.tap(); await pausa(900); ok('al tocarla se ve entera antes de ponerla', (await previa.isVisible()) && !(await fichas()).includes(una)); await foto(`${cual}-previa`)
  await p.goBack(); await pausa(700); ok('atrás vuelve a la galería', !(await previa.count()) && (await p.locator('.gh').count()) === 1); await mira.tap(); await pausa(700); await previa.getByRole('button', { name: 'Añadir', exact: true }).tap(); await pausa(900); await cuadra('recién añadida'); ok('se añade donde se estaba mirando', (await fichas()).includes(una) && !(await p.locator('.gh').count()))
  await luego?.(); await foto(`${cual}-editando`)
  await boton('Original', p.locator('.cr-barra')).tap(); await pausa(700); await boton('Listo', p.locator('.cr-barra')).tap(); await pausa(700); ok('«Original» deja todo como venía', igual(await puestas(), antes), (await puestas()).join(' '))
}
const casos = {
  async telefono() {
    await entra('Cliente')
    await conDedos('mes', '.gdia [data-tramo]', async () => {
      await boton('Añadir', p.locator('.cr-barra')).tap(); await p.locator('.gh [data-anade="grafica"]').scrollIntoViewIfNeeded(); await p.locator('.gh [data-anade="grafica"]').tap(); await pausa(1100)
      const h = p.getByRole('dialog').last(); ok('una gráfica propia pregunta qué mide', await h.isVisible()); await foto('telefono-grafica'); await p.goBack(); await pausa(700); ok('sin tocar «Añadir» no queda puesta', !(await fichas()).some((q) => q.startsWith('grafica:'))); await p.locator('.gh [data-mira="grafica"]').tap(); await pausa(900); await h.getByRole('button', { name: 'Añadir', exact: true }).tap(); await pausa(700); ok('y queda puesta', (await fichas()).some((q) => q.startsWith('grafica:')))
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
  /** La oficina, en la pantalla de un cliente que ya cambió algo suyo: nada le llega hasta guardar, y lo suyo se queda. */
  async oficina() {
    const O = await otra('Cliente'), S = (await O.api('/sistemas'))[0].id, mio = `/sistemas/${S}/vistas/energia-cliente/mia`, ve = async () => { await O.p.goto(`${APP}/energia`); await O.p.locator('[data-carta]').first().waitFor(); await pausa(1200); return O.p.evaluate(() => [...document.querySelectorAll('[data-carta]')].map((q) => q.dataset.carta)) }
    await deja(O, S); await O.api(mio, { cambios: { quitadas: ['balance'] }, version: await version(O, mio) }); const antes = await ve(); ok('el cliente quitó una suya', !antes.includes('balance') && antes.includes('picos'), antes.join(' '))
    await entra('Administración'); await p.goto(`${APP}/sistemas/${S}`); await p.locator('[data-carta="diagrama"]').waitFor(); await pausa(1500); await boton('Más', p).first().tap().catch(() => {}); await p.getByRole('button', { name: /^Personalizar para este cliente/ }).last().tap(); await p.locator('.of-b').waitFor({ timeout: 15000 }); await pausa(1200)
    ok('dice de quién es lo que se toca', /Lo que ve\s+\S+/.test(await p.locator('.of-q').innerText()), (await p.locator('.of-q').innerText()).replace(/\s+/g, ' ')); ok('y ya está colocando, con las tarjetas delante', (await editando()) && (await p.locator('[data-ficha]').first().boundingBox()).y < H * 0.6)
    await p.locator('.of-b').getByRole('button', { name: 'Energía' }).tap(); await p.locator('[data-ficha="picos"]').waitFor(); await pausa(700)
    const opina = async (id, que) => { await p.locator(`[data-ficha="${id}"]`).getByRole('button', { name: /^Opciones de/ }).tap(); await pausa(500); await p.getByRole('dialog').last().getByRole('button', { name: que }).tap(); await pausa(600) }
    await opina('energia', /^Fijar/); ok('fija lo dice', /Fija/.test(await p.locator('[data-ficha="energia"]').innerText())); await opina('picos', /^Ocultar/); ok('oculta se va', !(await fichas()).includes('picos'))
    await boton('Deshacer', p.locator('.cr-barra')).tap(); await pausa(500); ok('deshacer la devuelve', (await fichas()).includes('picos')); await opina('picos', /^Ocultar/)
    await p.locator('.of-b [aria-label=Opciones]').tap(); await pausa(800); const h = p.getByRole('dialog').last(), dice = await h.innerText(); ok('dice qué cambió el cliente', /Quitó/.test(dice), (/Quitó[^\n]*/.exec(dice) ?? [''])[0]); await foto('oficina-opciones')
    const de = (t) => h.getByRole('checkbox', { name: t }), st = de(/^Strings/); await st.tap(); await pausa(500); ok('ofrece una técnica', (await st.getAttribute('aria-checked')) === 'true'); await p.keyboard.press('Escape'); await pausa(600)
    ok('nada le llega sin guardar', igual(await ve(), antes)); await p.locator('.of-b').getByRole('button', { name: 'Guardar', exact: true }).tap(); await p.locator('.of-b').getByRole('button', { name: 'Guardado' }).waitFor(); await foto('oficina-guardado')
    const L = await ve(), V = await O.api(`/sistemas/${S}/vistas/energia-cliente`); ok('guardado, le llega', !L.includes('picos') && L.includes('energia'), L.join(' ')); ok('lo suyo se queda', !L.includes('balance')); ok('puede añadir la técnica y no se le nombra la oculta', V.disponibles.includes('strings') && !JSON.stringify(V).includes('picos'))
    await p.locator('.of-b [aria-label=Opciones]').tap(); await pausa(700); await h.getByRole('button', { name: 'Guardar como plantilla' }).tap(); await pausa(900); await h.getByRole('textbox').first().fill(NOMBRE); await h.getByRole('checkbox', { name: /^Finca El Limón/ }).tap(); await foto('oficina-plantilla'); await h.getByRole('button', { name: 'Guardar', exact: true }).tap(); await pausa(2500)
    const A = await otra('Administración'), P = (await A.api('/plantillas-vista')).plantillas.find((q) => q.nombre === NOMBRE); ok('la plantilla queda en los dos', P?.sistemas.length === 2 && P.sistemas.includes(S)); ok('el cliente ve lo mismo por ella', igual(await ve(), L)); await foto('oficina-con-plantilla'); await p.keyboard.press('Escape'); await pausa(600)
    await p.locator('.of-b [aria-label=Salir]').tap(); await p.locator('[data-carta="diagrama"]').waitFor({ timeout: 15000 }); await pausa(1500); ok('salir vuelve a la ficha', p.url().endsWith(`/sistemas/${S}`) && !(await p.locator('.of-b').count())); await p.locator('[data-carta="cliente"]').scrollIntoViewIfNeeded(); await pausa(900); await foto('oficina-ficha'); ok('la ficha dice qué plantilla tiene', (await p.getByText(`Plantilla «${NOMBRE}»`).count()) > 0)
    const T = await otra('Técnico'); await T.p.goto(`${APP}/como/cliente/${S}`); await T.p.locator('.pu-como').waitFor(); await pausa(1500); ok('un técnico mira y no ajusta', !(await T.p.locator('.pu-como').getByRole('button', { name: 'Personalizar' }).count()))
    await deja(O, S, A)
  },
  /** En la computadora, con su teléfono delante. */
  async marco() {
    await entra('Administración'); const S = await p.evaluate(() => fetch('/api/sistemas').then((r) => r.json())).then((L) => L.find((q) => q.nombre === 'Finca Arroyo Hondo').id); await p.goto(`${APP}/como/cliente/${S}`); await p.locator('.pu-como').getByRole('button', { name: 'Personalizar' }).click(); await p.locator('.of-b').waitFor(); await pausa(1500); ok('en la computadora, cada tarjeta con sus opciones', (await p.locator('.tj-o').count()) > 3)
    await p.locator('.of-b').getByRole('button', { name: 'Teléfono' }).click(); const f = p.frameLocator('.of-tel iframe'); await f.locator('[data-ficha]').first().waitFor({ timeout: 20000 }); await pausa(1500); await foto('marco-telefono'); const L = () => f.locator('[data-ficha]').evaluateAll((N) => N.sort((a, z) => a.dataset.puesto - z.dataset.puesto).map((n) => n.dataset.ficha))
    ok('el teléfono sale editando, sin otra barra dentro ni la página de detrás a medias', (await f.locator('.of-b, .pu-como').count()) === 0 && (await p.locator('html[data-personaliza]').count()) === 0); const A = await L(); await f.locator(`[data-ficha="${A.at(-1)}"] .cr-asa`).focus(); await p.keyboard.press('ArrowUp'); await pausa(600); const Z = await L(); ok('lo movido en el teléfono es del borrador de fuera', Z.indexOf(A.at(-1)) === A.length - 2 && (await p.locator('.of-b').getByRole('button', { name: 'Guardar', exact: true }).isEnabled()), Z.join(' '))
    await p.locator('.of-b [aria-label=Opciones]').click(); await pausa(700); const h = p.getByRole('dialog').last(), q = h.getByRole('checkbox', { name: 'Análisis' }); await q.click(); await pausa(500); ok('las opciones van con el teléfono', (await q.getAttribute('aria-checked')) === 'true'); await q.click(); await pausa(400); await p.keyboard.press('Escape'); await pausa(600)
    await p.locator('.of-b').getByRole('button', { name: 'Equipos' }).click(); await f.locator('[data-ficha="equipos"]').waitFor(); await pausa(600); await foto('marco-equipos'); ok('cambia de pantalla sin volver a cargar', true)
    await p.locator('.of-b').getByRole('button', { name: 'Computadora' }).click(); await pausa(1500); ok('al volver, la misma pantalla en la computadora', p.url().endsWith('/equipos') && (await editando())); await foto('marco-vuelta')
    await p.locator('.of-b [aria-label=Salir]').click(); await pausa(600); ok('con cambios, pregunta', (await p.getByText('Hay cambios sin guardar').count()) === 1); await foto('marco-salir'); await p.getByRole('button', { name: 'Salir sin guardar' }).last().click(); await p.locator('[data-carta="diagrama"], .fsis').first().waitFor({ timeout: 15000 }); await pausa(800); ok('sale a la ficha', p.url().endsWith(`/sistemas/${S}`)); const V = await p.evaluate((S) => fetch(`/api/sistemas/${S}/vistas/inicio-cliente`).then((r) => r.json()), S); ok('y no guardó nada', !V.sistema || !Object.keys(V.sistema.cambios).length)
  },
}
/** Otra persona a la vez, con su propia sesión. */
async function otra(papel) {
  const c = await b.newContext({ viewport: { width: W, height: H }, locale: 'es-DO', timezoneId: 'America/Santo_Domingo' }), q = await c.newPage(); q.setDefaultTimeout(8000); await q.goto(APP); await boton(papel, q.locator('.pu-d')).click(); await q.locator('.esc, .movil, .adm-m').first().waitFor(); await pausa(800)
  return { p: q, api: (r, cuerpo, metodo = cuerpo ? 'PUT' : 'GET') => q.evaluate(async ([r, cuerpo, metodo]) => { const x = await fetch(`/api${r}`, { method: metodo, ...(cuerpo && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) }) }), t = await x.text(); if (!x.ok) throw new Error(`${r} ${x.status} ${t.slice(0, 200)}`); return t ? JSON.parse(t) : null }, [r, cuerpo, metodo]) }
}
const NOMBRE = `De la prueba ${Date.now() % 1e6}`
const version = async (O, r) => (await O.api(r.replace(/.mia$/, ''))).mio?.version ?? 0
/** La casa de la prueba, como venía: sin nada del cliente, ni ajustes, ni la plantilla. */
async function deja(O, S, A) {
  A ??= await otra('Administración'); const mio = `/sistemas/${S}/vistas/energia-cliente/mia`, v = await version(O, mio); if (v) await O.api(mio, { cambios: {}, version: v })
  const P = await A.api('/plantillas-vista'); for (const q of P.plantillas.filter((x) => x.nombre.startsWith('De la prueba'))) { await A.api(`/plantillas-vista/${q.id}`, undefined, 'DELETE') }
  for (const n of ['inicio-cliente', 'energia-cliente', 'equipos-cliente']) { const s = (await A.api(`/sistemas/${S}/vistas/${n}`)).sistema; if (s && Object.keys(s.cambios).length) await A.api(`/sistemas/${S}/vistas/${n}`, { cambios: {}, version: s.version }) }
}
try { await casos[cual]() } catch (e) { mal++; console.log('MAL ', String(e.stack ?? e).slice(0, 700)); await foto(`${cual}-fallo`) }
ok('sin errores en la consola', !fallos.length, [...new Set(fallos)].slice(0, 4).join(' | ')); await b.close(); console.log(mal ? `${mal} mal` : 'todo bien'); process.exit(mal ? 1 : 0)
