/**
 * Los mandos de la consola, tocados de verdad: ratón, dedo (con el perfil de un teléfono) y teclado, cada uno en su planta y a la vez.
 *   node herramientas/recorrido.mjs [mandos [raton|dedo|teclado]|estado [planta]|xts|real|link|peso|gasto]        (sin nada, todo; termina con código 1 si algo falla)
 * Cada parte levanta lo suyo: con otro PRUEBA_PUERTO se pueden correr dos a la vez. `gasto` va mejor a solas.
 */
import { spawn } from 'node:child_process'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { detalle, dormir, emulador, mandar, navegador, pagina, preguntar, PUERTO, URL_ } from './comun.mjs'
import { enlace } from './enlace.mjs'
import { diaInventado, ventana } from './ventana.mjs'

let mal = 0
const di = (quien) => (que, ok, extra = '') => { if (!ok) mal++; console.log(`${ok ? '  bien' : '  MAL '} ${quien}: ${que}${extra !== '' ? ` (${extra})` : ''}`) }
const hasta = async (f, ms = 4000) => { const t = performance.now(); for (;;) { const v = await f(); if (v) return Math.round(performance.now() - t) || 1; if (performance.now() - t > ms) return 0; await dormir(25) } }
const maniana = new Date(Date.now() + 86_400_000 - 4 * 3_600_000).toISOString().slice(0, 10)
const INICIO = { fallas: [], nubes: 0.1, redPresente: true, velocidad: 1, pausado: false }
const minutoDe = (iso) => { const d = new Date(Date.parse(iso) - 4 * 3_600_000); return d.getUTCHours() * 60 + d.getUTCMinutes() }
const centro = async (l) => { const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2] }
const ficha = (p) => p.locator('dialog.hoja[open]')

async function raton(nav) {
  const planta = 'casa-hibrida', ok = di('ratón')
  await mandar(planta, { ...INICIO, hora: `${maniana}T14:00:00Z` })
  const { p, ctx, malas } = await pagina(nav, 'portatil', planta)
  await dormir(1200)
  const sol = p.locator('.mando [role=slider]'), antes = minutoDe((await detalle(planta)).hora), [x, y] = await centro(sol)
  await p.mouse.move(x, y); await p.mouse.down()
  for (let i = 1; i <= 12; i++) { await p.mouse.move(x + i * 12, y); await dormir(16) }
  ok('la planta va detrás del sol mientras se arrastra', await hasta(async () => minutoDe((await detalle(planta)).hora) > antes + 60, 1200))
  await p.mouse.up(); await dormir(900)
  const despues = minutoDe((await detalle(planta)).hora), visto = Number(await sol.getAttribute('aria-valuenow'))
  ok('al soltarlo, ahí se queda', despues > antes + 120 && Math.abs(visto - despues) <= 1, `de ${antes} a ${despues}, en pantalla ${visto}`)

  const bomba = p.locator('.aparato', { hasText: 'Bomba de agua' }), casa = async () => (await detalle(planta)).casa.recibe
  const w0 = await casa(); await bomba.click()
  ok('encender la bomba se ve', await hasta(() => bomba.getAttribute('aria-checked').then((v) => v === 'true')), `${Math.round((await casa()) - w0)} W más`)
  await p.locator('.cuchilla').click()
  const ms = await hasta(() => p.locator('.calle').innerText().then((t) => t.includes('Sin red')))
  ok('cortar la luz se ve al momento', ms && ms < 400, `${ms} ms`)
  await p.locator('.cuchilla').click()
  await p.locator('.nubes input').fill('90')
  ok('las nubes llegan a la planta', await hasta(async () => (await detalle(planta)).clima.nubes > 0.85))
  await p.getByRole('radio', { name: '10 min/s' }).click()
  ok('acelerar', await hasta(async () => (await detalle(planta)).velocidad === 600))
  await p.getByRole('button', { name: 'Pausar' }).click()
  ok('pausar', await hasta(async () => (await detalle(planta)).pausado))
  await p.getByRole('button', { name: 'Seguir' }).click()
  await p.getByRole('radio', { name: 'Normal' }).click()

  // La falla se provoca con un clic y se lee en el cable, en una trama que pasó por el puerto.
  await mandar(planta, { nubes: 0.1, hora: `${maniana}T16:00:00Z` })
  await p.getByRole('button', { name: 'Provocar' }).click()
  await p.getByRole('switch', { name: 'Fuga a tierra' }).click()
  ok('la fuga para el inversor', await hasta(() => p.locator('.inversor').innerText().then((t) => t.includes('En falla'))))
  await p.locator('.boton-cable').click()
  const averia = p.locator('.lecturas li[data-mal]').first()
  ok('y el cable lo cuenta, lo primero de la lista', await hasta(async () => (await averia.count()) > 0, 12_000), (await averia.innerText().catch(() => '')).replace(/\s+/g, ' '))
  await averia.hover()
  ok('señalar una lectura enciende sus bytes', await hasta(async () => (await p.locator('.bytes [data-vivo]').count()) >= 2))
  await p.locator('.bytes [data-grupo=paneles]').first().hover()
  ok('señalar un byte enciende su lectura', await hasta(async () => (await p.locator('.lecturas li[data-vivo]').count()) === 1))
  await p.getByRole('radio', { name: 'Bin' }).click()
  ok('los bytes se leen en binario', /^[01]{8}$/.test((await p.locator('.bytes code span').first().innerText()).trim()))
  await p.getByRole('radio', { name: 'Hex' }).click()
  await p.getByRole('button', { name: 'Congelar' }).click()
  const quieta = async () => p.locator('.lupa').innerText(), q0 = await quieta(); await dormir(2500)
  ok('congelada no se mueve', (await quieta()) === q0)
  await p.locator('.lona [role=slider], .lona').first().focus(); await p.keyboard.press('ArrowLeft'); await dormir(200)
  ok('y se vuelve atrás de una en una', (await quieta()) !== q0, `${q0.replace(/\s+/g, ' ')} → ${(await quieta()).replace(/\s+/g, ' ')}`)
  await p.getByRole('button', { name: 'Volver al directo' }).click()
  const antesA = (await p.locator('.panel-cable').boundingBox()).width, [jx, jy] = await centro(p.locator('.junta'))
  await p.mouse.move(jx, jy); await p.mouse.down(); await p.mouse.move(jx - 120, jy, { steps: 6 }); await p.mouse.up(); await dormir(200)
  const ahoraA = (await p.locator('.panel-cable').boundingBox()).width
  ok('el panel del cable se estira hasta donde cabe la planta', ahoraA > antesA + 60 && p.viewportSize().width - ahoraA >= 899, `de ${antesA} a ${ahoraA}`)
  await p.locator('.panel-cable').getByRole('button', { name: 'Cerrar' }).click()
  await p.getByRole('button', { name: 'Provocar' }).click()
  await p.getByRole('button', { name: 'Todo normal' }).click()
  ok('todo normal', await hasta(async () => { const d = await detalle(planta); return !d.fallas.length && d.mandos.nubes === null && d.red.presente && d.casa.aparatos.every((a) => a.mano === null) }))
  await p.keyboard.press('Escape')
  await p.locator('.sitio').click()
  await ficha(p).getByRole('radio', { name: /Deye/ }).click()
  ok('cambiar de marca', await hasta(async () => (await detalle(planta)).combinacion === 'deye', 8000), (await detalle(planta)).modelo)
  await ficha(p).getByRole('radio', { name: 'Casa' }).click()
  await ficha(p).getByRole('radio', { name: /Huawei/ }).click()
  ok('cambiar de planta', await hasta(() => p.title().then((t) => t.includes('Casa'))))
  ok('sin errores en la página', !malas.length, malas.join(' | '))
  await ctx.close()
}

