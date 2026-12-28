import { useSyncExternalStore } from 'react'

/** Algo que se abre desde cualquier sitio y se pinta en uno solo: qué hay abierto, y avisar a quien lo pinta. */
export function suelta<T>() {
  let abierta: T | null = null
  const oyen = new Set<() => void>()
  return {
    pon(q: T | null) { abierta = q; oyen.forEach((f) => f()) },
    use: () => useSyncExternalStore((f) => { oyen.add(f); return () => { oyen.delete(f) } }, () => abierta),
  }
}
