/**
 * Los mandos de la consola, tocados de verdad: ratón, dedo y teclado, cada uno en su planta y a la vez.
 * Después, a solas para que la medida valga, lo que gasta la página y lo que gasta el emulador cuando nadie mira.
 *   node herramientas/recorrido.mjs [estado|mandos|gasto]        (sin nada, todo; termina con código 1 si algo falla)
 */
import { readdirSync, readFileSync } from 'node:fs'
import { detalle, dormir, emulador, mandar, navegador, pagina, preguntar, URL_ } from './comun.mjs'

let mal = 0
const di = (quien) => (que, ok, extra = '') => { if (!ok) mal++; console.log(`${ok ? '  bien' : '  MAL '} ${quien}: ${que}${extra !== '' ? ` (${extra})` : ''}`) }
const hasta = async (f, ms = 4000) => { const t = performance.now(); for (;;) { const v = await f(); if (v) return Math.round(performance.now() - t) || 1; if (performance.now() - t > ms) return 0; await dormir(25) } }
const maniana = new Date(Date.now() + 86_400_000 - 4 * 3_600_000).toISOString().slice(0, 10)
const INICIO = { fallas: [], nubes: 0.1, redPresente: true, velocidad: 1, pausado: false }
const minutoDe = (iso) => { const d = new Date(Date.parse(iso) - 4 * 3_600_000); return d.getUTCHours() * 60 + d.getUTCMinutes() }
const centro = async (l) => { const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2] }

async function raton(nav) {
  const planta = 'casa-hibrida', ok = di('ratón')
  await mandar(planta, { ...INICIO, hora: `${maniana}T14:00:00Z` })
  const { p, ctx, malas } = await pagina(nav, 'portatil', planta)
  await dormir(1200)
  const sol = p.locator('.astro [role=slider]'), antes = minutoDe((await detalle(planta)).hora), [x, y] = await centro(sol)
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
  const ms = await hasta(() => p.locator('.calle').innerText().then((t) => t.includes('Sin luz')))
  ok('cortar la luz se ve al momento', ms && ms < 400, `${ms} ms`)
  await p.locator('.cuchilla').click()
  await p.locator('.nubes input').fill('90')
  ok('las nubes llegan a la planta', await hasta(async () => (await detalle(planta)).clima.nubes > 0.85))
  await p.getByRole('radio', { name: '10 min/s' }).click()
  ok('acelerar', await hasta(async () => (await detalle(planta)).velocidad === 600))
  await p.getByRole('button', { name: 'Pausar' }).click()
  ok('pausar', await hasta(async () => (await detalle(planta)).pausado))
  await p.getByRole('button', { name: 'Seguir' }).click()
  await p.getByRole('radio', { name: 'Real' }).click()

  // La falla se provoca con un clic y se lee en el cable, en una trama que pasó por el puerto.
  await mandar(planta, { nubes: 0.1, hora: `${maniana}T16:00:00Z` })
  await p.getByRole('button', { name: 'Provocar' }).click()
  await p.getByRole('switch', { name: /Fuga a tierra/ }).click()
  ok('la fuga para el inversor', await hasta(() => p.locator('.inversor').innerText().then((t) => t.includes('En falla') && t.includes('fuga a tierra'))))
  const enCable = await hasta(async () => (await p.locator('.respuesta[data-mal]').count()) > 0 && !(await p.locator('.respuesta').innerText()).startsWith('Silencio'), 12_000)
  ok('y el cable lo cuenta', enCable, `${enCable} ms, «${await p.locator('.respuesta').innerText()}»`)
  await p.getByRole('button', { name: 'Ver cada trama' }).click()
  await p.locator('.registros tbody tr').nth(2).hover()
  ok('señalar un registro enciende sus bytes', (await p.locator('.bytes [data-vivo]').count()) >= 2)
  await p.locator('.bytes [data-parte=datos]').nth(9).hover()
  ok('señalar un byte enciende su registro', (await p.locator('.registros tr[data-vivo]').count()) === 1)
  await p.getByRole('button', { name: 'Cerrar el cable' }).click()
  await p.getByRole('button', { name: 'Dejar todo normal' }).click()
  ok('dejar todo normal', await hasta(async () => { const d = await detalle(planta); return !d.fallas.length && d.mandos.nubes === null && d.red.presente && d.casa.aparatos.every((a) => a.mano === null) }))
  await p.getByRole('radio', { name: 'Casa' }).click()
  ok('cambiar de planta', await hasta(() => p.title().then((t) => t.includes('Casa'))))
  ok('sin errores en la página', !malas.length, malas.join(' | '))
  await ctx.close()
}

