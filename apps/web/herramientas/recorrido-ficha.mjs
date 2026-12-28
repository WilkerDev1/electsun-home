/**
 * Recorrido de la ficha de un sistema contra una demostración de verdad (`MODO_DEMO=1`): documentos, quién lo atiende, garantías y deshacer.
 *
 *   node herramientas/recorrido-ficha.mjs http://127.0.0.1:8150
 *
 * Sube un documento y lo quita, cambia el técnico y lo devuelve, anota una garantía y la deja como estaba, y cobra una factura y deshace el
 * cobro. `ANCHO`: 390, 1440… `TEMA=noche` para las capturas de noche. `CAPTURAS` y `NAVEGADOR`, como en `recorrido.mjs`.
 */
import { chromium } from 'playwright'
import fs from 'node:fs'
const [APP = 'http://127.0.0.1:8150'] = process.argv.slice(2), { CAPTURAS, NAVEGADOR, TEMA } = process.env, width = +(process.env.ANCHO ?? 1440), chico = width < 1120
if (CAPTURAS) fs.mkdirSync(CAPTURAS, { recursive: true })
const T0 = Date.now(), malos = [], fallos = []; let n = 0
const b = await chromium.launch(NAVEGADOR ? { executablePath: NAVEGADOR } : {}), c = await b.newContext({ viewport: { width, height: width < 700 ? 844 : 900 }, hasTouch: chico, locale: 'es-DO', timezoneId: 'America/Santo_Domingo' }), p = await c.newPage(); p.setDefaultTimeout(8000)
p.on('pageerror', (e) => fallos.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') fallos.push(m.text()) })
// El tema lo pone la app según la hora: para la captura se fuerza el pedido.
const foto = async (que) => { if (!CAPTURAS) return; await p.evaluate((t) => { document.documentElement.dataset.tema = t }, TEMA === 'noche' ? 'noche' : 'dia'); await p.waitForTimeout(450); await p.screenshot({ path: `${CAPTURAS}/${String(++n).padStart(2, '0')}-${que}-${width}${TEMA === 'noche' ? '-noche' : ''}.png` }) }
const paso = async (que, f) => { let ok = true, mas = ''; try { const r = await f(); ok = r !== false; mas = typeof r === 'string' ? r : '' } catch (e) { ok = false; mas = String(e.message ?? e).split('\n')[0].slice(0, 200); await foto('mal') } if (!ok) malos.push(que); console.log(`${ok ? '✓' : '✗'} ${que}${mas ? `: ${mas}` : ''}`) }
const boton = (t, en = p) => en.getByRole('button', { name: t, exact: true }), dentro = () => p.locator('.esc, .movil, .adm-m').first().waitFor()
const api = (r) => p.evaluate(async (r) => { const x = await fetch('/api' + r); return x.ok ? x.json() : x.status }, r)
const aviso = p.locator('.aviso-f'), hoja = (t) => p.getByRole('dialog', { name: t }), /** Lo recogido se abre con su fila. */ servicio = async (sel) => { const f = p.locator(`${sel.split(' ')[0]} > .cr-fb`); await p.locator(sel.split(' ')[0]).waitFor(); if ((await f.count()) && (await f.getAttribute('aria-expanded')) === 'false') await f.click(); await p.locator(sel).first().evaluate((e) => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(350) }
try {
  await paso('entra como administración', async () => { await p.goto(APP); await boton('Administración', p.locator('.pu-d')).click(); await dentro() })
  const flota = await api('/flota'), casa = flota.sistemas.find((s) => s.tecnico) ?? flota.sistemas[0]
  await paso(`abre la ficha de «${casa.nombre}»`, async () => { await p.goto(`${APP}/sistemas/${casa.id}`); await dentro(); await servicio('#sec-documentos') })

  await paso('sube un documento, lo corrige y lo quita', async () => {
    const nombre = `prueba-${Date.now().toString(36)}`
    const card = p.locator('#sec-documentos'), antes = (await api(`/sistemas/${casa.id}/documentos`)).length
    const [campo] = await Promise.all([p.waitForEvent('filechooser'), boton('Subir un documento', card).click()])
    await campo.setFiles({ name: `${nombre}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n') })
    const h = hoja('Subir un documento'); await h.getByRole('radio', { name: 'Plano', exact: true }).click(); await h.getByRole('radio', { name: 'Oficina y técnico' }).click(); await foto('documento-subir')
    await boton('Subir', h).click(); await h.waitFor({ state: 'hidden' })
    await boton(`Corregir ${nombre}`, card).click(); const e = hoja('Corregir un documento'); await e.getByRole('radio', { name: 'El cliente también' }).click(); await foto('documento-corregir'); await boton('Guardar', e).click(); await e.waitFor({ state: 'hidden' })
    const d = (await api(`/sistemas/${casa.id}/documentos`)).find((q) => q.nombre === nombre); if (d?.ve !== 'todos') return false; await servicio('#sec-documentos'); await foto('documentos')
    await boton(`Corregir ${nombre}`, card).click(); await boton('Quitar', e).click(); await boton('Sí, quitarlo', e).click(); await e.waitFor({ state: 'hidden' })
    return (await api(`/sistemas/${casa.id}/documentos`)).length === antes
  })

  await paso('cambia el técnico, ve qué pasa con sus visitas y lo devuelve', async () => {
    const otro = (await api('/tecnicos')).find((t) => t.id !== casa.tecnico?.id), ahora = async () => (await api(`/sistemas/${casa.id}`)).tecnico?.id ?? null
    const pon = async (nombre, captura) => { await servicio('#sec-cliente .ac-f'); await p.locator('#sec-cliente .ac-f', { hasText: 'Técnico' }).click(); const h = hoja('Quién atiende este sistema'); await h.getByRole('radio', { name: nombre }).click(); if (captura) await foto('tecnico'); await h.locator('button[type=submit]').click(); await h.waitFor({ state: 'hidden' }) }
    await pon(otro.nombre, true); if ((await ahora()) !== otro.id) return false
    await pon(casa.tecnico.nombre); return (await ahora()) === casa.tecnico.id
  })

  await paso('anota una garantía y la deja como estaba', async () => {
    const equipo = async () => (await api(`/sistemas/${casa.id}`)).equipos.find((e) => e.tipo === 'inversor'), antes = await equipo(); await servicio('#sec-equipos .eqs')
    await p.locator('.eqs .eq-pie button').first().evaluate((e) => e.scrollIntoView({ block: 'center' })); await p.locator('.eqs .eq-pie button').first().click()
    const h = hoja('Garantías'); await h.locator('.ac-f', { hasText: antes.modelo }).click(); await boton('Otra', h).click()
    const f = h.locator('.gar-f').last(); await f.getByLabel('De qué').fill('Mano de obra de prueba'); await f.getByRole('button', { name: '2 años' }).click(); await f.getByLabel('Quién la da').fill('El instalador'); await foto('garantia')
    await boton('Guardar', h).click(); await h.waitFor({ state: 'hidden' })
    if (!(await equipo()).garantias.some((g) => g.da === 'El instalador')) return false
    await p.locator('.eqs .eq-pie button').first().click(); await h.locator('.ac-f', { hasText: antes.modelo }).click(); await h.getByRole('button', { name: 'Quitar la garantía de Mano de obra de prueba' }).click(); await boton('Guardar', h).click(); await h.waitFor({ state: 'hidden' })
    return (await equipo()).garantias.length === antes.garantias.length
  })

  await paso('cobra una factura y deshace el cobro', async () => {
    await p.goto(`${APP}/cobros`); await dentro(); await p.waitForTimeout(900)
    const pendientes = async () => (await api('/flota')).facturas.length, antes = await pendientes()
    if (chico) await p.locator('.ad-filas button').first().click()
    await boton('Marcar cobrada').click(); await aviso.waitFor(); await p.waitForTimeout(900); if ((await pendientes()) !== antes - 1) return false
    await foto('cobrada'); await boton('Deshacer', aviso).click(); await p.waitForTimeout(1500); return (await pendientes()) === antes
  })
  await paso('sin errores en la consola', () => { const F = [...new Set(fallos.filter((t) => !/status of 40[134]/.test(t)))]; if (F.length) throw new Error(F.join(' | ')) })
} finally { await b.close() }
console.log(`${malos.length ? `\n${malos.length} mal` : '\nTodo bien'} en ${Math.round((Date.now() - T0) / 1000)} s`); process.exit(malos.length ? 1 : 0)
