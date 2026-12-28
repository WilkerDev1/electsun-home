/**
 * La vuelta entera desde una base vacía, con un navegador y sin nada sembrado: la oficina da de alta, el técnico vincula un Link
 * emulado, el cliente pide, se visita, se cotiza, se arregla, se cobra y se corrige lo que se tecleó mal.
 * En cada paso mira lo que manda la API: al técnico, ningún importe; al cliente, ninguna nota interna.
 *
 *   node herramientas/recorrido-vuelta.mjs                    la vuelta entera (unos minutos)
 *   node herramientas/recorrido-vuelta.mjs alta link          solo esos tramos, sobre lo que dejó la corrida anterior
 *
 * Tramos, en orden: alta, link, visita, cotizacion, cobros, correcciones. `alta` empieza de cero; los demás siguen donde quedó.
 * Arranca él la API, el emulador (una casa) y un Link, y los cierra al acabar. Hace falta `socat`.
 *
 * `VUELTA`: carpeta de trabajo (~/.cache/electsun-vuelta). `WEB_DIR`: la web ya construida; si no, la construye en esa carpeta.
 * `NAVEGADOR`: ejecutable de Chromium. `CAPTURAS`: carpeta para lo que se ve. Puertos: `API_PUERTO`, `MQTT_PUERTO`,
 * `EMULADOR_PUERTO`, `EMULADOR_VENTANAS`, `EMULADOR_SALIDAS`. Los datos que crea son inventados.
 */
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const TRAMOS = ['alta', 'link', 'visita', 'cotizacion', 'cobros', 'correcciones']
const pedidos = process.argv.slice(2), tramos = pedidos.length ? pedidos : TRAMOS
if (tramos.some((t) => !TRAMOS.includes(t))) { console.error(`Tramos: ${TRAMOS.join(', ')}`); process.exit(2) }

const E = process.env, D = path.resolve(E.VUELTA || path.join(os.homedir(), '.cache/electsun-vuelta')), MARCA = path.join(D, 'vuelta.json')
const P = { api: +(E.API_PUERTO || 8570), mqtt: +(E.MQTT_PUERTO || 1995), emu: +(E.EMULADOR_PUERTO || 8575), ventanas: +(E.EMULADOR_VENTANAS || 8580), salidas: +(E.EMULADOR_SALIDAS || 8590) }
const APP = `http://127.0.0.1:${P.api}`, CLAVE = 'clave-de-prueba-1', NOTA_INTERNA = 'Nota interna del recorrido ZQX'
const CASA = 'Familia de Prueba', TEC = 'Luis Prueba'

// La carpeta solo se vacía si la hizo este guion: nunca se borra algo ajeno.
if (tramos[0] === 'alta') {
  if (fs.existsSync(D) && fs.readdirSync(D).length && !fs.existsSync(MARCA)) { console.error(`${D} tiene cosas que no son de este guion: elige otra carpeta con VUELTA.`); process.exit(2) }
  fs.rmSync(D, { recursive: true, force: true })
} else if (!fs.existsSync(MARCA)) { console.error('No hay nada de una corrida anterior: empieza por «alta».'); process.exit(2) }
fs.mkdirSync(path.join(D, 'registros'), { recursive: true, mode: 0o700 })
const S = fs.existsSync(MARCA) ? JSON.parse(fs.readFileSync(MARCA, 'utf8')) : {}
const guarda = () => fs.writeFileSync(MARCA, JSON.stringify(S, null, 1), { mode: 0o600 })
guarda()
if (E.CAPTURAS) fs.mkdirSync(E.CAPTURAS, { recursive: true })

