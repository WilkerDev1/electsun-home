/**
 * Lo que se hace sin señal no se pierde: dos pestañas, la oficina que cancela o reasigna mientras tanto, y lo que el servidor no acepta. Contra una demostración de verdad.
 *
 *   CLAVE=… node herramientas/recorrido-cola.mjs http://127.0.0.1:8150
 *
 * Pone sus propias visitas de hoy y no las cierra. `CAPTURAS`, `NAVEGADOR`, `ANCHO` y `ALTO`, como en `recorrido-visita.mjs`.
 */
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
const { chromium } = createRequire(path.resolve(import.meta.dirname, '../../app/package.json'))('playwright')
const [APP = 'http://127.0.0.1:8150'] = process.argv.slice(2), { CAPTURAS, NAVEGADOR, ANCHO = 390, ALTO = 844, CLAVE = 'demo' } = process.env
if (CAPTURAS) fs.mkdirSync(CAPTURAS, { recursive: true })
const T0 = Date.now(), malos = [], fallos = []; let n = 0, p
const paso = async (que, f) => { let ok = true, mas = ''; try { const r = await f(); ok = r !== false; mas = typeof r === 'string' ? r : '' } catch (e) { ok = false; mas = String(e.message ?? e).split('\n')[0].slice(0, 240); await foto('error') } console.log(`${ok ? 'bien' : 'MAL '}  ${((Date.now() - T0) / 1000).toFixed(1).padStart(5)} s  ${que}${mas ? `: ${mas}` : ''}`); if (!ok) malos.push(que) }
const foto = async (q) => { if (CAPTURAS) { await p.waitForTimeout(350); await p.screenshot({ path: `${CAPTURAS}/${String(++n).padStart(2, '0')}-${q}.png` }) } }
/** La API con la cuenta de alguien. */
async function cuenta(quien) {
  const cab = { 'content-type': 'application/json', origin: APP }, r = await fetch(`${APP}/api/sesion`, { method: 'POST', headers: cab, body: JSON.stringify({ correo: `${quien}@demo.electsun.test`, clave: CLAVE }) }), { token, usuario } = await r.json()
  return { usuario, pide: async (ruta, metodo = 'GET', body) => { const x = await fetch(`${APP}/api${ruta}`, { method: metodo, headers: { ...cab, authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) }), j = x.status === 204 ? null : await x.json(); if (!x.ok) throw new Error(`${metodo} ${ruta}: ${x.status} ${j?.mensaje ?? ''}`); return j } }
}
const oficina = await cuenta('admin'), tec = await cuenta('tecnico'), otro = await cuenta('tecnico2')
const b = await chromium.launch(NAVEGADOR ? { executablePath: NAVEGADOR } : {}), c = await b.newContext({ viewport: { width: +ANCHO, height: +ALTO }, locale: 'es-DO', timezoneId: 'America/Santo_Domingo', hasTouch: true, reducedMotion: 'reduce' })
const oye = (q) => { q.setDefaultTimeout(8000); q.on('pageerror', (e) => fallos.push(e.message)); q.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET/.test(m.text())) fallos.push(m.text()) }) }
p = await c.newPage(); oye(p)
const guardado = (q, r) => q.waitForFunction((s) => new RegExp(s).test(document.querySelector('.vi-guardado')?.textContent ?? ''), r, { timeout: 30_000 }), enCola = (q) => q.evaluate(() => JSON.parse(localStorage.getItem('electsun.cola') ?? '[]').map((x) => x.tipo))
const casas = (await oficina.pide('/flota')).sistemas.filter((s) => s.situacion && !/Haina|Casa Gazcue/.test(s.nombre)).map((s) => s.id)
/** Una visita de hoy para el técnico, abierta en su teléfono antes de quedarse sin señal. */
async function nueva(k) {
  // Con otra abierta no deja empezar: la de antes se da por dejada.
  await c.setOffline(false); const M = (await tec.pide('/agenda/mia')).agenda; for (const v of M.visitas) if (M.hechos.some((h) => h.visita === v.id && h.que === 'llegue') && !M.hechos.some((h) => h.visita === v.id && h.que === 'termine')) await tec.pide('/agenda/hechos', 'POST', { id: crypto.randomUUID(), visita: v.id, que: 'termine', cuando: new Date().toISOString(), resueltos: [] })
  const v = await oficina.pide(`/sistemas/${casas[k]}/visitas`, 'POST', { programada: new Date().toISOString(), tipo: 'preventiva', tecnicoId: tec.usuario.id, motivo: 'Prueba de la cola' }).catch(async () => { const m = await tec.pide('/agenda/mia'); throw new Error(`no se pudo poner: ${m.hoy}`) })
  await p.goto(`${APP}/visita/${v.id}`); await p.locator('.vi-camino, .vi-modo').first().waitFor({ timeout: 15_000 }); await p.waitForTimeout(800); return v.id
}
/** Sin señal: llega, contesta y anota una avería con su foto. */
async function trabaja(texto) {
  await c.setOffline(true); await guardado(p, 'Sin señal').catch(() => {})
  const s = p.getByRole('button', { name: /^(Salgo|Ir hoy)$/ }); if (await s.count()) await s.click(); await p.getByRole('button', { name: 'Llegué', exact: true }).first().click(); await p.locator('.vi-modo').waitFor()
  await p.locator('.vi-cuerpo .vi-ok').first().click(); await averia(p, texto)
}
/** `entra` falso: el servidor va a rechazar la foto, y la cámara vuelve a estar vacía. */
async function averia(q, texto, queda = 'pendiente', entra = true) {
  await q.locator('.vi-pie').getByRole('button', { name: /avería/i }).first().click(); const h = q.locator('.vi-hoja'); await h.waitFor(); await h.locator('.vi-in').fill(texto); await h.locator('.vi-niveles button').nth(1).click(); await h.locator(`.vi-queda .${queda}`).click()
  await h.locator('.vi-hf .mas').click(); await q.locator('.vi-cam').waitFor(); const [f] = await Promise.all([q.waitForEvent('filechooser'), q.locator('.vi-cam-d').click()]); await f.setFiles({ name: 'foto.jpg', mimeType: 'image/jpeg', buffer: await q.screenshot({ type: 'jpeg', quality: 40 }) })
  if (entra) await q.locator('.vi-cam-s').click(); else { await q.waitForFunction(() => localStorage.getItem('electsun.rechazos')?.includes('no_es_tu_visita'), null, { timeout: 10_000 }); await q.locator('.vi-cam .ic').first().click() } await q.locator('.vi-cam').waitFor({ state: 'detached' }); if (await h.count()) { const g = h.getByRole('button', { name: 'Guardar', exact: true }); if (await g.count()) await g.click() } await h.waitFor({ state: 'detached' })
}
const vuelve = async () => { await c.setOffline(false); await p.waitForFunction(() => JSON.parse(localStorage.getItem('electsun.cola') ?? '[]').length === 0, null, { timeout: 40_000 }) }
const nadaFuera = async () => { const R = await p.evaluate(() => JSON.parse(localStorage.getItem('electsun.rechazos') ?? '[]').map((r) => `${r.que.tipo}: ${r.motivo}`)); if (R.length) throw new Error(R.join(' | ')) }