async function dedo(nav) {
  const planta = 'casa-deye', ok = di('dedo')
  await mandar(planta, { ...INICIO, hora: `${maniana}T14:00:00Z` })
  const { p, ctx, malas } = await pagina(nav, 'telefono', planta), cdp = await ctx.newCDPSession(p)
  await dormir(1200)
  const toque = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  const deslizar = async (x, y, dx, dy) => { await toque('touchStart', x, y); for (let i = 1; i <= 10; i++) { await toque('touchMove', x + (dx * i) / 10, y + (dy * i) / 10); await dormir(16) } await toque('touchEnd') }
  const antes = minutoDe((await detalle(planta)).hora), [x, y] = await centro(p.locator('.mando [role=slider]'))
  await deslizar(x, y, 70, 4); await dormir(900)
  const despues = minutoDe((await detalle(planta)).hora)
  ok('arrastrar el sol mueve la hora', despues > antes + 150, `de ${antes} a ${despues}`)

  const alto = p.viewportSize().height, abajo = await p.evaluate(() => ({ casa: document.querySelector('.casa').getBoundingClientRect().bottom, muelle: document.querySelector('.muelle').getBoundingClientRect().top, todo: document.documentElement.scrollHeight }))
  ok('toda la energía se ve sin deslizar', abajo.casa <= abajo.muelle + 1, `la casa acaba en ${Math.round(abajo.casa)} y los mandos empiezan en ${Math.round(abajo.muelle)}; ${(abajo.todo / alto).toFixed(2)} pantallas en total`)
  await deslizar(200, 640, 0, -420); await dormir(1100)
  ok('deslizar hacia arriba baja por la sala', (await p.evaluate(() => scrollY)) > 150)
  const tapa = await p.evaluate(() => { const m = document.querySelector('.muelle').getBoundingClientRect(), u = [...document.querySelectorAll('.aparatos button')].at(-1).getBoundingClientRect(); return { ultimo: u.bottom, muelle: m.top } })
  ok('al final, los mandos no tapan ningún aparato', tapa.ultimo <= tapa.muelle, `${Math.round(tapa.ultimo)} de ${Math.round(tapa.muelle)}`)
  const tele = p.locator('.aparatos button', { hasText: 'Televisión' }), v = await tele.getAttribute('aria-checked')
  await tele.tap()
  ok('un toque cambia un aparato', await hasta(() => tele.getAttribute('aria-checked').then((a) => a !== v)))
  await mandar(planta, { redPresente: true }); await dormir(500) // a esa hora la planta puede tener su propio apagón
  await p.locator('.muelle').getByRole('switch', { name: 'Red eléctrica' }).tap()
  ok('cortar la luz con el pulgar', await hasta(async () => !(await detalle(planta)).red.presente))
  await p.locator('.muelle').getByRole('switch', { name: 'Red eléctrica' }).tap()

  await p.evaluate(() => scrollTo(0, 0)); await dormir(400)
  await p.locator('[data-pieza=bateria]').tap()
  ok('tocar la batería la abre', await hasta(() => ficha(p).isVisible()))
  await dormir(700)
  const techo = async () => (await ficha(p).boundingBox())?.y ?? alto, altura = () => ficha(p).getAttribute('data-altura'), quieta = async () => { let y = await techo(); return hasta(async () => { const z = y; await dormir(60); y = await techo(); return Math.abs(z - y) < 0.5 }) }
  await quieta(); const y0 = await techo()
  ok('sale a media altura, con la casa a la vista', (await altura()) === 'media' && y0 > alto * 0.4, `empieza en ${Math.round(y0)} de ${alto}`)
  await deslizar(200, y0 + 260, 0, -260); await quieta()
  const y1 = await techo(), baja = () => p.evaluate(() => document.querySelector('.hoja .cuerpo').scrollTop)
  ok('tirando de lo que lleva dentro, se abre entera sin desplazarlo', (await altura()) === 'entera' && y1 < alto * 0.1 && (await baja()) < 2, `empieza en ${Math.round(y1)}`)
  await deslizar(200, 600, 0, -240); await dormir(700)
  const corrido = await baja(); await deslizar(200, 400, 0, 60); await dormir(700)
  ok('entera, el dedo desplaza lo que lleva', corrido > 120 && (await baja()) < corrido && Math.abs((await techo()) - y1) < 2, `${Math.round(corrido)} px`)
  await p.locator('.tirador').tap(); await quieta()
  ok('el asa la baja a media altura', (await altura()) === 'media' && Math.abs((await techo()) - y0) < 4)
  const [hx, hy] = await centro(ficha(p).locator('h2'))
  await deslizar(hx, hy, 0, 260)
  ok('y se baja con el dedo', await hasta(async () => !(await ficha(p).count())))
  const donde = () => p.evaluate(() => [location.href, !!history.state?.['electsun-hoja']].join())
  await hasta(async () => (await donde()).endsWith('false')); const sitio = await donde()
  await p.locator('[data-pieza=inversor]').tap(); await hasta(async () => (await donde()).endsWith('true')); await dormir(400)
  await p.evaluate(() => history.back())
  ok('el botón Atrás la cierra y no se va de la consola', (await hasta(async () => !(await ficha(p).count()))) && (await donde()) === sitio)
  await p.locator('.muelle .hora').tap(); await dormir(700)
  const tira = p.locator('.tira-dia input'), b = await tira.boundingBox(), h0 = minutoDe((await detalle(planta)).hora)
  await deslizar(b.x + b.width * 0.5, b.y + b.height / 2, b.width * 0.3, 0); await dormir(900)
  ok('la hora se elige en la tira del día', Math.abs(minutoDe((await detalle(planta)).hora) - 0.8 * 1440) < 60, `de ${h0} a ${minutoDe((await detalle(planta)).hora)}`)
  await p.keyboard.press('Escape'); await dormir(500)

  await preguntar(planta, true)
  await p.getByRole('button', { name: 'El cable', exact: true }).tap()
  ok('el cable llena la pantalla', await hasta(async () => { const c = await ficha(p).boundingBox(); return c && c.width === p.viewportSize().width && c.height >= alto - 1 }))
  await hasta(async () => (await p.locator('.lectura').count()) > 5, 12_000); await dormir(1500)
  await p.locator('.lectura').nth(2).tap()
  ok('tocar una lectura enciende sus bytes', await hasta(async () => (await p.locator('.bytes [data-vivo]').count()) >= 2))
  await p.locator('.fijar').nth(4).tap()
  ok('fijar una lectura', await hasta(async () => (await p.locator('.fijar').nth(4).getAttribute('aria-pressed')) === 'true'))
  await p.getByRole('radio', { name: 'Mapa' }).tap()
  ok('el mapa enseña las zonas leídas', await hasta(async () => (await p.locator('.mapa li').count()) > 1))
  await p.getByRole('button', { name: 'Cerrar' }).tap(); await dormir(500)
  await preguntar(planta, false)

  // Los botones chicos agrandan su zona de toque por fuera de lo que se ve.
  const chicos = await p.evaluate(() => [...document.querySelectorAll('button, [role=radio], [role=switch], input')].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').map((e) => { const r = e.getBoundingClientRect(), a = getComputedStyle(e, '::before'), m = a.position === 'absolute' && a.content !== 'none' ? -parseFloat(a.top) || 0 : 0; return [e.getAttribute('aria-label') || e.textContent, r.width + m * 2, r.height + m * 2] }).filter(([, w, h]) => h < 43.5 || w < 43.5).map(([n, w, h]) => `${n} ${Math.round(w)}×${Math.round(h)}`))
  ok('todo lo que se toca mide 44 px', !chicos.length, chicos.join(', '))
  ok('nada se sale de ancho', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))

  // El teléfono se bloquea un rato y vuelve: la conexión vieja no sirve.
  const reloj = () => p.locator('.reloj b, .muelle .hora b').first().innerText()
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { get: () => true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')) })
  await mandar(planta, { hora: `${maniana}T20:30:00Z` }); await dormir(1500)
  const dormida = await reloj()
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { get: () => false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')) })
  const tarda = await hasta(async () => (await reloj()) !== dormida && (await reloj()).startsWith('4:3'), 5000)
  ok('al volver de segundo plano se pone al día sola', tarda, `${tarda} ms`)
  await ctx.setOffline(true); await dormir(300); await ctx.setOffline(false)
  ok('y tras perder la red', await hasta(async () => !(await p.locator('.consola[data-cortada]').count()), 9000))
  const propias = malas.filter((m) => !/ERR_INTERNET_DISCONNECTED|ERR_NETWORK/.test(m))
  ok('sin errores en la página', !propias.length, propias.join(' | '))
  await ctx.close()
}

async function teclado(nav) {
  const planta = 'casa-inyeccion', ok = di('teclado')
  await mandar(planta, { ...INICIO, hora: `${maniana}T15:00:00Z` })
  const { p, ctx, malas } = await pagina(nav, 'portatil', planta, { reducedMotion: 'reduce' })
  await dormir(1000)
  const foco = () => p.evaluate(() => { const e = document.activeElement, c = getComputedStyle(e), t = e.closest('.asa') ? getComputedStyle(e.closest('.asa'), '::before') : null, l = e.closest('.barra'); return { cuerpo: e === document.body, n: e.getAttribute('aria-label') || e.textContent, p: e.dataset.pieza ?? null, r: e.getAttribute('role'), marca: c.outlineStyle !== 'none' || (t && t.opacity !== '0') || (l && getComputedStyle(l).outlineStyle !== 'none') } })
  const vistos = []
  for (let i = 0; i < 44; i++) { await p.keyboard.press('Tab'); await dormir(20); const f = await foco(); if (f.cuerpo) break; if (vistos.some((v) => v.n === f.n && v.r === f.r)) break; vistos.push(f) }
  ok('con Tab se llega a todo', ['string0', 'inversor', 'calle', 'link'].every((x) => vistos.some((v) => v.p === x)) && ['Nubes', 'Hora de la planta', 'El cable'].every((n) => vistos.some((v) => v.n === n)), `${vistos.length} paradas`)
  ok('y siempre se ve dónde está', vistos.every((v) => v.marca), vistos.filter((v) => !v.marca).map((v) => v.n).join(', '))
  const sol = p.locator('.mando [role=slider]'), antes = minutoDe((await detalle(planta)).hora)
  await sol.focus(); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('PageUp'); await dormir(900)
  const despues = minutoDe((await detalle(planta)).hora)
  ok('las flechas mueven la hora', Math.abs(despues - antes - 90) <= 1, `de ${antes} a ${despues}`)
  const inversor = p.locator('[data-pieza=inversor]')
  await inversor.focus(); await p.keyboard.press('Enter')
  ok('Intro abre el inversor', await hasta(() => ficha(p).isVisible()))
  await p.keyboard.press('Escape')
  ok('Esc lo cierra y devuelve el foco', await hasta(async () => (await foco()).p === 'inversor'))
  await p.locator('.cuchilla').focus(); await p.keyboard.press('Space')
  ok('la barra corta la luz', await hasta(async () => !(await detalle(planta)).red.presente))
  await p.keyboard.press('Space')
  await p.locator('.sitio').focus(); await p.keyboard.press('Enter'); await dormir(300)
  ok('el selector atrapa el foco', await p.evaluate(() => document.activeElement.closest('dialog') !== null))
  await p.keyboard.press('Escape')
  // Movimiento reducido: el agua está quieta y por el cable no corre nada.
  await preguntar(planta, true); await dormir(1500)
  const cuadros = await p.evaluate(() => new Promise((ok) => { let n = 0; const gl = document.querySelector('.sala canvas').getContext('webgl2'), d = gl.drawArrays.bind(gl); gl.drawArrays = (...a) => { n++; d(...a) }; setTimeout(() => ok(n), 1500) }))
  ok('con movimiento reducido el agua no corre', cuadros < 60, `${cuadros} dibujos en 1.5 s`)
  ok('ni pasan luces por el cable', (await p.locator('.hilo-datos circle').count()) === 0)
  await preguntar(planta, false)
  ok('sin errores en la página', !malas.length, malas.join(' | '))
  await ctx.close()
}

/** Un solo estado en la tarjeta, la ficha y la trama; nada cortado ni fuera de su tarjeta, en cada tamaño, de día y de noche. */
const cortados = (p) => p.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => {
  if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || !e.getClientRects().length || e.closest('.solo-voz, .ruedas, .barra-chica, .frase:not([data-tono=aviso], [data-tono=urgente]), .barra, style, script')) return false
  const c = getComputedStyle(e), r = document.createRange(); r.selectNodeContents(e)
  const letra = r.getBoundingClientRect(), caja = e.closest('.pieza, .aparatos button, .muelle button, .sitio, .bt')?.getBoundingClientRect()
  return /(…|\.\.\.)$/.test(e.textContent.trim()) || (c.overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1) || letra.right > innerWidth + 1 || (caja && (letra.left < caja.left - 1 || letra.right > caja.right + 1 || letra.bottom > caja.bottom + 1))
}).map((e) => `${e.textContent.trim().slice(0, 40)} [${e.closest('.pieza, .aparatos button, .muelle button, .sitio, .bt')?.className}]`))
async function estados(nav, cual) {
  const ok = di('estado')
  for (const [planta, cuando, x] of [['casa-hibrida', 'de día', '15:20'], ['casa-hibrida', 'en reposo', '08:40'], ['casa-deye', 'de noche', '08:40'], ['casa-inyeccion', 'de día', '16:30'], ['casa-inyeccion', 'dormida', '02:10']].filter(([pl]) => !cual || pl === cual)) {
    await mandar(planta, { ...INICIO, hora: `${maniana}T${x}:00Z` }); await preguntar(planta, true)
    await Promise.all(['portatil', 'tableta', 'pie', 'movil', 'chico', 'acostado'].map(async (t) => {
      const { p, ctx, malas } = await pagina(nav, t, planta), donde = `${planta} ${cuando}, ${t}`
      await dormir(1500)
      const malos = await cortados(p)
      ok(`${donde}: nada cortado`, !malos.length, malos.join(' | '))
      ok(`${donde}: cabe a lo ancho`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && (await p.evaluate(() => innerWidth)) === p.viewportSize().width)
      const tarjeta = (await p.locator('.inversor .palabra, .inversor [data-estado]').first().innerText()).trim()
      await p.locator('[data-pieza=inversor]').click(); await ficha(p).waitFor(); await dormir(400)
      let dice = ''
      await hasta(async () => (dice = (await ficha(p).innerText()).replace(/\s+/g, ' ')).includes(tarjeta), 2500)
      await p.keyboard.press('Escape'); await dormir(400)
      await p.getByRole('button', { name: 'El cable', exact: true }).click()
      const fila = p.locator('.lecturas li[data-clave="inversor.estado"] .lectura > b')
      if (tarjeta !== 'En reposo') await fila.waitFor({ timeout: 15_000 }).catch(() => {})
      const cable = (await fila.count()) ? (await fila.innerText()).trim() : 'no salió'
      ok(`${donde}: un solo estado`, dice.includes(tarjeta) && (cable === tarjeta || (tarjeta === 'En reposo' && cable === 'no salió')), `«${tarjeta}», cable «${cable}», ficha «${dice.slice(0, 60)}»`)
      ok(`${donde}: sin errores`, !malas.length, malas.join(' | '))
      await ctx.close()
    }))
    await preguntar(planta, false)
  }
}

