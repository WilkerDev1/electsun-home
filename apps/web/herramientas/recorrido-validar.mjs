/**
 * La oficina valida lo que envió el técnico: lo que no quedó, su nota y si la visita ya estaba cancelada o era de otro. Contra una demostración de verdad.
 *
 *   CLAVE=… node herramientas/recorrido-validar.mjs http://127.0.0.1:8150
 *
 * Pone sus propias visitas de hoy. `CAPTURAS`, `NAVEGADOR`, `ANCHO` y `ALTO`, como en `recorrido-visita.mjs`; `TEMA=dia` o `noche` para las capturas.
 */
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
const { chromium } = createRequire(path.resolve(import.meta.dirname, '../../app/package.json'))('playwright')
const [APP = 'http://127.0.0.1:8150'] = process.argv.slice(2), { CAPTURAS, NAVEGADOR, ANCHO = 1440, ALTO = 900, CLAVE = 'demo', TEMA } = process.env
if (CAPTURAS) fs.mkdirSync(CAPTURAS, { recursive: true })
const malos = [], fallos = []; let n = 0, p
const paso = async (que, f) => { let ok = true, mas = ''; try { const r = await f(); ok = r !== false; mas = typeof r === 'string' ? r : '' } catch (e) { ok = false; mas = String(e.message ?? e).split('\n')[0].slice(0, 240); await foto('error') } console.log(`${ok ? 'bien' : 'MAL '}  ${que}${mas ? `: ${mas}` : ''}`); if (!ok) malos.push(que) }
const foto = async (q) => { if (CAPTURAS && p) { if (TEMA) await p.evaluate((t) => { document.documentElement.dataset.tema = t }, TEMA); await p.waitForTimeout(500); await p.screenshot({ path: `${CAPTURAS}/${String(++n).padStart(2, '0')}-${q}.png` }) } }
async function cuenta(quien) {
  const cab = { 'content-type': 'application/json', origin: APP }, r = await fetch(`${APP}/api/sesion`, { method: 'POST', headers: cab, body: JSON.stringify({ correo: `${quien}@demo.electsun.test`, clave: CLAVE }) }), { token, usuario } = await r.json()
  return { usuario, pide: async (ruta, metodo = 'GET', body) => { const x = await fetch(`${APP}/api${ruta}`, { method: metodo, headers: { ...cab, authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) }), j = x.status === 204 ? null : await x.json(); if (!x.ok) throw new Error(`${metodo} ${ruta}: ${x.status} ${j?.mensaje ?? ''}`); return j } }
}
const oficina = await cuenta('admin'), tec = await cuenta('tecnico'), otro = await cuenta('tecnico2'), hecho = (visita, que, mas) => ({ id: crypto.randomUUID(), visita, que, cuando: new Date().toISOString(), ...mas })
const casas = (await oficina.pide('/flota')).sistemas.filter((s) => s.situacion && !/Haina|Casa Gazcue/.test(s.nombre))
/** Una visita que el técnico hizo sin señal mientras la oficina la cancelaba o se la daba a otro, y que ya envió. */
async function enviada(k, como) {
  const s = casas[k], v = await oficina.pide(`/sistemas/${s.id}/visitas`, 'POST', { programada: new Date().toISOString(), tipo: 'correctiva', tecnicoId: tec.usuario.id, motivo: 'El inversor se apaga de noche' })
  await (como === 'cancelada' ? oficina.pide(`/visitas/${v.id}/cancelar`, 'POST', { motivo: 'El cliente no puede' }) : oficina.pide(`/visitas/${v.id}`, 'PUT', { tecnicoId: otro.usuario.id }))
  await tec.pide(`/visitas/${v.id}/empezar`, 'POST', { cuando: new Date().toISOString() }); await tec.pide(`/visitas/${v.id}/hallazgos`, 'POST', { tipo: 'inversor', titulo: 'Ventilador trabado', severidad: 'media', descripcion: 'Suena al arrancar', queda: 'pendiente' })
  const r = await tec.pide(`/visitas/${v.id}`), M = [...(r.cierre?.pendientes ?? []), ...(r.cierre?.resueltos ?? [])]
  const f = await tec.pide(`/visitas/${v.id}/enviar`, 'POST', { termine: hecho(v.id, 'termine', { resueltos: [], nota: 'Falta el ventilador, lo traigo el martes' }) }); return { id: f.id, nombre: s.nombre, motivos: M.length }
}
const b = await chromium.launch(NAVEGADOR ? { executablePath: NAVEGADOR } : {}), c = await b.newContext({ viewport: { width: +ANCHO, height: +ALTO }, locale: 'es-DO', timezoneId: 'America/Santo_Domingo', reducedMotion: 'reduce' })
try {
  let A, B
  await paso('el técnico envía una cancelada y una que ya era de otro', async () => { A = await enviada(3, 'cancelada'); B = await enviada(4, 'reasignada'); const a = await oficina.pide(`/visitas/${A.id}`); return `${a.estado}, ${JSON.stringify(a.cierre)}` })
  p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', (e) => fallos.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) fallos.push(m.text()) })
  await paso('entra la oficina y ve cuántas esperan', async () => { await p.goto(APP); await p.getByRole('button', { name: 'Administración', exact: true }).first().click(); const q = p.getByText(/visitas? por validar/); await q.first().waitFor({ timeout: 15_000 }); await q.first().scrollIntoViewIfNeeded(); await foto('inicio'); await q.first().click(); await p.locator('.ad-val-r').waitFor(); await foto('validar') ; return true })
  const abre = async (q) => { const f = p.locator('.ad-sol li button').filter({ hasText: q.nombre }).filter({ hasText: q.marca }).first(); if (+ANCHO < 700) { await p.keyboard.press('Escape'); await p.waitForTimeout(500) } await f.waitFor(); await f.click(); await p.locator('.ad-val-a').waitFor() }
  await paso('la que ya era de otro lo dice', async () => { await abre({ ...B, marca: 'Reasignada' }); await foto('reasignada'); const t = await p.locator('.ad-val-a').innerText(); if (!/cuando ya era de/.test(t)) throw new Error(t); return t })
  await paso('la cancelada lo dice, con lo que no quedó y la nota', async () => { await abre({ ...A, marca: 'Cancelada' }); await foto('cancelada'); const t = await p.locator('.ad-val').innerText(); if (!/después de cancelarla \(El cliente no puede\)/.test(t) || !/Quedó sin resolver/.test(t) || !/Falta el ventilador/.test(t) || !/Ventilador trabado/.test(t)) throw new Error(t.replace(/\n/g, ' | ')); return true })
  await paso('se corrige, pregunta antes y se publica al cliente', async () => {
    const m = p.locator('.ad-val-m button').first(); await m.click(); if (await m.getAttribute('aria-checked') !== 'true') throw new Error('no cambió'); await p.locator('#ad-val-r').fill('Revisamos el inversor. Falta cambiar un ventilador.'); await p.getByRole('button', { name: 'Publicar al cliente' }).click(); await p.locator('.ad-val-r').scrollIntoViewIfNeeded(); await foto('pregunta')
    await p.getByRole('button', { name: 'Publicar', exact: true }).click(); await p.getByText(/, publicada/).first().waitFor(); await foto('publicada'); const v = await oficina.pide(`/visitas/${A.id}`); if (v.estado !== 'cerrada' || !/ventilador/.test(v.resumen) || !v.cierre.resueltos.length) throw new Error(`${v.estado} ${v.resumen} ${JSON.stringify(v.cierre)}`); return `${v.cierre.resueltos.length} resueltos, ${v.cierre.pendientes.length} pendientes`
  })
  await paso('sin errores en la consola', async () => { if (fallos.length) throw new Error(fallos.slice(0, 3).join(' | ')) })
} finally { await b.close() }
console.log(malos.length ? `\n${malos.length} mal: ${malos.join(', ')}` : '\nTodo bien'); process.exit(malos.length ? 1 : 0)
