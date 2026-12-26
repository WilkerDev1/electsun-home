/** Las pantallas que ponen sus acciones abajo (la visita, el alta) esconden la barra de navegación mientras están. */
import { useEffect, useSyncExternalStore } from 'react'

let cuantas = 0
const oyentes = new Set<() => void>()
const avisar = () => oyentes.forEach((f) => f())
const escuchar = (f: () => void) => { oyentes.add(f); return () => { oyentes.delete(f) } }

export function useSinBarra(si = true) {
  useEffect(() => {
    if (!si) return
    cuantas++; avisar()
    return () => { cuantas--; avisar() }
  }, [si])
}
export const useBarraOculta = () => useSyncExternalStore(escuchar, () => cuantas > 0, () => false)