try {
  await paso('entra el técnico', async () => { await p.goto(APP); await p.getByRole('button', { name: 'Técnico', exact: true }).first().click(); await p.locator('.esc, .t-lado, nav.flota').first().waitFor({ timeout: 12_000 }) })
  let A
  await paso('la oficina cancela mientras trabaja sin señal: todo llega y se dice', async () => {
    A = await nueva(0); await trabaja('Soporte suelto'); await oficina.pide(`/visitas/${A}/cancelar`, 'POST', { motivo: 'El cliente no puede' }); await vuelve(); await nadaFuera()
    const v = await oficina.pide(`/visitas/${A}`); if (v.estado !== 'en_curso' || v.llego?.porque !== 'cancelada') throw new Error(`${v.estado} ${JSON.stringify(v.llego)}`); const h = v.hallazgos.find((q) => q.titulo === 'Soporte suelto'); if (!h || !v.fotos.some((f) => f.campo === `hallazgo:${h.id}`)) throw new Error('falta la avería o su foto')
    await guardado(p, 'Visita cancelada'); await foto('cancelada'); await p.locator('.vi-guardado').click(); await p.getByRole('button', { name: 'Entendido' }).waitFor(); const t = await p.locator('.vi-rech p').innerText(); await foto('cancelada-dice'); await p.getByRole('button', { name: 'Entendido' }).click(); await guardado(p, 'Subido'); return t
  })
  await paso('la oficina se la da a otro: lo suyo va aparte y la app no se lía', async () => {
    const B = await nueva(1); await trabaja('Borne flojo'); await oficina.pide(`/visitas/${B}`, 'PUT', { tecnicoId: otro.usuario.id }); await vuelve(); await nadaFuera(); await guardado(p, 'otro técnico'); await p.locator('.vi-guardado').click(); await p.getByRole('button', { name: 'Entendido' }).click()
    // Sigue trabajando en la misma pantalla: lo nuevo también cae en la suya.
    await averia(p, 'Cable pelado', 'aqui'); await p.waitForFunction(() => JSON.parse(localStorage.getItem('electsun.cola') ?? '[]').length === 0, null, { timeout: 30_000 }); await nadaFuera(); await foto('reasignada')
    const suya = await otro.pide(`/visitas/${B}`), v = await tec.pide(`/visitas/${B}`); if (suya.hallazgos.length || v.id === B || v.hallazgos.length !== 2) throw new Error(`del otro ${suya.hallazgos.length}, suya ${v.hallazgos.length}, ${v.id === B ? 'mismo id' : 'aparte'}`)
    await p.reload(); await p.locator('.vi-modo').waitFor({ timeout: 15_000 }); await p.waitForTimeout(1500); return `aparte, con ${v.fotos.length} fotos`
  })
  await paso('dos pestañas sin señal: no se borran nada y al volver sube todo una vez', async () => {
    const C = await nueva(2); await trabaja('Desde la primera'); const q = await c.newPage(); oye(q); await c.setOffline(false); await q.goto(`${APP}/visita/${C}`); await q.locator('.vi-modo').waitFor({ timeout: 15_000 }); await p.waitForFunction(() => JSON.parse(localStorage.getItem('electsun.cola') ?? '[]').length === 0, null, { timeout: 40_000 }); await c.setOffline(true); await guardado(q, 'Sin señal')
    await averia(p, 'Otra de la primera'); await averia(q, 'Desde la segunda'); await averia(p, 'Una más de la primera'); await p.waitForTimeout(300); const E = await enCola(p); if (E.filter((t) => t === 'hallazgo').length !== 3 || E.filter((t) => t === 'foto').length !== 3) throw new Error(E.join(', '))
    await q.close(); await vuelve(); await nadaFuera(); const v = await tec.pide(`/visitas/${C}`); const H = v.hallazgos.filter((h) => !h.campo); if (H.length !== 4 || new Set(v.fotos.map((f) => f.id)).size !== 4) throw new Error(`${H.length} averías, ${v.fotos.length} fotos`); return `${E.length} cosas en espera, 4 averías y 4 fotos en el servidor`
  })
  await paso('corregir y quitar una avería, con «Deshacer», y desde otro aparato', async () => {
    const id = p.url().split('/').at(-1), v0 = await tec.pide(`/visitas/${id}`), h = v0.hallazgos.find((q) => q.titulo === 'Otra de la primera'); await tec.pide(`/hallazgos/${h.id}`, 'PUT', { titulo: 'Corregida en otro sitio' }); await p.reload(); await p.locator('.vi-modo').waitFor({ timeout: 15_000 })
    const fila = (t) => p.locator('.vi-av').filter({ hasText: t }).first(); await fila('Corregida en otro sitio').waitFor(); await fila('Una más de la primera').click(); await p.locator('.vi-hoja .vi-queda .aqui').click(); await foto('corregir'); await p.locator('.vi-hoja').getByRole('button', { name: 'Guardar', exact: true }).click(); await p.locator('.vi-hoja').waitFor({ state: 'detached' })
    await fila('Corregida en otro sitio').click(); await p.locator('.vi-hoja').getByRole('button', { name: 'Quitar', exact: true }).click(); await fila('Corregida en otro sitio').waitFor({ state: 'detached' }); await p.getByRole('button', { name: 'Deshacer' }).click(); await fila('Corregida en otro sitio').waitFor()
    await fila('Corregida en otro sitio').click(); await p.locator('.vi-hoja').getByRole('button', { name: 'Quitar', exact: true }).click(); await p.waitForTimeout(8500); await p.waitForFunction(() => JSON.parse(localStorage.getItem('electsun.cola') ?? '[]').length === 0, null, { timeout: 30_000 }); await nadaFuera()
    const v = await tec.pide(`/visitas/${id}`); if (v.hallazgos.filter((h) => !h.campo).length !== 3 || v.hallazgos.find((q) => q.titulo === 'Una más de la primera')?.queda !== 'aqui') throw new Error(JSON.stringify(v.hallazgos.map((q) => [q.titulo, q.queda])))
  })
  await paso('lo que no entra se queda: descartar una foto pregunta, y reintentar la sube', async () => {
    const id = p.url().split('/').at(-1), antes = (await tec.pide(`/visitas/${id}`)).fotos.length
    await p.evaluate(() => { const f = window.fetch; window.fetch = (u, o) => (o?.method === 'POST' && /\/fotos$/.test(String(u)) ? Promise.resolve(new Response(JSON.stringify({ codigo: 'no_es_tu_visita', mensaje: 'No es tu visita.' }), { status: 403, headers: { 'content-type': 'application/json' } })) : f(u, o)) })
    await averia(p, 'Con foto rechazada', 'pendiente', false); const rojo = p.locator('.vi-guardado[data-estado=mal]'); await rojo.waitFor(); await p.waitForTimeout(600); await p.reload(); await rojo.waitFor({ timeout: 15_000 }); await rojo.click(); await p.locator('.vi-rech').waitFor(); await p.waitForTimeout(400); if (!(await p.locator('.vi-rech img').evaluate((i) => i.naturalWidth))) throw new Error('la foto no se ve tras recargar'); await foto('no-entro')
    await p.getByRole('button', { name: 'Descartar' }).click(); await foto('descartar'); await p.getByRole('button', { name: 'Conservar' }).click(); await p.getByRole('button', { name: 'Reintentar', exact: true }).click(); await rojo.waitFor({ state: 'detached' })
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('electsun.cola') ?? '[]').length === 0, null, { timeout: 30_000 }); await nadaFuera(); const v = await tec.pide(`/visitas/${id}`); return v.fotos.length === antes + 1
  })
  await paso('sin errores en la consola', async () => { if (fallos.length) throw new Error(fallos.slice(0, 3).join(' | ')) })
} finally { await b.close() }
console.log(malos.length ? `\n${malos.length} mal: ${malos.join(', ')}` : '\nTodo bien'); process.exit(malos.length ? 1 : 0)