// ── Procesos ──
const hijos = []
const entorno = {
  ...E, DATOS_DIR: path.join(D, 'api'), API_HOST: '127.0.0.1', API_PUERTO: String(P.api), MQTT_HOST: '127.0.0.1', MQTT_PUERTO: String(P.mqtt), WEB_DIR: E.WEB_DIR || path.join(D, 'web'),
  MODO_DEMO: '', DATABASE_URL: '', BD_CLAVE: '', CLAVE_ALTA: 'clave-alta-del-recorrido', URL_APP: APP, LINK_REAL_URL: '0', CLIMA_AGENTE: '',
  EMULADOR_PUERTO: String(P.emu), EMULADOR_URL: `http://127.0.0.1:${P.emu}`, EMULADOR_VENTANAS: String(P.ventanas), EMULADOR_SALIDAS: String(P.salidas), EMULADOR_PLANTAS: path.join(D, 'plantas.json'),
}
function lanza(nombre, args, env = entorno, con = 'node') {
  const registro = fs.createWriteStream(path.join(D, 'registros', `${nombre}.log`), { flags: 'a', mode: 0o600 }), h = { nombre, dicho: '' }
  h.p = spawn(con, args, { cwd: RAIZ, env, stdio: ['ignore', 'pipe', 'pipe'] })
  for (const f of [h.p.stdout, h.p.stderr]) f.on('data', (d) => { registro.write(d); h.dicho = (h.dicho + d).slice(-4000) })
  hijos.push(h); return h
}
const cierraHijos = async () => {
  for (const h of [...hijos].reverse()) if (h.p.exitCode === null && h.p.signalCode === null) { const fin = new Promise((ok) => h.p.once('exit', ok)); h.p.kill('SIGTERM'); const tarde = setTimeout(() => h.p.kill('SIGKILL'), 8000); await fin; clearTimeout(tarde) }
}
const dormir = (ms) => new Promise((ok) => setTimeout(ok, ms))
async function hasta(que, f, segundos = 60) {
  for (const fin = Date.now() + segundos * 1000; Date.now() < fin; await dormir(400)) {
    const muerto = hijos.find((h) => h.p.exitCode !== null)
    if (muerto) throw new Error(`${muerto.nombre} se cerró: ${muerto.dicho.slice(-300)}`)
    const x = await Promise.resolve().then(f).catch(() => undefined)
    if (x) return x
  }
  throw new Error(`se acabó la espera: ${que}`)
}
async function arranca() {
  if (!E.WEB_DIR && !fs.existsSync(path.join(D, 'web/index.html'))) {
    console.log('Construyendo la web…')
    const r = spawnSync('pnpm', ['--filter', '@electsun/web', 'exec', 'vite', 'build', '--outDir', path.join(D, 'web'), '--emptyOutDir'], { cwd: RAIZ, encoding: 'utf8' })
    if (r.status !== 0) throw new Error(`no construyó la web: ${r.stdout}${r.stderr}`)
  }
  // Una sola casa, la híbrida, puesta hace unas semanas.
  const casa = JSON.parse(fs.readFileSync(path.join(RAIZ, 'apps/emulador/plantas.json'), 'utf8')).find((c) => c.nombre === 'casa-hibrida')
  fs.writeFileSync(entorno.EMULADOR_PLANTAS, JSON.stringify([{ ...casa, instalada: new Date(Date.now() - 26 * 864e5).toISOString().slice(0, 10) }]))
  if (!S.enlaceOficina) {
    const r = spawnSync('node', ['apps/api/src/cuenta.ts', 'Ana Ejemplo', 'ana@demo.electsun.test'], { cwd: RAIZ, env: entorno, encoding: 'utf8' })
    S.enlaceOficina = r.stdout.match(/http\S+\/acceso\?\S+/)?.[0]
    if (!S.enlaceOficina) throw new Error(`no salió el enlace de la primera cuenta: ${r.stdout}${r.stderr}`)
    guarda()
  }
  lanza('api', ['apps/api/src/index.ts'])
  lanza('emulador', ['apps/emulador/src/index.ts'], { ...entorno, DATOS_DIR: path.join(D, 'emu') })
  await hasta('la API', async () => (await fetch(APP)).ok)
  await hasta('el emulador', () => fs.existsSync(path.join(D, 'emu/puertos/casa-hibrida')))
  if (S.linkId) await arrancaLink()
}
async function arrancaLink() {
  if (hijos.some((h) => h.nombre === 'link')) return
  const nodo = path.join(RAIZ, 'apps/link/node_modules/.bin/node')
  const h = lanza('link', ['apps/link/src/index.ts', '--origen', 'emulado', '--puerto', path.join(D, 'emu/puertos/casa-hibrida'), '--ventana', String(P.ventanas)],
    { ...entorno, DATOS_DIR: path.join(D, 'link'), API_URL: `${APP}/api`, MQTT_URL: `mqtt://127.0.0.1:${P.salidas}` }, fs.existsSync(nodo) ? nodo : 'node')
  const [, id, codigo] = await hasta('el código del Link', () => h.dicho.match(/Link (EL-\S+) · código (\d{6})/))
  S.linkId = id; S.codigo = codigo; guarda()
}

