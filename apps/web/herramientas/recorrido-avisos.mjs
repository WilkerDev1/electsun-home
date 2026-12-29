/**
 * Qué me avisa, con el dedo y contra la demostración: marcar mi casa, cambiar niveles y temas, callar las fallas, grupos, sin señal, desde la
 * ficha de un sistema, los tres papeles, y lo que dice de este teléfono según el binario. Deja los avisos de la cuenta como de fábrica.
 *
 *   node herramientas/recorrido-avisos.mjs http://127.0.0.1:8150 [admin|papeles|muchos]
 *
 * `CAPTURAS` y `NAVEGADOR`, como en `recorrido.mjs`. Sin parte, las tres a la vez.
 */
import { chromium } from 'playwright'
import fs from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
const [APP = 'http://127.0.0.1:8150', PARTE] = process.argv.slice(2), { CAPTURAS, NAVEGADOR } = process.env, malos = []; let bien = 0
if (CAPTURAS) fs.mkdirSync(CAPTURAS, { recursive: true })
const MENTIRA = stripTypeScriptTypes(fs.readFileSync(new URL('../src/nativo/mentira.ts', import.meta.url), 'utf8')).replace('export function', 'function')
const b = await chromium.launch(NAVEGADOR ? { executablePath: NAVEGADOR } : {}), que = (v, t) => { if (!v) throw new Error(t) }
/** Cuatro ventanas a la vez, para no ahogar la demostración. */
let libres = 4; const esperan = [], sitio = () => (libres > 0 ? (libres--, Promise.resolve()) : new Promise((r) => esperan.push(r))), deja = () => { const r = esperan.shift(); if (r) r(); else libres++ }
async function abre(cuenta, { ancho = 390, alto = 844, tema = 'dia', app, antes } = {}) {
  await sitio(); const movil = ancho < 1000, c = await b.newContext({ viewport: { width: ancho, height: alto }, hasTouch: movil, isMobile: movil, locale: 'es-DO', timezoneId: 'America/Santo_Domingo', reducedMotion: 'reduce', serviceWorkers: 'block' }), p = await c.newPage(), fallos = []; p.setDefaultTimeout(20000)
  await p.addInitScript((t) => localStorage.setItem('electsun-tema', t), tema)
  if (app) await p.addInitScript(`${app.antes ?? ''}\n${MENTIRA}\nmentira({ pinta: false })`)
  p.on('pageerror', (e) => fallos.push(e.message)); if (antes) await antes(p)
  await p.goto(APP); await p.getByRole('button', { name: cuenta, exact: true }).first().click(); await p.locator('.esc, .movil, .adm-m').first().waitFor(); await p.waitForTimeout(1200)
  const quieta = (ms = 450) => p.waitForTimeout(ms), hoja = () => p.getByRole('dialog').last(), toca = (l) => (movil ? l.tap() : l.click())
  const T = { p, c, fallos, quieta, hoja, toca, movil, boton: (n, en = p) => en.getByRole('button', { name: n }).first(),
    foto: async (n, entera) => { if (CAPTURAS) { await quieta(500); await p.screenshot({ path: `${CAPTURAS}/${n}.png`, fullPage: !!entera }) } },
    va: async () => { await p.evaluate(() => { history.pushState({}, '', '/misavisos'); dispatchEvent(new PopStateEvent('popstate')) }); await p.getByRole('heading', { name: 'Avisos', exact: true }).first().waitFor(); await p.locator('.avs-pa').waitFor(); await quieta(400) },
    cierra: async () => { await p.keyboard.press('Escape'); await quieta() },
    ajustes: () => p.evaluate(async () => { const t = Object.values(localStorage).map(String).find((x) => /^[\w-]{30,}$/.test(x)); return (await fetch('/api/yo/avisos/ajustes', { headers: t ? { authorization: `Bearer ${t}` } : {} })).json() }),
    /** Como de fábrica, para que cada pasada empiece igual. */
    fabrica: () => p.evaluate(async () => { const t = Object.values(localStorage).map(String).find((x) => /^[\w-]{30,}$/.test(x)), va = (m, u, d) => fetch(`/api${u}`, { method: m, headers: { ...(d && { 'content-type': 'application/json' }), ...(t && { authorization: `Bearer ${t}` }) }, body: d && JSON.stringify(d) }).then((r) => r.json()), r = (nivel, noche) => ({ nivel, cambios: {}, noche }), A = await va('GET', '/yo/avisos/ajustes')
      for (const g of A.grupos) await va('DELETE', `/yo/avisos/grupos/${g.id}`); for (const id of new Set([...A.mios.sistemas.map((s) => s.id), ...A.sistemas.map((s) => s.sistemaId)])) await va('PUT', `/sistemas/${id}/avisos`, { regla: null, mio: false })
      await va('PUT', '/yo/avisos/ajustes', { general: r('grave', false), mios: r('todo', true), noche: { desde: 1260, hasta: 420 }, pausa: null, seguro: true }) }),
    nivel: (n, en) => toca(en.getByRole('radiogroup', { name: 'Nivel' }).getByRole('radio', { name: n, exact: true })),
    sobra: () => p.evaluate(() => [document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll('[role=dialog]')].map((d) => d.scrollWidth - d.clientWidth)]) }
  const paso = async (n, f) => { try { await f(); const S = await T.sobra(); que(S.every((x) => x <= 1), `se sale de ancho: ${S}`); bien++ } catch (e) { const t = `${cuenta} ${ancho} ${tema}: ${n} — ${String(e.message ?? e).split('\n')[0].slice(0, 260)}`; console.log('MAL  ', t); malos.push(n); if (CAPTURAS) await p.screenshot({ path: `${CAPTURAS}/MAL-${n.replace(/\W+/g, '-').slice(0, 40)}.png` }).catch(() => {}) } }
  return { ...T, paso, fin: async () => { await paso('sin fallos en la página', () => que(!fallos.length, fallos.join(' | '))); await c.close(); deja() } }
}

