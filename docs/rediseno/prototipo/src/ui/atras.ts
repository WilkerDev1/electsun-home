import { useEffect, useRef } from 'react'

/**
 * El botón Atrás del teléfono cierra lo que está encima (hoja, menú, pantalla completa) antes de salir de la pantalla.
 * Cada cosa que se abre deja una entrada en el historial. Si se cierra de otra forma, su entrada se quita sola; si desde ella
 * se va a otra pantalla, la pantalla nueva ocupa su lugar (`enCapa`). En nativo es `BackHandler`, con la misma pila.
 */
const pila: { cerrar: () => void }[] = []
let sobran = 0, callada = false, reloj = 0
export const enCapa = () => typeof history !== 'undefined' && !!(history.state as { capa?: boolean } | null)?.capa
if (typeof window !== 'undefined') addEventListener('popstate', (e) => {
  if (callada) { callada = false; e.stopImmediatePropagation(); return }
  const q = pila.pop(); if (q) { e.stopImmediatePropagation(); q.cerrar(); return }
  // Una entrada que ya no tiene nada abierto encima: se pasa de largo.
  if (enCapa()) { e.stopImmediatePropagation(); history.back() }
}, true)
const quita = () => { reloj = 0; const n = sobran; sobran = 0; if (n && enCapa()) { callada = true; history.go(-n) } }
export function alAtras(cerrar: () => void): () => void {
  const q = { cerrar }; pila.push(q)
  // Cerrar una y abrir otra enseguida (de la avería a la cámara) aprovecha la misma entrada.
  if (sobran) sobran--; else { history.replaceState({ ...(history.state as object | null), y: scrollY }, ''); history.pushState({ capa: true }, '') }
  return () => { const i = pila.indexOf(q); if (i < 0) return; pila.splice(i, 1); sobran++; reloj ||= window.setTimeout(quita, 0) }
}
export function useAtras(abierta: boolean, cerrar: () => void) { const c = useRef(cerrar); c.current = cerrar; useEffect(() => (abierta ? alAtras(() => c.current()) : undefined), [abierta]) }
