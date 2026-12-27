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
  if (letra !== 1) await c.addInitScript(agranda, letra)
  const p = await c.newPage(), cdp = await c.newCDPSession(p); p.setDefaultTimeout(8000)
  const fallos = []; p.on('pageerror', (e) => fallos.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') fallos.push(m.text()) })
  const manda = (type, P) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: P.map(([x, y], id) => ({ x, y, id })) }), pausa = (ms) => p.waitForTimeout(ms)
  return { b, c, p, cdp, fallos, manda, pausa, atras: (fase, q, borde) => p.evaluate(([f, q, b]) => globalThis.__movil.atras(f, q, b), [fase, q, borde]), /** Entra en la demostración con ese papel. */
    entra: async (app, papel) => { await p.goto(app); await p.locator('.pu-d').getByRole('button', { name: papel, exact: true }).tap(); await p.locator('.esc, .movil, .adm-m').first().waitFor(); await pausa(1200) } }
}

/** Lo que hace el WebView de Android con la letra del sistema, que Chromium no sabe hacer: multiplica toda letra y todo interlineado, vengan de donde vengan. */
function agranda(L) {
  const px = (v) => (v?.endsWith?.('px') ? parseFloat(v) : NaN), pide = Element.prototype.getBoundingClientRect; Element.prototype.getBoundingClientRect = function () { const r = pide.call(this); return this.id === 'mide-letra' ? new DOMRect(r.x, r.y, r.width * L, r.height * L) : r }
  const estilo = (s) => { if (s.fontSize.includes('(')) s.setProperty('font-size', s.fontSize.replace(/([\d.]+)(px|vw|cqi|cqw)\b/g, (_, n, u) => n * L + u), s.getPropertyPriority('font-size')); const f = /^[\d.]+px$/.test(s.fontSize) ? px(s.fontSize) : NaN, a = px(s.lineHeight); if (f) s.setProperty('font-size', `${f * L}px`, s.getPropertyPriority('font-size')); if (a) s.setProperty('line-height', `${a * L}px`, s.getPropertyPriority('line-height')) }, hojas = new Set(), reglas = (R) => { for (const r of R) { if (r.style && r.selectorText) estilo(r.style); if (r.cssRules) reglas(r.cssRules) } }
  const suelto = (n) => { if (n.style?.fontSize && n.__l !== n.style.fontSize) { estilo(n.style); n.__l = n.style.fontSize } const a = n.getAttribute?.('font-size'); if (a && n.__a !== a) { n.setAttribute('font-size', parseFloat(a) * L); n.__a = n.getAttribute('font-size') } }
  // Cuando la app ya ha arreglado lo suyo.
  const pasa = () => { if (!document.querySelector('#raiz > :not(style, .pronto-s)')) return requestAnimationFrame(pasa); for (const h of document.styleSheets) if (!hojas.has(h)) { hojas.add(h); reglas(h.cssRules) } const todo = (n) => { suelto(n); n.querySelectorAll?.('[style*="font"], [font-size]').forEach(suelto) }; todo(document.documentElement); new MutationObserver((M) => { for (const m of M) if (m.type === 'attributes') suelto(m.target); else m.addedNodes.forEach((n) => n.nodeType === 1 && todo(n)) }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['style', 'font-size'] }) }; pasa()
}
