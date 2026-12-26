import { useSyncExternalStore } from 'react'
import type { Dia } from '../datos/modelo.ts'
import type { Momento } from '../datos/sistemas.ts'
import { conPuntos, hastaFina, valorEn, type Fina } from './ventana.ts'

/** El detalle que enseña ahora la gráfica del día de cada sistema. Va aparte para que la hora que se mira diga lo mismo en la línea, en las fichas y en la casa. */
const HAY = new Map<string, Record<string, Fina>>(), oyen = new Set<() => void>()
export function ponDetalle(id: string, f: Record<string, Fina> | null) { if (f ? HAY.get(id) === f : !HAY.has(id)) return; if (f) HAY.set(id, f); else HAY.delete(id); oyen.forEach((o) => o()) }
export const useDetalle = (id: string) => useSyncExternalStore((f) => { oyen.add(f); return () => { oyen.delete(f) } }, () => HAY.get(id))
const DE = ['pv', 'casa', 'bateria', 'calle'] as const
export function afina(m: Momento, d: Dia, f: Record<string, Fina> | undefined, h: number, mira: boolean): Momento {
  if (!f || !mira || m.estimado) return m
  return Object.assign({ ...m }, Object.fromEntries(DE.flatMap((k) => { const q = conPuntos(f[k]); return q && h >= q.desde && h <= hastaFina(q) ? [[k, valorEn(d[k], q, h)]] : [] })))
}