// ── Navegador ──
let navegador
const paginas = {}, malos = [], fallos = [], fugas = new Set(), T0 = Date.now()
const DINERO = /^(total|subtotal|impuesto|precio|precioUnitario|importe|monto|cuota|tarifaKwh|costoInstalacion|ahorrado|lineas)$/
const conDinero = (o, ruta = '') => (o && typeof o === 'object' ? Object.entries(o).flatMap(([k, v]) => [...(DINERO.test(k) && v !== null && !(Array.isArray(v) && !v.length) ? [`${ruta}.${k}`] : []), ...conDinero(v, `${ruta}.${k}`)]) : [])
const APARATOS = { ofi: [1440, 900], tec: [390, 844], tab: [1180, 820], cli: [390, 844] }
/** Abre (o devuelve) la sesión de cada quien. `ofi` es la oficina; `tec` y `tab`, el técnico en teléfono y tableta; `cli`, el cliente. */
async function quien(n) {
  if (paginas[n]) return paginas[n]
  const [w, h] = APARATOS[n], estado = path.join(D, `sesion-${n}.json`)
  const c = await navegador.newContext({ viewport: { width: w, height: h }, hasTouch: w < 1200, locale: 'es-DO', timezoneId: 'America/Santo_Domingo', reducedMotion: 'reduce', permissions: ['camera'], ...(fs.existsSync(estado) && { storageState: estado }) })
  const p = await c.newPage(); p.setDefaultTimeout(10_000)
  p.on('pageerror', (e) => fallos.push(`${n}: ${e.message}`))
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET|status of 401/.test(m.text())) fallos.push(`${n}: ${m.text()}`) })
  p.on('response', async (r) => {
    if (!r.url().startsWith(`${APP}/api/`) || !/json/.test(r.headers()['content-type'] ?? '')) return
    const t = await r.text().catch(() => ''), donde = `${r.request().method()} ${new URL(r.url()).pathname.replace(/[0-9a-f-]{36}/g, ':id')}`
    if (n === 'tec' || n === 'tab') { let j; try { j = JSON.parse(t) } catch { return } for (const x of conDinero(j)) fugas.add(`al técnico, dinero en ${donde}: ${x}`) }
    if (n === 'cli' && t.includes(NOTA_INTERNA)) fugas.add(`al cliente, la nota interna en ${donde}`)
  })
  return (paginas[n] = p)
}
const guardaSesiones = async () => { for (const [n, p] of Object.entries(paginas)) await p.context().storageState({ path: path.join(D, `sesion-${n}.json`) }).catch(() => {}) }
const foto = async (p, n) => { if (E.CAPTURAS) { await p.waitForTimeout(300); await p.screenshot({ path: path.join(E.CAPTURAS, `${n}.png`) }) } }
const boton = (p, t) => p.getByRole('button', { name: t, exact: true }).first()
const dentro = (p) => p.locator('.esc, .movil, .adm-m').first().waitFor({ timeout: 15_000 })
const va = async (p, r, espera = 700) => { await p.goto(`${APP}/${r}`); await dentro(p); await p.waitForTimeout(espera) }
const texto = async (p) => (await p.locator('body').innerText()).replace(/\n+/g, ' · ')
/** Nada del programa a la vista, ni botones de demostración. */
const limpia = async (p, donde) => {
  const t = await p.locator('body').innerText(), m = t.split('\n').find((l) => /NaN|undefined|Infinity|\bnull\b|\[object|Demostración/.test(l))
  if (m) throw new Error(`${donde}: se ve «${m}»`)
  if (t.trim().length < 15) throw new Error(`${donde}: pantalla en blanco`)
}
const ve = async (p, re, que, segundos = 15) => { for (const fin = Date.now() + segundos * 1000; ; await p.waitForTimeout(300)) { if (re.test(await texto(p))) return; if (Date.now() > fin) throw new Error(`no se ve ${que ?? re}`) } }
const api = (p, ruta) => p.evaluate(async (r) => (await fetch(`/api${r}`)).json(), ruta)

let pasoN = 0
/** Si un paso falla, los que siguen dependen de él: se para ahí. */
class Parado extends Error {}
const paso = async (que, f) => {
  try { const r = await f(); if (r === false) throw new Error('no se cumplió'); console.log(`bien  ${((Date.now() - T0) / 1000).toFixed(0).padStart(4)} s  ${que}`) }
  catch (e) {
    console.log(`MAL   ${((Date.now() - T0) / 1000).toFixed(0).padStart(4)} s  ${que}: ${String(e.message ?? e).split('\n')[0].slice(0, 300)}`); malos.push(que)
    for (const [n, p] of Object.entries(paginas)) await p.screenshot({ path: path.join(D, 'registros', `mal-${++pasoN}-${n}.png`) }).catch(() => {})
    throw new Parado(que)
  }
}

// ── Piezas de la vuelta ──
const ponClave = async (p, url) => { await p.goto(url); await p.getByLabel(/Clave nueva/).fill(CLAVE); await boton(p, 'Guardar y entrar').click(); await dentro(p) }
const enlaceDe = async (p, abre) => { await abre(); const r = p.waitForResponse((x) => /\/acceso$/.test(x.url()) && x.request().method() === 'POST'); await boton(p, 'Crear enlace').click(); const j = await (await r).json(); await p.getByText('Enlace listo').waitFor(); await p.keyboard.press('Escape'); return j.enlace }

/** Una foto, con la cámara de mentira o, sin https, con el selector de archivos. */
async function dispara(p) {
  await p.waitForFunction(() => { const v = document.querySelector('.vi-cam video'); return !v || v.videoWidth > 0 })
  if (!(await p.locator('.vi-cam input[type=file]').count())) return p.locator('.vi-cam-d').click()
  const [s] = await Promise.all([p.waitForEvent('filechooser'), p.locator('.vi-cam-d').click()])
  await s.setFiles({ name: 'foto.jpg', mimeType: 'image/jpeg', buffer: await p.screenshot({ type: 'jpeg', quality: 50 }) })
}
async function camara(p) {
  await p.locator('.vi-cam').waitFor()
  for (let i = 0; i < 6; i++) { await dispara(p); const s = p.locator('.vi-cam-s'); await s.waitFor(); const fin = (await s.innerText()).trim() === 'Listo'; await s.click(); if (fin) break }
  await p.locator('.vi-cam').waitFor({ state: 'detached' })
}
/** Una cifra que quepa en lo normal de cada medida. */
const valor = (t, u) => (/L1 a L2|L1-L2|respaldo/i.test(t) && u === 'V' ? '240' : u === 'V' && /neutro|L1|L2/i.test(t) ? '120' : u === 'V' ? '390' : u === 'Hz' ? '60' : u === 'A' ? '8.2' : u === 'MΩ' ? '40' : u === '°C' ? '34' : u === '%' ? '97' : u === 'mV' ? '12' : '5')
/** Contesta lo que se vea del puesto abierto: lo normal en todo, menos lo que diga `mal`, que se devuelve sin tocar. */
async function contesta(p, mal = null) {
  for (let vuelta = 0; vuelta < 4; vuelta++) {
    for (const q of await p.locator('.vi-cuerpo .vi-si[data-clave]').all()) {
      const clave = await q.getAttribute('data-clave'), si = q.locator('.vi-ok'), no = q.locator('.vi-no')
      if ((await si.getAttribute('aria-pressed')) === 'true' || (await no.getAttribute('aria-pressed')) === 'true') continue
      if (clave === mal) return clave
      await si.click()
    }
    for (const q of await p.locator('.vi-cuerpo .vi-op').all()) if (!(await q.locator('[aria-pressed=true]').count())) await q.locator('button').first().click()
    const f = p.locator('.vi-cuerpo .vi-fotos button:not(.ya)').first()
    if (await f.count()) { await f.click(); await camara(p) }
    const m = p.locator('.vi-cuerpo :is(.vi-med:has(b.falta), .vi-barras button.vacia)').first()
    if (await m.count()) {
      await m.click(); await p.locator('.vi-teclado').waitFor()
      for (let i = 0; i < 40 && (await p.locator('.vi-teclado').count()); i++) {
        const u = (await p.locator('.vi-t-n .u').innerText()).trim(), t = await p.locator('.vi-teclado').getAttribute('aria-label')
        if ((await p.locator('.vi-t-n').innerText()).includes('—')) await p.keyboard.type(valor(t, u))
        await p.locator('.vi-t-s').click()
      }
    }
    if (!(await p.locator('.vi-cuerpo :is(.vi-fotos button:not(.ya), .vi-med b.falta, .vi-barras button.vacia)').count())) break
  }
  return null
}
const PUESTOS = '.vi-chapa, .vi-tira button, .vi-g'
/** Llena la visita entera menos el cierre. `averia`: anota una con su foto. `sinSenal`: se corta a mitad. */
async function llena(p, { averia = false, sinSenal = false } = {}) {
  await p.waitForTimeout(800)
  if (!(await p.locator(PUESTOS).count())) await p.locator('.vi-principal').click()
  const n = await p.locator(PUESTOS).count()
  let falta = averia, nota = true
  for (let i = 0; i < n; i++) {
    const g = p.locator(PUESTOS).nth(i), nombre = ((await g.getAttribute('aria-label')) ?? (await g.innerText())).split(/[:\n]/)[0]
    if (/Cierre/.test(nombre)) break
    if (sinSenal && i === 4) { await p.context().setOffline(true); await p.waitForTimeout(800) }
    await g.click(); await p.waitForTimeout(250)
    if (nota && (await p.locator('.vi-otros button', { hasText: 'Nota' }).count())) {
      nota = false; await p.locator('.vi-otros button', { hasText: 'Nota' }).click(); const campo = p.locator('.vi-nota textarea'); await campo.fill(NOTA_INTERNA); await campo.blur(); await p.waitForTimeout(400)
    }
    const mal = falta ? await contesta(p, 'cables_ok') : await contesta(p)
    if (mal) {
      falta = false
      await p.locator(`[data-clave=${mal}] .vi-no`).click(); await p.locator('.vi-niveles').waitFor()
      await p.locator('.vi-hoja .vi-chips button').first().click(); await p.locator('.vi-niveles button').nth(2).click()
      await p.locator('.vi-queda button').filter({ hasText: /Queda pendiente|Pendiente|Cotizar/ }).first().click().catch(() => {})
      await p.locator('.vi-hoja .en-sol').click(); await p.locator('.vi-foto-m').click(); await camara(p).catch(() => {})
      if (await p.getByRole('button', { name: 'Listo', exact: true }).count()) await p.getByRole('button', { name: 'Listo', exact: true }).first().click()
      await contesta(p)
    }
  }
  if (falta) throw new Error('no apareció la pregunta de los cables: no se anotó la avería')
}
async function cierraVisita(p, { resuelto = false } = {}) {
  await p.locator('.vi-tira button[aria-label^=Cierre], .vi-g.cierre').first().click(); await p.waitForTimeout(600)
  if (resuelto) await p.locator('.vi-cuerpo').getByText('Resuelto', { exact: true }).first().click()
  await p.getByRole('button', { name: 'El sistema queda funcionando: sí' }).click(); await boton(p, '6 meses').click(); await p.getByRole('button', { name: 'Cliente informado: sí' }).click()
  while (await p.getByRole('button', { name: /falta la foto/ }).count()) { await p.getByRole('button', { name: /falta la foto/ }).first().click(); await camara(p) }
  await contesta(p)
  await p.getByRole('button', { name: `Firma de ${S.nombre ?? CASA}` }).click(); await p.locator('.vi-firma-p').waitFor()
  const r = await p.locator('.vi-firma-p').boundingBox()
  await p.mouse.move(r.x + 40, r.y + r.height * 0.6); await p.mouse.down()
  for (let k = 0; k <= 20; k++) await p.mouse.move(r.x + 40 + k * 12, r.y + r.height * (0.5 + 0.2 * Math.sin(k)))
  await p.mouse.up(); await p.locator('.vi-firma .en-sol').click(); await p.waitForTimeout(600)
  await boton(p, 'Enviar la visita').click(); await p.locator('.vi-fin').waitFor({ timeout: 20_000 })
}
async function saleALaVisita(p, id) {
  // La visita va a pantalla completa: no lleva el armazón que espera `va`.
  await p.goto(`${APP}/visita/${id}`)
  await p.getByRole('button', { name: /^(Salgo|Ir hoy)/ }).first().click(); await p.getByRole('button', { name: 'Llegué' }).first().click(); await p.waitForTimeout(1200)
}
const visitaAbierta = async () => { const ofi = await quien('ofi'), f = await api(ofi, '/flota'); return f.agenda.find((v) => v.sistemaId === S.sid && ['programada', 'en_curso'].includes(v.estado))?.id }
async function publica() {
  const ofi = await quien('ofi'); await va(ofi, 'solicitudes', 1500)
  await ofi.getByRole('button', { name: 'Publicar al cliente' }).click(); await boton(ofi, 'Publicar').click(); await ofi.waitForTimeout(1500)
}
/** En el taller, contesta lo primero de cada cosa que la ficha aún pide. */
async function anotaLoQueFalta(p) {
  const elige = async () => {
    for (const g of await p.locator('.insp [role=radiogroup]').all()) if (!(await g.locator('[aria-checked=true],[aria-pressed=true]').count())) { if ((await g.getAttribute('aria-label')) === 'Calibre') await g.getByRole('radio', { name: '6 AWG' }).click(); else await g.locator('button').first().click() }
    for (const g of await p.locator('.insp [role=group]').all()) if ((await g.locator('button[aria-pressed]').count()) && !(await g.locator('[aria-pressed=true]').count())) await g.locator('button[aria-pressed]').first().click()
    for (const g of await p.locator('.insp .fp-paso').all()) if ((await g.locator('b').innerText()).startsWith('—')) await g.getByRole('button', { name: 'Más' }).click()
  }
  for (let v = 0; v < 16; v++) {
    const L = p.locator('.al-pen button'), todos = await L.allInnerTexts(), i = todos.findIndex((t) => !/Conectar el Link/.test(t))
    if (i < 0) return true
    await L.nth(i).click(); await p.waitForTimeout(500)
    for (let k = 0; k < 10; k++) {
      if (!(await p.locator('.insp [aria-expanded=true]').count())) {
        const pieza = p.locator('.insp li.falta > button.fp-r'), a = p.locator('.insp button', { hasText: /^Anotar$/ })
        if (await pieza.count()) await pieza.first().click()
        else if ((await a.count()) && !(await p.locator('.insp [role=radiogroup], .insp [role=group] [aria-pressed]').count())) await a.last().click()
        await p.waitForTimeout(300)
      }
      await elige(); await p.waitForTimeout(150)
      const b = p.locator('.insp button.en-sol:not([disabled])', { hasText: /Anotar|Guardar/ })
      if (!(await b.count())) break
      await b.last().click(); await p.waitForTimeout(500)
    }
    if (await p.locator('.insp-x').count()) await p.locator('.insp-x').first().click()
    await p.waitForTimeout(400)
  }
  throw new Error(`no se acaba la lista: ${(await p.locator('.al-pen').innerText()).replace(/\n+/g, ' · ').slice(0, 200)}`)
}
const cierraPanel = async (p) => { if (await p.locator('.insp-x').count()) await p.locator('.insp-x').first().click(); await p.waitForTimeout(400) }
const abrePieza = async (p, re) => { await p.getByRole('button', { name: re }).first().click(); await p.waitForTimeout(600) }
const tocaEnPanel = async (p, ...L) => { for (const n of L) { await p.locator('.insp button', { hasText: new RegExp(`^${n}$`) }).first().click(); await p.waitForTimeout(200) } }

// ── Los tramos ──
const VUELTA = {
  async alta() {
    const ofi = await quien('ofi')
    await paso('la primera persona de la oficina pone su clave', () => ponClave(ofi, S.enlaceOficina))
    await paso('con la base vacía, las pantallas de la oficina abren', async () => { for (const r of ['', 'sistemas', 'clientes', 'agenda', 'tecnicos', 'alertas', 'rendimiento', 'solicitudes', 'cotizaciones', 'cobros', 'contratos', 'catalogo', 'ajustes']) { await va(ofi, r, 500); await foto(ofi, `01-vacia-${r || 'inicio'}`); await limpia(ofi, r || 'inicio') } })
    await paso('crea un técnico con su zona y su horario', async () => {
      await va(ofi, 'tecnicos'); await boton(ofi, 'Nuevo técnico').click()
      await ofi.getByLabel('Nombre', { exact: true }).fill(TEC); await ofi.getByLabel('Correo, con el que entra').fill('luis@demo.electsun.test'); await ofi.getByLabel('Teléfono').fill('809-555-0142'); await ofi.getByLabel('Añadir provincia').selectOption('Distrito Nacional')
      await boton(ofi, 'Guardar').click()
      S.enlaceTec = await enlaceDe(ofi, async () => {}); await ofi.waitForTimeout(400)
      await boton(ofi, 'Cambiar').click(); await boton(ofi, 'Guardar').click(); await ofi.waitForTimeout(800)
    })
    await paso('el técnico entra con su enlace, en el teléfono y en la tableta', async () => {
      const tec = await quien('tec'), tab = await quien('tab'); await ponClave(tec, S.enlaceTec)
      await tab.goto(APP); await tab.locator('input[type=email]').fill('luis@demo.electsun.test'); await tab.locator('input[type=password]').fill(CLAVE); await tab.locator('input[type=password]').press('Enter'); await dentro(tab)
      await limpia(tec, 'inicio del técnico'); await foto(tec, '02-tecnico-vacio')
    })
    await paso('anota un cliente y lo invita', async () => {
      await va(ofi, 'clientes'); await boton(ofi, 'Cliente').click()
      await ofi.getByLabel('Nombre del cliente o de la empresa').fill(CASA); await ofi.getByLabel('Teléfono').fill('809-555-0143'); await ofi.getByLabel(/^Correo/).fill('familia@demo.electsun.test'); await boton(ofi, 'Guardar').click()
      await ofi.waitForURL(/\/cliente\/./); S.cliente = new URL(ofi.url()).pathname.split('/').pop()
      S.enlaceCli = await enlaceDe(ofi, () => boton(ofi, 'Invitar').click())
    })
    await paso('el cliente entra antes de tener casa: lo dice, sin inventarse ninguna', async () => {
      const cli = await quien('cli'); await ponClave(cli, S.enlaceCli); await ve(cli, /Tu sistema aún no está en la app/); await limpia(cli, 'cliente sin casa'); await foto(cli, '03-cliente-sin-casa')
    })
    await paso('crea su sistema y se lo da al técnico', async () => {
      await va(ofi, `alta/${S.cliente}`, 1200)
      await ofi.locator('.al-pl').getByRole('radio').first().click(); await ofi.locator('#al-donde .al-serie input').fill('18.4861, -69.9312'); await ofi.waitForTimeout(500)
      await ofi.locator('#al-mas select').selectOption({ label: TEC }); await boton(ofi, 'Crear sistema').click()
      await hasta('el sistema', async () => (S.sid = (await api(ofi, '/flota')).sistemas[0]?.id))
    })
    await paso('en el taller anota los equipos hasta que no falta nada', async () => {
      await va(ofi, `taller/${S.sid}`, 2000)
      await abrePieza(ofi, /^Qué inversor/); await abrePieza(ofi, /^LXP-LB-US 12K/); await cierraPanel(ofi)
      await abrePieza(ofi, /^Qué paneles/); await abrePieza(ofi, /^CS6\.1-72TB-590/)
      const cuantos = ofi.getByRole('textbox', { name: 'Cantidad de paneles' }).or(ofi.locator('input[aria-label="Cuántos paneles"]')).first(); await cuantos.fill('20'); await cuantos.press('Enter'); await ofi.waitForTimeout(600)
      await boton(ofi, 'Un string').click(); await boton(ofi, '2 de 7 y 1 de 6').click(); await ofi.waitForTimeout(500); await cierraPanel(ofi)
      await abrePieza(ofi, /^Qué batería/); await abrePieza(ofi, /^PowerGem Max/); await cierraPanel(ofi)
      await abrePieza(ofi, /^Para qué es la batería/); await boton(ofi, 'De diario').click()
      const serieBat = ofi.locator('.insp input').nth(1); await serieBat.fill('DEMO-BAT-0001'); await serieBat.press('Enter'); await cierraPanel(ofi)
      // Mal a propósito: el Link dirá que no es ese.
      await abrePieza(ofi, /^Serie del inversor/); const serie = ofi.locator('.insp input').nth(1); await serie.fill('DEMO-INV-0001'); await serie.press('Enter'); await ofi.waitForTimeout(400); await cierraPanel(ofi)
      await abrePieza(ofi, /Medidor Seguir/); await boton(ofi, 'Anotar lo que marca').click(); await ofi.locator('.insp input').first().fill('12345'); await boton(ofi, 'Anotar').click(); await ofi.waitForTimeout(600)
      await ofi.locator('.insp button', { hasText: /^Anotar$/ }).last().click(); await ofi.waitForTimeout(500)
      await tocaEnPanel(ofi, 'Nada', 'Dos cifras', '100 A'); await ofi.locator('.insp button', { hasText: /^Anotar$/ }).last().click(); await ofi.waitForTimeout(600); await cierraPanel(ofi)
      await abrePieza(ofi, /^El servicio de la red/); await tocaEnPanel(ofi, '120/240', 'Una', '100 A', 'Sí'); await ofi.waitForTimeout(600); await cierraPanel(ofi)
      await anotaLoQueFalta(ofi); await foto(ofi, '04-taller-completo'); await limpia(ofi, 'taller')
    })
    await paso('el cliente ve su casa antes de que lleguen lecturas, sin ceros inventados', async () => {
      const cli = await quien('cli'); for (const r of ['', 'energia', 'equipos', 'visitas', 'facturas']) { await va(cli, r, 900); await limpia(cli, `cliente ${r || 'inicio'}`); await foto(cli, `05-cliente-sin-lecturas-${r || 'inicio'}`) }
    })
  },

  async link() {
    const ofi = await quien('ofi'), tec = await quien('tec'), cli = await quien('cli')
    await arrancaLink()
    await paso('el técnico vincula el Link y ve llegar la primera lectura', async () => {
      await va(tec, ''); await tec.getByRole('button', { name: /^Vincular/ }).first().click()
      await tec.getByRole('button', { name: new RegExp(`^${S.linkId}`) }).click(); await tec.getByLabel(/Código/).first().fill(S.codigo)
      await tec.locator('button[type=submit]', { hasText: 'Vincular' }).click(); // Reconocer el inversor tarda: prueba perfil a perfil.
      await hasta('la primera lectura', async () => (await api(ofi, '/flota')).sistemas[0].ultimaLectura, 120); await ve(tec, /Primera lectura[\s·]+\d{1,2}:\d\d/, 'la hora de la primera lectura', 30); await foto(tec, '06-vinculado')
    })
    await paso('el cliente ve las lecturas y que el inversor no es el anotado', async () => {
      await va(cli, '', 2500); await ve(cli, /Casa\s·\s[\d.]+\s?kW/, 'la potencia de la casa', 45); await limpia(cli, 'cliente con lecturas'); await foto(cli, '07-cliente-con-lecturas')
      // Es un aviso menor: está en la campana, no encima de la casa.
      await cli.getByRole('button', { name: /^Avisos/ }).click(); await ve(cli, /inversor distinto/i, 'el aviso de inversor distinto', 60); await cli.keyboard.press('Escape')
    })
    await paso('la oficina corrige la serie y el aviso se cierra', async () => {
      await va(ofi, `taller/${S.sid}`, 2000); await abrePieza(ofi, /^Inversor(,|$)/); const serie = ofi.locator('.insp input').nth(1); await serie.fill('DEMO000012'); await serie.press('Enter'); await cierraPanel(ofi); await ve(ofi, /No falta nada/, '«No falta nada» en el taller')
      await hasta('que se cierre el aviso', async () => (await api(ofi, `/sistemas/${S.sid}/alertas`)).every?.((a) => a.hasta) , 45)
    })
  },

  async visita() {
    const ofi = await quien('ofi'), tab = await quien('tab'), cli = await quien('cli')
    await paso('el cliente pide un servicio y ve que está pedido', async () => {
      await va(cli, '', 1200); await cli.getByRole('button', { name: 'Pedir servicio' }).last().click()
      await cli.getByRole('radio', { name: 'Una falla' }).or(cli.getByRole('button', { name: 'Una falla' })).first().click()
      await cli.getByRole('textbox').first().fill('Se oye un zumbido en el inversor de noche'); await boton(cli, 'Pedir').click(); await cli.waitForTimeout(1200)
      await va(cli, '', 1200); await ve(cli, /zumbido/, 'lo pedido en su inicio')
      await va(cli, 'visitas', 1200); await ve(cli, /Falta poner el día/); await foto(cli, '08-cliente-pedido')
    })
    await paso('la oficina ve lo que contó y le pone día', async () => {
      await va(ofi, 'solicitudes', 1500); await ve(ofi, /zumbido/); await ofi.locator('.ad-mej button').first().click(); await ofi.waitForTimeout(1500)
      S.visita = await hasta('la visita', visitaAbierta)
    })
    await paso('el cliente la ve y dice que le viene bien', async () => {
      await va(cli, 'visitas', 1500); const si = cli.getByRole('button', { name: 'Me viene bien' }); if (await si.count()) { await si.first().click(); await ve(cli, /Confirmada/) } await foto(cli, '09-cliente-visita')
    })
    await paso('el técnico sale, llega y llena el formulario, con la señal cortada a mitad', async () => {
      await saleALaVisita(tab, S.visita); await ve(tab, /zumbido/, 'lo que contó el cliente', 5).catch(() => {}); await llena(tab, { averia: true, sinSenal: true }); await foto(tab, '10-formulario')
    })
    await paso('firma y envía sin señal; al volver llega todo', async () => {
      await cierraVisita(tab); await tab.context().setOffline(false)
      const v = await hasta('que llegue la visita', async () => { const x = await api(ofi, `/visitas/${S.visita}`); return x.estado === 'pendiente_validacion' && x }, 60)
      if (!v.hallazgos.length || v.fotos.length < 3) throw new Error(`llegaron ${v.hallazgos.length} averías y ${v.fotos.length} fotos`)
      const rechazos = await tab.evaluate(() => JSON.parse(localStorage.getItem('electsun.rechazos') ?? '[]').length)
      if (rechazos) throw new Error(`el servidor rechazó ${rechazos} cambios`)
    })
    await paso('mientras se revisa, el cliente la ve con el día en que fue', async () => {
      await va(cli, 'visitas', 1500); await ve(cli, /Preparando el informe/); await ve(cli, /Hoy, \d+ de/, 'que fue hoy')
    })
    await paso('la oficina la valida y la publica; el cliente la lee', async () => {
      await publica(); await va(cli, 'visitas', 1500); await ve(cli, /Hechas/); await cli.getByRole('button', { name: /Reparación|Mantenimiento/ }).first().click(); await ve(cli, /Informe/); await limpia(cli, 'informe'); await foto(cli, '11-informe')
    })
  },

  async cotizacion() {
    const ofi = await quien('ofi'), tec = await quien('tec'), cli = await quien('cli')
    await paso('la oficina cotiza la avería', async () => {
      await va(ofi, `sistema/${S.sid}`, 2000); await boton(ofi, 'Servicio').click(); await ofi.waitForTimeout(800)
      await boton(ofi, 'Cotizar').click(); await ofi.getByLabel('Concepto').fill('Cambiar conectores MC4 flojos'); await ofi.getByLabel(/Precio de cada uno/).fill('2500'); await boton(ofi, 'Enviar al cliente').click(); await ofi.waitForTimeout(800)
      if (await ofi.getByRole('button', { name: 'Enviar', exact: true }).count()) await boton(ofi, 'Enviar').click()
      await ofi.waitForTimeout(1500)
    })
    await paso('el cliente la ve en su inicio y la acepta', async () => {
      await va(cli, '', 2000); await ve(cli, /RD\$ 2,950/); await va(cli, 'cotizaciones', 1500); await cli.getByText(/RD\$ 2,950/).first().click(); await boton(cli, 'Aceptar').click(); await cli.waitForTimeout(800)
      if ((await cli.getByRole('button', { name: /aceptar/i }).count()) > 0) await cli.getByRole('button', { name: /aceptar/i }).last().click()
      await ve(cli, /Aceptada/); await foto(cli, '12-cotizacion-aceptada')
    })
    await paso('la oficina la agenda', async () => {
      await va(ofi, 'cotizaciones', 1500); await ofi.getByText(/^COT-/).first().click(); await boton(ofi, 'Agendar').click(); await ofi.getByRole('button', { name: /^Lo que menos camino|^Lo antes posible|Luis Prueba puede/ }).first().click(); await ofi.waitForTimeout(1500)
      S.arreglo = await hasta('la visita del arreglo', visitaAbierta)
    })
    await paso('el técnico la arregla y la marca resuelta', async () => {
      await saleALaVisita(tec, S.arreglo); await llena(tec); await cierraVisita(tec, { resuelto: true })
      await hasta('que llegue', async () => (await api(ofi, `/visitas/${S.arreglo}`)).estado === 'pendiente_validacion', 60)
    })
    await paso('publicada, queda resuelta en todas partes', async () => {
      await publica()
      await va(ofi, `sistema/${S.sid}`, 2000); await boton(ofi, 'Servicio').click(); await ve(ofi, /Hallazgos abiertos · Ninguno/, 'la ficha sin hallazgos abiertos'); await foto(ofi, '13-ficha-resuelta')
      await va(ofi, 'agenda', 1500); await ve(ofi, /Nada por agendar/, 'la agenda sin nada pendiente')
      await va(cli, 'cotizaciones', 1500); await ve(cli, /Aceptada/)
    })
  },

  async cobros() {
    const ofi = await quien('ofi'), cli = await quien('cli')
    await paso('un contrato con cuota', async () => {
      await va(ofi, 'contratos', 1500); await ofi.getByRole('button', { name: /^Sin plan/ }).first().click(); await ofi.getByRole('button', { name: /, sin plan$/ }).first().click()
      await boton(ofi, 'Crear plan').click(); await ofi.locator('aside button', { hasText: /^Sí$/ }).first().click(); await ofi.locator('button', { hasText: 'Con cuota' }).first().click()
      await ofi.locator('aside input[type=number]').nth(1).fill('1500'); await ofi.locator('aside button[type=submit]').click(); await ve(ofi, /RD\$[\s·]+1,500 al mes/, 'el plan recién creado, con su cuota')
    })
    await paso('apunta el cobro y lo marca cobrado', async () => {
      await va(ofi, 'cobros', 1500); await boton(ofi, 'Apuntar cobro').click(); await boton(ofi, 'Sí, apuntar').click(); await ofi.waitForTimeout(1500)
      await ofi.getByText(/^CUO-/).first().click(); await boton(ofi, 'Marcar cobrada').click(); await ofi.waitForTimeout(600)
      if (await ofi.getByRole('button', { name: /^Sí/ }).count()) await ofi.getByRole('button', { name: /^Sí/ }).first().click()
      await ve(ofi, /1,500 cobrados/i, 'lo cobrado')
    })
    await paso('el cliente ve su factura pagada', async () => { await va(cli, 'facturas', 1500); await ve(cli, /Plan Cuidado.*Pagada/); await limpia(cli, 'facturas'); await foto(cli, '14-factura') })
  },

  async correcciones() {
    const ofi = await quien('ofi'), tec = await quien('tec'), cli = await quien('cli')
    await paso('corrige el nombre y el correo del cliente, y entra con el nuevo', async () => {
      await va(ofi, `cliente/${S.cliente}`, 1500); await ofi.getByRole('button', { name: 'Corregir sus datos' }).click()
      S.nombre = 'Familia Prueba Corregida'; await ofi.getByLabel('Nombre del cliente o de la empresa').fill(S.nombre); await ofi.getByLabel(/^Correo/).fill('familia2@demo.electsun.test'); await boton(ofi, 'Guardar').click(); await ve(ofi, /familia2@demo/)
      const otro = await navegador.newContext({ viewport: { width: 390, height: 844 }, locale: 'es-DO', timezoneId: 'America/Santo_Domingo' }), p = await otro.newPage()
      try { await p.goto(APP); await p.locator('input[type=email]').fill('familia2@demo.electsun.test'); await p.locator('input[type=password]').fill(CLAVE); await p.locator('input[type=password]').press('Enter'); await dentro(p) } finally { await otro.close() }
    })
    await paso('corrige el nombre del sistema, el sector y cómo se llega', async () => {
      await va(ofi, `taller/${S.sid}`, 2000); await cierraPanel(ofi); await boton(ofi, 'Distrito Nacional').click()
      for (const [campo, v] of [['Nombre del sistema', 'Casa de Prueba'], ['Sector', 'Sector de Prueba'], ['Cómo se llega', 'Calle de prueba 1, portón verde']]) { const i = ofi.getByLabel(campo, { exact: true }); await i.fill(v); await i.press('Tab'); await ofi.waitForTimeout(900) }
      await va(ofi, `taller/${S.sid}`, 2000); await abrePieza(ofi, /Distrito Nacional$/)
      if ((await ofi.getByLabel('Cómo se llega', { exact: true }).inputValue()) !== 'Calle de prueba 1, portón verde') throw new Error('no quedó cómo se llega')
      await va(cli, '', 2000); await ve(cli, /Casa de Prueba/, 'el nombre nuevo al cliente')
    })
    await paso('cambia un equipo equivocado y lo deshace', async () => {
      await va(ofi, `taller/${S.sid}`, 2000); await abrePieza(ofi, /^Batería, /); await boton(ofi, 'Corregir').click(); await ofi.getByRole('button', { name: /Hi-15e/ }).click(); await ve(ofi, /Hi-15e/)
      await boton(ofi, 'Deshacer').click(); await ve(ofi, /PowerGem Max/)
    })
    await paso('un técnico se va: su visita queda por agendar y él, fuera', async () => {
      await va(ofi, `sistema/${S.sid}`, 2000); await boton(ofi, 'Asignar').click(); await ofi.getByRole('button', { name: new RegExp(TEC) }).filter({ hasText: /am|pm/ }).first().click(); await ofi.waitForTimeout(1200)
      await va(ofi, 'tecnicos', 1500); await ofi.locator('.ad-tarj', { hasText: TEC }).click(); await boton(ofi, 'Quitar acceso').click(); await ve(ofi, /1 visita queda por agendar.*1 sistema queda sin técnico/)
      await ofi.getByRole('dialog').getByRole('button', { name: 'Quitar acceso' }).click(); await ve(ofi, /Sin acceso\. 1 visita por agendar|Todavía no hay técnicos/)
      await va(ofi, 'solicitudes', 1500); await ve(ofi, /sin día.*Ya no tiene acceso/); if (/Todo atendido/.test(await texto(ofi))) throw new Error('dice «Todo atendido» con una visita sin día')
      await tec.goto(APP); await ve(tec, /Vuelve a entrar|Entrar/); await va(cli, 'visitas', 1500); await ve(cli, /Falta poner el día/); await foto(cli, '15-sin-tecnico')
      await va(ofi, `cliente/${S.cliente}`, 1500); await ve(ofi, /— · próxima visita/, 'sin fecha de próxima visita: la que queda no tiene día')
    })
  },
}

try {
  await arranca()
  navegador = await chromium.launch({ ...(E.NAVEGADOR && { executablePath: E.NAVEGADOR }), args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
  for (const t of TRAMOS.filter((x) => tramos.includes(x))) { console.log(`\n── ${t} ──`); await VUELTA[t](); await guardaSesiones(); guarda() }
} catch (e) {
  if (!(e instanceof Parado)) { console.log(`MAL   ${e.message}`); malos.push(e.message) }
} finally {
  await navegador?.close().catch(() => {})
  await cierraHijos()
}
for (const f of fugas) { console.log(`MAL   ${f}`); malos.push(f) }
for (const f of [...new Set(fallos)].slice(0, 10)) console.log(`MAL   error en la consola: ${f.slice(0, 250)}`)
console.log(`\n${malos.length || fallos.length ? `${malos.length + fallos.length} fallos. Capturas del momento en ${path.join(D, 'registros')}` : 'Toda la vuelta bien'}  (${((Date.now() - T0) / 1000).toFixed(0)} s)`)
process.exit(malos.length || fallos.length ? 1 : 0)
