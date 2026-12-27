/** Chromium como la app de Android: pone el binario de mentira (`src/nativo/mentira.ts`) antes que la app, también en la construida. Lo usan los guiones de móvil. */
import { chromium } from 'playwright'
import fs from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
const MENTIRA = stripTypeScriptTypes(fs.readFileSync(new URL('../src/nativo/mentira.ts', import.meta.url), 'utf8')).replace('export function', 'function')
/** `ancho` y `alto` del aparato; `bordes`, lo que tapa el sistema; `letra`, la del teléfono (1.3 es 130 %). */
export async function abre({ ancho = 390, alto = 844, bordes = {}, letra = 1, /** La hora que se quiere ver. La demostración tiene que ir a la misma (`DESFASE_H`). */ hora = process.env.HORA, app = true, movil = true, reducido = false, escala = 2 } = {}) {
  const b = await chromium.launch(process.env.NAVEGADOR ? { executablePath: process.env.NAVEGADOR } : {}), c = await b.newContext({ viewport: { width: ancho, height: alto }, hasTouch: true, isMobile: movil, deviceScaleFactor: escala, locale: 'es-DO', timezoneId: 'America/Santo_Domingo', reducedMotion: reducido ? 'reduce' : 'no-preference', serviceWorkers: 'block' })
  if (app) await c.addInitScript(`${MENTIRA}\nmentira(${JSON.stringify(bordes)})`)
  if (hora) { const d = new Date(), h = +hora - d.getHours() - d.getMinutes() / 60; await c.addInitScript((mas) => { const D = Date; globalThis.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + mas) } static now() { return D.now() + mas } } }, h * 36e5) }
  if (letra !== 1) await c.addInitScript(`globalThis.__letra = ${letra}`)
  const p = await c.newPage(), cdp = await c.newCDPSession(p); p.setDefaultTimeout(8000)
  const fallos = []; p.on('pageerror', (e) => fallos.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') fallos.push(m.text()) })
  const manda = (type, P) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: P.map(([x, y], id) => ({ x, y, id })) }), pausa = (ms) => p.waitForTimeout(ms)
  return { b, c, p, cdp, fallos, manda, pausa, atras: (fase, q, borde) => p.evaluate(([f, q, b]) => globalThis.__movil.atras(f, q, b), [fase, q, borde]), /** Entra en la demostración con ese papel. */
    entra: async (app, papel) => { await p.goto(app); await p.locator('.pu-d').getByRole('button', { name: papel, exact: true }).tap(); await p.locator('.esc, .movil, .adm-m').first().waitFor(); await pausa(1200) } }
}
