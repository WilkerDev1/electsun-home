import type { FocusEvent, KeyboardEvent, MouseEvent, PointerEvent } from 'react'
import { tacto } from '../nativo/tacto.ts'

/**
 * Elegir una pieza de una gráfica pasando el ratón, tocándola, arrastrando el dedo o con las flechas. Con el ratón se suelta al salir; con el dedo se
 * queda, para poder leerla. Donde haya barras o cuñas, `cual` dice sobre cuál se está.
 */
export function elige(n: number, sel: number | null, elegir: (i: number | null) => void, cual: (x: number, y: number, r: DOMRect) => number | null, de = n - 1, /** Un reloj: tras la última va la primera, y el dedo lo lleva `gira.ts`. */ redondo = false) {
  const lee = (e: PointerEvent<SVGSVGElement>) => { const r = e.currentTarget.getBoundingClientRect(), i = cual(e.clientX - r.left, e.clientY - r.top, r); if (i !== null) { const v = Math.max(0, Math.min(n - 1, i)); if (e.pointerType === 'touch' && sel !== null && sel !== v && e.type === 'pointermove') tacto('paso'); elegir(v) } }
  return {
    // El foco se marca al llegar con el teclado, no al tocar.
    onPointerDown: (e: PointerEvent<SVGSVGElement>) => { e.currentTarget.dataset.dedo = ''; if (!redondo || e.pointerType === 'mouse') lee(e) }, onPointerMove: (e: PointerEvent<SVGSVGElement>) => { if (e.pointerType === 'mouse' || (!redondo && e.buttons)) lee(e) }, onPointerLeave: (e: PointerEvent<SVGSVGElement>) => { if (e.pointerType === 'mouse') elegir(null) },
    onBlur: (e: FocusEvent<SVGSVGElement>) => { delete e.currentTarget.dataset.dedo },
    onKeyDown: (e: KeyboardEvent<SVGSVGElement>) => { delete e.currentTarget.dataset.dedo; const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); const v = (sel ?? de) + (sel === null ? 0 : d); elegir(redondo ? (v + n) % n : Math.max(0, Math.min(n - 1, v))) } else if (e.key === 'Escape' && sel !== null) { e.stopPropagation(); elegir(null) } },
  }
}
/** Seguir el ratón por encima, o el dedo de lado o con un toque. Al irse el ratón se suelta; al levantar el dedo se queda. */
export const sigue = (lee: (e: PointerEvent<Element> | MouseEvent<Element>) => void, deja: () => void) => ({ onPointerMove: (e: PointerEvent<Element>) => { if (e.pointerType === 'mouse' || e.buttons) lee(e) }, onClick: lee, onPointerLeave: (e: PointerEvent<Element>) => { if (e.pointerType === 'mouse') deja() } })
