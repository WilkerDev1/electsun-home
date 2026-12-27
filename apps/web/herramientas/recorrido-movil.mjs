/**
 * Las pantallas dentro de la app de Android, con el binario de mentira, contra una demostración con su API.
 *
 *   node herramientas/recorrido-movil.mjs http://127.0.0.1:8150 bordes-cliente|bordes-tecnico|bordes-admin|atras|teclado|tacto|lapiz
 *
 * `bordes`: en cada pantalla del menú y en sus hojas, nada que se toque queda debajo de la hora ni de la barra de gestos, y la página no se sale de lado. `atras`: el gesto
 * acompaña, se arrepiente sin perder nada, cierra y vuelve; en el inicio es del sistema. `teclado`: el campo y su botón, a la vista. `tacto`: cuándo vibra y cuándo no.
 * Solo mira: no guarda nada. `TAM`: 390x844. `LETRA`: 1.3. `CAPTURAS` y `NAVEGADOR`, como en `recorrido.mjs`.
 */
import fs from 'node:fs'
import { abre } from './movil.mjs'
const [APP = 'http://127.0.0.1:8150', cual = 'atras'] = process.argv.slice(2), [W, H] = (process.env.TAM ?? '390x844').split('x').map(Number), { CAPTURAS } = process.env, abajo = +(process.env.ABAJO ?? 24), ARRIBA = 36
if (CAPTURAS) fs.mkdirSync(CAPTURAS, { recursive: true })
const m = await abre({ ancho: W, alto: H, letra: +(process.env.LETRA ?? 1), bordes: { abajo } }), { p, pausa, fallos, manda } = m
let mal = 0; const ok = (t, v, x = '') => { if (!v) mal++; if (!v || process.env.TODO) console.log(v ? 'bien' : 'MAL ', t, x) }, foto = (n) => CAPTURAS && p.screenshot({ path: `${CAPTURAS}/${n}-${W}.png` })
const PAPEL = { cliente: 'Cliente', tecnico: 'Técnico', admin: 'Administración' }, hojas = () => p.locator('[role=dialog]:not(.fija)').count()
/** Lo que se toca y queda, aunque sea en parte, debajo de una barra del sistema sin poder apartarlo: lo fijo, lo pegado y, en lo que se desplaza, lo del final. */
const tapado = (fin) => p.evaluate(([A, B, fin]) => {
  const pegado = (n) => { for (let e = n; e && e !== document.body; e = e.parentElement) if (/fixed|sticky/.test(getComputedStyle(e).position) && !e.matches('.sobre')) return true; return false }, capa = [...document.querySelectorAll('[role=dialog]')].at(-1)
  return [...(capa ?? document).querySelectorAll('button, a[href], input, textarea')].filter((n) => !n.closest('[inert], .oculto, .demo') && n.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && (capa || pegado(n))).map((n) => { const r = n.getBoundingClientRect(); return { fijo: pegado(n), t: (n.getAttribute('aria-label') || n.textContent || n.className).trim().slice(0, 30), a: r.top, z: r.bottom, h: r.height, l: r.left, d: r.right } })
    .filter((r) => r.h > 0 && r.d > 0 && r.l < innerWidth && (((r.fijo || !fin) && r.a < A - 1 && r.z > 1) || ((r.fijo || fin) && r.z > innerHeight - B + 1 && r.a < innerHeight - 1))).map((r) => `${r.t} ${Math.round(r.a)}–${Math.round(r.z)}`)
}, [ARRIBA, abajo, fin])
const ancho = () => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), alFinal = () => p.evaluate(() => { const c = [...document.querySelectorAll('[role=dialog]')].at(-1); for (const n of c ? [c, ...c.querySelectorAll('*')] : [document.scrollingElement]) if (n.scrollHeight > n.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(n).overflowY + (c ? '' : 'auto'))) n.scrollTop = 1e6 })
async function mira(que) {
  ok(`${que}: no se sale de lado`, (await ancho()) <= 0, `${await ancho()} px`); const a = await tapado(false); ok(`${que}: nada debajo de las barras`, !a.length, a.join(' | ')); await foto(que.replaceAll('/', '_'))
  const sube = p.locator('.hj-b[aria-label="Ver entera"]').last(); if (await sube.count()) { await sube.tap(); await pausa(450) }
  await alFinal(); await pausa(250); const b = await tapado(true); ok(`${que}, al final: nada debajo de las barras`, !b.length, b.join(' | '))
}
const menu = async () => { await p.locator('.m-barra [aria-label="Abrir el menú"], .adm-mb [aria-label="Menú"], .m-barra [aria-label="Menú"]').first().tap(); await p.locator('.menu').waitFor(); await pausa(350) }
async function bordes(papel) {
  await m.entra(APP, PAPEL[papel]); await mira(`${papel}-inicio`); await p.evaluate(() => scrollTo(0, 0)); await menu(); await mira(`${papel}-menu`); const N = await p.locator('.menu-i').allInnerTexts(); await m.atras('hecho'); await pausa(500)
  for (const t of N.map((q) => q.split('\n')[0]).filter((q) => q !== 'Inicio')) {
    await p.evaluate(() => scrollTo(0, 0)); await menu(); await p.locator('.menu-i', { hasText: t }).first().tap(); await pausa(700); await mira(`${papel}-${t}`)
    if (await hojas()) { await m.atras('hecho'); await pausa(450) } await p.evaluate(() => scrollTo(0, 0)); if (!(await p.locator('.flota, .movil, .adm-m').count())) break
    await m.atras('hecho'); await pausa(450)
  }
}
const casos = {
  'bordes-cliente': () => bordes('cliente'), 'bordes-tecnico': () => bordes('tecnico'), 'bordes-admin': () => bordes('admin'),
  async atras() {
    await m.entra(APP, 'Administración'); const atiende = () => p.evaluate(() => __movil.atiende), url = () => p.evaluate(() => location.pathname), escala = (s) => p.locator(s).last().evaluate((n) => getComputedStyle(n).scale)
    ok('en el inicio, el gesto es del sistema', !(await atiende())); await p.locator('.flota button[aria-label=Sistemas]').tap(); await pausa(700); ok('en otra pantalla, es nuestro', await atiende()); await p.evaluate(() => scrollTo(0, 300)); await pausa(100); const y0 = await p.evaluate(() => scrollY)
    await m.atras('empieza', 0); await m.atras('avanza', 0.5); await pausa(80); const e = await escala('.as-delante'); ok('la pantalla se encoge con el dedo', +e < 0.97 && +e >= 0.9, e); ok('y asoma la de antes', (await p.locator('.as-detras h1').first().innerText()).length > 0); await foto('gesto-pantalla')
    await m.atras('cancela'); await pausa(500); ok('arrepentirse la deja igual', (await url()) === '/sistemas' && !(await p.locator('.asoma').count()) && (await p.evaluate(() => scrollY)) === y0); await p.locator('.adm-mc [data-mini], .adm-mc button:has([data-escena])').first().tap().catch(() => {}); await pausa(1600)
    const ficha = await url(); ok('se entra en un sistema', /^\/sistemas\/./.test(ficha), ficha); await p.getByRole('button', { name: 'Más', exact: true }).tap(); await pausa(700); await m.atras('empieza', 0); await m.atras('avanza', 0.6); await pausa(80); const h = await escala('.capa-abajo.hj'); ok('la hoja se encoge', h.split(' ').map(Number)[0] < 0.95, h); await foto('gesto-hoja')
    await m.atras('cancela'); await pausa(600); ok('la hoja vuelve a su sitio', /^(none|1)( 1)?$/.test(await escala('.capa-abajo.hj')) && (await hojas()) === 1, await escala('.capa-abajo.hj')); await m.atras('empieza', 0); await m.atras('avanza', 0.6); await m.atras('hecho'); await pausa(800); ok('hecho, se cierra y la ficha sigue', !(await hojas()) && (await url()) === ficha)
    // Una falla de antes: la hoja cerrada con el gesto dejaba la siguiente ya encogida.
    await p.getByRole('button', { name: 'Más', exact: true }).tap(); await pausa(700); ok('la siguiente sale entera', /^(none|1)( 1)?$/.test(await escala('.capa-abajo.hj'))); await m.atras('hecho'); await pausa(700); ok('con los tres botones, también se cierra', !(await hojas()))
    await m.atras('empieza', 0, 'der'); await m.atras('avanza', 0.8, 'der'); await m.atras('hecho', 0.8, 'der'); await pausa(1300); ok('vuelve a la lista, donde estaba', (await url()) === '/sistemas' && Math.abs((await p.evaluate(() => scrollY)) - y0) < 4 && !(await p.locator('.asoma').count()), `${await url()} ${await p.evaluate(() => scrollY)} y ${y0}`)
    await m.atras('empieza', 0); await m.atras('avanza', 0.8); await m.atras('hecho'); await pausa(1100); ok('y al inicio', (await url()) === '/' && !(await atiende())); await m.atras('hecho'); ok('desde el inicio, sale', (await p.evaluate(() => __movil.salio)) === 1)
    // Dos gestos seguidos, sin esperar a que acabe el primero.
    await p.locator('.flota button[aria-label=Sistemas]').tap(); await pausa(500); await p.locator('.flota button[aria-label=Cobros]').tap(); await pausa(500); for (let i = 0; i < 2; i++) { await m.atras('empieza', 0); await m.atras('avanza', 0.7); await m.atras('hecho'); await pausa(90) } await pausa(1300); ok('dos seguidos no se atascan', !(await p.locator('.asoma').count()) && ['/', '/sistemas'].includes(await url()), await url())
    await p.goto(`${APP}/cobros`); await p.locator('.adm-mb').waitFor(); await pausa(900); ok('abierta en otra pantalla, vuelve al inicio antes de salir', await atiende()); await m.atras('hecho'); await pausa(900); ok('ya en el inicio', (await url()) === '/' && !(await atiende()), await url())
  },
  async teclado() {
    const vis = (s) => p.locator(s).last().evaluate((n) => { const r = n.getBoundingClientRect(), t = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--tec')); return { a: Math.round(r.top), z: Math.round(r.bottom), tope: innerHeight - t, t } }), bien = (q) => q.t > 0 && q.a >= ARRIBA - 1 && q.z <= q.tope + 1
    await p.goto(APP); await p.locator('.pu-f').waitFor(); await pausa(500); await p.locator('input[name=clave]').tap(); await pausa(600); let q = await vis('input[name=clave]'); ok('entrar: el campo a la vista', bien(q), JSON.stringify(q)); q = await vis('.pu-f .bt[type=submit]'); ok('entrar: y su botón', bien(q), JSON.stringify(q)); await foto('teclado-entrar')
    ok('en el correo, «siguiente»', (await p.locator('input[name=correo]').evaluate((n) => { n.focus(); return n.enterKeyHint })) === 'next'); await p.keyboard.press('Enter'); ok('y pasa a la clave', (await p.evaluate(() => document.activeElement.name)) === 'clave'); await p.evaluate(() => document.activeElement.blur()); await pausa(300)
    await p.locator('.pu-d').getByRole('button', { name: 'Administración' }).tap(); await p.locator('.adm-m, .movil').first().waitFor(); await pausa(900); await menu(); await p.locator('.menu-i', { hasText: 'Cotizaciones' }).tap(); await pausa(700); await p.getByRole('button', { name: /^Cotización|nueva/i }).first().tap(); await p.locator('[role=dialog] textarea').first().waitFor(); await pausa(1100)
    const n = await p.locator('[role=dialog] :is(input:not([type=date]), textarea)').count(); ok('hay campos que probar', n > 1, `${n}`); for (let i = 0; i < Math.min(n, 5); i++) { const c = p.locator('[role=dialog] :is(input:not([type=date]), textarea)').nth(i); await c.evaluate((e) => e.focus({ preventScroll: true })); await pausa(650); const r = await c.evaluate((e) => { const r = e.getBoundingClientRect(), t = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--tec')), P = [...document.querySelectorAll('[role=dialog] :is(.vi-hb, .ad-acc, .ad-h-b, .ct-pie)')].map((x) => x.getBoundingClientRect().top).filter((x) => x > r.top); return { a: Math.round(r.top), z: Math.round(r.bottom), tope: Math.min(innerHeight - t, ...P), t } }); ok(`cotizar, campo ${i + 1}: entre lo de arriba y la fila de guardar`, bien(r), JSON.stringify(r)) }
    await foto('teclado-cotizar'); q = await vis('[role=dialog] :is(.vi-hb, .ct-pie, .ad-acc) .bt'); ok('la fila de guardar, encima del teclado', bien(q), JSON.stringify(q)); await p.evaluate(() => document.activeElement.blur()); await pausa(500); ok('al guardar el teclado, la hoja vuelve abajo', (await p.locator('.sobre').last().evaluate((n) => Math.round(n.getBoundingClientRect().bottom))) === H)
  },
  async tacto() {
    await m.entra(APP, 'Cliente'); const V = async (f) => { await p.evaluate(() => { __movil.ordenes.length = 0 }); await f(); return p.evaluate(() => __movil.ordenes.filter((o) => o.orden === 'vibra').map((o) => o.con.tipo)) }, cuenta = (L, t) => L.filter((x) => x === t).length, dedo = async (A, B, n = 24) => { await manda('touchStart', [A]); for (let i = 1; i <= n; i++) { await manda('touchMove', [[A[0] + ((B[0] - A[0]) * i) / n, A[1] + ((B[1] - A[1]) * i) / n]]); await pausa(16) } await manda('touchEnd', []) }
    let L = await V(async () => { for (let i = 0; i < 3; i++) await dedo([W / 2, H * 0.8], [W / 2, H * 0.3]); await pausa(600) }); ok('al desplazar no vibra nunca', !L.length, L.join()); await p.evaluate(() => scrollTo(0, 0)); await pausa(300)
    await menu(); await p.locator('.menu-i', { hasText: 'Energía' }).tap(); await pausa(1200); L = await V(async () => { await p.getByRole('button', { name: 'Mes', exact: true }).first().tap(); await pausa(200) }); ok('elegir en un grupo, un toque y solo uno', L.join() === 'toque', L.join()); await pausa(1200)
    const c = p.locator('.cols [role=slider], [role=slider][data-tramo]').first(); await c.evaluate((n) => n.scrollIntoView({ block: 'center', behavior: 'instant' })); await pausa(400); const b = await c.boundingBox(); L = await V(async () => { await dedo([b.x + b.width * 0.35, b.y + b.height / 2], [b.x + b.width * 0.75, b.y + b.height / 2], 40); await pausa(200) }); ok('de barra en barra, un paso por barra', cuenta(L, 'paso') >= 5 && cuenta(L, 'paso') <= 14 && !cuenta(L, 'toque'), L.join())
    await p.evaluate(() => scrollTo(0, 0)); await menu(); L = await V(async () => { await p.locator('.menu-i', { hasText: 'Ordenar el inicio' }).tap(); await pausa(1300) }); const h = p.locator('.capa-abajo.hj'); if (await h.count()) { const alt = () => h.getAttribute('data-altura'), a = await alt(); L = await V(async () => { const r = await h.boundingBox(); await dedo([W / 2, r.y + 8], [W / 2, r.y - 260]); await pausa(700) }); ok('al soltar una hoja en su punto, una vez', cuenta(L, 'umbral') === (a === 'media' ? 1 : 0), `${a} → ${await alt()}: ${L.join()}`) } else ok('se abre la hoja de ordenar', false)
  },
  // La tableta del técnico, con el S Pen: `TAM=800x1280`. No guarda la firma.
  async lapiz() {
    await m.entra(APP, 'Técnico'); await p.getByRole('button', { name: /Seguir la visita|Empezar/ }).first().tap(); await p.locator('.vi-modo').waitFor(); await pausa(900); if (!(await p.locator('.vi-firma-c').count())) await p.locator('.vi-modo button', { hasText: 'Cierre' }).first().tap(); await pausa(500); await p.locator('.vi-firma-c').tap(); await pausa(700)
    const r = await p.locator('.vi-firma-p').boundingBox(), pen = (type, x, y, force = 0, b = 1) => m.cdp.send('Input.dispatchMouseEvent', { type, x, y, force, pointerType: 'pen', button: type === 'mouseMoved' && !b ? 'none' : 'left', buttons: b, clickCount: 1 }), N = () => p.locator('.vi-firma-p path').count(), X = (k) => r.x + 40 + k * 8, Y = (k) => r.y + r.height * (0.45 + 0.15 * Math.sin(k / 3)), palma = [r.x + r.width * 0.7, r.y + r.height * 0.85]
    ok('la firma aprovecha el ancho', r.width > W * 0.5, `${Math.round(r.width)} de ${W}`); await pen('mouseMoved', X(0), Y(0), 0, 0); await manda('touchStart', [palma]); await manda('touchMove', [[palma[0] + 30, palma[1] + 5]]); await manda('touchEnd', []); await pausa(100); ok('con el lápiz cerca, la palma no pinta', !(await N()), `${await N()} trazos`)
    // La palma llega antes que el lápiz, y el sistema la cancela a mitad del trazo.
    await pausa(700); await manda('touchStart', [palma]); await pausa(60); await pen('mousePressed', X(0), Y(0), 0.1); for (let k = 1; k <= 30; k++) { await pen('mouseMoved', X(k), Y(k), 0.1 + 0.8 * Math.sin((k / 30) * Math.PI)); if (k === 15) await manda('touchCancel', []) } await pen('mouseReleased', X(30), Y(30), 0, 0); await pausa(200)
    const L = await p.locator('.vi-firma-p path').evaluateAll((P) => P.map((n) => { const b = n.getBBox(); return { d: n.getAttribute('d'), w: b.width, tinta: n.classList.contains('tinta') } })); ok('un trazo entero y solo uno', L.length === 1 && L[0].w > (200 * 200) / r.width, JSON.stringify(L.map((q) => [Math.round(q.w), q.tinta]))); ok('con su presión', !!L[0]?.tinta && /Z$/.test(L[0].d)); await foto('lapiz')
    await pausa(700); await manda('touchStart', [[X(5), r.y + r.height * 0.75]]); for (let k = 6; k < 20; k++) await manda('touchMove', [[X(k), r.y + r.height * 0.75]]); await manda('touchEnd', []); await pausa(200); ok('y con el dedo también se firma', (await N()) === 2, `${await N()}`)
  },
}
try { await casos[cual]() } catch (e) { mal++; console.log('MAL  se paró:', e.message.split('\n').slice(0, 6).join(' ')); await foto(`${cual}-parado`) }
ok('sin errores en la página', !fallos.length, [...new Set(fallos)].slice(0, 4).join(' | ')); console.log(`${cual} ${W}: ${mal ? `${mal} mal` : 'todo bien'}`); await m.b.close(); process.exit(mal ? 1 : 0)