async function admin() {
  const t = await abre('Administración'), { p, paso, hoja, toca, quieta } = t; let casa; await t.fabrica()
  const sube = async (f, n) => { for (let i = 0; i < 60; i++) { if (f(await t.ajustes())) return; await quieta(250) } throw new Error(`no llegó al servidor: ${n}`) }
  await paso('de Ajustes a Avisos y vuelta', async () => { await toca(t.boton('Menú')); await quieta(); await toca(p.getByRole('dialog').getByRole('button', { name: 'Ajustes', exact: true })); await quieta(700); await t.foto('ajustes-movil-dia'); await toca(t.boton(/^Avisos/)); await quieta(700); que(p.url().endsWith('/misavisos'), p.url()); await toca(t.boton('Volver')); await quieta(700); que(p.url().endsWith('/ajustes'), p.url()) })
  await t.va(); await t.foto('avisos-admin-movil-dia', true)
  await paso('mi casa en dos toques, y lo demás en «Solo grave»', async () => { await toca(t.boton('Elegir mi casa')); await quieta(); const f = hoja().getByRole('checkbox').first(); casa = (await f.locator('b').innerText()).trim(); await toca(f); await sube((A) => A.mios.sistemas[0]?.nombre === casa && A.mios.regla.nivel === 'todo' && A.general.nivel === 'grave', 'mi casa'); await t.foto('mios-elegir-movil-dia'); await t.cierra() })
  await paso('lo general enseña qué hace cada nivel, y deshacer vuelve', async () => { await toca(t.boton(/^En general/)); await quieta(); await t.nivel('Importante', hoja()); await sube((A) => A.general.nivel === 'importante', 'importante'); que(await hoja().getByText('Sin sonido').count() >= 3, 'no dice lo que llega callado'); await t.foto('general-movil-dia'); await toca(p.getByRole('button', { name: 'Deshacer' })); await sube((A) => A.general.nivel === 'grave', 'deshacer') })
  await paso('un tema apartado se ve y se vuelve', async () => { await toca(t.boton('Cambiar temas', hoja())); const F = hoja().getByRole('radiogroup', { name: 'Batería baja' }); await toca(F.getByRole('radio', { name: 'Suena' })); await sube((A) => A.general.cambios.bateria === 'suena', 'batería'); que(await hoja().getByText('Cambiado').count() === 1, 'no se ve cambiado'); await t.foto('temas-movil-dia'); await toca(t.boton(/^Volver a/, hoja())); await sube((A) => !Object.keys(A.general.cambios).length, 'volver') })
  await paso('callar las fallas pregunta antes', async () => { await t.nivel('Nada', hoja()); await quieta(); que((await t.ajustes()).general.nivel === 'grave', 'se guardó sin preguntar'); await t.foto('callar-movil-dia'); await toca(t.boton('Callarlas', hoja())); await sube((A) => A.general.nivel === 'nada', 'nada'); await t.nivel('Solo grave', hoja()); await sube((A) => A.general.nivel === 'grave', 'grave'); await t.cierra() })
  await paso('un grupo por filtro, viendo a quién recoge', async () => { await toca(t.boton('Grupo nuevo')); await quieta(); await hoja().getByLabel('Nombre').fill('Santiago y alrededores, todo lo que atiende'); await toca(hoja().getByRole('radio', { name: 'Por filtro' })); await toca(t.boton('Tipo', hoja())); await quieta(); await toca(p.getByRole('option', { name: 'Híbridos' })); await quieta(); que(/^\d+ sistemas?$/.test((await hoja().locator('.avs-c[role=status]').innerText()).trim()), 'no dice cuántos'); await t.foto('grupo-filtro-movil-dia'); await toca(t.boton('Guardar', hoja())); await sube((A) => A.grupos[0]?.criterio.tipo === 'hibrido' && A.grupos[0].cuantos > 0, 'grupo') })
  await paso('un grupo a mano', async () => { await toca(t.boton('Grupo nuevo')); await quieta(); await hoja().getByLabel('Nombre').fill('A mano'); const C = hoja().getByRole('checkbox'); await toca(C.nth(1)); await toca(C.nth(2)); await t.foto('grupo-mano-movil-dia'); await toca(t.boton('Guardar', hoja())); await sube((A) => A.grupos[1]?.cuantos === 2, 'grupo a mano') })
  await paso('el grupo por dentro: nivel, y borrarlo se deshace', async () => { await toca(t.boton(/^A mano/)); await quieta(); await t.nivel('Todo', hoja()); await sube((A) => A.grupos[1]?.regla.nivel === 'todo', 'nivel de grupo'); await t.foto('grupo-movil-dia'); await toca(t.boton('Borrar', hoja())); await sube((A) => A.grupos.length === 1, 'borrado'); await quieta(); await toca(p.getByRole('button', { name: 'Deshacer' })); await sube((A) => A.grupos.length === 2 && A.grupos[1].regla.nivel === 'todo', 'recuperado') })
  await paso('la noche y la pausa', async () => { await toca(p.getByRole('button', { name: /^Hasta/ }).first()); await quieta(); await toca(p.getByRole('option', { name: /^6.am$/ })); await sube((A) => A.noche?.hasta === 360, 'noche'); await toca(t.boton('1 hora')); await sube((A) => A.pausa, 'pausa'); await quieta(); que(await p.getByText(/^En pausa hasta/).count(), 'no dice hasta cuándo'); await p.mouse.wheel(0, 4000); await t.foto('noche-movil-dia'); await toca(t.boton('Quitar')); await sube((A) => !A.pausa, 'sin pausa') })
  await paso('sin señal se ve, se dice y sube al volver', async () => { await t.c.setOffline(true); await p.evaluate(() => scrollTo(0, 0)); await toca(t.boton(/^Los míos/)); await quieta(); await t.nivel('Importante', hoja()); await quieta(900); await t.cierra(); que(await p.getByText('Guardado aquí').count(), 'no lo dice'); await t.foto('sin-senal-movil-dia'); await t.c.setOffline(false); await sube((A) => A.mios.regla.nivel === 'importante', 'al volver'); await quieta(700); que(!(await p.getByText('Guardado aquí').count()), 'sigue diciéndolo') })
  await paso('la campana de una ficha: por qué, nivel propio y quitarlo', async () => {
    const A = await t.ajustes(), id = A.mios.sistemas[0].id; await p.goto(`${APP}/sistemas/${id}`); await p.locator('.sis-m').waitFor(); await quieta(1500); await toca(t.boton('Más')); await quieta(); await t.foto('ficha-menu-movil-dia'); await toca(t.boton('Qué me avisa', hoja())); await quieta(700)
    que(await hoja().getByText('Por ser de los míos').count(), 'no dice por qué'); await t.foto('sistema-movil-dia'); await t.nivel('Solo grave', hoja()); await sube((q) => q.sistemas[0]?.regla.nivel === 'grave', 'nivel propio'); await t.foto('sistema-propio-movil-dia'); await toca(t.boton('Quitar el nivel propio', hoja())); await sube((q) => !q.sistemas.length, 'quitar'); await toca(hoja().getByRole('switch', { name: /Es de los míos/ })); await sube((q) => !q.mios.sistemas.length, 'ya no es mío'); await quieta(); que(await hoja().getByText(/^Por el grupo|^Por lo general/).count(), 'no cambia la causa')
  })
  await paso('de la campana de alertas', async () => { await p.goto(`${APP}/alertas`); await quieta(1500); await t.foto('alertas-movil-dia'); await toca(t.boton('Qué me avisa')); await quieta(700); que(p.url().endsWith('/misavisos'), p.url()) })
  await t.fabrica()
  await t.fin()
  await Promise.all([['escritorio-dia', 1440, 'dia'], ['escritorio-noche', 1440, 'noche'], ['movil-noche', 390, 'noche'], ['movil-320', 320, 'dia']].map(async ([n, ancho, tema]) => {
    const e = await abre('Administración', { ancho, alto: ancho > 1000 ? 900 : 844, tema }); await e.va(); await e.paso(`se ve en ${n}`, async () => { await e.foto(`avisos-admin-${n}`, true); await e.toca(e.boton(/^En general/)); await e.quieta(700); await e.foto(`general-${n}`) })
    if (ancho > 1000) await e.paso(`la ficha en ${n}`, async () => { await e.cierra(); await e.p.goto(`${APP}/sistemas`); await e.quieta(1800); await e.foto(`sistemas-${n}`); await e.boton('Qué me avisa').click(); await e.quieta(700); await e.foto(`sistema-${n}`); await e.cierra(); await e.boton('Abrir la ficha').click(); await e.p.locator('.s-acc').waitFor(); await e.quieta(1500); await e.foto(`ficha-${n}`)
      if (n.endsWith('dia')) { const tapa = []; for (const [w, h] of [[1024, 768], [1100, 900], [1240, 900], [1280, 720], [1366, 768], [1440, 900], [1600, 900], [1920, 1080]]) { await e.p.setViewportSize({ width: w, height: h }); await e.quieta(350); if (!await e.p.locator('.s-cab .s-c').count()) { console.log(`      ${w}×${h}: sin esa cabecera`); continue } const x = await e.p.evaluate(() => Math.round(document.querySelector('.s-cab .s-c').getBoundingClientRect().left - Math.max(...[...document.querySelectorAll('.s-cab .s-acc button')].map((q) => q.getBoundingClientRect().right)))); console.log(`      ${w}×${h}: ${x} px hasta las cifras`); if (x < 0) tapa.push(`${w}×${h}: ${x}`) } que(!tapa.length, `las cifras tapan los botones, ${tapa}`) } })
    await e.fin()
  }))
}

