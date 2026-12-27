/**
 * La letra del teléfono. El WebView agranda toda la letra por igual, también los titulares, y al 200 % una cifra de 56 px pasa a 112 y ya no cabe nada.
 * Aquí se reparte como Android 14: lo pequeño, que es lo que cuesta leer, crece lo pedido, y cuanto más grande era, menos. Del 130 % en adelante el aumento se
 * modera para que las celdas sigan siendo celdas: al 200 %, la letra menuda queda al 170 %.
 */
const tope = (L: number) => (L <= 1.3 ? L : 1.3 + (L - 1.3) * 0.57)
/** Por cuánto crece de verdad una letra de `s` px con el teléfono a `L`. */
export const crece = (s: number, L: number) => (L <= 1 ? L : 1 + (tope(L) - 1) * Math.min(1, Math.max(0, (60 - s) / 45)))
function mide() { const n = document.createElement('i'); n.id = 'mide-letra'; n.style.cssText = 'position:absolute;visibility:hidden;font:100px/1 sans-serif;white-space:nowrap'; n.textContent = 'M'; document.documentElement.append(n); const h = n.getBoundingClientRect().height; n.remove(); return Math.round(h) / 100 }
const px = (v: string) => (/^[\d.]+px$/.test(v) ? parseFloat(v) : Number.NaN)
const pon = (n: number) => String(+n.toFixed(3))
/** Una medida compuesta, `min(44px, 23cqi)`: sus px crecen como toda la letra; lo que va atado al ancho no crece, que era para que cupiera; los em ya crecen con su padre. */
export const reparteFormula = (v: string, z: number, tope = Infinity) => v.replace(/([\d.]+)(px|vw|cqi|cqw)\b/g, (_, n: string, u: string) => pon(+n * (u === 'px' ? Math.min(tope, crece(+n, z)) : 1) / z) + u)
function reparte(L: CSSRuleList, z: number) {
  for (const r of L) { if (r instanceof CSSStyleRule) { const v = r.style.fontSize, s = px(v), t = parseFloat(r.style.getPropertyValue('--tope')) || Infinity; if (v.includes('(') && !v.includes('var(--k')) r.style.setProperty('font-size', reparteFormula(v, z, t), r.style.getPropertyPriority('font-size')); if (s) { const k = Math.min(t, crece(s, z)) / z, i = r.style.getPropertyPriority('font-size'), a = px(r.style.lineHeight); r.style.setProperty('font-size', `${+(s * k).toFixed(3)}px`, i); if (a) r.style.setProperty('line-height', `${+(a * k).toFixed(3)}px`, i) } } if ('cssRules' in r) reparte((r as CSSGroupingRule).cssRules, z) }
}
let letra = 1
/** A cuánto tiene puesta la letra el teléfono; 1 es lo normal. */
export const letraDelTelefono = () => letra
/** Por cuánto sale una letra de `s` px: para lo que reserva sitio por cuentas y no por CSS. */
export const aumento = (s = 14, tope = Infinity) => Math.min(tope, crece(s, letra))
export function sigueLetra() {
  letra = mide(); const r = document.documentElement; r.style.setProperty('--letra', String(crece(14, letra))); if (letra >= 1.15) r.dataset.letra = letra >= 1.6 ? 'enorme' : 'grande'
  if (Math.abs(letra - 1) > 0.01) for (const h of document.styleSheets) try { reparte(h.cssRules, letra) } catch { /* de otro sitio */ }
}
/** Una letra metida en un dibujo, que no puede crecer más que su dibujo: deshace lo que el teléfono le va a sumar, hasta `tope`. */
export const fijo = (s: number, tope = 1) => (letra === 1 ? s : +((s * Math.min(tope, crece(s, letra))) / letra).toFixed(3))