/** La planta «Real», con una ventana de mentira: cada momento se ve, y no hay nada que toque el inversor. */
async function real(nav, falsa) {
  await Promise.all([porCable(nav, falsa).then(() => porRadio(nav, falsa)), sinTocar()])
}
async function sinTocar() {
  const ok = di('real')
  for (const [ruta, o] of [['', { method: 'POST', body: '{"redPresente":false}' }], ['/lector', { method: 'POST', body: '{"activo":true}' }], ['/dia', { method: 'POST', body: '{}' }]]) { const r = await fetch(`${URL_}/plantas/real${ruta}`, o); ok(`la API no deja tocarla (POST ${ruta || '/'})`, r.status === 405, r.status) }
}
const MANDOS = '[role=switch], input:not([aria-label="Hora del día"]), .cuchilla, .provoca, .mando'
async function porCable(nav, falsa) {
  const ok = di('real, por cable'), { p, ctx, malas } = await pagina(nav, 'telefono', 'real'), pone = async (f, ms = 500) => { falsa.poner(f); await dormir(ms) }
  const titulo = () => p.locator('.fase b').innerText()
  for (const [f, t] of [['sin_adaptador', 'Falta el adaptador'], ['oyendo', 'Oyendo el cable'], ['cable_ocupado', 'Cable ocupado'], ['no_contesta', 'Sin respuesta'], ['desconocido', 'Equipo no reconocido'], ['dormido', 'En reposo hasta que salga el sol']]) { await pone(f); ok(`${f}: se dice y nada se inventa`, (await titulo()) === t && (await p.locator('.pieza:not(.link):not([data-espera])').count()) === 0 && !(await p.getByLabel('La casa, en dibujo').count())) }
  await pone('buscando', 8500)
  ok('buscando: las velocidades salen de lo que pregunta', (await p.locator('.dial li').allInnerTexts()).join() === '9600,19200,115200')
  await pone('leyendo', 1500)
  ok('al reconocerlo aparece su marca y se encienden las tarjetas', (await p.locator('.sitio').innerText()).includes('Luxpower') && !(await p.locator('.pieza[data-espera]').count()) && (await p.locator('.string').count()) === 2)
  ok('lo que solo está documentado va marcado', (await p.locator('.sala .dudoso').count()) >= 5)
  ok('no hay ningún mando', !(await p.locator(MANDOS).count()))
  await p.locator('.link').tap(); await dormir(500)
  ok('ni en la ficha del Link', !(await ficha(p).locator(MANDOS).count()) && /electsun-rs485/.test(await ficha(p).innerText()) && !(await p.getByText('Leer desde aquí').count()))
  await p.keyboard.press('Escape')
  await pone('viejo')
  ok('lo viejo se ve viejo, con su edad', (await p.locator('.pieza[data-vieja]').count()) >= 5 && (await p.locator('.bateria').innerText()).includes('14 min'))
  ok('sin errores en la página', !malas.length, malas.join(' | '))
  await ctx.close()
}
/** La curva del día con el dedo: los mismos gestos que en la app. */
async function curvaConElDedo(p, ctx, ok) {
  const cdp = await ctx.newCDPSession(p), toca = (type, ...x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x.map(([x, y], id) => ({ x, y, id })) })
  const centra = async () => { await p.locator('.toca').evaluate((e) => e.scrollIntoView({ block: 'center' })); await dormir(500) }; await centra()
  const b = await p.locator('.toca').boundingBox(), y = b.y + b.height / 2, en = (u) => b.x + b.width * u, entera = async () => !(await p.locator('.tramo').count()), dicho = async () => (await p.locator('.tramo').getAttribute('aria-label')).replace(/\. .*/, '')
  // El día inventado empieza a las 7:42 am: según la hora a la que se pruebe, abre entero o ya acercado.
  if (!(await entera())) { await p.locator('.tramo').tap(); await hasta(entera) }
  const horas = () => p.locator('.horas-dia small').allInnerTexts().then((x) => x.join()), dia = await horas(), arriba = () => p.evaluate(() => scrollY)
  await toca('touchStart', [en(0.4), y], [en(0.55), y]); for (let i = 1; i <= 8; i++) { await toca('touchMove', [en(0.4 - 0.03 * i), y], [en(0.55 + 0.03 * i), y]); await dormir(16) } await toca('touchEnd'); await dormir(300)
  const uno = await dicho()
  ok('dos dedos la acercan', !(await entera()) && (await horas()) !== dia, uno)
  await toca('touchStart', [en(0.7), y]); for (let i = 1; i <= 8; i++) { await toca('touchMove', [en(0.7 - 0.05 * i), y]); await dormir(16) } await dormir(120); await toca('touchEnd'); await dormir(300)
  ok('acercada, un dedo la corre', (await dicho()) !== uno && !(await entera()), await dicho())
  await toca('touchStart', [en(0.5), y]); await dormir(420); ok('y quieto, lee la hora', await p.locator('.hora-dia').isVisible()); await toca('touchEnd')
  const s0 = await arriba(); await toca('touchStart', [en(0.5), y]); for (let i = 1; i <= 10; i++) { await toca('touchMove', [en(0.5), y + 14 * i]); await dormir(16) } await toca('touchEnd'); await dormir(500)
  ok('de arriba abajo se sigue moviendo la página', (await arriba()) < s0 - 60, `${Math.round(s0 - (await arriba()))} px`)
  await centra(); const c = await p.locator('.toca').boundingBox(), cy = c.y + c.height / 2; for (let i = 0; i < 2; i++) { await toca('touchStart', [en(0.5), cy]); await dormir(40); await toca('touchEnd'); await dormir(90) }
  ok('el doble toque vuelve al día entero', await hasta(entera))
  await p.evaluate(() => scrollTo(0, 0)); await dormir(300)
}
/** Un Link por Bluetooth que cuenta su enlace, como el de la casa. */
async function porRadio(nav, falsa) {
  const ok = di('real, por Bluetooth')
  falsa.poner('radio leyendo'); await hasta(async () => (await (await fetch(`${URL_}/lugares`)).json()).real?.leyendo, 9000)
  const { p, ctx, malas } = await pagina(nav, 'telefono', ''), sala = () => p.locator('.consola').innerText()
  ok('con un Link leyendo, abre en la de verdad y con su nombre', await hasta(async () => (await p.locator('.sitio').innerText()).includes('Casa de prueba')) && await p.locator('.sitio .de-verdad').isVisible())
  ok('la casa dibujada no trae aparatos que no se leen', await p.getByLabel('La casa, en dibujo').isVisible() && !/nevera|aire|bomba|calentador/i.test(await sala()) && !(await p.locator('.aparato, .aparatos').count()))
  const vatios = () => p.locator('.string').first().innerText(), uno = await vatios()
  ok('lo que llega se pinta solo', await hasta(async () => (await vatios()) !== uno, 15_000))
  ok('voltios y amperios en cada entrada', /\d V\s+[\d.]+ A/.test(await vatios()), (await vatios()).replace(/\s+/g, ' '))
  ok('una boca vacía no es un grupo de paneles', (await p.locator('.string').count()) === 2)
  ok('sin cable entre el Link y el inversor', await p.locator('.sala .hilo-datos[data-radio]').count() === 1)
  ok('el gasto de hoy lleva «≈»', (await p.locator('.hoy-movil').innerText()).includes('≈'))
  const curva = () => p.locator('.hoy-movil svg path').evaluateAll((x) => Math.max(0, ...x.map((e) => e.getAttribute('d')?.length ?? 0)))
  const larga = await curva(); await p.reload(); await p.waitForSelector('.hoy-movil svg path', { state: 'attached' })
  ok('recargar no borra la curva', larga > 60 && await hasta(async () => (await curva()) >= larga * 0.9), larga)

  await curvaConElDedo(p, ctx, ok)
  await p.locator('[data-pieza=link]').tap(); await ficha(p).waitFor()
  const dice = async () => (await ficha(p).innerText()).replace(/\s+/g, ' ').replaceAll(' , sin verificar', ''), barras = () => p.locator('.tira-vueltas i').last().getAttribute('style')
  ok('la señal, con palabras', /Buena.*−67/.test(await dice()))
  const antes = await p.locator('.pie-vueltas').innerText(), b = await barras()
  ok('la gráfica se mueve con cada vuelta', await hasta(async () => (await p.locator('.pie-vueltas').innerText()) !== antes || (await barras()) !== b, 8000))
  ok('cómo va, y la máquina que hace de Link', /Conectado desde.*Cortes 2.*Preguntas 5,684.*En cola 0/.test(await dice()) && /Procesador 18%.*Temperatura 58 °C/.test(await dice()))
  ok('lo que no usa se apaga en el dibujo', (await p.locator('.llamada[data-apagada], [data-apagada]').count()) >= 3 && /RS485 Sin usar/.test(await dice()))
  falsa.poner('radio leyendo', { dbm: -91 }); ok('al alejarlo cambia', await hasta(async () => /Justa.*−91/.test(await dice())))
  falsa.poner('radio leyendo', { cuenta: false }); ok('un Link de antes no lo cuenta y la ficha sigue', await hasta(async () => !(await p.locator('.senal').count()) && await ficha(p).locator('.pulso').isVisible()) && !/Procesador/.test(await dice()))
  await p.keyboard.press('Escape'); falsa.poner('radio leyendo')
  await p.getByRole('button', { name: 'El Bluetooth', exact: true }).tap(); await ficha(p).waitFor()
  ok('las preguntas y respuestas, traducidas', /Bluetooth/.test(await dice()) && await hasta(async () => (await p.locator('.lecturas li').count()) >= 4, 9000), (await p.locator('.lecturas li').first().innerText().catch(() => '')).replace(/\s+/g, ' '))
  await p.keyboard.press('Escape'); await dormir(400)

  // La batería dando luz: el cable corre hacia el inversor, la frase lo dice y el porcentaje baja.
  falsa.poner('radio leyendo descarga')
  const soc = async () => Number(/(\d+)\s*%/.exec(await p.locator('.bateria').innerText())?.[1])
  ok('al descargar se dice en el inversor y en la batería', await hasta(async () => /Usando la batería/.test(await p.locator('.inversor').innerText()) && /[1-9]/.test(await p.locator('.bateria .dicho > small').innerText()), 6000), (await p.locator('.bateria').innerText()).replace(/\s+/g, ' '))
  const s0 = await soc(); ok('y el porcentaje baja', await hasta(async () => (await soc()) < s0, 12_000), `${s0} → ${await soc()}`)
  await p.locator('[data-pieza=bateria]').tap(); await ficha(p).waitFor()
  ok('la batería por dentro: guardado, celdas, límites y siempre', /≈ [\d.]+ ?kWh.*≈ \d+ (h|min) con los .* de la casa, hasta el 10%.*Corte 47\.5 V.*Tope 58\.4 V.*11 mV.*30 a 33 °C.*Ciclos completos ≈ 81.*4,321 h/.test(await dice()), (await dice()).slice(0, 300))
  await p.keyboard.press('Escape'); falsa.poner('radio leyendo apagon')
  ok('un apagón, con su triángulo', await hasta(async () => /Sin red/.test(await p.locator('.calle').innerText()) && await p.locator('.inversor .chapa[data-tono=aviso]').count() === 1, 6000))
  falsa.poner('radio leyendo falla')
  ok('una falla, con su círculo', await hasta(async () => await p.locator('.inversor .chapa[data-tono=mal]').count() === 1, 6000))
  await dormir(300)

  falsa.poner('radio mudo')
  ok('si se calla se dice, y lo último se apaga', await hasta(async () => /Última lectura, hace 14 min/.test(await sala()) && /Sin lecturas/.test(await sala())) && await p.locator('.consola[data-mudo]').count() === 1 && (await p.locator('.pieza[data-vieja]').count()) >= 5)
  falsa.poner('radio leyendo')
  await p.locator('.sitio').tap(); await ficha(p).waitFor()
  ok('en el selector, la real va la primera y las demás dicen que son simuladas', await ficha(p).evaluate((x) => { const r = x.querySelector('.de-verdad-elegir'), s = [...x.querySelectorAll('*')].find((e) => e.childElementCount === 0 && /Simulada/.test(e.textContent)); return !!r && !!s && !!(r.compareDocumentPosition(s) & 4) }))
  await ficha(p).getByRole('radio', { name: 'Casa' }).tap(); await ficha(p).locator('.combinaciones [role=radio]').first().tap(); await dormir(1500)
  ok('y la simulada lo lleva escrito arriba', await p.locator('.sitio .simulada').isVisible())
  await p.goto(URL_); await p.waitForSelector('.sala')
  ok('si se eligió otra, se respeta', await hasta(async () => !(await p.locator('.sitio').innerText()).includes('Casa de prueba')))
  ok('sin errores en la página', !malas.length, malas.join(' | '))
  await ctx.close()

  // La ventana partida del teléfono: la barra no tapa lo que se lee.
  const q = await pagina(nav, 'movil', 'real', { viewport: { width: 390, height: 400 } })
  await dormir(1500); await q.p.locator('.sala .casa').scrollIntoViewIfNeeded(); await q.p.mouse.wheel(0, 320); await dormir(900)
  const [muelle, casa] = await Promise.all([q.p.locator('.muelle').boundingBox(), q.p.locator('.sala .casa').boundingBox()])
  ok('con la ventana partida, la barra se aparta al bajar', muelle.y >= 396 || casa.y + casa.height <= muelle.y, `barra en ${Math.round(muelle.y)}`)
  await q.ctx.close()
}

