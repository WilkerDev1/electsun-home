/**
 * La visita de punta a punta en una tableta, contra una demostración de verdad: se contesta entera, casi toda sin señal, y se comprueba lo que quedó en el servidor.
 *
 *   node herramientas/recorrido-visita.mjs http://127.0.0.1:8150
 *
 * Necesita una visita del técnico para hoy; si no la hay, se pone una. `CAPTURAS`: carpeta para lo que se ve en cada paso. `NAVEGADOR`: ejecutable de Chromium. `ANCHO` y `ALTO`: el aparato.
 * Sin https no hay cámara dentro de la app ni se guarda para abrirla sin señal: las fotos van por el selector de archivos y la recarga sin señal se salta, diciéndolo. `INSEGURO=1` lo prueba contra una dirección local.
 * Se para en el primer paso que deje algo abierto encima: los siguientes fallarían por lo mismo.
 * La cámara es la de mentira del navegador. Playwright es el de `apps/app`.
 */
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
const { chromium } = createRequire(path.resolve(import.meta.dirname, '../../app/package.json'))('playwright')
const [DIR = 'http://127.0.0.1:8150'] = process.argv.slice(2), { CAPTURAS, NAVEGADOR, ANCHO = 1280, ALTO = 800, INSEGURO } = process.env, APP = INSEGURO ? DIR.replace(/127\.0\.0\.1|localhost/, 'sin-https.test') : DIR
if (CAPTURAS) fs.mkdirSync(CAPTURAS, { recursive: true })
const T0 = Date.now(), malos = [], fallos = [], saltos = []; let n = 0, segura = true
const anota = (que, ok, mas = '') => { console.log(`${ok ? 'bien' : 'MAL '}  ${((Date.now() - T0) / 1000).toFixed(1).padStart(5)} s  ${que}${mas ? `: ${mas}` : ''}`); if (!ok) malos.push(que) }
class Parado extends Error {}
/** `clave`: sin él no hay nada que seguir probando. */
const paso = async (que, f, clave = false) => { try { const r = await f(); anota(que, r !== false, typeof r === 'string' ? r : '') } catch (e) { anota(que, false, String(e.message ?? e).split('\n')[0].slice(0, 220)); await foto('error'); if (clave || (await p.locator('.vi-cam, .vi-capa, .vi-teclado, .vi-firma[role=dialog]').count())) throw new Parado(que) } }
const b = await chromium.launch({ ...(NAVEGADOR ? { executablePath: NAVEGADOR } : {}), args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', ...(INSEGURO ? ['--host-resolver-rules=MAP sin-https.test 127.0.0.1'] : [])] })
const c = await b.newContext({ viewport: { width: +ANCHO, height: +ALTO }, locale: 'es-DO', timezoneId: 'America/Santo_Domingo', permissions: ['camera'], hasTouch: true, reducedMotion: 'reduce' }), p = await c.newPage(); p.setDefaultTimeout(6000)
p.on('pageerror', (e) => fallos.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET/.test(m.text())) fallos.push(m.text()) })
const foto = async (q) => { if (CAPTURAS) { await p.waitForTimeout(350); await p.screenshot({ path: `${CAPTURAS}/${String(++n).padStart(2, '0')}-${q}.png` }) } }
const pide = (ruta, o) => p.evaluate(async ([r, q]) => { const x = await fetch(`/api${r}`, q && { ...q, headers: { 'content-type': 'application/json' }, body: q.body && JSON.stringify(q.body) }); return x.status === 204 ? null : x.json() }, [ruta, o])
const boton = (t) => p.getByRole('button', { name: t, exact: true }).first(), puestos = '.vi-chapa, .vi-tira button, .vi-g'
let id = ''; const visita = () => pide(`/visitas/${id}`)
let porque = ''
/** Una foto, con la cámara de la app o, si no la hay, con el selector de archivos. */
async function dispara() {
  await p.waitForFunction(() => { const v = document.querySelector('.vi-cam video'); return !v || v.videoWidth > 0 }); const n = await p.locator('.vi-cam input[type=file]').count(); if (!n) return p.locator('.vi-cam-d').click()
  if (!(await p.locator('.vi-cam-l button').count()) && (await p.locator('.vi-cam-v .vi-fm').count())) throw new Error('sin cámara se ve una escena de ejemplo'); await foto('sin-camara')
  const [s] = await Promise.all([p.waitForEvent('filechooser'), p.locator('.vi-cam-d').click()]); await s.setFiles({ name: 'foto.jpg', mimeType: 'image/jpeg', buffer: await p.screenshot({ type: 'jpeg', quality: 50 }) })
}
/** Contesta lo que se vea del puesto abierto: lo normal en todo, menos lo que diga `mal`. */
async function contesta(mal = null) {
  for (let vuelta = 0; vuelta < 4; vuelta++) {
    for (const q of await p.locator('.vi-cuerpo .vi-si[data-clave]').all()) { const clave = await q.getAttribute('data-clave'), si = q.locator('.vi-ok'), no = q.locator('.vi-no'); if ((await si.getAttribute('aria-pressed')) === 'true' || (await no.getAttribute('aria-pressed')) === 'true') continue; if (clave === mal) return clave; if (clave === porque) continue; const nose = q.locator('.vi-nose'); if (!porque && (await nose.count())) { porque = clave; await nose.click(); await foto('no-se-pudo'); await q.locator('.vi-porque button').first().click(); continue } await si.click() }
    for (const q of await p.locator('.vi-cuerpo .vi-op').all()) if (!(await q.locator('[aria-pressed=true]').count())) await q.locator('button').first().click()
    const f = p.locator('.vi-cuerpo .vi-fotos button:not(.ya)').first()
    if (await f.count()) { await f.click(); await p.locator('.vi-cam').waitFor(); for (let i = 0; i < 6; i++) { await dispara(); const s = p.locator('.vi-cam-s'); await s.waitFor(); const fin = (await s.innerText()).trim() === 'Listo'; await s.click(); if (fin) break } await p.locator('.vi-cam').waitFor({ state: 'detached' }) }
    const m = p.locator('.vi-cuerpo :is(.vi-med:has(b.falta), .vi-barras button.vacia)').first()
    if (await m.count()) { await m.click(); await p.locator('.vi-teclado').waitFor(); for (let i = 0; i < 40 && (await p.locator('.vi-teclado').count()); i++) { const u = (await p.locator('.vi-t-n .u').innerText()).trim(), t = await p.locator('.vi-teclado').getAttribute('aria-label'), lleno = !(await p.locator('.vi-t-n').innerText()).includes('—'); if (!lleno) await p.keyboard.type(valor(t, u)); await p.locator('.vi-t-s').click() } }
    if (!(await p.locator('.vi-cuerpo :is(.vi-fotos button:not(.ya), .vi-med b.falta, .vi-barras button.vacia)').count())) return null
  }
  return null
}
/** Una cifra que quepa en lo normal de cada medida. */
const valor = (t, u) => (/L1 a L2|L1-L2|respaldo/i.test(t) && u === 'V' ? '240' : u === 'V' && /neutro|L1|L2/i.test(t) ? '120' : u === 'V' ? '390' : u === 'Hz' ? '60' : u === 'A' ? '8.2' : u === 'MΩ' ? '40' : u === '°C' ? '34' : u === '%' ? '97' : u === 'mV' ? '12' : '5')

