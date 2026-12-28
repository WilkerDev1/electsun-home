/**
 * Llevar una ficha de la mesa con el dedo, el ratón o el lápiz. React pone cada una en su sitio (`translate`); el gesto solo pone lo
 * que se separa de él (`transform`). Cada uno lo suyo: cuando los dos escribían lo mismo, un toque la dejaba fuera de su sitio.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { quieto } from '../movimiento'
import { tacto } from '../nativo/tacto.ts'
import { empuje, puestoEn, sitioDe } from './filas.ts'

/** Lo que hay que moverse para que no sea un toque. */
const ARRANCA = 6, /** Quieta sobre el asa, se levanta sola: así se nota que ya va en el dedo. */ LEVANTA = 260
interface Mesa { ids: readonly string[]; /** Lo que ocupa cada una, con su junta. */ W: number; H: number; cols: number; /** Las primeras, que no se mueven. */ suelo: number; mueve: (id: string, i: number) => void; /** Un toque sin moverla. */ toca: (id: string) => void }
interface Gesto { id: string; pid: number; n: HTMLElement; /** Dónde se cogió, dentro de ella. */ ox: number; oy: number; cx: number; cy: number; px: number; py: number; /** Ya va en el dedo. */ va: boolean; /** Se movió de donde se cogió. */ movio: boolean; i: number; t: number; resto: number; suelta: () => void }

/** Lo que corre la página en `ms` con un empuje dado: igual de rápido a 60 que a 120 cuadros. `resto`, lo que no llegó a un píxel. */
export const corre = (k: number, ms: number, resto = 0): { px: number; resto: number } => { const s = resto + (k * Math.min(50, ms)) / (1000 / 60), px = Math.trunc(s); return { px, resto: s - px } }

