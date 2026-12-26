import { useLayoutEffect, useRef } from 'react'

/** Que el foco siga a lo que se acaba de mover o elegir. Se marca antes de cambiar y se cumple cuando ya está pintado: con un `requestAnimationFrame` a veces llegaba antes que React y el foco se quedaba atrás. */
export function useSigue(clave: unknown, busca: () => HTMLElement | null | undefined) {
  const va = useRef(false)
  useLayoutEffect(() => { if (!va.current) return; va.current = false; const n = busca(); n?.focus({ preventScroll: true }); n?.scrollIntoView({ block: 'nearest' }) }, [clave]) // eslint-disable-line
  return () => { va.current = true }
}