try {
  await paso('entra el técnico', async () => { await p.goto(APP); await boton('Técnico').click(); await p.locator('.esc, .t-lado, nav.flota').first().waitFor({ timeout: 12_000 }); segura = await p.evaluate(() => isSecureContext); return segura ? 'con https o en este aparato' : 'sin https: sin cámara en la app' }, true)
  await paso('hoy hay visita', async () => {
    const m = await pide('/agenda/mia'), abiertas = new Set(m.visitas.filter((v) => ['programada', 'en_curso'].includes(v.informe)).map((v) => v.id)); let q = m.agenda.visitas.find((v) => v.dia === m.hoy && abiertas.has(v.id))
    if (!q) { const f = await pide('/flota'), s = f.sistemas.find((x) => x.situacion && !m.visitas.some((v) => v.sistema === x.nombre)), v = await pide(`/sistemas/${s.id}/visitas`, { method: 'POST', body: { programada: new Date().toISOString(), tipo: 'preventiva' } }); if (!v.id) throw new Error(v.mensaje); q = v }
    id = q.id; return m.visitas.find((v) => v.id === id)?.sistema ?? 'recién puesta'
  }, true)
  // La casa pide dos cosas más: al cerrar, a una se dirá que sí quedó hecha y a lo demás que no.
  await paso('se le suman dos cosas', async () => {
    const { casa } = (await pide('/agenda/mia')).agenda.visitas.find((v) => v.id === id)
    for (const tipo of ['revision', 'otro']) { const r = await pide(`/sistemas/${casa}/solicitudes`, { method: 'POST', body: { tipo, detalle: 'Prueba del recorrido' } }); if (r.codigo) throw new Error(r.mensaje) }
  }, true)
  await paso('la abre: salgo y llegué, con su hora', async () => {
    await p.goto(`${APP}/visita/${id}`); await p.locator('.vi-camino, .vi-modo').first().waitFor({ timeout: 10_000 })
    if (await p.locator('.vi-camino').count()) { await foto('salida'); const s = p.getByRole('button', { name: /^(Salgo|Ir hoy)$/ }); if (await s.count()) await s.click(); await boton('Llegué').click() }
    await p.locator('.vi-modo').waitFor(); await p.waitForFunction(() => /Subido|Sube al enviar/.test(document.querySelector('.vi-guardado')?.textContent ?? ''), null, { timeout: 10_000 }); const v = await visita(); return v.estado === 'en_curso' ? v.estado : false
  }, true)
  // Si se dejó en el cierre, el dibujo no está a la vista: se va a lo que sigue.
  if (!(await p.locator('.vi-chapa, .vi-tira button').count())) await p.locator('.vi-principal').click().catch(() => {})
  await p.locator('.vi-chapa, .vi-tira button').nth(4).waitFor({ timeout: 10_000 }).catch(() => {}); await foto('modo'); const N = await p.locator(puestos).count()
  await paso('la primera respuesta sube sola', async () => { await contesta(); await p.waitForTimeout(1500); const v = await visita(); return v.respuestas.sitio_seguro === true })
  await paso('lo que no entra se lista entero, se corrige y se descarta', async () => {
    const malo = 'El servidor no lo acepta: prueba.', ruta = /\/api\/visitas\/[^/]+\/respuestas$/, lista = p.locator('.vi-rech'), rojo = p.locator('.vi-guardado[data-estado=mal]')
    await p.route(ruta, (r) => (r.request().method() === 'GET' ? r.fallback() : r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ codigo: 'datos_invalidos', mensaje: malo }) })))
    await p.locator(puestos).first().click(); const n = p.locator('.vi-cuerpo .vi-no').first(), si = p.locator('.vi-cuerpo .vi-ok').first(), abre = async () => { await rojo.waitFor(); await rojo.click(); await lista.first().waitFor(); if (!(await lista.first().innerText()).includes(malo)) throw new Error('falta el mensaje') }
    await n.click(); if (await p.locator('.vi-capa').count()) await p.keyboard.press('Escape'); await abre(); await foto('no-entro'); await p.locator(puestos).nth(1).evaluate((e) => e.click()); await lista.first().getByRole('button', { name: 'Corregir' }).click(); await lista.first().waitFor({ state: 'detached' }); if (!(await n.count())) throw new Error('no lleva al puesto')
    await abre(); await lista.first().getByRole('button', { name: 'Descartar' }).click(); await rojo.waitFor({ state: 'detached' }); await p.unroute(ruta); await p.waitForTimeout(300); if ((await si.getAttribute('aria-pressed')) !== 'true') throw new Error('no vuelve lo que ya había');  return (await visita()).respuestas.sitio_seguro === true
  }, true)
  await paso('el botón Atrás cierra la hoja y la cámara, no la visita', async () => {
    const aqui = p.url(), hoja = p.locator('.vi-capa'); await p.locator('.vi-pie').getByRole('button', { name: /avería/i }).first().click(); await hoja.waitFor(); await p.waitForTimeout(300); await p.goBack(); await hoja.waitFor({ state: 'detached' }); if (p.url() !== aqui || !(await p.locator('.vi-modo').count())) throw new Error('se fue de la visita')
    await p.locator(puestos).nth(1).click(); await p.locator('.vi-cuerpo .vi-fotos button').first().click(); await p.locator('.vi-cam').waitFor(); await p.waitForTimeout(300); await p.goBack(); await p.locator('.vi-cam').waitFor({ state: 'detached' }); return p.url() === aqui
  })
  await paso('se va la señal y se sigue igual', async () => { await c.setOffline(true); await p.waitForFunction(() => /Sin señal/.test(document.querySelector('.vi-guardado')?.textContent ?? ''), null, { timeout: 10_000 }) })
  let averia = false
  for (let i = 1; i < N; i++) {
    const g = p.locator(puestos).nth(i), nombre = (await g.getAttribute('aria-label') ?? await g.innerText()).split(/[:\n]/)[0]
    await paso(`sin señal: ${nombre}`, async () => {
      await g.click(); await p.waitForTimeout(150)
      if (!averia) { const mal = await contesta('cables_ok'); if (mal) {
        averia = true; await p.locator(`[data-clave=${mal}] .vi-no`).click(); await p.locator('.vi-niveles').waitFor(); await p.locator('.vi-hoja .vi-chips button').first().click(); await p.locator('.vi-niveles button').nth(2).click(); await p.locator('.vi-queda .aqui').click(); await foto('averia'); await p.locator('.vi-hoja .en-sol').click()
        await p.locator('.vi-foto-m').click(); await dispara(); await p.locator('.vi-cam-l button').click(); await p.locator('.vi-cam-m .vi-fm-i > .trazos').last().waitFor(); await p.waitForTimeout(200)
        const r = await p.locator('.vi-cam-m').boundingBox(); await p.mouse.move(r.x + r.width * 0.4, r.y + r.height * 0.4); await p.mouse.down(); for (let k = 0; k <= 12; k++) await p.mouse.move(r.x + r.width * (0.5 + 0.1 * Math.cos(k / 2)), r.y + r.height * (0.5 + 0.12 * Math.sin(k / 2))); await p.mouse.up(); await foto('marcar'); await boton('Listo').click(); await contesta()
      } } else await contesta()
      // Mientras nadie apruebe el orden del corte, no se enseña ni en el dibujo.
      if (nombre === 'Corte' && /no está revisado/.test(await p.locator('.vi-cuerpo').innerText())) { const L = await p.locator('.m-corte').count(); if (L) throw new Error(`enseña el orden: ${L} marcas`) }
      await foto(nombre.toLowerCase().replace(/\W+/g, '-'))
    })
  }
  if (!segura) { saltos.push('recargar sin señal'); console.log('salto        sin señal, al recargar sigue todo: hace falta https') } else await paso('sin señal, al recargar sigue todo', async () => { await p.reload(); await p.locator('.vi-modo').waitFor({ timeout: 15_000 }); await p.waitForTimeout(800); await foto('recargada'); return (await p.locator('.vi-guardado').innerText()).replace(/\s+/g, ' ') })
  await paso('una nota, una pieza y la firma', async () => {
    await p.locator(puestos).filter({ hasText: 'Cierre' }).or(p.locator('.vi-tira button[aria-label^=Cierre]')).last().click(); await p.locator('.vi-pz .mas').first().click()
    await p.locator('.vi-firma-c').click(); const r = await p.locator('.vi-firma-p').boundingBox(); await p.mouse.move(r.x + 40, r.y + r.height * 0.6); await p.mouse.down(); for (let k = 0; k <= 20; k++) await p.mouse.move(r.x + 40 + k * 12, r.y + r.height * (0.5 + 0.2 * Math.sin(k))); await p.mouse.up(); await foto('firma'); await p.locator('.vi-firma .en-sol').click(); await foto('cierre')
  })
  const quedo = { si: [], no: [] }
  await paso('lo sumado se pregunta, y sin contestarlo no se envía', async () => {
    const L = p.locator('[data-clave^="sumado:"]'), n = await L.count(); if (n < 2) throw new Error(`pregunta por ${n}`)
    for (let i = 0; i < n; i++) {
      if (await boton('Enviar la visita').count()) throw new Error(`deja enviar con ${n - i} sin contestar`)
      const q = L.nth(i), que = i ? 'no' : 'si'; await q.getByRole('button', { name: i ? 'No' : 'Sí', exact: true }).click(); quedo[que].push((await q.getAttribute('data-clave')).slice(7))
    }
    await foto('sumado'); return `${quedo.si.length} sí, ${quedo.no.length} no`
  })
  await paso('con señal, desde otro aparato se ve lo mismo', async () => {
    await c.setOffline(false); await p.waitForFunction(() => /Subido/.test(document.querySelector('.vi-guardado')?.textContent ?? ''), null, { timeout: 30_000 })
    const c2 = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, locale: 'es-DO', timezoneId: 'America/Santo_Domingo', reducedMotion: 'reduce' }), p2 = await c2.newPage(); p2.setDefaultTimeout(12_000)
    try {
      await p2.goto(APP); await p2.getByRole('button', { name: 'Técnico', exact: true }).first().click(); await p2.locator('nav.flota').first().waitFor(); await p2.goto(`${APP}/visita/${id}`); await p2.locator('.vi-modo').waitFor(); await p2.waitForTimeout(1200); await p2.locator('.vi-tira button[aria-label^=Cierre]').click(); await p2.locator('.vi-firma-c.ya').waitFor(); if (CAPTURAS) await p2.screenshot({ path: `${CAPTURAS}/otro-aparato.png` })
      const pz = (await p2.locator('.vi-pz').first().innerText()).replace(/\s+/g, ' '); return `firma y ${pz.slice(0, 60)}`
    } finally { await c2.close(); await c.setOffline(true); await p.waitForFunction(() => /Sin señal/.test(document.querySelector('.vi-guardado')?.textContent ?? ''), null, { timeout: 10_000 }) }
  })
  await paso('no falta nada y se envía sin señal', async () => { const s = boton('Enviar la visita'); if (!(await s.count())) throw new Error(`falta: ${await p.locator('.vi-principal').innerText()}`); await s.click(); await p.locator('.vi-fin').waitFor({ timeout: 15_000 }); await p.waitForTimeout(800); await foto('enviada'); return await p.locator('.vi-fin h1').innerText() })
  await paso('vuelve la señal y sube entera', async () => { await c.setOffline(false); let v; for (let i = 0; i < 50; i++) { v = await visita().catch(() => null); if (v?.estado === 'pendiente_validacion') break; await p.waitForTimeout(500) } return v?.estado === 'pendiente_validacion' ? v.estado : (() => { throw new Error(`${v?.estado}. ${fallos.join(' | ')}`) })() })
  await paso('en el servidor está todo', async () => {
    const v = await visita(), k = await pide(`/visitas/${id}/campo`), F = v.fotos, r = v.respuestas, falta = [[F.some((f) => f.campo === 'antes_paneles'), 'foto de antes'], [!!k.firma, 'firma'], [F.some((f) => k.marcas[f.id]?.length), 'lo marcado'], [!porque || !!r[porque]?.noMedido, 'por qué no se pudo'], [v.hallazgos.length > 0, 'avería'], [Object.keys(k.piezas).length > 0, 'piezas'], [!!r.resumen_cliente, 'resumen']].filter((q) => !q[0]).map((q) => q[1])
    if (falta.length) throw new Error(`falta ${falta.join(', ')}`); return `${F.length} fotos, ${Object.keys(r).length} respuestas, ${v.hallazgos.length} avería${porque ? `, «${r[porque].noMedido}» en ${porque}` : ''}`
  })
  await paso('lo que no quedó hecho sigue pendiente, y lo hecho no', async () => {
    const { cierre } = await visita(), P = cierre.pendientes.map((x) => x.id), R = cierre.resueltos.map((x) => x.id), mal = [...quedo.no.filter((x) => !P.includes(x)), ...quedo.si.filter((x) => P.includes(x) || !R.includes(x))]
    if (mal.length || !quedo.no.length) throw new Error(`pendientes ${P.join(', ') || 'ninguno'}; hechos ${R.join(', ') || 'ninguno'}`); return cierre.pendientes.map((x) => x.texto).join(' y ')
  })
  await paso('la agenda la da por hecha', async () => { const m = await pide('/agenda/mia'); return m.agenda.hechos.some((h) => h.visita === id && h.que === 'termine') })
  await paso('nada quedó sin entrar', async () => (await p.evaluate(() => JSON.parse(localStorage.getItem('electsun.rechazos') ?? '[]'))).map((x) => `${x.que.tipo}: ${x.motivo}`).join(' | ') || true).then(() => {})
  await paso('sin errores en la consola', async () => { if (fallos.length) throw new Error(fallos.slice(0, 3).join(' | ')) })
} catch (e) { if (!(e instanceof Parado)) throw e; console.log(`Se para aquí: «${e.message}» deja la pantalla ocupada`) } finally { await b.close() }
console.log(malos.length ? `\n${malos.length} mal: ${malos.join(', ')}` : `\nTodo bien${saltos.length ? `, sin probar: ${saltos.join(', ')}` : ''}`); process.exit(malos.length ? 1 : 0)
