import { useEffect, useRef, type RefObject } from 'react'
import { tacto } from '../nativo/tacto.ts'

/** La hora que hay en ese punto, desde el centro del reloj: las doce del día arriba. */
export const horaEn = (x: number, y: number) => (Math.atan2(y, x) / (Math.PI / 12) + 18 + 24) % 24
/** ¿El dedo va alrededor del centro, o hacia él? Alrededor se gira; hacia adentro o hacia afuera se sigue bajando por la página. */
export const rodea = (x: number, y: number, dx: number, dy: number) => Math.abs(x * dy - y * dx) >= Math.abs(x * dx + y * dy) * 0.8
/** La hora elegida no baila cuando el dedo va por la raya entre dos: para cambiar hay que pasarse un poco. */
export const pega = (h: number, antes: number | null) => { const f = Math.floor(h) % 24; if (antes === null || f === antes) return f; const d = Math.abs(((h - antes - 0.5 + 36) % 24) - 12); return d < 0.62 ? antes : f }

/** Lo que mide el reloj dibujado, del centro afuera: el hueco de en medio, y hasta dónde coge el dedo. */
export interface Aro { /** Unidades del dibujo de lado a lado. */ de: number; hueco: number; fuera: number }
/**
 * Girar un reloj con el dedo. Una vez cogido, lo sigue aunque se salga del aro, y la página no se mueve.
 * Va con `touchmove` y no con `pointermove`: el navegador se queda con todo lo vertical, y a los lados del reloj girar es vertical. Solo así se le puede decir que no a tiempo.
 */
export function useGira(ref: RefObject<HTMLElement | null>, sel: number | null, elegir: (h: number | null) => void, { de, hueco, fuera }: Aro) {
  const ya = useRef({ sel, elegir }); ya.current = { sel, elegir }
  useEffect(() => {
    const n = ref.current; if (!n) return
    let va: { x: number; y: number; en: number | null; coge: boolean; medio: boolean } | null = null
    const sitio = (t: Touch) => { const r = n.getBoundingClientRect(), k = de / r.width; return [(t.clientX - r.left - r.width / 2) * k, (t.clientY - r.top - r.height / 2) * k] as const }
    const pon = (h: number) => { if (h !== va!.en) { if (va!.en !== null) tacto('paso'); va!.en = h; ya.current.elegir(h) } }
    const baja = (e: TouchEvent) => { if (e.touches.length > 1) { va = null; return } const [x, y] = sitio(e.touches[0]!), l = Math.hypot(x, y); va = l > fuera ? null : { x, y, en: ya.current.sel, coge: false, medio: l < hueco } }
    const mueve = (e: TouchEvent) => {
      if (!va) return
      const [x, y] = sitio(e.touches[0]!), dx = x - va.x, dy = y - va.y
      if (!va.coge) { if (Math.hypot(dx, dy) < 3) return; if (va.medio || !e.cancelable || !rodea(va.x, va.y, dx, dy)) { va = null; return } va.coge = true }
      if (e.cancelable) e.preventDefault()
      // Pasando por el mismo centro la hora no quiere decir nada.
      if (Math.hypot(x, y) > hueco / 3) pon(pega(horaEn(x, y), va.en))
    }
    // Un toque sin mover: esa hora. Otra vez la misma, o el centro, y se vuelve a ver el día entero.
    const sube = () => { if (va && !va.coge) { const h = va.medio ? null : Math.floor(horaEn(va.x, va.y)) % 24; tacto('paso'); ya.current.elegir(h === ya.current.sel ? null : h) } va = null }, deja = () => { va = null }
    n.addEventListener('touchstart', baja, { passive: true }); n.addEventListener('touchmove', mueve, { passive: false }); n.addEventListener('touchend', sube); n.addEventListener('touchcancel', deja)
    return () => { n.removeEventListener('touchstart', baja); n.removeEventListener('touchmove', mueve); n.removeEventListener('touchend', sube); n.removeEventListener('touchcancel', deja) }
  }, [ref, de, hueco, fuera])
}
