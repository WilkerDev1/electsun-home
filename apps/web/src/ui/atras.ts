import { useEffect, useRef } from 'react'

/**
 * El botón Atrás del teléfono cierra lo que hay encima antes de salir de la pantalla.
 * Cada hoja, lateral o pantalla completa deja una entrada en el historial, en la misma dirección. Al cerrarla de otro modo, la entrada se quita sola.
 */
interface Encima { cierra: () => void; puesta: boolean }
const pila: Encima[] = [], hondo = () => (history.state as { encima?: number } | null)?.encima ?? 0, aqui = () => location.pathname + location.search
let vista = '', pendiente = 0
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
  for (const q of pila.splice(n).reverse()) { q.cierra(); setTimeout(() => { if (q.puesta && !pila.includes(q)) { pila.push(q); cuadra() } }, 700) }
  return true
}
/** Se va a otra pantalla. Si había algo encima, su entrada deja el sitio a la pantalla nueva. */
export function alNavegar(): boolean { const habia = hondo() > 0; setTimeout(() => { vista = aqui(); if (pila.length) cuadra() }, 0); return habia }

export function useAtras(abierta: boolean, cerrar: () => void) {
  const cierra = useRef(cerrar); cierra.current = cerrar
  useEffect(() => {
    if (!abierta) return
    const q: Encima = { cierra: () => cierra.current(), puesta: true }; pila.push(q); cuadra()
    return () => { q.puesta = false; const i = pila.indexOf(q); if (i >= 0) { pila.splice(i, 1); cuadra() } }
  }, [abierta])
}