async function papeles() {
  await Promise.all([['Cliente', 'dia'], ['Cliente', 'noche'], ['Técnico', 'dia']].map(async ([cuenta, tema]) => { const t = await abre(cuenta, { tema }); await t.paso(`${cuenta} entra en sus avisos`, async () => { await t.va(); await t.foto(`avisos-${cuenta === 'Cliente' ? 'cliente' : 'tecnico'}-movil-${tema}`, true); que(await t.p.getByText('En general').count() + await t.p.getByRole('radiogroup', { name: 'Nivel' }).count(), 'vacía') }); await t.fin() }))
  const canales = { mio: true, grave: false, aviso: true, trabajo: true, silencio: true }
  await Promise.all([['pide', { permiso: 'no', canales, despierta: true }, 'Activar'], ['nunca', { permiso: 'nunca', canales, despierta: true }, 'Abrir ajustes'], ['lento', { permiso: 'dado', canales, despierta: false }, 'Probar'], ['viejo', null, 'Buscar']].map(async ([n, e, boton]) => {
    const t = await abre('Administración', { app: { antes: e ? `globalThis.__avisos = ${JSON.stringify(e)}` : 'globalThis.__sinAvisos = true' } })
    await t.paso(`este teléfono, ${n}`, async () => {
      await t.va(); const S = t.p.getByRole('region', { name: 'Este teléfono' }); await S.getByRole('button', { name: boton }).waitFor(); await t.foto(`telefono-${n}`)
      if (n === 'pide') { que(!(await t.p.evaluate(() => globalThis.__movil.ordenes.some((o) => o.orden === 'avisos_pide'))), 'pidió el permiso sin tocar'); await t.toca(S.getByRole('button', { name: boton })); await S.getByText('Llegan a este teléfono').waitFor() }
      if (n === 'lento') { que(await S.getByText('Pueden tardar unos 15 minutos').count(), 'no dice que tarda'); await t.toca(S.getByRole('button', { name: 'Ajustes' })); que((await t.p.evaluate(() => globalThis.__movil.ordenes.at(-1))).con.canal === 'grave', 'no abre su canal') }
    }); await t.fin()
  }))
  const t = await abre('Administración'); await t.paso('en «Ver como» no se cambia nada', async () => {
    const id = await t.p.evaluate(async () => { const k = Object.values(localStorage).map(String).find((x) => /^[\w-]{30,}$/.test(x)); return (await (await fetch('/api/flota', { headers: k ? { authorization: `Bearer ${k}` } : {} })).json()).sistemas[0].id }), manda = []; t.p.on('request', (r) => { if (r.method() !== 'GET') manda.push(r.url()) })
    await t.p.goto(`${APP}/como/cliente/${id}/misavisos`); await t.p.getByRole('radiogroup', { name: 'Nivel' }).waitFor(); await t.nivel('Nada', t.p); await t.p.getByText('Solo estás mirando').first().waitFor(); que(!manda.some((u) => /avisos/.test(u)), manda.join()); await t.foto('ver-como-movil')
  }); await t.fin()
}