export function useLlevar(caja: RefObject<HTMLElement | null>, mesa: Mesa) {
  const [lleva, poner] = useState<{ id: string; i: number } | null>(null), [cae, caer] = useState<string | null>(null), gesto = useRef<Gesto | null>(null), raf = useRef(0), vivo = useRef(mesa); vivo.current = mesa
  /** Debajo del dedo, y en qué puesto caería. */
  const coloca = useCallback(() => {
    const g = gesto.current, z = caja.current, v = vivo.current; if (!g?.va || !z) return
    // Sin salirse por abajo: lo que se sale alarga la página, y correría sin fin. Con una sola columna no va a los lados: cede un poco y ya.
    const r = z.getBoundingClientRect(), x = (g.cx - r.left - g.ox) * (v.cols === 1 ? 0.08 : 1), y = Math.min(g.cy - r.top - g.oy, r.height - v.H + 24), casa = sitioDe(v.ids.indexOf(g.id), v.W, v.H, v.cols)
    g.n.style.transform = `translate(${x - casa.x}px, ${y - casa.y}px)`
    // Mantenerla pulsada y soltar no cambia nada: hasta que el dedo no se mueve, su puesto es el suyo.
    if (!g.movio) return
    const i = puestoEn(x + v.W / 2, y + v.H / 2, v.W, v.H, v.cols, v.ids.length, v.suelo, g.i)
    if (i !== g.i) { g.i = i; tacto('paso'); poner({ id: g.id, i }) }
  }, []) // eslint-disable-line -- lo de ahora se lee de `vivo`
  const acaba = useCallback((vale: boolean) => {
    const g = gesto.current, v = vivo.current; if (!g) return
    gesto.current = null; g.suelta(); cancelAnimationFrame(raf.current); document.documentElement.classList.remove('tirando')
    if (!g.va) { if (vale) v.toca(g.id); return }
    const antes = g.n.getBoundingClientRect(), de = v.ids.indexOf(g.id)
    // El orden nuevo y soltarla, en el mismo cuadro: si no, se ve un instante el de antes.
    flushSync(() => { poner(null); caer(g.id); if (vale && de >= 0 && g.i !== de) v.mueve(g.id, g.i) })
    g.n.style.transform = ''
    const luego = g.n.getBoundingClientRect(), fin = () => caer((q) => (q === g.id ? null : q))
    if (quieto() || !g.n.isConnected) return fin()
    const a = g.n.animate([{ transform: `translate(${antes.left - luego.left}px, ${antes.top - luego.top}px)` }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)' }); a.onfinish = fin; a.oncancel = fin
  }, [])
  /** `ya`: se cogió manteniéndola pulsada, así que va en el dedo desde el principio. */
  const agarra = useCallback((id: string, pid: number, x: number, y: number, ya: boolean) => {
    const n = caja.current?.querySelector<HTMLElement>(`[data-ficha="${id}"]`), de = vivo.current.ids.indexOf(id); if (!n || gesto.current || de < 0) return
    for (const a of n.getAnimations()) if (!(a instanceof CSSTransition)) a.cancel()
    const r = n.getBoundingClientRect()
    const rueda = (t: number) => {
      const g = gesto.current; if (!g?.va) return
      const k = g.movio ? empuje(g.cy, 64, innerHeight - 76) : 0, z = caja.current?.getBoundingClientRect(), q = corre(k, g.t ? t - g.t : 0, k ? g.resto : 0); g.t = t; g.resto = q.resto
      if (z && q.px && (k < 0 ? z.top < 96 : z.bottom > innerHeight - 100)) { scrollBy(0, q.px); coloca() }
      raf.current = requestAnimationFrame(rueda)
    }
    const empieza = () => { const g = gesto.current; if (!g || g.va) return; g.va = true; document.documentElement.classList.add('tirando'); getSelection()?.removeAllRanges(); poner({ id, i: g.i }); coloca(); raf.current = requestAnimationFrame(rueda) }
    const mueve = (e: PointerEvent) => { const g = gesto.current; if (!g || e.pointerId !== g.pid) return; g.cx = e.clientX; g.cy = e.clientY; g.movio ||= Math.hypot(g.cx - g.px, g.cy - g.py) >= ARRANCA; if (g.va) return coloca(); if (g.movio) { tacto('largo'); empieza() } }
    // Otro dedo que roza la pantalla no la suelta: manda el que la cogió.
    const arriba = (e: PointerEvent) => { if (e.pointerId === pid) acaba(true) }, cancela = (e: PointerEvent) => { if (e.pointerId === pid) acaba(false) }, esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); acaba(false) } }, sin = () => acaba(false)
    const pulsa = ya ? 0 : window.setTimeout(() => { tacto('largo'); empieza() }, LEVANTA)
    addEventListener('pointermove', mueve); addEventListener('pointerup', arriba); addEventListener('pointercancel', cancela); addEventListener('keydown', esc, true); addEventListener('blur', sin)
    // Si la página no pudo correrse lo bastante, se coge por el borde más cercano.
    const dentro = (v: number, L: number) => Math.min(L - 12, Math.max(12, v))
    gesto.current = { id, pid, n, ox: dentro(x - r.left, r.width), oy: dentro(y - r.top, r.height), cx: x, cy: y, px: x, py: y, va: false, movio: false, i: de, t: 0, resto: 0, suelta: () => { clearTimeout(pulsa); removeEventListener('pointermove', mueve); removeEventListener('pointerup', arriba); removeEventListener('pointercancel', cancela); removeEventListener('keydown', esc, true); removeEventListener('blur', sin) } }
    if (ya) empieza()
  }, [coloca, acaba]) // eslint-disable-line
  // Si mientras se lleva cambian las demás (llega algo de la cuenta) o gira la pantalla, sigue bajo el dedo; si se la quitan, se suelta.
  useLayoutEffect(() => { const g = gesto.current; if (!g?.va) return; if (!vivo.current.ids.includes(g.id)) { gesto.current = null; g.suelta(); cancelAnimationFrame(raf.current); document.documentElement.classList.remove('tirando'); poner(null) } else coloca() }, [mesa.ids.join(), mesa.W, mesa.H, mesa.cols, mesa.suelo, coloca]) // eslint-disable-line -- cuando cambia la mesa
  useEffect(() => () => { gesto.current?.suelta(); gesto.current = null; cancelAnimationFrame(raf.current); document.documentElement.classList.remove('tirando') }, [])
  return { lleva, cae, agarra }
}
