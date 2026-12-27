/**
 * «Ver como» contra una demostración de verdad: el administrador como cliente y como técnico, y el técnico como cliente; en
 * teléfono y escritorio. Se entra, se mira, se intenta cambiar algo, se recarga y se sale con Atrás y con «Salir».
 *
 *   node herramientas/recorrido-ver-como.mjs http://127.0.0.1:8150
 *
 * `CAPTURAS`: carpeta donde dejarlas, de día y de noche. `NAVEGADOR`: otro Chromium. No cambia nada en el servidor.
 */
import { chromium } from 'playwright'
import fs from 'node:fs'
const [APP = 'http://127.0.0.1:8150'] = process.argv.slice(2), { CAPTURAS, NAVEGADOR, SOLO } = process.env
if (CAPTURAS) fs.mkdirSync(CAPTURAS, { recursive: true })
const malos = [], anota = (q, ok, mas = '') => { console.log(`${ok ? 'bien' : 'MAL '}  ${q}${mas ? `: ${mas}` : ''}`); if (!ok) malos.push(q) }
const api = async (ruta, token, cuerpo) => (await fetch(`${APP}/api${ruta}`, { method: cuerpo ? 'POST' : 'GET', headers: { ...(token && { authorization: `Bearer ${token}` }), ...(cuerpo && { 'content-type': 'application/json' }) }, body: cuerpo && JSON.stringify(cuerpo) })).json()
/** La casa del cliente de la demostración: la que tiene contrato, cobros y cotizaciones. */
const casa = (await api('/sistemas', (await api('/sesion/demo', null, { rol: 'cliente' })).token))[0]
const b = await chromium.launch(NAVEGADOR ? { executablePath: NAVEGADOR } : {})
const ficha = `/sistemas/${casa.id}`