/** El WeCo XTS: sus avisos por código, los males de su batería y el Bluetooth simulado. */
async function xts(nav) {
  const planta = 'casa-hibrida', ok = di('xts')
  await mandar(planta, { ...INICIO, hora: `${maniana}T15:00:00Z`, combinacion: 'weco' }); await hasta(async () => (await detalle(planta)).combinacion === 'weco', 15_000)
  await mandar(planta, { ...INICIO, hora: `${maniana}T15:00:00Z` })
  const { p, ctx, malas } = await pagina(nav, 'telefono', planta), dice = async () => (await ficha(p).innerText()).replace(/\s+/g, ' '), sw = (name) => ficha(p).getByRole('switch', { name }), chapa = (t) => p.locator(`.inversor .chapa[data-tono=${t}]`).count(), luz = (l) => p.locator(`.inversor [data-capa=${l}]`)
  const abre = async (x) => { await p.keyboard.press('Escape'); await dormir(300); await p.locator(`[data-pieza=${x}]`).tap(); await ficha(p).waitFor(); await dormir(500); const asa = p.getByRole('button', { name: 'Ver entera' }); if (await asa.count()) { await asa.tap(); await dormir(500) } }, provoca = async () => { await p.keyboard.press('Escape'); await dormir(300); await p.getByRole('button', { name: /^Provocar/ }).tap(); await ficha(p).waitFor() }
  ok('trabajando, verde y sin marca', await hasta(async () => await luz('luz-bien').count() === 1) && !(await p.locator('.inversor .chapa').count()))
  await provoca(); await ficha(p).getByRole('button', { name: 'Por código' }).tap()
  await sw('Ventilador anormal, aviso C8').tap()
  ok('un aviso: triángulo y luz roja que parpadea', await hasta(async () => (await chapa('aviso')) === 1 && await luz('luz-aviso').getAttribute('data-ritmo') === 'igual'))
  await sw('Bus de continua desequilibrado o bajo, falla C9').tap()
  ok('una falla: círculo, luz fija y el inversor parado', await hasta(async () => (await chapa('mal')) === 1 && await luz('luz-falla').getAttribute('data-ritmo') === null && /En falla/.test(await p.locator('.inversor').innerText())))
  await abre('inversor'); ok('la ficha los nombra con su código', /Ventilador anormal C8/.test(await dice()) && /Bus de continua desequilibrado o bajo C9/.test(await dice()))
  await provoca(); await ficha(p).getByRole('button', { name: 'Todo normal' }).tap()
  ok('todo normal los apaga', await hasta(async () => !(await p.locator('.inversor .chapa').count()) && !(await detalle(planta)).codigos.length))
  await abre('inversor'); await ficha(p).getByRole('radio', { name: 'Automático' }).tap()
  ok('el modo de trabajo se cambia', await hasta(async () => (await detalle(planta)).modo.puesto === 'auto'))

  await mandar(planta, { modo: null, redPresente: false }); await abre('bateria')
  await sw('Celda desbalanceada').tap(); ok('una celda floja se separa y se marca', await hasta(() => ficha(p).locator('.celdas-dichas [data-mal]').count().then((n) => n === 1), 6000), (await ficha(p).locator('.celdas-dichas').innerText()).replace(/\s+/g, ' '))
  await sw('Celda desbalanceada').tap(); await sw('En el corte').tap(); ok('en el corte, la tensión llega abajo', await hasta(() => ficha(p).locator('.renglon[data-mal]').count().then((n) => n === 1), 6000), (await ficha(p).locator('.renglon').innerText()).replace(/\s+/g, ' '))
  await mandar(planta, { bateria: [], redPresente: true })

  await abre('link'); await ficha(p).getByRole('radio', { name: 'Bluetooth' }).tap()
  const t0 = performance.now(), lee = await hasta(async () => /Electsun Link Leyendo/.test(await dice()), 20_000)
  ok('por Bluetooth tarda en conectar lo que el de verdad', lee && performance.now() - t0 > 8000, `${(lee / 1000).toFixed(1)} s`)
  ok('cuenta su señal y sus vueltas, y no un servidor que no tiene', await hasta(async () => /dBm.*ms.*por pregunta/.test(await dice()), 8000) && !/Servidor|En cola|Sale por/.test(await dice()))
  ok('sin cable entre los dos', await p.locator('.sala .hilo-datos[data-radio]').count() === 1)
  await ficha(p).getByRole('button', { name: 'Cortar la conexión' }).tap()
  ok('al cortarlo se cae y lo cuenta', await hasta(async () => /Cortes 1/.test(await dice()), 6000))
  ok('y vuelve solo', await hasta(async () => /Electsun Link Leyendo/.test(await dice()) && (await detalle(planta)).radio.conectada, 25_000))
  await ficha(p).getByRole('radio', { name: 'Cable' }).tap(); ok('y de vuelta al cable', await hasta(async () => !(await detalle(planta)).radio.activa))
  ok('sin errores en la página', !malas.length, malas.join(' | '))
  await ctx.close()
}

