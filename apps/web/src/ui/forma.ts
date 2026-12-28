/** Cómo se dibuja algo, a elegir entre dos. Se recuerda en este aparato. */
import { useSyncExternalStore } from 'react'
import { mirando } from './mirar.ts'

export type FormaG = 'barras' | 'lineas'
export type ColumnaG = 'pila' | 'lado'
/** `base` es la de fábrica: no ocupa sitio en el almacén. */
function recordada<T extends string>(clave: string, base: T, otra: T) {
  const oyen = new Set<() => void>(), lee = (): T => { try { return localStorage.getItem(clave) === otra ? otra : base } catch { return base } }
  let v: T | null = null
  const pon = (f: T) => { v = f; try { if (mirando) { /* vale mientras se mira */ } else if (f === base) localStorage.removeItem(clave); else localStorage.setItem(clave, f) } catch { /* sin almacén: vale mientras esté abierta */ } oyen.forEach((o) => o()) }
  return { pon, use: () => [useSyncExternalStore((f) => { oyen.add(f); return () => { oyen.delete(f) } }, () => (v ??= lee())), pon] as const }
}
const forma = recordada<FormaG>('electsun-forma', 'barras', 'lineas'), columna = recordada<ColumnaG>('electsun-columna', 'pila', 'lado')
/** Los días en barras o seguidos, en línea. Vale para todas las gráficas. */
export const useForma = forma.use
/** En «Energía»: cada cosa sobre otra, o una al lado de otra. */
export const useColumna = columna.use
