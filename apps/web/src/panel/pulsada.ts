/** Mantener pulsada una tarjeta para cogerla. Con dos dedos, si el dedo se mueve o si lo de debajo ya tiene su gesto, no. */
import { useEffect, useRef, type RefObject } from 'react'

/** Lo que puede temblar el dedo sin que sea otra cosa. */
const TIEMBLA = 9
/** Lo que ya hace algo al mantenerlo pulsado o al arrastrarlo: ahí no se empieza. */
const SUYO = '[role=slider], [data-propio], input, textarea, select, a, video, .copia, .leaflet-container, .maplibregl-map, canvas, .desliza'

/** `marca`: el atributo que lleva el nombre de la tarjeta. `ms`: menos de 450 en una página se confunde con tocar; más parece que no responde. */
export function usePulsada(caja: RefObject<HTMLElement | null>, activa: boolean, al: (id: string, e: PointerEvent) => void, { marca = 'data-carta', salvo = SUYO, ms = 450 }: { marca?: string; salvo?: string; ms?: number } = {}) {
  const hace = useRef(al); hace.current = al
  useEffect(() => {
    const n = caja.current; if (!n || !activa) return
    let t = 0, p: { x: number; y: number; id: number } | null = null, blanco: EventTarget | null = null, va = false
    const deja = () => { clearTimeout(t); p = null }
    const baja = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return
      if (!e.isPrimary) return deja()
      va = false
      const q = e.target as Element, s = q.closest(`[${marca}]`); if (!s || q.closest(salvo)) return
      p = { x: e.clientX, y: e.clientY, id: e.pointerId }; blanco = q
      t = window.setTimeout(() => { if (!p) return; va = true; frena(blanco); document.documentElement.classList.add('tirando'); getSelection()?.removeAllRanges(); hace.current(s.getAttribute(marca)!, e); p = null }, ms)
    }
    const mueve = (e: PointerEvent) => { if (p && e.pointerId === p.id && Math.hypot(e.clientX - p.x, e.clientY - p.y) > TIEMBLA) deja() }
    // Mientras se espera, la página es libre de desplazarse: el toque solo se queda cuando ya se cogió. Hay que escucharlo desde el principio o el navegador no pregunta.
    const toque = (e: TouchEvent) => { if (e.touches.length > 1) deja(); if (va && e.cancelable) e.preventDefault() }
    const menu = (e: Event) => { if (p || va) e.preventDefault() }
    n.addEventListener('pointerdown', baja); n.addEventListener('touchmove', toque, { passive: false }); n.addEventListener('contextmenu', menu)
    addEventListener('pointermove', mueve, { passive: true }); addEventListener('pointerup', deja); addEventListener('pointercancel', deja); addEventListener('scroll', deja, { passive: true })
    return () => { deja(); n.removeEventListener('pointerdown', baja); n.removeEventListener('touchmove', toque); n.removeEventListener('contextmenu', menu); removeEventListener('pointermove', mueve); removeEventListener('pointerup', deja); removeEventListener('pointercancel', deja); removeEventListener('scroll', deja) }
  }, [activa]) // eslint-disable-line
}
/** Lo que se tocó puede desaparecer al encogerse, pero sus toques le siguen llegando a él: ahí es donde hay que decir que no se desplace. */
function frena(q: EventTarget | null) {
  const no = (e: Event) => { if (e.cancelable) e.preventDefault() }, fin = () => { for (const k of ['touchmove', 'contextmenu'] as const) q?.removeEventListener(k, no); for (const k of ['touchend', 'touchcancel'] as const) q?.removeEventListener(k, fin); document.documentElement.classList.remove('tirando') }
  q?.addEventListener('touchmove', no, { passive: false }); q?.addEventListener('contextmenu', no); q?.addEventListener('touchend', fin); q?.addEventListener('touchcancel', fin)
}