/** Un Electsun Link de verdad leyendo la villa: lo que se le hace desde la consola le pasa a él. */
async function conLink(nav, en) {
  const planta = 'casa-hibrida', ok = di('link'), visto = async () => (await fetch(`${en.ventana(0)}/estado`)).json()
  await mandar(planta, { ...INICIO, hora: `${maniana}T15:00:00Z` })
  const { p, ctx, malas } = await pagina(nav, 'telefono', planta)
  const tarjeta = () => p.locator('.link').innerText()
  ok('la tarjeta dice lo que hace', await hasta(async () => (await tarjeta()).includes('Leyendo'), 15_000), (await tarjeta()).trim())
  await p.locator('.link').tap(); await ficha(p).waitFor()
  const dice = async () => (await ficha(p).innerText()).replace(/\s+/g, ' '), losa = (n) => ficha(p).getByRole('switch', { name: n })
  ok('la ficha, qué inversor reconoció', await hasta(async () => /Reconocido Luxpower/.test(await dice()) && /Servidor Conectado/.test(await dice())), (await dice()).slice(-260))
  await losa('Sin internet').tap()
  ok('sin internet, el Link guarda lo suyo', await hasta(async () => /Servidor Sin conexión/.test(await dice()) && (await visto()).servidor.enCola > 0, 20_000), `${(await visto()).servidor.enCola} en cola`)
  const antes = en.recibidas.length
  await losa('Sin internet').tap()
  ok('y al volver lo manda', await hasta(async () => { const { servidor: s } = await visto(); return s.conectado && s.enCola === 0 && en.recibidas.length > antes }, 25_000), `${en.recibidas.length - antes} mensajes`)
  await losa('Cable desconectado').tap()
  ok('el cable suelto se dice en la ficha', await hasta(async () => (await dice()).includes('Cable desconectado Simulado')))
  await dormir(3000); await losa('Cable desconectado').tap()
  const { buenas } = (await visto()).vueltas
  ok('y al enchufarlo vuelve a leer', await hasta(async () => (await visto()).vueltas.buenas > buenas, 25_000))
  await p.keyboard.press('Escape'); await dormir(500)
  await p.locator('.sitio').tap(); await ficha(p).getByRole('radio', { name: /Deye/ }).tap()
  const tarda = await hasta(async () => (await visto()).equipo?.marca === 'Deye', 60_000)
  ok('al cambiar el inversor, lo reconoce solo', tarda, `${(tarda / 1000).toFixed(0)} s`)
  ok('sin errores en la página', !malas.length, malas.join(' | '))
  await ctx.close()
}