for (const [donde, width, height] of [['390', 390, 844], ['1280', 1280, 800], ['1440', 1440, 900]]) for (const tema of ['dia', 'noche']) {
  if (SOLO && !`${donde}-${tema}`.startsWith(SOLO)) continue
  const movil = width < 1120
  for (const [quien, boton] of [['admin', 'Administración'], ['tecnico', 'Técnico']]) {
    const c = await b.newContext({ viewport: { width, height }, hasTouch: movil, locale: 'es-DO', timezoneId: 'America/Santo_Domingo' })
    await c.addInitScript((t) => localStorage.setItem('electsun-tema', t), tema)
    const p = await c.newPage(), fallos = [], cambios = []
    p.setDefaultTimeout(12_000)
    p.on('pageerror', (e) => fallos.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') fallos.push(m.text()) })
    // Desde que se está mirando no debe salir nada que no sea leer.
    p.on('request', (r) => { if (r.method() !== 'GET' && r.url().includes('/api/') && p.url().includes('/como/')) cambios.push(`${r.method()} ${new URL(r.url()).pathname}`) })
    const paso = async (q, f) => { try { const r = await f(); anota(`${donde} ${tema} ${quien}: ${q}`, r !== false, typeof r === 'string' ? r : '') } catch (e) { anota(`${donde} ${tema} ${quien}: ${q}`, false, String(e.message ?? e).split('\n')[0]) } }
    const foto = async (n) => { if (CAPTURAS) { await p.waitForTimeout(900); await p.screenshot({ path: `${CAPTURAS}/${donde}-${tema}-${quien}-${n}.png` }) } }
    const franja = p.locator('.pu-como'), dice = p.locator('.aviso-f', { hasText: 'Solo estás mirando' })
    const enFicha = async () => { await p.waitForURL((u) => u.pathname === ficha); await franja.waitFor({ state: 'detached' }); await p.getByRole('button', { name: movil ? 'Más' : /^Ver como/, exact: movil }).first().waitFor() }
    const verComo = async (como) => {
      if (movil) { await p.getByRole('button', { name: 'Más', exact: true }).first().click(); await p.getByRole('button', { name: `Ver como ${como}` }).click() } else {
        await p.getByRole('button', { name: /^Ver como/ }).click()
        if (quien === 'admin') await p.getByRole('dialog', { name: 'Ver como' }).getByRole('button', { name: como === 'cliente' ? 'Cliente' : 'Técnico' }).click()
      }
      await franja.filter({ hasText: `como ${como}` }).waitFor()
      await p.waitForTimeout(2500)
    }
    const guardado = () => p.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()))
    const sinDinero = async (q) => { const t = await p.evaluate(() => document.body.innerText); const m = t.match(/[^\n]*(RD\$|US\$|\bDOP\b|A cuánto te sale)[^\n]*/); if (m) throw new Error(`${q} enseña «${m[0]}»`) }

    await paso('entra y abre la ficha', async () => {
      await p.goto(APP); await p.getByRole('group', { name: /Demostración/ }).getByRole('button', { name: boton }).click()
      await p.locator('.pu-b').waitFor({ state: 'detached' }); await p.waitForTimeout(1500)
      await p.goto(APP + ficha); await p.waitForTimeout(2500); await enFicha(); await foto('0-ficha')
    })

    let antes
    await paso('la ve como cliente', async () => {
      // La ficha aún puede estar guardando sus copias: se toma cuando se queda quieto.
      for (let i = 0, a; i < 20 && a !== (antes = await guardado()); i++) { a = antes; await p.waitForTimeout(1200) }
      await verComo('cliente')
      if (!p.url().includes(`/como/cliente/${casa.id}`)) return false
      if (await dice.count()) throw new Error('avisa sin haber tocado nada')
      await foto('1-cliente')
      if (quien === 'tecnico') await sinDinero('el inicio')
    })
    await paso('los avisos se abren y no se marcan', async () => {
      await p.getByRole('button', { name: /^Avisos/ }).first().click(); await p.waitForTimeout(700); await p.keyboard.press('Escape'); await p.waitForTimeout(600)
      if (await dice.count()) throw new Error('avisa sin haber pedido cambiar nada')
    })
    for (const [n, ruta] of [['ahorro', '/dinero'], ['cotizaciones', '/cotizaciones'], ['facturas', '/facturas'], ['documentos', '/documentos'], ['visitas', '/visitas']]) {
      await paso(`recarga en ${n} y sigue mirando`, async () => {
        await p.goto(`${APP}/como/cliente/${casa.id}${ruta}`); await franja.waitFor(); await p.waitForTimeout(2500); await foto(`2-${n}`)
        if (await dice.count()) throw new Error('avisa sin haber tocado nada')
        if (quien === 'tecnico') { await sinDinero(n); await p.locator('.ver-suyo').first().waitFor() }
      })
    }
    await paso('pedir un servicio no lo pide', async () => {
      await p.goto(`${APP}/como/cliente/${casa.id}`); await franja.waitFor(); await p.waitForTimeout(2000)
      await p.getByRole('button', { name: /Pedir (servicio|revisión)/ }).first().click()
      const d = p.getByRole('dialog').last(); await d.waitFor(); await p.waitForTimeout(600)
      await d.getByRole('button', { name: /^(Pedir|Enviar)/ }).last().click()
      await dice.first().waitFor(); await foto('3-solo-mirando'); await p.keyboard.press('Escape'); await p.waitForTimeout(600)
    })
    await paso('nada de lo guardado cambió', async () => {
      const a = new Map(JSON.parse(antes)), d = new Map(JSON.parse(await guardado()))
      const otras = [...new Set([...a.keys(), ...d.keys()])].filter((k) => a.get(k) !== d.get(k))
      if (otras.length) throw new Error(`cambió ${otras.join(', ')}`)
    })
    await paso('con Atrás vuelve a la ficha', async () => {
      for (let i = 0; i < 12 && p.url().includes('/como/'); i++) { await p.goBack(); await p.waitForTimeout(900) }
      await enFicha()
    })
    await paso('con «Salir», desde una sección, vuelve a la ficha', async () => {
      await verComo('cliente')
      if (movil) await p.getByRole('navigation', { name: 'Principal' }).getByRole('button', { name: 'Energía' }).click()
      else await p.locator('.lateral').getByRole('button', { name: /^Energía/ }).click()
      await p.waitForURL(/\/energia/); await p.reload(); await franja.waitFor(); await p.waitForTimeout(1500)
      await franja.getByRole('button', { name: 'Salir' }).click(); await enFicha()
    })
    if (quien === 'admin') await paso('la ve como técnico, y marcar averiado no marca', async () => {
      await p.waitForTimeout(1500); await verComo('técnico'); await foto('4-tecnico')
      if (await dice.count()) throw new Error('avisa sin haber tocado nada')
      if (await p.getByRole('button', { name: /^Ver como/ }).count()) throw new Error('encadena otra')
      await sinDinero('la ficha del técnico')
      if (movil) await p.getByRole('button', { name: 'Más', exact: true }).first().click()
      await p.getByRole('button', { name: /Marcar averiado|Averiado/ }).first().click()
      await p.getByRole('button', { name: /^(Marcar|Sí)/ }).last().click()
      await dice.first().waitFor(); await foto('5-tecnico-solo'); await p.keyboard.press('Escape'); await p.waitForTimeout(600)
      await franja.getByRole('button', { name: 'Salir' }).click(); await enFicha()
    })
    await paso('nada que no fuera leer salió mirando', async () => { if (cambios.length) throw new Error([...new Set(cambios)].join(' · ')) })
    await paso('sin errores en la consola', async () => { if (fallos.length) throw new Error([...new Set(fallos)].slice(0, 3).join(' · ')) })
    await c.close()
  }
}
await b.close(); console.log(malos.length ? `\n${malos.length} mal` : '\nTodo bien'); process.exit(malos.length ? 1 : 0)
