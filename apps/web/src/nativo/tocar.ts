/**
 * Lo que un dedo espera y una página no da.
 * - Lo que se pulsa responde al apoyar el dedo (en una lista, 60 ms después). El navegador espera un poco antes de poner `:active`, por si se iba a desplazar: aquí se marca al momento con
 *   `data-toca`, y las reglas de `:active` valen también para esa marca.
 * - Lo que se resalta al pasar por encima es del ratón y del lápiz. Tras un toque, el navegador lo deja puesto hasta el siguiente: con el dedo, no cuenta.
 * - Mantener pulsado no saca el menú del navegador, salvo donde se copia o se escribe.
 */
const SE_TOCA = 'button, a[href], [role=button], [role=option], summary, label, .toca'
/** Lo que no está en una lista que se desplaza se marca en el acto; lo demás espera esto, como en Android, por si el dedo solo iba a desplazar. */
const FIJO = '.flota, header, [role=dialog]:not(.hj)', ESPERA = 60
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
  let en: HTMLElement | null = null, marcado: HTMLElement | null = null, x = 0, y = 0, quita = 0, pone = 0
  const marca = () => { if (en) { marcado = en; en.dataset.toca = '' } }
  /** `va`: se pulsó de verdad. Un toque más corto que la espera también se ve. */
  const suelta = (va: boolean) => { clearTimeout(pone); if (va && !marcado) marca(); const n = marcado; en = null; if (n) quita = window.setTimeout(() => { delete n.dataset.toca; if (marcado === n) marcado = null }, 90) }
  addEventListener('pointerdown', (e) => {
    const dedo = e.pointerType === 'touch'; if (dedo !== 'dedo' in r.dataset) { if (dedo) r.dataset.dedo = ''; else delete r.dataset.dedo }
    if (!dedo || !e.isPrimary) return; const n = (e.target as Element | null)?.closest?.<HTMLElement>(SE_TOCA); if (!n || n.matches(':disabled')) return
    clearTimeout(quita); clearTimeout(pone); if (marcado) { delete marcado.dataset.toca; marcado = null }
    en = n; x = e.clientX; y = e.clientY; if (n.closest(FIJO)) marca(); else pone = window.setTimeout(marca, ESPERA)
  }, true)
  // Si el dedo se va, era para desplazar: no se pulsó nada.
  addEventListener('pointermove', (e) => { if (en && Math.hypot(e.clientX - x, e.clientY - y) > 8) suelta(false) }, { capture: true, passive: true })
  addEventListener('pointerup', () => { if (en) suelta(true) }, true); addEventListener('pointercancel', () => { if (en) suelta(false) }, true)
  addEventListener('contextmenu', (e) => { if (!(e.target as Element | null)?.closest?.(SE_COPIA)) e.preventDefault() })
  addEventListener('dragstart', (e) => { if (r.dataset.dedo !== undefined) e.preventDefault() })
}