/** Lo que se baja un teléfono la primera vez, por el mismo paso que usa el dueño. */
async function peso(nav) {
  const ok = di('peso'), paso = spawn(process.execPath, ['scripts/consola-tailscale.ts', String(PUERTO)], { cwd: fileURLToPath(new URL('../../../', import.meta.url)), env: { ...process.env, EMULADOR_PUERTO: String(PUERTO) }, stdio: ['ignore', 'pipe', 'pipe'] })
  let dijo = ''
  for (const s of [paso.stdout, paso.stderr]) s.on('data', (d) => (dijo += d))
  try {
    await hasta(() => /https?:\/\/\S+/.test(dijo) || paso.exitCode !== null, 8000)
    const url = /(https?:\/\/[^\s/]+)/.exec(dijo)?.[1]
    if (!url) return ok('el paso de Tailscale abre', false, dijo.trim().split('\n').slice(-2).join(' '))
    const { p, ctx, malas } = await pagina(nav, 'telefono', 'casa-hibrida', { url }), cdp = await ctx.newCDPSession(p)
    let bajado = 0; const por = {}
    await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
    const tipo = new Map()
    cdp.on('Network.responseReceived', (e) => tipo.set(e.requestId, e.type)); cdp.on('Network.loadingFinished', (e) => { bajado += e.encodedDataLength; const t = tipo.get(e.requestId) ?? '?'; por[t] = (por[t] ?? 0) + e.encodedDataLength })
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 90, downloadThroughput: 4e6 / 8, uploadThroughput: 2e6 / 8 })
    const t0 = performance.now(); await p.reload(); await p.waitForSelector('.sala'); const sale = performance.now() - t0; await dormir(6000)
    ok('la consola abre por el paso de Tailscale', await p.locator('.sala').isVisible(), `con 4 Mb/s y 90 ms se ve en ${(sale / 1000).toFixed(1)} s`)
    ok('primera carga', bajado < 3_000_000, `${(bajado / 1000).toFixed(0)} KB: ${Object.entries(por).map(([k, v]) => `${k} ${(v / 1000).toFixed(0)}`).join(', ')}`)
    ok('sin página segura también se copia', await p.evaluate(() => !isSecureContext), 'http')
    ok('sin errores en la página', !malas.length, malas.join(' | '))
    await ctx.close()
  } finally { paso.kill('SIGTERM') }
}