async function dedo(nav) {
  const planta = 'casa-deye', ok = di('dedo')
  await mandar(planta, { ...INICIO, hora: `${maniana}T14:00:00Z` })
  const { p, ctx, malas } = await pagina(nav, 'movil', planta), cdp = await ctx.newCDPSession(p)
  await dormir(1200)
  const toque = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  const deslizar = async (x, y, dx, dy) => { await toque('touchStart', x, y); for (let i = 1; i <= 10; i++) { await toque('touchMove', x + (dx * i) / 10, y + (dy * i) / 10); await dormir(16) } await toque('touchEnd') }
  const antes = minutoDe((await detalle(planta)).hora), [x, y] = await centro(p.locator('.astro [role=slider]'))
  await deslizar(x, y, 70, 4); await dormir(900)
  const despues = minutoDe((await detalle(planta)).hora)
  ok('arrastrar el sol mueve la hora', despues > antes + 150, `de ${antes} a ${despues}`)
  await deslizar(200, 640, 0, -420); await dormir(900)
  ok('deslizar hacia arriba baja por la sala', (await p.evaluate(() => scrollY)) > 200)
  const tele = p.locator('.aparato', { hasText: 'Televisión' }), v = await tele.getAttribute('aria-checked')
  await tele.scrollIntoViewIfNeeded(); await dormir(300)
  await tele.tap()
  ok('tocar un aparato lo cambia', await hasta(() => tele.getAttribute('aria-checked').then((a) => a !== v)))
  await p.locator('[data-pieza=bateria]').scrollIntoViewIfNeeded(); await p.locator('[data-pieza=bateria]').tap()
  ok('tocar la batería la abre', await hasta(() => p.getByRole('dialog', { name: 'Batería' }).isVisible()))
  await p.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).tap()
  const chicos = await p.evaluate(() => [...document.querySelectorAll('button, [role=button], [role=radio], [role=switch], input')].map((e) => [e.getAttribute('aria-label') || e.textContent, e.getBoundingClientRect()]).filter(([, r]) => r.width && (r.height < 43.5 || r.width < 43.5)).map(([n, r]) => `${n} ${Math.round(r.width)}×${Math.round(r.height)}`))
  ok('todo lo que se toca mide 44 px', !chicos.length, chicos.join(', '))
  ok('nada se sale de ancho', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  ok('sin errores en la página', !malas.length, malas.join(' | '))
  await ctx.close()
}

async function teclado(nav) {
  const planta = 'casa-inyeccion', ok = di('teclado')
  await mandar(planta, { ...INICIO, hora: `${maniana}T15:00:00Z` })
  const { p, ctx, malas } = await pagina(nav, 'portatil', planta, { reducedMotion: 'reduce' })
  await dormir(1000)
  const foco = () => p.evaluate(() => { const e = document.activeElement; return { cuerpo: e === document.body, n: e.getAttribute('aria-label') || e.textContent, p: e.dataset.pieza ?? null, r: e.getAttribute('role'), marca: getComputedStyle(e).outlineStyle !== 'none' || getComputedStyle(e).boxShadow !== 'none' } })
  const vistos = []
  for (let i = 0; i < 40; i++) { await p.keyboard.press('Tab'); const f = await foco(); if (f.cuerpo) break; if (vistos.some((v) => v.n === f.n && v.r === f.r)) break; vistos.push(f) }
  ok('con Tab se llega a todo', ['string0', 'inversor', 'calle'].every((x) => vistos.some((v) => v.p === x)) && vistos.some((v) => v.n === 'Nubes') && vistos.some((v) => v.n === 'Hora de la planta') && vistos.some((v) => v.n === 'Ver cada trama'), `${vistos.length} paradas`)
  ok('y siempre se ve dónde está', vistos.every((v) => v.marca), vistos.filter((v) => !v.marca).map((v) => v.n).join(', '))
  const sol = p.locator('.astro [role=slider]'), antes = minutoDe((await detalle(planta)).hora)
  await sol.focus(); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('PageUp'); await dormir(900)
  const despues = minutoDe((await detalle(planta)).hora)
  ok('las flechas mueven la hora', Math.abs(despues - antes - 90) <= 1, `de ${antes} a ${despues}`)
  const inversor = p.locator('[data-pieza=inversor]')
  await inversor.focus(); await p.keyboard.press('Enter')
  ok('Intro abre el inversor', await hasta(() => p.getByRole('dialog', { name: 'Inversor' }).isVisible()))
  await p.keyboard.press('Escape')
  ok('Esc lo cierra y devuelve el foco', await hasta(async () => (await foco()).p === 'inversor'))
  await p.locator('.cuchilla').focus(); await p.keyboard.press('Space')
  ok('la barra corta la luz', await hasta(async () => !(await detalle(planta)).red.presente))
  await p.keyboard.press('Space')
  // Movimiento reducido: el agua está quieta y por el cable no corre nada.
  await dormir(1500)
  const cuadros = await p.evaluate(() => new Promise((ok) => { let n = 0; const f = HTMLCanvasElement.prototype.getContext, gl = document.querySelector('.sala canvas').getContext('webgl2'), d = gl.drawArrays.bind(gl); gl.drawArrays = (...a) => { n++; d(...a) }; setTimeout(() => ok(n), 1500); void f }))
  ok('con movimiento reducido el agua no corre', cuadros < 60, `${cuadros} dibujos en 1.5 s`)
  ok('ni pasan luces por el cable', (await p.locator('.hilo i').count()) === 0)
  ok('sin errores en la página', !malas.length, malas.join(' | '))
  await ctx.close()
}

