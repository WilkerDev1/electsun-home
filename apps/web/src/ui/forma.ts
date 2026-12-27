/** Cómo se dibujan los días: en barras o seguidos, en línea. Se recuerda en este aparato y vale para todas las gráficas. */
import { useSyncExternalStore } from 'react'
import { mirando } from './mirar.ts'

export type FormaG = 'barras' | 'lineas'
const CLAVE = 'electsun-forma', oyen = new Set<() => void>()
const lee = (): FormaG => { try { return localStorage.getItem(CLAVE) === 'lineas' ? 'lineas' : 'barras' } catch { return 'barras' } }
let forma: FormaG | null = null
export function ponForma(f: FormaG) { forma = f; try { if (mirando) { /* vale mientras se mira */ } else if (f === 'barras') localStorage.removeItem(CLAVE); else localStorage.setItem(CLAVE, f) } catch { /* sin almacén: vale mientras esté abierta */ } oyen.forEach((o) => o()) }
export const useForma = () => [useSyncExternalStore((f) => { oyen.add(f); return () => { oyen.delete(f) } }, () => (forma ??= lee())), ponForma] as const
