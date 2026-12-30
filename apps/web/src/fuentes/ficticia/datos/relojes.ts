/** El gemelo ficticio de `src/datos/relojes.ts`: vive en memoria. Vale cualquier código menos el 000000. */
import { useSyncExternalStore } from 'react'
import type { MiReloj, PedidoReloj } from '../../../datos/relojes.ts'

export type { PedidoReloj }
let pedido: PedidoReloj | null = null, L: MiReloj[] = [{ id: 'r1', nombre: 'Galaxy Watch6 Classic', visto: 'En uso' }]
const oyen = new Set<() => void>(), pinta = () => oyen.forEach((f) => f())
export const ponReloj = (p: PedidoReloj | null) => { pedido = p; pinta() }
export const usePedidoReloj = () => useSyncExternalStore((f) => { oyen.add(f); return () => { oyen.delete(f) } }, () => pedido)
export const misRelojes = (): MiReloj[] | string | null => L
export const refrescaRelojes = () => {}
export const miraReloj = async (codigo: string): Promise<{ nombre: string } | { mal: string }> => (codigo === '000000' ? { mal: 'Ese código ya no vale. Mira el que sale ahora en el reloj.' } : { nombre: 'Galaxy Watch6 Classic' })
export const emparejaReloj = async (_codigo: string): Promise<string | null> => { L = [...L, { id: `r${Date.now()}`, nombre: 'Galaxy Watch6 Classic', visto: 'En uso' }]; pinta(); return null }
export const quitaReloj = async (id: string): Promise<string | null> => { L = L.filter((r) => r.id !== id); pinta(); return null }
