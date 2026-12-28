/**
 * El mapa, con dedos y ratón de verdad, contra una demostración con su API (con `MAPA_DIR` para ver las calles).
 *
 *   NAVEGADOR=… node herramientas/recorrido-mapa.mjs http://127.0.0.1:8150 dedo|grande|sincalles|raton|teclado|cambios|ruta|app|fluido|calles|perfil|fotos
 *
 * Solo mira. `CUANTOS=300`: reparte por el país esa cantidad de sistemas inventados, copiando los de la demostración. `TEMA=noche`, `ANCHO`, `ALTO` y `CAPTURAS`.
 */
import { chromium } from 'playwright'
import fs from 'node:fs'
const [APP = 'http://127.0.0.1:8150', cual = 'dedo'] = process.argv.slice(2), { CAPTURAS, NAVEGADOR, TEMA = 'dia', PAPEL = 'Técnico' } = process.env, N = +(process.env.CUANTOS ?? 0)
const conRaton = /^(raton|teclado)$/.test(cual), W = +(process.env.ANCHO ?? (conRaton ? 1440 : 412)), H = +(process.env.ALTO ?? (conRaton ? 900 : 915)), dedos = !conRaton && W < 1200
if (CAPTURAS) fs.mkdirSync(CAPTURAS, { recursive: true })
// Sin tarjeta gráfica, las casas en 3D se dibujan por software y paran la página: al medir el mapa se quitan.
const SINGL = cual === 'fluido'
const b = await chromium.launch({ ...(NAVEGADOR && { executablePath: NAVEGADOR }), args: SINGL ? ['--disable-gpu', '--disable-software-rasterizer', '--disable-3d-apis'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', /* Solo aquí: el servidor de la prueba está en esta máquina. */ '--disable-features=LocalNetworkAccessChecks'] })
const c = await b.newContext({ viewport: { width: W, height: H }, hasTouch: dedos, isMobile: dedos, deviceScaleFactor: dedos ? 2 : 1, locale: 'es-DO', timezoneId: 'America/Santo_Domingo', colorScheme: TEMA === 'noche' ? 'dark' : 'light', serviceWorkers: 'block' }), p = await c.newPage(), cdp = await c.newCDPSession(p); p.setDefaultTimeout(9000)
await c.addInitScript((t) => { try { localStorage.setItem('electsun-tema', t) } catch { /* sin almacén */ } }, cual === 'cambios' ? 'hora' : TEMA)
// El reloj del navegador, a la hora de la demostración (`DESFASE_H`).
if (process.env.HORA) await c.addInitScript((mas) => { const D = Date; globalThis.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(Date.now()) } static now() { return D.now() + mas + (globalThis.__luego ?? 0) } } }, (+process.env.HORA - new Date().getHours() - new Date().getMinutes() / 60) * 36e5)
let mal = 0; const fallos = [], fuera = [], ok = (t, v, x = '') => { if (!v) mal++; console.log(v ? 'bien' : 'MAL ', t, x) }, pausa = (ms) => p.waitForTimeout(ms), foto = (n) => CAPTURAS && p.screenshot({ path: `${CAPTURAS}/${n}.png` })
p.on('pageerror', (e) => fallos.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !(N && /404/.test(m.text()))) fallos.push(m.text()) }); p.on('request', (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith(APP)) fuera.push(r.url()) })

