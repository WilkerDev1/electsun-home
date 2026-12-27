/**
 * El arranque con la base vacía, en un navegador: entra la primera persona de la oficina, recorre sus pantallas, da de alta a un técnico,
 * anota un cliente y su sistema, agenda una visita y el técnico la ve y sale.
 *
 *   pnpm cuenta "Ana Ejemplo" ana@demo.electsun.test          (con la base vacía; la API sin MODO_DEMO)
 *   node herramientas/recorrido-equipo.mjs "http://…/acceso?c=…"
 *
 * El enlace es el que enseña `pnpm cuenta` y se gasta: para repetirlo, otra carpeta de datos. `CAPTURAS`: carpeta donde guardar lo que
 * se ve. `NAVEGADOR`: ejecutable de Chromium. Los datos que crea son inventados.
 */
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
const [ENLACE] = process.argv.slice(2), { CAPTURAS, NAVEGADOR } = process.env
if (!ENLACE?.includes('/acceso?')) { console.error('Falta el enlace que enseña `pnpm cuenta`.'); process.exit(2) }
const APP = new URL(ENLACE).origin, CLAVE = 'clave-de-prueba-1'
if (CAPTURAS) fs.mkdirSync(CAPTURAS, { recursive: true })
const T0 = Date.now(), malos = [], fallos = []
const b = await chromium.launch(NAVEGADOR ? { executablePath: NAVEGADOR } : {})
const nueva = async (ancho) => {
  const c = await b.newContext({ viewport: { width: ancho, height: ancho < 700 ? 844 : 900 }, hasTouch: ancho < 1120, locale: 'es-DO', timezoneId: 'America/Santo_Domingo', reducedMotion: 'reduce' })
  const p = await c.newPage(); p.setDefaultTimeout(6000)
  p.on('pageerror', (e) => fallos.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') fallos.push(`${m.text()} ${m.location().url ?? ''}`) })
  return p
}
const paso = async (que, f) => { let ok = true, mas = ''; try { const r = await f(); ok = r !== false; mas = typeof r === 'string' ? r : '' } catch (e) { ok = false; mas = String(e.message ?? e).split('\n')[0] } if (!ok) malos.push(que); console.log(`${ok ? '  bien' : '  MAL '} ${que}${mas ? `: ${mas}` : ''}`) }
const boton = (p, t) => p.getByRole('button', { name: t, exact: true })
const dentro = (p) => p.locator('.esc, .movil, .adm-m').first().waitFor()
const va = async (p, r) => { await p.goto(`${APP}/${r}`); await dentro(p); await p.waitForTimeout(350) }
const foto = async (p, nombre) => { if (CAPTURAS) await p.screenshot({ path: path.join(CAPTURAS, `${nombre}.png`) }) }
/** Nada del programa a la vista, ni botones de demostración. */
const limpia = async (p) => {
  const t = await p.locator('body').innerText(), m = t.split('\n').find((l) => /NaN|undefined|Infinity|\bnull\b|\[object|Demostración/.test(l))
  if (m) throw new Error(`se ve «${m}»`)
  if (t.trim().length < 20) throw new Error('pantalla en blanco')
}
const ponClave = async (p, url) => { await p.goto(url); await p.getByLabel(/Clave nueva/).fill(CLAVE); await boton(p, 'Guardar y entrar').click(); await dentro(p); return new URL(p.url()).pathname === '/' || `quedó en ${new URL(p.url()).pathname}` }

const OFICINA = ['', 'sistemas', 'clientes', 'agenda', 'tecnicos', 'rendimiento', 'solicitudes', 'cotizaciones', 'cobros', 'contratos', 'ajustes']
const ofi = await nueva(1440)
let tec, enlaceTec
try {
  await paso('la primera persona de la oficina pone su clave y llega al inicio', () => ponClave(ofi, ENLACE))
  for (const ancho of [1440, 390]) {
    await ofi.setViewportSize({ width: ancho, height: ancho < 700 ? 844 : 900 })
    await paso(`con la base vacía, sus pantallas abren a ${ancho}`, async () => { for (const r of OFICINA) { await va(ofi, r); await foto(ofi, `vacia-${r || 'inicio'}-${ancho}`); await limpia(ofi).catch((e) => { throw new Error(`${r || 'inicio'}: ${e.message}`) }) } })
  }
  await paso('en el teléfono, a Ajustes se llega por el menú', async () => { await va(ofi, ''); await ofi.getByRole('button', { name: /menú/i }).first().click(); await boton(ofi, 'Ajustes').click(); await ofi.getByText('Cuentas de la oficina').waitFor(); return new URL(ofi.url()).pathname === '/ajustes' })
  await ofi.setViewportSize({ width: 1440, height: 900 })
  await paso('da de alta a un técnico y saca su enlace', async () => {
    await va(ofi, 'tecnicos'); await boton(ofi, 'Nuevo técnico').click()
    await ofi.getByLabel('Nombre', { exact: true }).fill('Luis Prueba'); await ofi.getByLabel('Correo, con el que entra').fill('luis@demo.electsun.test'); await ofi.getByLabel('Teléfono').fill('809-555-0142'); await ofi.getByLabel('Añadir provincia').selectOption('Santo Domingo')
    await foto(ofi, 'nuevo-tecnico-1440'); await boton(ofi, 'Guardar').click()
    const r = ofi.waitForResponse((x) => /\/api\/cuentas\/[^/]+\/acceso$/.test(x.url())); await boton(ofi, 'Crear enlace').click(); enlaceTec = (await (await r).json()).enlace
    await ofi.getByText('Enlace listo').waitFor(); await ofi.waitForTimeout(400); await foto(ofi, 'enlace-1440'); await ofi.keyboard.press('Escape'); return !!enlaceTec
  })
  await paso('el técnico entra con su enlace y llega a su inicio', async () => { tec = await nueva(390); const r = await ponClave(tec, enlaceTec); await tec.waitForTimeout(600); await foto(tec, 'tecnico-inicio-vacio-390'); return r })
  await paso('sin sistemas, las pantallas del técnico abren', async () => { for (const r of ['', 'sistemas', 'agenda']) { await va(tec, r); await foto(tec, `tecnico-vacio-${r || 'inicio'}-390`); await limpia(tec).catch((e) => { throw new Error(`${r || 'inicio'}: ${e.message}`) }) } })
  await paso('anota un cliente', async () => {
    await va(ofi, 'clientes'); await boton(ofi, 'Cliente').first().click()
    await ofi.getByLabel('Nombre del cliente o de la empresa').fill('Familia de Prueba'); await ofi.getByLabel('Teléfono').fill('809-555-0143'); await boton(ofi, 'Guardar').click()
    await ofi.waitForURL(/\/cliente\/./); return true
  })
  await paso('le crea un sistema y se lo da al técnico', async () => {
    const id = new URL(ofi.url()).pathname.split('/').pop(); await va(ofi, `alta/${id}`)
    await ofi.locator('.al-pl').getByRole('radio').first().click()
    await ofi.locator('#al-donde .al-serie input').fill('18.4861, -69.9312'); await ofi.waitForTimeout(500)
    await ofi.locator('#al-mas select').selectOption({ label: 'Luis Prueba' }); await foto(ofi, 'alta-1440'); await boton(ofi, 'Crear sistema').click()
    await ofi.waitForURL(/\/taller|\/sistema/, { timeout: 10_000 }).catch(async () => { const x = ofi.getByRole('button', { name: 'Completarlo' }); if (await x.count()) await x.click(); else throw new Error((await ofi.locator('.al-no').allInnerTexts()).join(' ') || 'no se creó') }); return true
  })
  await paso('agenda una visita con el técnico nuevo', async () => {
    const F = await ofi.evaluate(async () => (await fetch('/api/flota')).json()), casa = F.sistemas[0]
    await va(ofi, `sistema/${casa.id}`); await ofi.waitForTimeout(800); await foto(ofi, 'ficha-1440')
    await boton(ofi, 'Asignar').click(); const hueco = ofi.getByRole('button', { name: /Luis Prueba/ }).first(); await hueco.waitFor(); await foto(ofi, 'agendar-1440'); await hueco.click(); await ofi.waitForTimeout(1200)
    const G = await ofi.evaluate(async () => (await fetch('/api/flota')).json()); return G.agenda.some((v) => v.tecnico === 'Luis Prueba') || 'la visita no quedó'
  })
  await paso('el técnico la ve y sale', async () => {
    await va(tec, 'agenda'); await tec.waitForTimeout(800); await foto(tec, 'tecnico-agenda-390'); await limpia(tec)
    await tec.getByText('Familia de Prueba').first().click(); await tec.waitForTimeout(800); await foto(tec, 'tecnico-visita-390')
    await tec.getByRole('button', { name: /^(Salgo|Ir hoy)/ }).first().click(); await tec.getByRole('button', { name: 'Llegué' }).first().waitFor(); await foto(tec, 'tecnico-sale-390'); return true
  })
  await paso('con datos, la oficina sigue sin huecos del programa', async () => { for (const r of ['', 'tecnicos', 'agenda', 'sistemas']) { await va(ofi, r); await foto(ofi, `con-${r || 'inicio'}-1440`); await limpia(ofi).catch((e) => { throw new Error(`${r || 'inicio'}: ${e.message}`) }) } })
  await paso('sin errores en la consola', () => { const F = [...new Set(fallos)]; if (F.length) throw new Error(F.slice(0, 4).join(' | ')) })
  // Lo apuntado sin señal no se puede perder porque la oficina le quite el acceso mientras tanto.
  const guardado = () => tec.evaluate(() => ({ cola: JSON.parse(localStorage.getItem('electsun.cola') ?? '[]').length, rechazos: JSON.parse(localStorage.getItem('electsun.rechazos') ?? '[]').map((x) => x.motivo) }))
  await paso('sin señal, el técnico llega; la oficina le quita el acceso', async () => {
    await tec.context().setOffline(true); await boton(tec, 'Llegué').first().click(); await tec.waitForTimeout(600); const n = (await guardado()).cola; if (!n) throw new Error('no quedó nada por subir')
    await va(ofi, 'tecnicos'); await ofi.getByText('Luis Prueba').first().click(); await boton(ofi, 'Quitar acceso').first().click(); await ofi.getByText('¿Quitar el acceso a Luis Prueba?').waitFor(); await ofi.waitForTimeout(500); await foto(ofi, 'quitar-1440')
    await boton(ofi, 'Quitar acceso').last().click(); await ofi.getByText(/^Sin acceso/).first().waitFor(); await ofi.waitForTimeout(500); await foto(ofi, 'sin-acceso-1440'); return `${n} por subir`
  })
  await paso('al volver la señal no entra, se le dice por qué y no se borra nada', async () => {
    await tec.context().setOffline(false); await tec.getByText('Vuelve a entrar').first().waitFor({ timeout: 20_000 }); await tec.locator('input[type=password]').first().fill(CLAVE); await tec.locator('input[type=password]').first().press('Enter')
    await tec.getByText(/ya no tiene acceso/).first().waitFor(); await foto(tec, 'tecnico-sin-acceso-390'); const n = (await guardado()).cola; if (!n) throw new Error('se borró lo que faltaba por subir'); return `${n} por subir`
  })
  await paso('se lo devuelven, entra y lo suyo sube o se le dice por qué no', async () => {
    const fuera = ofi.getByRole('button', { name: /^Sin acceso/ }); if ((await fuera.getAttribute('aria-expanded')) !== 'true') await fuera.click(); await ofi.getByRole('button', { name: /Luis Prueba/ }).first().click()
    await boton(ofi, 'Devolver acceso').first().click(); await ofi.getByText('Devolver el acceso a Luis Prueba').waitFor(); await boton(ofi, 'Devolver acceso').last().click(); await ofi.getByText('Acceso devuelto').first().waitFor()
    await tec.locator('input[type=password]').first().fill(CLAVE); await tec.locator('input[type=password]').first().press('Enter'); await tec.getByText('Vuelve a entrar').first().waitFor({ state: 'detached' })
    let q; for (let i = 0; i < 20; i++) { q = await guardado(); if (!q.cola) break; await tec.waitForTimeout(500) } await foto(tec, 'tecnico-de-vuelta-390'); if (q.cola) throw new Error(`siguen ${q.cola} por subir`); return q.rechazos.length ? `no entró: ${q.rechazos.join(' | ')}` : 'subió'
  })
  // Con la app abierta, su pantalla cambia con el rol: un técnico no se queda viendo importes.
  const rol = async (t) => { await va(ofi, t === 'Oficina' ? 'tecnicos' : 'ajustes'); await ofi.getByRole('button', { name: /Luis Prueba/ }).first().click(); await boton(ofi, 'Corregir').first().click(); await ofi.getByRole('radio', { name: t }).click(); await boton(ofi, 'Guardar').click(); await ofi.getByText(/^Guardado/).first().waitFor() }
  const vuelve = async () => { await tec.reload(); await tec.getByText('Vuelve a entrar').first().waitFor({ timeout: 20_000 }); await tec.locator('input[type=password]').first().fill(CLAVE); await tec.locator('input[type=password]').first().press('Enter'); await tec.getByText('Vuelve a entrar').first().waitFor({ state: 'detached' }); await dentro(tec); await tec.waitForTimeout(700) }
  await paso('pasa a la oficina y, al volver a entrar, ve la de la oficina', async () => { await rol('Oficina'); await vuelve(); await foto(tec, 'ya-oficina-390'); return (await tec.getByText('por cobrar').count()) > 0 })
  await paso('vuelve a técnico y no le queda ningún importe', async () => { await tec.goto(`${APP}/cobros`); await dentro(tec); await rol('Técnico'); await vuelve(); await foto(tec, 'ya-tecnico-390'); const t = await tec.locator('body').innerText(); if (/RD\$|por cobrar/i.test(t)) throw new Error('sigue viendo importes'); const c = await tec.evaluate(() => Object.entries(localStorage).filter(([k, v]) => k.startsWith('electsun.copia') && /"total"|subtotal/.test(v)).map(([k]) => k)); if (c.length) throw new Error(`copias con importes: ${c.join(', ')}`); return true })
} finally { await b.close() }
console.log(`${malos.length ? `\n${malos.length} mal` : '\nTodo bien'} (${Math.round((Date.now() - T0) / 1000)} s)`); process.exit(malos.length ? 1 : 0)
