/** Que lo que se toca no se mueva de su sitio aunque cambie lo que tiene encima. */
/** Lo que se desplaza alrededor: la página, o la hoja o el lateral que la lleva dentro. */
export function correDe(n: Element): Element { for (let e = n.parentElement; e && e !== document.body && e !== document.documentElement; e = e.parentElement) if (/(auto|scroll)/.test(getComputedStyle(e).overflowY)) return e; return document.scrollingElement ?? document.documentElement }
/** Se llama antes del cambio; lo que devuelve, con el cambio ya puesto. */
export function fija(n: Element, busca: () => Element | null = () => n): () => void {
  const c = correDe(n) as HTMLElement, y = n.getBoundingClientRect().top, era = c.style.overflowAnchor; c.style.overflowAnchor = 'none'
  return () => { const m = busca(), d = m ? m.getBoundingClientRect().top - y : 0; if (Math.abs(d) > 0.5) c.scrollTop += d; requestAnimationFrame(() => requestAnimationFrame(() => { c.style.overflowAnchor = era })) }
}