/** Milisegundos de procesador de todos los hilos, con precisión de nanosegundos. */
const cpuDe = (pid) => readdirSync(`/proc/${pid}/task`).reduce((s, t) => s + Number(readFileSync(`/proc/${pid}/task/${t}/schedstat`, 'utf8').split(' ')[0]) / 1e6, 0)
const medirPid = async (pid, ms) => { const a = cpuDe(pid); await dormir(ms); return ((cpuDe(pid) - a) / ms) * 100 }
async function gasto(nav, e) {
  const ok = di('gasto'), planta = 'casa-hibrida', solo = await medirPid(e.pid, 4000)
  ok('emulador sin nadie mirando', solo < 4, `${solo.toFixed(1)} % de un núcleo`)
  await mandar(planta, { ...INICIO, hora: `${maniana}T15:30:00Z` })
  const { p, ctx } = await pagina(nav, 'portatil', planta), cdp = await ctx.newCDPSession(p)
  await cdp.send('Performance.enable')
  const tareas = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration').value
  const medir = async () => { const a = await tareas(); await dormir(4000); return ((await tareas()) - a) / 4 * 100 }
  await dormir(3000)
  const viva = await medir(), mirando = await medirPid(e.pid, 3000)
  ok('página con la planta en marcha', viva < 40, `${viva.toFixed(1)} % de un núcleo; emulador ${mirando.toFixed(1)} %`)
  await mandar(planta, { pausado: true }); await dormir(1500)
  const parada = await medir()
  ok('página en pausa', parada < 6, `${parada.toFixed(1)} %`)
  await mandar(planta, { pausado: false }); await preguntar(planta, true); await dormir(500)
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { get: () => true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')) })
  await dormir(1000)
  const oculta = await medir()
  ok('página oculta', oculta < 2, `${oculta.toFixed(1)} %`)
  ok('y el lector calla solo', await hasta(async () => !(await detalle(planta)).lector, 10_000))
  await ctx.close()
}

const parte = process.argv[2], toca = (x) => !parte || parte === x, falsa = toca('real') ? await ventana(PUERTO + 2) : null, en = toca('link') ? await enlace() : null
const e = await emulador({ ...(falsa && { LINK_REAL_URL: `http://127.0.0.1:${PUERTO + 2}`, LINK_REAL_NOMBRE: 'Casa de prueba', LINK_REAL_BATERIA_KWH: '16', LINK_REAL_BATERIA_RESERVA: '10' }), ...en?.env }, falsa ? (datos) => writeFileSync(`${datos}/inversor-real.json`, diaInventado(Date.now())) : undefined), nav = await navegador()
try {
  await fetch(URL_).then((r) => r.text()) // que esté montada antes de medir nada
  if (toca('mandos')) {
    await preguntar('casa-hibrida', true)
    const r = await Promise.allSettled([raton, dedo, teclado].filter((f) => !process.argv[3] || f.name === process.argv[3]).map((f) => f(nav)))
    for (const x of r) if (x.status === 'rejected') { mal++; console.log(`  MAL  ${x.reason.message.split('\n').slice(0, 4).join(' ')}`) }
    await preguntar('casa-hibrida', false)
  }
  if (toca('estado')) await estados(nav, process.argv[3])
  if (toca('xts')) await xts(nav)
  if (toca('real')) await real(nav, falsa)
  if (en) { const l = await en.link(e, 0); try { await conLink(nav, en) } finally { await l.cerrar() } }
  if (toca('peso')) await peso(nav)
  if (toca('gasto')) await gasto(nav, e)
  const { memoriaMb, plantas } = await (await fetch(`${URL_}/estado`)).json(), escrituras = Object.values(plantas).reduce((s, c) => s + c.escrituras, 0)
  di('emulador')('nadie ha intentado escribir', escrituras === 0, `${memoriaMb} MB`)
} catch (x) { mal++; console.error(x) } finally { await nav.close(); await e.cerrar(); en?.cerrar(); falsa?.cerrar() }
console.log(mal ? `${mal} por arreglar` : 'Todo bien')
process.exit(mal ? 1 : 0)
