import { alCambiarBordes, bordes } from './bordes.ts'
import { quieto } from '../movimiento'

/** Dónde se escribe. */
const CAMPO = 'input:not([type=checkbox], [type=radio], [type=range], [type=file], [type=button]), textarea, [contenteditable=true]'
/** Lo que va pegado abajo y tapa: una fila de acción, el pie de un formulario. */
const PIE = '.vi-pie, .vi-hb, .ad-acc, .ad-h-b, .pp-pie, .al-pie, .ct-pie'
const corre = (n: Element | null): Element => { for (let e = n?.parentElement ?? null; e; e = e.parentElement) if (e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)) return e; return document.scrollingElement! }
/** Cuánto hay que correr para que se vea entero entre `arriba` y `abajo`. Si no cabe, manda su principio. */
export const cuanto = (r: { top: number; bottom: number }, arriba: number, abajo: number, aire = 16) => (r.bottom + aire > abajo ? Math.min(r.bottom + aire - abajo, r.top - arriba - aire) : r.top - aire < arriba ? r.top - aire - arriba : 0)
/** El campo donde se escribe, a la vista por encima del teclado y de lo que haya pegado abajo. */
export function aLaVista() {
  const n = document.activeElement; if (!n?.matches(CAMPO) || !bordes().teclado) return
  const s = corre(n), pagina = s === document.scrollingElement, c = pagina ? { top: 0, bottom: innerHeight } : s.getBoundingClientRect(), r = (n.closest('label') ?? n).getBoundingClientRect(), q = r.height < 160 ? r : n.getBoundingClientRect()
  let abajo = Math.min(c.bottom, innerHeight - bordes().teclado)
  for (const p of document.querySelectorAll(PIE)) { if (p.contains(n) || !/sticky|fixed/.test(getComputedStyle(p).position)) continue; const z = p.getBoundingClientRect(); if (z.height && z.top > c.top + 80 && z.top < abajo) abajo = z.top }
  // Al buscar, lo que se lee son los resultados: el campo sube arriba y les deja el sitio.
  if (pagina && (n as HTMLInputElement).type === 'search') { const d = q.top - bordes().arriba - 76; if (d > 8) scrollBy({ top: d, behavior: quieto() ? 'auto' : 'smooth' }); return }
  const d = cuanto(q, Math.max(c.top, bordes().arriba + (pagina ? 60 : 0)), abajo); if (Math.abs(d) > 1) s.scrollBy({ top: d, behavior: quieto() ? 'auto' : 'smooth' })
}
/** «Siguiente» mientras quede otro campo en el mismo formulario u hoja; en el último, «listo». Lo que ya lo diga, o tenga varias líneas, se respeta. */
export function rotula(n: Element) {
  if (!(n instanceof HTMLInputElement) || !n.matches(CAMPO)) return
  const en = n.closest('form, [role=dialog], main') ?? document.body, L = [...en.querySelectorAll<HTMLInputElement>(CAMPO)].filter((x) => x.offsetParent !== null && !x.disabled && !x.readOnly), sig = L[L.indexOf(n) + 1]
  if (!n.enterKeyHint || n.dataset.tecla) { n.enterKeyHint = n.type === 'search' ? 'search' : sig ? 'next' : n.closest('form') ? 'go' : 'done'; n.dataset.tecla = 'si' }
  return sig
}
export function sigueTeclado() {
  // Dos veces: enseguida, y cuando la hoja ya ha terminado de subir con el teclado.
  let t = 0, u = 0; const luego = () => { clearTimeout(t); clearTimeout(u); t = window.setTimeout(aLaVista, 60); u = window.setTimeout(aLaVista, 420) }
  alCambiarBordes(luego)
  addEventListener('focusin', (e) => { if (e.target instanceof Element && e.target.matches(CAMPO)) { rotula(e.target); luego() } })
  // La tecla hace lo que dice. En un formulario, la última lo manda, que ya es lo suyo.
  addEventListener('keydown', (e) => { const n = e.target; if (e.key !== 'Enter' || e.isComposing || e.defaultPrevented || !(n instanceof HTMLInputElement) || !n.dataset.tecla) return; const sig = rotula(n); if (n.enterKeyHint === 'next' && sig) { e.preventDefault(); sig.focus() } else if (n.enterKeyHint === 'done' || n.enterKeyHint === 'search') n.blur() })
}