/** 300 sistemas, 20 grupos y nombres largos, puestos encima de lo que contesta la demostración. Aquí no se guarda. */
async function muchos() {
  const uid = (p, i) => `${p}0000000-0000-4000-8000-${String(i).padStart(12, '0')}`, regla = (i) => ({ nivel: ['todo', 'importante', 'grave', 'nada'][i % 4], cambios: i % 3 ? {} : { bateria: 'suena', otros: 'no' }, noche: i % 2 === 0 }), PR = ['Santiago', 'La Altagracia', 'Distrito Nacional', 'Puerto Plata']; let ids = []
  const antes = async (p) => {
    await p.route((u) => u.pathname === '/api/flota', async (r) => { const q = await r.fetch().catch(() => null); if (!q) return; const f = await q.json(), S = f.sistemas; f.sistemas = Array.from({ length: 300 }, (_, i) => (i < S.length ? S[i] : { ...S[i % S.length], id: uid(1, i), nombre: i % 10 ? `${S[i % S.length].nombre} ${i}` : `Residencia vacacional de la familia Domínguez Santana, segunda etapa ${i}`, provincia: PR[i % 4] })); ids = f.sistemas.map((s) => ({ id: s.id, nombre: s.nombre })); await r.fulfill({ response: q, json: f }) })
    await p.route((u) => u.pathname === '/api/yo/avisos/ajustes', async (r) => { const q = await r.fetch().catch(() => null); if (!q) return; const A = await q.json(); while (!ids.length) await new Promise((k) => setTimeout(k, 50)); A.mios.sistemas = ids.slice(0, 5); A.sistemas = ids.slice(20, 90).map((s, i) => ({ sistemaId: s.id, nombre: s.nombre, regla: regla(i) })); A.grupos = Array.from({ length: 20 }, (_, i) => ({ id: uid(5, i), nombre: i % 3 ? `Grupo ${i}` : `Hoteles y villas al este con batería ${i}`, regla: regla(i), cuantos: 100, criterio: i % 2 ? { de: 'filtro', provincia: PR[i % 4] } : { de: 'lista', sistemas: ids.slice(i * 5, i * 5 + 100).map((s) => s.id) } })); await r.fulfill({ response: q, json: A }) })
  }
  await Promise.all([[390, 'dia'], [1440, 'noche']].map(async ([ancho, tema]) => {
    const t = await abre('Administración', { ancho, alto: ancho > 1000 ? 900 : 844, tema, antes }), { p, paso, hoja, toca } = t
    await paso('con 300 sistemas y 20 grupos', async () => { await t.va(); que(await p.locator('section[aria-label=Grupos] .avs-f').count() === 20, 'faltan grupos'); que(!(await p.getByRole('button', { name: 'Grupo nuevo' }).count()), 'deja pasar de 20'); await t.foto(`muchos-${ancho}-${tema}`, true) })
    await paso('buscar entre 300 responde al momento', async () => { await toca(p.locator('section[aria-label="Sistemas con nivel propio"]').getByRole('button', { name: 'Otro sistema' })); await t.quieta(); que(await hoja().locator('.avs-l li').count() === 40, 'la lista no va por tandas'); const ms = await p.evaluate(async () => { const n = document.querySelector('[role=dialog] input[type=search]'), pon = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set, a = performance.now(); for (const q of ['r', 're', 'residencia', 'residencia 1', '']) { pon.call(n, q); n.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((r) => requestAnimationFrame(() => setTimeout(r))) } return (performance.now() - a) / 5 }); console.log(`      ${ancho}: ${ms.toFixed(0)} ms por letra`); que(ms < 120, `${ms} ms por letra`); await hoja().getByRole('searchbox').fill('residencia'); await t.quieta(); await t.foto(`muchos-buscar-${ancho}-${tema}`); await t.cierra() })
    await paso('un grupo de cien', async () => { await toca(p.locator('section[aria-label=Grupos] .avs-f').first()); await t.quieta(); que((await hoja().locator('.avs-c').innerText()).startsWith('100 '), 'no dice cien'); await t.foto(`muchos-grupo-${ancho}-${tema}`); await toca(t.boton('Cambiar sistemas o nombre', hoja())); await t.quieta(); await t.foto(`muchos-forma-${ancho}-${tema}`) })
    if (t.movil) await paso('la hoja se baja con el dedo y no pierde lo elegido', async () => {
      await hoja().getByLabel('Nombre').fill('Otro nombre'); await p.evaluate(() => document.activeElement.blur()); const cdp = await t.c.newCDPSession(p), y0 = (await hoja().locator('.hj-a').boundingBox()).y + 10, D = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 195, y }] })
      await D('touchStart', y0); for (let y = y0; y < 800; y += 40) { await D('touchMove', y); await t.quieta(10) } await D('touchEnd'); await t.quieta(800); que(!(await p.getByRole('dialog').count()), 'no se cierra')
    })
    await t.fin()
  }))
}
const PARTES = { admin, papeles, muchos }
await Promise.all((PARTE ? [PARTE] : Object.keys(PARTES)).map((k) => PARTES[k]().catch((e) => { console.log(`MAL   ${k}: ${e.message}`); malos.push(k) })))
await b.close(); console.log(malos.length ? `${malos.length} mal: ${malos.join(' · ')}` : `todo bien, ${bien} pasos`); process.exitCode = malos.length ? 1 : 0
