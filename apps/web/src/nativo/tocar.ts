/**
 * Lo que un dedo espera y una página no da.
 * - Lo que se pulsa responde al apoyar el dedo. El navegador espera un poco antes de poner `:active`, por si se iba a desplazar: aquí se marca al momento con
 *   `data-toca`, y las reglas de `:active` valen también para esa marca.
 * - Lo que se resalta al pasar por encima es del ratón y del lápiz. Tras un toque, el navegador lo deja puesto hasta el siguiente: con el dedo, no cuenta.
 * - Mantener pulsado no saca el menú del navegador, salvo donde se copia o se escribe.
 */
const SE_TOCA = 'button, a[href], [role=button], [role=option], summary, label, .toca'
export const SE_COPIA = 'input, textarea, [contenteditable=true], .copia, .copia *, dd, .as-msj'
/** El mismo selector, para la marca y sin lo que deja puesto un toque. Nulo si no cambia. */
export function conDedo(sel: string): string | null {
  let s = sel; if (s.includes(':hover')) s = s.replaceAll(':hover', ':where(:root:not([data-dedo]) *):hover')
  return s.includes(':active') ? `${s}, ${s.replaceAll(':active', '[data-toca]')}` : s === sel ? null : s
}
function reescribe(L: CSSRuleList) { for (const r of L) { if (r instanceof CSSStyleRule) { const s = conDedo(r.selectorText); if (s) r.selectorText = s } if ('cssRules' in r) reescribe((r as CSSGroupingRule).cssRules) } }
export function alTocar() {
  const r = document.documentElement
  for (const h of document.styleSheets) try { reescribe(h.cssRules) } catch { /* de otro sitio: se queda como está */ }
  document.querySelector('meta[name=viewport]')?.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover, interactive-widget=resizes-visual')
  let en: HTMLElement | null = null, x = 0, y = 0, quita = 0
  const suelta = () => { const n = en; en = null; if (n) quita = window.setTimeout(() => delete n.dataset.toca, 70) }
  addEventListener('pointerdown', (e) => {
    const dedo = e.pointerType === 'touch'; if (dedo !== 'dedo' in r.dataset) { if (dedo) r.dataset.dedo = ''; else delete r.dataset.dedo }
    if (!dedo || !e.isPrimary) return; const n = (e.target as Element | null)?.closest?.<HTMLElement>(SE_TOCA); if (!n || n.matches(':disabled')) return
    clearTimeout(quita); for (const q of document.querySelectorAll<HTMLElement>('[data-toca]')) delete q.dataset.toca
    en = n; x = e.clientX; y = e.clientY; n.dataset.toca = ''
  }, true)
  // Si el dedo se va, era para desplazar: no se pulsó nada.
  addEventListener('pointermove', (e) => { if (en && Math.hypot(e.clientX - x, e.clientY - y) > 10) suelta() }, { capture: true, passive: true })
  addEventListener('pointerup', suelta, true); addEventListener('pointercancel', suelta, true)
  addEventListener('contextmenu', (e) => { if (!(e.target as Element | null)?.closest?.(SE_COPIA)) e.preventDefault() })
  addEventListener('dragstart', (e) => { if (r.dataset.dedo !== undefined) e.preventDefault() })
}