/** Los mismos de la demostración, repetidos por pueblos de verdad: muchos en la capital, y varios en el mismo edificio. */
let azar = 7; const al = () => ((azar = (azar * 16807) % 2147483647) / 2147483647), PUEBLOS = [[18.486, -69.93, 9, 0.09], [18.5, -69.86, 5, 0.06], [19.45, -70.69, 6, 0.07], [18.42, -70.11, 2, 0.04], [18.55, -68.4, 4, 0.08], [18.43, -68.97, 2, 0.04], [19.79, -70.69, 2, 0.06], [19.22, -70.52, 2, 0.05], [18.28, -70.33, 1, 0.04], [18.45, -70.73, 1, 0.05], [18.21, -71.1, 1, 0.05], [19.3, -70.25, 1, 0.05], [18.81, -71.23, 1, 0.06], [19.55, -71.08, 1, 0.06], [18.95, -70.41, 1, 0.05], [19.2, -69.33, 1, 0.06]], peso = PUEBLOS.reduce((a, q) => a + q[2], 0)
const sitio = () => { let k = al() * peso; const q = PUEBLOS.find((x) => (k -= x[2]) <= 0) ?? PUEBLOS[0], r = Math.sqrt(-2 * Math.log(al() + 1e-9)) * q[3] * 0.5, t = al() * 6.283; return [q[0] + r * Math.sin(t) * 0.7, q[1] + r * Math.cos(t)] }
if (N) await p.route('**/api/flota*', async (ruta) => {
  const r = await ruta.fetch(), f = await r.json(); azar = 7; const S = f.sistemas, mas = await p.evaluate(() => globalThis.__luego ?? 0).catch(() => 0), bien = S.filter((s) => s.situacion?.tono === 'bien'), T = [...S]; let antes = null
  for (let i = S.length; i < N; i++) { const s = (al() < 0.86 && bien.length ? bien : S).at(Math.floor(al() * 997) % (bien.length || S.length)), [latitud, longitud] = antes && i % 23 < 3 ? antes : sitio(); antes = [latitud, longitud]; T.push({ ...s, id: `${s.id.slice(0, 24)}${String(i).padStart(12, '0')}`, nombre: `Inventado ${i}`, latitud, longitud }) }
  if (cual === 'cambios') for (const x of T.slice(-3)) { x.latitud = 17.8; x.longitud = -71.4 } // Un edificio con tres, solo en el sur.
  await ruta.fulfill({ response: r, json: { ...f, ts: new Date(Date.parse(f.ts) + mas).toISOString(), sistemas: T } })
})

