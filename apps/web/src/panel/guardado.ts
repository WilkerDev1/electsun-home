import { useCallback, useSyncExternalStore } from 'react'
import { mirando, negar } from '../ui/mirar.ts'

const oyen = new Map<string, Set<() => void>>(), vivo = new Map<string, unknown>()
const lee = (k: string): unknown => { if (!vivo.has(k)) { let v: unknown = null; if (!mirando) try { v = JSON.parse(localStorage.getItem(k) ?? 'null') } catch { /* sin almacén */ } vivo.set(k, v) } return vivo.get(k) }
export function guarda(k: string, v: unknown) { if (mirando) return negar(); vivo.set(k, v); try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)) } catch { /* sin almacén */ } oyen.get(k)?.forEach((f) => f()) }
/** Un ajuste de la persona: lo ven a la vez todos los que lo usan. En la app irá a su cuenta; aquí, al navegador. */
export function useGuardado<T>(k: string) {
  const v = useSyncExternalStore(useCallback((f) => { const S = oyen.get(k) ?? new Set(); S.add(f); oyen.set(k, S); return () => S.delete(f) }, [k]), () => lee(k)) as T | null
  return [v, useCallback((x: T | null) => guarda(k, x), [k])] as const
}
