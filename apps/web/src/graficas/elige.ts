import type { FocusEvent, KeyboardEvent, PointerEvent } from 'react'
import { tacto } from '../nativo/tacto.ts'
import { puestaDe } from './puesta.ts'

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
/** Seguir el ratón por encima, o el dedo de lado o con un toque. Al irse el ratón se suelta; al levantar el dedo se queda. `fija`: lo que se deja puesto con un clic o al levantar el dedo. */
export const sigue = (lee: (e: PointerEvent<Element>) => void, deja: () => void, fija = lee) => ({ onPointerMove: (e: PointerEvent<Element>) => { if (e.pointerType === 'mouse' || e.buttons) lee(e) }, onPointerUp: (e: PointerEvent<Element>) => { if (!e.button) fija(e) }, onPointerLeave: (e: PointerEvent<Element>) => { if (e.pointerType === 'mouse') deja() } })
/** Lo mismo para las que mueven la raya de la hora: la que se deja puesta la comparten todas las de esa raya. Fuera de lo dibujado (sobre un nombre) no hay hora: es como salir. */
export const sigueHora = (hora: (e: PointerEvent<Element>) => number | null, mirar: (h: number | null) => void) => { const q = puestaDe(mirar), sale = () => mirar(q.h); return sigue((e) => mirar(hora(e) ?? q.h), sale, (e) => { q.h = hora(e) ?? q.h; sale() }) }