/** Un solo estado en la tarjeta, la ficha y la trama; nada cortado ni encima de otra cosa, en cada tamaño, de día y de noche. */
const cortados = (p) => p.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => {
  if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || !e.getClientRects().length || e.closest('[aria-hidden=true], style, script')) return false
  const c = getComputedStyle(e), r = document.createRange(); r.selectNodeContents(e)
  const letra = r.getBoundingClientRect(), caja = e.closest('.vidrio')?.getBoundingClientRect()
  return /(…|\.\.\.)$/.test(e.textContent.trim()) || (c.overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1) || letra.right > innerWidth + 1 || (caja && (letra.right > caja.right + 1 || letra.bottom > caja.bottom + 1))
}).map((e) => e.textContent.trim().slice(0, 40)))
async function estados(nav) {
  const ok = di('estado')
  for (const [planta, cuando, x] of [['casa-hibrida', 'de día', '15:20'], ['casa-hibrida', 'en reposo', '08:40'], ['casa-deye', 'de noche', '08:40'], ['casa-inyeccion', 'de día', '16:30'], ['casa-inyeccion', 'dormida', '02:10']]) {
    await mandar(planta, { ...INICIO, hora: `${maniana}T${x}:00Z` }); await preguntar(planta, true)
    await Promise.all(['portatil', 'tableta', 'movil', 'acostado'].map(async (t) => {
      const { p, ctx, malas } = await pagina(nav, t, planta), donde = `${planta} ${cuando}, ${t}`
      await dormir(1500)
      const malos = await cortados(p)
      ok(`${donde}: nada cortado`, !malos.length, malos.join(' | '))
      // Si algo se sale, el móvil ensancha la página entera y la barra de abajo queda fuera.
      const barra = await p.locator('.cable').boundingBox(), v = p.viewportSize()
      ok(`${donde}: cabe a lo ancho`, barra.x >= 0 && barra.x + barra.width <= v.width && barra.y + barra.height <= v.height && (await p.evaluate(() => innerWidth)) === v.width, `barra hasta ${Math.round(barra.x + barra.width)} de ${v.width}`)
      const tarjeta = (await p.locator('.inversor [data-estado]').innerText()).trim()
      await p.locator('[data-pieza=inversor]').click()
      const ficha = (await p.getByRole('dialog', { name: 'Inversor' }).innerText()).replace(/\s+/g, ' ')
      await p.keyboard.press('Escape'); await dormir(400)
      await p.locator('.abrir').click()
      const fila = p.locator('.registros tr[data-clave="inversor.estado"] td').last()
      if (tarjeta !== 'Dormido') await fila.waitFor({ timeout: 15_000 }).catch(() => {})
      const cable = (await fila.count()) ? (await fila.innerText()).trim() : 'no salió'
      ok(`${donde}: un solo estado`, ficha.includes(`Estado ${tarjeta}`) && (cable === tarjeta || (tarjeta === 'Dormido' && cable === 'no salió')), `«${tarjeta}», cable «${cable}»`)
      ok(`${donde}: sin errores`, !malas.length, malas.join(' | '))
      await ctx.close()
    }))
    await preguntar(planta, false)
  }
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

const parte = process.argv[2], toca = (x) => !parte || parte === x, e = await emulador(), nav = await navegador()
try {
  await fetch(URL_).then((r) => r.text()) // que esté montada antes de medir nada
  if (toca('estado')) await estados(nav)
  if (toca('mandos')) {
    await preguntar('casa-hibrida', true)
    const r = await Promise.allSettled([raton(nav), dedo(nav), teclado(nav)])
    for (const x of r) if (x.status === 'rejected') { mal++; console.log(`  MAL  ${x.reason.message.split('\n').slice(0, 4).join(' ')}`) }
    await preguntar('casa-hibrida', false)
  }
  if (toca('gasto')) await gasto(nav, e)
  const { memoriaMb, plantas } = await (await fetch(`${URL_}/estado`)).json(), escrituras = Object.values(plantas).reduce((s, c) => s + c.escrituras, 0)
  di('emulador')('nadie ha intentado escribir', escrituras === 0, `${memoriaMb} MB`)
} catch (x) { mal++; console.error(x) } finally { await nav.close(); await e.cerrar() }
console.log(mal ? `${mal} por arreglar` : 'Todo bien')
process.exit(mal ? 1 : 0)