const manda = (type, P) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: P.map(([x, y], id) => ({ x, y, id })) })
const dedo = async (A, B, ms = 260) => { const n = Math.max(4, Math.round(ms / 16)); await manda('touchStart', A); for (let i = 1; i <= n; i++) { await manda('touchMove', A.map((a, j) => [a[0] + ((B[j][0] - a[0]) * i) / n, a[1] + ((B[j][1] - a[1]) * i) / n])); await pausa(12) } await manda('touchEnd', []) }
const doble = (x, y) => { const t = Date.now() / 1000; return Promise.all([['touchStart', 0], ['touchEnd', 0.05], ['touchStart', 0.17], ['touchEnd', 0.22]].map(([type, d]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchStart' ? [{ x, y }] : [], timestamp: t + d }))) }
const boton = (t, en = p) => en.getByRole('button', { name: t, exact: true }), mapa = p.locator('.mapa').first(), grande = p.locator('.mg')
let origen = APP; const entra = async () => { await p.goto(origen); if (await p.locator('.pu-d').count().catch(() => 0) || await p.locator('.pu-d').waitFor({ timeout: 6000 }).then(() => 1, () => 0)) await boton(PAPEL, p.locator('.pu-d')).click(); await p.locator('.esc, .movil, .adm-m').first().waitFor(); await mapa.waitFor(); await mapa.evaluate((n) => n.scrollIntoView({ block: 'center', behavior: 'instant' })); await pausa(900) }
/** Dónde está el mapa pequeño: cuántos píxeles mide una unidad, y la esquina. */
const donde = (en = mapa) => en.evaluate((n) => { const [x, y, k] = n.querySelector('svg > g').getAttribute('transform').match(/-?[\d.]+(?:e-?\d+)?/g).map(Number); return { x, y, k } })
const caja = (en = mapa) => en.boundingBox(), abre = async () => { await boton('Mapa a pantalla completa').first().click(); await grande.waitFor() }, conCalles = () => p.locator('.mg-c[data-ve=true]').waitFor({ timeout: 20000 }).then(() => pausa(700))
/** Cuánto tarda cada fotograma mientras pasa algo. */
const mide = async (f) => { await p.evaluate(() => { const T = (window.__t = []); let a = performance.now(); window.__s = false; const g = (t) => { T.push(t - a); a = t; if (!window.__s) requestAnimationFrame(g) }; requestAnimationFrame(g) }); await f(); return p.evaluate(() => { window.__s = true; const T = window.__t.slice(2).sort((a, b) => a - b), q = (x) => +(T[Math.min(T.length - 1, Math.floor(T.length * x))] ?? 0).toFixed(1); return { n: T.length, mitad: q(0.5), p95: q(0.95), peor: q(1) } }) }

const casos = {
  /** El pequeño, dentro de la página. */
  async dedo() {
    await entra(); const a = await donde(), r = await caja(), y0 = await p.evaluate(() => scrollY), cx = r.x + r.width / 2, cy = r.y + r.height / 2; await foto('dedo-inicio')
    await dedo([[cx, cy]], [[cx + 6, cy - 150]]); await pausa(600); const y1 = await p.evaluate(() => scrollY); ok('un dedo mueve la página', y1 - y0 > 80, `${Math.round(y1 - y0)} px`); ok('y el mapa se queda igual', Math.abs((await donde()).k - a.k) < 1e-6)
    await mapa.evaluate((n) => n.scrollIntoView({ block: 'center', behavior: 'instant' })); await pausa(500); const y2 = await p.evaluate(() => scrollY), r2 = await caja(), my = r2.y + r2.height / 2
    await dedo([[cx - 30, my], [cx + 30, my]], [[cx - 110, my], [cx + 110, my]], 400); await pausa(400); const z = await donde(); ok('dos dedos acercan', z.k / a.k > 3 && z.k / a.k < 4.2, `×${(z.k / a.k).toFixed(2)}`); ok('sin mover la página', Math.abs((await p.evaluate(() => scrollY)) - y2) < 2); await foto('dedo-cerca')
    await dedo([[cx - 40, my], [cx + 40, my]], [[cx - 80, my + 50], [cx, my + 50]], 300); await pausa(400); const m = await donde(); ok('dos dedos juntos lo mueven', Math.abs(m.x - z.x + 40) < 4 && Math.abs(m.y - z.y - 50) < 4, `${(m.x - z.x).toFixed(0)}, ${(m.y - z.y).toFixed(0)}`)
    await boton('Ver todo').first().click(); await pausa(700); ok('«Ver todo» vuelve al país', Math.abs((await donde()).k - a.k) < 1e-3)
    const hueco = await p.evaluate(([x, y, w, h]) => { for (let i = 0; i < 400; i++) { const q = [x + w * (0.2 + ((i * 7) % 60) / 100), y + h * (0.2 + ((i * 13) % 55) / 100)]; if (document.elementFromPoint(...q)?.classList.contains('prov')) return q } }, [r2.x, r2.y, r2.width, r2.height])
    await doble(...hueco); await pausa(800); const d = await donde(); ok('doble toque acerca', Math.abs(d.k / a.k - 2.5) < 0.1, `×${(d.k / a.k).toFixed(2)}`); ok('sin elegir la provincia', !(await p.locator('.prov.on').count()))
    await boton('Ver todo').first().click(); await pausa(600); const g = p.locator('.pin[data-n]').first(); if (await g.count()) { const n = +(await g.getAttribute('data-n')); await g.click({ force: true }); await pausa(700); ok('tocar un grupo lo abre', (await donde()).k > a.k * 1.2 || (await grande.count()) > 0, `eran ${n}`) }
  },
  /** El grande con calles, en el teléfono. */
  async grande() {
    await entra(); const url = p.url(); await abre(); await pausa(120); ok('abre al momento con la silueta', (await p.locator('.mg > .mapa').count()) === 1); await conCalles(); ok('y llegan las calles', true); await pausa(900); await foto('grande')
    ok('con su crédito', /openstreetmap\.org\/copyright/.test(await p.locator('.mg-o').getAttribute('href'))); ok('el foco sigue dentro', await p.evaluate(() => !!document.activeElement?.closest('.mg')))
    const cuantos = () => p.locator('.calles-t button').count(), n0 = await cuantos(), cx = W / 2, cy = H / 2, lee = () => p.locator('.calles-t button').first().evaluate((n) => [n.dataset.id, parseFloat(n.style.left), parseFloat(n.style.top)]); ok('cada uno con su botón para el lector', n0 > 0, n0)
    const a = await lee(); await dedo([[cx, cy]], [[cx + 90, cy + 60]], 300); await pausa(1300); const s = await p.locator(`.calles-t button[data-id="${a[0]}"]`).evaluate((n) => [parseFloat(n.style.left), parseFloat(n.style.top)]).catch(() => null); ok('un dedo lo mueve', !s || s[0] - a[1] > 30, s && `${Math.round(s[0] - a[1])} px`)
    for (let i = 0; i < 3; i++) { await dedo([[cx - 40, cy], [cx + 40, cy]], [[cx - 150, cy], [cx + 150, cy]], 300); await pausa(500) } await pausa(1200); await foto('grande-cerca'); ok('acercado sale «ver todo»', await boton('Ver todo el país').isVisible())
    await boton('Ver todo el país').click(); await pausa(1300)
    const q = p.locator('.calles-t button:not([aria-label*=" sistemas"])').first(), qc = await q.evaluate((n) => [parseFloat(n.style.left), parseFloat(n.style.top)]); await p.touchscreen.tap(...qc); await p.locator('.mg-f .tar').waitFor(); await pausa(500); ok('tocar uno saca su tarjeta', true, await p.locator('.mg-f').getAttribute('aria-label')); ok('con «Cómo llegar»', /destination=/.test(await p.locator('.mg-f a.bt').getAttribute('href'))); await foto('grande-tarjeta')
    await p.locator('.mg-f .tar').click(); await p.waitForURL(/sistema/); await pausa(900); ok('la tarjeta lleva a su ficha', !(await grande.count())); await p.goBack(); await grande.waitFor(); await pausa(700); ok('al volver, el mapa sigue abierto con ella', (await p.locator('.mg-f .tar').count()) === 1)
    await p.goBack(); await pausa(600); ok('atrás cierra el mapa y no sale del inicio', !(await grande.count()) && p.url() === url, p.url())
  },
  /** Sin el archivo, o sin señal: la silueta con los mismos gestos y ni un error. */
  async sincalles() {
    await p.route('**/mapa/**', (r) => r.abort()); await entra(); await abre(); await pausa(1500); const S = grande.locator('.mapa'), a = await donde(S), cx = W / 2, cy = H / 2; ok('se queda la silueta', (await S.count()) === 1 && !(await p.locator('.mg-o').count())); await foto('sincalles')
    await dedo([[cx - 40, cy], [cx + 40, cy]], [[cx - 140, cy], [cx + 140, cy]], 300); await pausa(500); const z = await donde(S); ok('dos dedos acercan', z.k / a.k > 2.5, `×${(z.k / a.k).toFixed(2)}`)
    await dedo([[cx, cy]], [[cx + 100, cy]], 160); await pausa(60); const m1 = await donde(S); await pausa(900); const m2 = await donde(S); ok('un dedo mueve, y sigue un poco al soltar', m1.x - z.x > 70 && m2.x > m1.x, `${Math.round(m1.x - z.x)} y ${Math.round(m2.x - m1.x)} px`); await foto('sincalles-cerca')
    await p.keyboard.press('Escape'); await pausa(400); ok('Escape lo cierra', !(await grande.count())); fallos.splice(0, 1e9, ...fallos.filter((f) => !/ERR_FAILED/.test(f)))
  },
  async raton() {
    await entra(); const a = await donde(), r = await caja(), cx = r.x + r.width * 0.55, cy = r.y + r.height / 2, y0 = await p.evaluate(() => scrollY); await foto('raton-inicio')
    await p.mouse.move(cx, cy); await p.mouse.wheel(0, 120); await pausa(500); ok('la rueda sola no toca el mapa', Math.abs((await donde()).k - a.k) < 1e-6); await p.evaluate((y) => scrollTo({ top: y, behavior: 'instant' }), y0); await pausa(200)
    await p.keyboard.down('Control'); for (let i = 0; i < 4; i++) { await p.mouse.wheel(0, -40); await pausa(30) } await p.keyboard.up('Control'); await pausa(400); const z = await donde(); ok('Ctrl + rueda acerca', z.k / a.k > 2, `×${(z.k / a.k).toFixed(2)}`)
    await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx + 60, cy + 30, { steps: 8 }); await p.mouse.up(); await pausa(400); const m = await donde(); ok('arrastrar lo mueve', Math.abs(m.x - z.x - 60) < 3 && Math.abs(m.y - z.y - 30) < 3, `${Math.round(m.x - z.x)}, ${Math.round(m.y - z.y)}`); await foto('raton-cerca')
    await boton('Ver todo').first().click(); await pausa(600); ok('«Ver todo» vuelve', Math.abs((await donde()).k - a.k) < 1e-3)
    await abre(); await conCalles(); await pausa(700); const g = await grande.boundingBox(); ok('el grande deja la barra a la vista', g.x > 60 && g.x + g.width > W - 20, `desde ${Math.round(g.x)}`); await foto('raton-grande')
    const q = p.locator('.calles-t button:not([aria-label*=" sistemas"])').first(), qc = await q.evaluate((n) => { const s = n.getBoundingClientRect(); return [s.x + s.width / 2, s.y + s.height / 2] }); await p.mouse.click(...qc); await p.locator('.mg-f .tar').waitFor(); await pausa(500); const f = await p.locator('.mg-f').boundingBox(); ok('la tarjeta sale al lado', f.x > W / 2 && f.width < 400); await foto('raton-tarjeta')
    await p.locator('.mg-a .grupo button', { hasText: 'Con avisos' }).click(); await pausa(600); ok('filtra', (await p.locator('.calles-t button').count()) > 0 && !(await p.locator('.mg-f').count())); await foto('raton-avisos')
    await boton('Cerrar el mapa').click(); await pausa(400); ok('se cierra', !(await grande.count()))
  },
  async teclado() {
    await entra(); const pin = p.locator('.mapa .pin[tabindex="0"]').first(); await pin.focus(); const dice = () => p.evaluate(() => document.activeElement?.getAttribute('aria-label')); const a = await dice(); ok('se llega a un sistema con el tabulador', !!a, a)
    let b1 = a; for (const t of ['ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown']) { await p.keyboard.press(t); await pausa(500); b1 = await dice(); if (b1 && b1 !== a) break } ok('las flechas pasan al de al lado', !!b1 && b1 !== a, b1); const k0 = (await donde()).k; await p.keyboard.press('+'); await pausa(600); ok('+ acerca', (await donde()).k > k0 * 1.5); await p.keyboard.press('0'); await pausa(600); ok('0 vuelve a todo', Math.abs((await donde()).k - k0) < 1e-3)
    await abre(); await conCalles(); await p.locator('.calles-t button[tabindex="0"]').focus(); const g0 = await dice(); for (const t of ['ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown']) { await p.keyboard.press(t); await pausa(700); if ((await dice()) !== g0) break } ok('en las calles, igual', !!(await dice()) && (await dice()) !== g0, await dice()); await foto('teclado-foco')
    for (let i = 0; i < 5 && / sistemas/.test((await dice()) ?? ''); i++) { await p.keyboard.press('Enter'); await pausa(1100) } if (!(await p.locator('.mg-f').count())) await p.keyboard.press('Enter'); await pausa(500); ok('Enter abre grupos hasta llegar a una tarjeta', (await p.locator('.mg-f .tar').count()) > 0, await dice()); await p.keyboard.press('Escape'); await pausa(400); ok('Escape cierra y el foco vuelve', !(await grande.count()) && (await p.evaluate(() => document.activeElement !== document.body)))
  },
  /** Fotogramas de la silueta, pequeña y grande, con el procesador frenado (`FRENO=4` imita un teléfono modesto). */
  async fluido() {
    await entra(); const freno = +(process.env.FRENO ?? 4), r = await caja(), cx = r.x + r.width / 2, cy = r.y + r.height / 2, nodos = () => p.locator('.mapa').last().locator('.pin').count(), n0 = await nodos(), mueve = async (x, y, uno) => { await dedo([[x - 30, y], [x + 30, y]], [[x - 120, y], [x + 120, y]], 700); await dedo(uno ? [[x, y]] : [[x - 40, y], [x + 40, y]], uno ? [[x + 120, y + 60]] : [[x - 100, y + 40], [x - 20, y + 40]], 700); await pausa(300) }
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: freno }); const P = await mide(() => mueve(cx, cy)); ok('la pequeña va fluida', P.p95 < 34, `${JSON.stringify(P)}, ${n0} puntos y luego ${await nodos()}`)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); await abre(); await pausa(700); const n1 = await nodos(); await cdp.send('Emulation.setCPUThrottlingRate', { rate: freno }); const S = await mide(() => mueve(W / 2, H / 2, true)); ok('la grande también', S.p95 < 34, `${JSON.stringify(S)}, ${n1} puntos y luego ${await nodos()}`); ok('sin gráficos 3D se queda la silueta', !(await p.locator('.mg-o').count())); fallos.length = 0
  },
  /** Lo que cuestan las calles. Aquí el dibujo lo hace el procesador: solo vale para comparar cuántos sistemas hay. */
  async calles() {
    await entra(); await abre(); await conCalles(); await pausa(2500); const x = W / 2, y = H / 2, js = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'ScriptDuration').value * 1000; await cdp.send('Performance.enable'); const a = await js(), G = await mide(async () => { await dedo([[x - 40, y], [x + 40, y]], [[x - 150, y], [x + 150, y]], 700); await dedo([[x, y]], [[x + 120, y + 80]], 600) }); console.log(`     ${N || 'demo'}:`, JSON.stringify(G), `guion ${(((await js()) - a) / G.n).toFixed(1)} ms por fotograma`)
  },
  /** En qué se va el tiempo al mover el pequeño: las funciones que más pesan. */
  async perfil() {
    await entra(); const r = await caja(), cx = r.x + r.width / 2, cy = r.y + r.height / 2; await cdp.send('Profiler.enable'); await cdp.send('Profiler.start'); const m = await mide(async () => { await dedo([[cx - 30, cy], [cx + 30, cy]], [[cx - 120, cy], [cx + 120, cy]], 700); await dedo([[cx - 40, cy], [cx + 40, cy]], [[cx - 100, cy + 40], [cx - 20, cy + 40]], 700) }), { profile: q } = await cdp.send('Profiler.stop')
    const dt = q.timeDeltas, de = new Map(); q.samples.forEach((s, i) => de.set(s, (de.get(s) ?? 0) + dt[i])); const T = new Map(); for (const n of q.nodes) { const k = `${n.callFrame.functionName || '·'}:${n.callFrame.lineNumber}:${n.callFrame.columnNumber}`; T.set(k, (T.get(k) ?? 0) + (de.get(n.id) ?? 0) / 1000) } console.log(JSON.stringify(m)); console.log([...T].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${v.toFixed(0)} ms ${k}`).join('\n'))
  },
  /** Lo que cambia con el mapa abierto: se hace de noche, se va la señal y vuelve, y varios en el mismo edificio. Con `CUANTOS=300` y la demostración a las 17:50. */
  async cambios() {
    await entra(); await abre(); await conCalles(); await pausa(500); const n0 = await p.locator('.calles-t button').count(), luz = () => p.evaluate(() => getComputedStyle(document.querySelector('.mg')).backgroundColor), l0 = await luz(); await foto('cambios-dia')
    // Atardece, a saltos de nueve minutos (con más, los datos caducan y se vuelve a montar todo). La demostración tiene que ir sobre las 17:50.
    for (let i = 0; i < 8 && (await luz()) === l0; i++) { await p.evaluate(() => { globalThis.__luego = (globalThis.__luego ?? 0) + 9 * 6e4; document.dispatchEvent(new Event('visibilitychange')) }); await pausa(1600) } await pausa(1500); ok('cambia de día a noche sin cerrarse', (await luz()) !== l0 && (await p.locator('.calles-t button').count()) === n0); await foto('cambios-noche')
    await c.setOffline(true); await dedo([[W / 2 - 40, H / 2], [W / 2 + 40, H / 2]], [[W / 2 - 150, H / 2], [W / 2 + 150, H / 2]], 300); await pausa(900); ok('sin señal sigue ahí con sus puntos', (await p.locator('.mg-c[data-ve=true]').count()) === 1); await foto('cambios-sinsenal'); await boton('Cerrar el mapa').click(); await pausa(300); await abre(); await pausa(1200); ok('abierto sin señal, la silueta', !(await p.locator('.mg-o').count()) && (await p.locator('.mg > .mapa .pin').count()) > 0); await c.setOffline(false); await conCalles(); ok('y al volver la señal, las calles', true)
    if (N) { await boton('Ver todo el país').click().catch(() => {}); await pausa(900); const g = await p.locator('.calles-t button').evaluateAll((L) => L.filter((n) => n.ariaLabel.startsWith('3 sistemas')).map((n) => [parseFloat(n.style.left), parseFloat(n.style.top)]).sort((a, b) => b[1] - a[1])[0]); await p.touchscreen.tap(...g); await pausa(1200); const lista = (await p.locator('.mg-f .tar').count()) === 3; ok('los del mismo edificio salen en una lista', lista, await p.locator('.mg-ft b').textContent().catch(() => '')); await foto('cambios-juntos') }
    fallos.splice(0, 1e9, ...fallos.filter((f) => !/ERR_INTERNET_DISCONNECTED|ERR_NETWORK/.test(f)))
  },
  /** Las pantallas de la app de Android, desde su origen y con su política de contenido (`politica` en `apps/movil/plugin/src/lib.rs`): el trabajador, los trozos y las letras tienen que caber. Antes, `ELECTSUN_SERVIDOR=<dirección> pnpm build:movil`. */
  async app() {
    const D = new URL('../dist-movil/', import.meta.url), TIPO = { html: 'text/html', js: 'text/javascript', css: 'text/css', woff2: 'font/woff2', json: 'application/json', svg: 'image/svg+xml', webp: 'image/webp', png: 'image/png' }, rs = fs.readFileSync(new URL('../../movil/plugin/src/lib.rs', import.meta.url), 'utf8'), csp = /format!\(\s*"(default-src[\s\S]*?)"\s*\)/.exec(rs)[1].replace(/\\\n\s*/g, '').replaceAll('{servidor}', APP), trabajos = []; p.on('worker', (w) => trabajos.push(w.url()))
    const { stripTypeScriptTypes } = await import('node:module'); await c.addInitScript(`${stripTypeScriptTypes(fs.readFileSync(new URL('../src/nativo/mentira.ts', import.meta.url), 'utf8')).replace('export function', 'function')}\nmentira({})`)
    await c.route('https://tauri.localhost/**', (r) => { const u = new URL(r.request().url()).pathname, f = new URL(`.${/\.\w+$/.test(u) ? u : '/index.html'}`, D); return fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), headers: { 'content-type': TIPO[f.pathname.split('.').at(-1)] ?? 'application/octet-stream', 'content-security-policy': csp } }) : r.fulfill({ status: 404 }) })
    const trozos = []; p.on('response', (r) => { if (/pmtiles/.test(r.url())) trozos.push(r.status()) }); origen = 'https://tauri.localhost'; await entra(); await abre(); await conCalles(); await pausa(1500); await foto('app'); ok('con la política de la app salen las calles', trozos.length > 2 && trozos.every((t) => t === 206), `${trozos.length} trozos`); ok('el trabajador va en su archivo', trabajos.some((u) => /tauri\.localhost\/assets\/maplibre-gl-worker/.test(u)), trabajos[0]); fuera.splice(0, 1e9, ...fuera.filter((u) => !u.startsWith(origen)))
  },
  /** La ruta del técnico: solo en el grande, numerada y con su leyenda. Pone hoy cuatro visitas, las dos primeras ya hechas. Con `PAPEL=Administración`, ninguna línea. */
  async ruta() {
    const tec = PAPEL === 'Técnico', n = `ruta-${tec ? 'tecnico' : 'admin'}-${W}x${H}-${TEMA}`
    await p.route('**/agenda/mia*', async (r) => { const q = await r.fetch(), f = await q.json(), hoy = f.hoy, V = f.agenda.visitas.filter((v) => !v.cancelada), casas = new Set(), L = V.filter((v) => !casas.has(v.casa) && casas.add(v.casa)).slice(0, 4); L.forEach((v, i) => { v.dia = hoy; v.orden = 480 + i * 120 }); for (const [i, v] of L.slice(0, 2).entries()) for (const [que, m] of [['salgo', 0], ['llegue', 20], ['termine', 40]]) f.agenda.hechos.push({ id: `00000000-0000-4000-8000-0000000000${10 + i * 45 + m}`, visita: v.id, tecnico: v.tecnico, que, cuando: f.agenda.ahora - (120 - m - i * 50) * 6e4, ...(que === 'termine' && { resueltos: v.motivos }) }); await r.fulfill({ response: q, json: f }) })
    await entra(); const lineas = (en) => en.locator('svg g[fill=none] path').count(); ok('el pequeño no lleva ruta', !(await lineas(mapa)) && !(await mapa.locator('.pin-o').count()) && !(await p.locator('.ruta-l').count())); await foto(`${n}-inicio`)
    await p.route('**/mapa/actual.json', (r) => r.abort()); await abre(); await pausa(900); const S = grande.locator('.mapa'); ok(tec ? 'la silueta grande, sí' : 'la silueta grande, tampoco', ((await lineas(S)) > 0 && (await S.locator('.pin-o').count()) > 1) === tec, `${await lineas(S)} tramos, ${(await S.locator('.pin-o text').allTextContents()).join(' ')}`); await foto(`${n}-silueta`); await boton('Cerrar el mapa').click(); await pausa(300)
    await p.unroute('**/mapa/actual.json'); fallos.length = 0; await abre(); await conCalles(); await pausa(1500); const l = tec ? await p.locator('.ruta-l').textContent() : null; ok(tec ? 'y dice qué es' : 'sin leyenda', tec ? l?.endsWith('Tu ruta de hoy') : !(await p.locator('.ruta-l').count()), l ?? ''); ok('el lector dice la parada', ((await p.locator('.calles-t button[aria-label*="parada"]').count()) > 0) === tec); await foto(`${n}-grande`)
  },
  async fotos() {
    const n = `${process.env.NOMBRE ?? (N || 'demo')}-${W}x${H}-${TEMA}`; await entra(); await foto(`${n}-inicio`); await abre(); await conCalles(); await pausa(1500); await foto(`${n}-grande`); const cx = W / 2, cy = H / 2
    if (dedos) for (let i = 0; i < 2; i++) { await dedo([[cx - 40, cy + 40], [cx + 40, cy + 40]], [[cx - 130, cy], [cx + 130, cy]], 260); await pausa(600) } else { await p.mouse.move(cx + 60, cy + 40); for (let i = 0; i < 14; i++) { await p.mouse.wheel(0, -100); await pausa(60) } } await pausa(2200); await foto(`${n}-cerca`)
  },
}
await casos[cual]().catch(async (e) => { mal++; console.log('MAL ', String(e.message).split('\n')[0], '|', [...new Set(fallos)].slice(0, 5).join(' | ')); await foto(`fallo-${cual}`) })
ok('ninguna petición a otro servidor', !fuera.length, [...new Set(fuera)].slice(0, 3).join(' ')); ok('sin errores', !fallos.length, [...new Set(fallos)].slice(0, 4).join(' | ')); await b.close(); console.log(mal ? `${mal} mal` : 'todo bien'); process.exit(mal ? 1 : 0)
