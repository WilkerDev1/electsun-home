/**
 * El técnico se alarga en una visita y suelta la siguiente; la oficina la ve sin día, con el porqué, y le pone otro. Contra una demostración de verdad.
 *
 *   CLAVE=… node herramientas/recorrido-soltar.mjs http://127.0.0.1:8150
 *
 * Pone sus propias visitas de hoy. `CAPTURAS`, `NAVEGADOR`, `ANCHO` y `ALTO`, como en `recorrido-visita.mjs`; `TEMA`, `dia` o `noche`.
 */
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
const { chromium } = createRequire(path.resolve(import.meta.dirname, '../../app/package.json'))('playwright')
const [APP = 'http://127.0.0.1:8150'] = process.argv.slice(2), { CAPTURAS, NAVEGADOR, ANCHO = 390, ALTO = 844, CLAVE = 'demo', TEMA } = process.env
if (CAPTURAS) fs.mkdirSync(CAPTURAS, { recursive: true })
const T0 = Date.now(), malos = [], fallos = []; let n = 0, p
const foto = async (q) => { if (!CAPTURAS) return; if (TEMA) await p.evaluate((t) => { document.documentElement.dataset.tema = t }, TEMA); await p.waitForTimeout(500); await p.screenshot({ path: `${CAPTURAS}/${String(++n).padStart(2, '0')}-${q}.png` }) }
const paso = async (que, f) => { let ok = true, mas = ''; try { const r = await f(); ok = r !== false; mas = typeof r === 'string' ? r : '' } catch (e) { ok = false; mas = String(e.message ?? e).split('\n')[0].slice(0, 240); await foto('error') } console.log(`${ok ? 'bien' : 'MAL '}  ${((Date.now() - T0) / 1000).toFixed(1).padStart(5)} s  ${que}${mas ? `: ${mas}` : ''}`); if (!ok) malos.push(que) }
async function cuenta(quien) {
  const cab = { 'content-type': 'application/json', origin: APP }, r = await fetch(`${APP}/api/sesion`, { method: 'POST', headers: cab, body: JSON.stringify({ correo: `${quien}@demo.electsun.test`, clave: CLAVE }) }), { token, usuario } = await r.json()
  return { usuario, pide: async (ruta, metodo = 'GET', body) => { const x = await fetch(`${APP}/api${ruta}`, { method: metodo, headers: { ...cab, authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) }), j = x.status === 204 ? null : await x.json().catch(() => null); if (!x.ok) throw new Error(`${metodo} ${ruta}: ${x.status} ${j?.mensaje ?? ''}`); return j } }
}
const oficina = await cuenta('admin'), tec = await cuenta('tecnico')
const casas = (await oficina.pide('/flota')).sistemas.filter((s) => /Villa Naco|Los Jardines|Arroyo Hondo|Costambar|Finca/.test(s.nombre)).slice(0, 2)
// Lo que estuviera abierto se da por dejado: con otra visita en curso no se puede empezar.
{ const M = (await tec.pide('/agenda/mia')).agenda; for (const v of M.visitas) if (M.hechos.some((h) => h.visita === v.id && h.que === 'llegue') && !M.hechos.some((h) => h.visita === v.id && h.que === 'termine')) await tec.pide('/agenda/hechos', 'POST', { id: crypto.randomUUID(), visita: v.id, que: 'termine', cuando: new Date().toISOString(), resueltos: [] }) }
const pon = (s) => oficina.pide(`/sistemas/${s.id}/visitas`, 'POST', { programada: new Date().toISOString(), tipo: 'preventiva', tecnicoId: tec.usuario.id, motivo: 'Prueba de soltar' })
const A = await pon(casas[0]), B = await pon(casas[1]), min = new Date().getHours() * 60 + new Date().getMinutes(); if (min < 1300) await oficina.pide(`/agenda/visitas/${B.id}`, 'PUT', { dicho: { desde: min, hasta: min + 120 } })
const b = await chromium.launch(NAVEGADOR ? { executablePath: NAVEGADOR } : {}), abre = async (papel) => { const c = await b.newContext({ viewport: { width: +ANCHO, height: +ALTO }, locale: 'es-DO', timezoneId: 'America/Santo_Domingo', hasTouch: +ANCHO < 1000, reducedMotion: 'reduce' }); p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', (e) => fallos.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') fallos.push(m.text()) }); await p.goto(APP); await p.getByRole('button', { name: papel, exact: true }).first().click(); await p.locator('.esc, .t-lado, nav.flota').first().waitFor({ timeout: 12_000 }); await p.waitForTimeout(1500); return c }
const suelta = async () => {
  await p.getByRole('button', { name: /problema/i }).first().click(); await p.getByRole('button', { name: 'No me da tiempo' }).click(); await p.locator('.vi-mas-h button').last().click()
  const f = p.locator('.vi-ef', { hasText: casas[1].nombre }); await foto('a-quien-mueve'); await f.getByRole('button', { name: 'Soltarla' }).click(); await f.getByText('Vuelve a la oficina').waitFor(); await foto('la-suelta'); await p.getByRole('button', { name: 'Avisar a la oficina' }).click(); await p.getByText('Una visita vuelve a la oficina').waitFor()
}
const enCola = () => p.evaluate(() => JSON.parse(localStorage.getItem('electsun.cola') ?? '[]').map((x) => x.tipo)), suya = async () => { const v = (await oficina.pide('/flota')).agenda.find((q) => q.id === B.id); return { ...v, tecnico: v.tecnicoId } }
try {
  await paso('el técnico llega a la primera', async () => { await abre('Técnico'); await p.goto(`${APP}/visita/${A.id}`); await p.locator('.vi-camino').waitFor({ timeout: 15_000 }); await p.getByRole('button', { name: /^(Salgo|Ir hoy)$/ }).click() })
  await paso('la suelta, se arrepiente y no sale nada', async () => { await suelta(); await foto('aviso'); await p.locator('.avisos > *').filter({ hasText: 'vuelve a la oficina' }).getByRole('button', { name: 'Deshacer' }).click(); await p.waitForTimeout(600); if ((await enCola()).includes('soltar')) throw new Error('sigue en la cola'); await p.waitForTimeout(8000); return (await suya()).tecnico === tec.usuario.id })
  await paso('la suelta de verdad: la oficina recibe quién y por qué', async () => { await suelta(); for (let i = 0; i < 30 && (await suya()).tecnico; i++) await p.waitForTimeout(500); const v = await suya(); if (v.dia || !v.soltada) throw new Error(JSON.stringify(v).slice(0, 200)); return `${v.soltada.quien}: ${v.soltada.motivo}` })
  await paso('ya no está en su día', async () => { await p.goto(APP); await p.waitForTimeout(2500); await foto('su-dia'); return !(await tec.pide('/agenda/mia')).agenda.visitas.some((v) => v.id === B.id) })
  await p.context().close()
  await paso('la oficina la ve en el inicio, con el porqué', async () => { await abre('Administración'); const f = p.locator('.ad-ya-va', { hasText: `${casas[1].nombre}, sin día` }).first(); await f.scrollIntoViewIfNeeded(); await f.getByText('Se alarga la visita').waitFor(); await foto('oficina'); await f.click(); await p.locator('.ad-hoja').getByText('Se alarga la visita').waitFor(); await foto('hoja') })
  await paso('le pone día y deja de estar suelta', async () => { // Con huecos propuestos, el día y el técnico se eligen detrás de «Elegir día y técnico».
    const h = p.locator('.ad-hoja'), elegir = h.getByRole('button', { name: 'Elegir día y técnico' }); await h.getByRole('button', { name: /^(Agendar|Elegir día y técnico)$/ }).first().waitFor()
    if (await elegir.count()) { await elegir.click(); await h.getByText('Rafael', { exact: true }).click(); await h.getByText('lun', { exact: true }).first().click() }
    await p.locator('.ad-hoja').getByRole('button', { name: 'Agendar', exact: true }).click(); for (let i = 0; i < 20 && !(await suya()).dia; i++) await p.waitForTimeout(500); const v = await suya(); if (!v.dia || !v.tecnico || v.soltada) throw new Error(JSON.stringify(v).slice(0, 200)); await p.waitForTimeout(800); if (await p.locator('.ad-ya-va', { hasText: `${casas[1].nombre}, sin día` }).count()) throw new Error('sigue saliendo'); return v.dia })
  await paso('sin errores en la consola', async () => { if (fallos.length) throw new Error(fallos.slice(0, 3).join(' | ')) })
} finally { await b.close(); for (const v of [A, B]) await oficina.pide(`/visitas/${v.id}/cancelar`, 'POST', { motivo: 'Era una prueba' }).catch(() => {}) }
console.log(malos.length ? `\n${malos.length} mal: ${malos.join(', ')}` : '\nTodo bien'); process.exit(malos.length ? 1 : 0)
