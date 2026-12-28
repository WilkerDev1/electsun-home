import { useEffect, useRef, type RefObject } from 'react'

/**
 * El botón Atrás del teléfono cierra lo que hay encima antes de salir de la pantalla.
 * Cada hoja, lateral o pantalla completa deja una entrada en el historial, en la misma dirección. Al cerrarla de otro modo, la entrada se quita sola.
 */
/** Cómo se aparta con el gesto de atrás de Android: una hoja, un lateral por su lado o algo a pantalla completa (`nativo/gesto.ts`). */
export interface Pieza { nodo: RefObject<HTMLElement | null>; que: 'hoja' | 'izq' | 'der' | 'todo'; /** No se va: se recoge. */ queda?: boolean }
export interface Encima { cierra: () => void; puesta: boolean; pieza?: Pieza }
const pila: Encima[] = [], hondo = () => (history.state as { encima?: number } | null)?.encima ?? 0, aqui = () => location.pathname + location.search
let vista = '', pendiente = 0
const oyen = new Set<() => void>(), avisa = () => oyen.forEach((f) => f())
/** Lo de encima del todo, y avisar cuando cambia: es lo que decide si el gesto de atrás es de las pantallas o del sistema. */
export const loDeEncima = () => pila.at(-1)
export const alCambiarEncima = (f: () => void) => { oyen.add(f); return () => { oyen.delete(f) } }
/** Cierra todo lo que haya encima, de arriba abajo. */
export const cierraTodo = () => { for (const q of [...pila].reverse()) q.cierra() }
/** Cuántas entradas del historial son de cosas de encima, contando desde la de ahora. */
export const hondura = hondo
/** Deja el historial con tantas entradas como cosas hay encima. Espera a que todo se asiente: cerrar una y abrir otra a la vez no toca nada. */
function cuadra() {
  clearTimeout(pendiente); pendiente = window.setTimeout(() => {
    const hay = hondo(); vista = aqui()
    if (hay > pila.length) { history.go(pila.length - hay); return }
    if (!hay && pila.length) history.replaceState({ ...(history.state as object | null), y: scrollY }, '')
    for (let i = hay + 1; i <= pila.length; i++) history.pushState({ encima: i }, '')
  }, 0)
}
// Al recargar con una hoja abierta, la hoja ya no está y su entrada tampoco debe estar.
if (typeof history !== 'undefined' && hondo()) cuadra()
/** ¿Este paso atrás era de algo que estaba encima? Entonces se cierra y la pantalla no cambia. */
export function eraDeEncima(): boolean {
  const n = hondo()
  // Se llegó a la entrada de una hoja que ya no está: se pasa de largo.
  if (n > pila.length) { history.go(pila.length - n); return true }
  if (aqui() !== vista) { vista = aqui(); return false }
  for (const q of pila.splice(n).reverse()) { q.cierra(); setTimeout(() => { if (q.puesta && !pila.includes(q)) { pila.push(q); cuadra(); avisa() } }, 700) }
  avisa(); return true
}
/** Se va a otra pantalla. Si había algo encima, su entrada deja el sitio a la pantalla nueva. */
export function alNavegar(): boolean { const habia = hondo() > 0; setTimeout(() => { vista = aqui(); if (pila.length) cuadra() }, 0); return habia }

export function useAtras(abierta: boolean, cerrar: () => void, pieza?: Pieza) {
  const cierra = useRef(cerrar); cierra.current = cerrar
  useEffect(() => {
    if (!abierta) return
    const q: Encima = { cierra: () => cierra.current(), puesta: true, pieza }; pila.push(q); cuadra(); avisa()
    return () => { q.puesta = false; const i = pila.indexOf(q); if (i >= 0) { pila.splice(i, 1); cuadra(); avisa() } }
  }, [abierta]) // eslint-disable-line -- la pieza es siempre la misma
}
