/** El código que enseña un reloj, `/reloj?c=123456`: sale de la dirección al llegar, vive en memoria y no se guarda ni espera en una cola. */
import { codigoDe } from './vinculo.ts'

/** `vez` cambia con cada enlace que llega con la app abierta: la hoja empieza de cero. */
export interface PedidoReloj { codigo?: string; vez?: number }
/** Saca el código de la dirección y la deja limpia en el acto. Nulo: no se abrió esa página. */
export function tomaReloj(d: Pick<Location, 'pathname' | 'search' | 'hash'>, h: Pick<History, 'replaceState'>): PedidoReloj | null {
  if (d.pathname.replace(/\/+$/, '') !== '/reloj') return null
  const c = codigoDe(d.search, d.hash)
  h.replaceState(null, '', '/')
  return c ? { codigo: c } : {}
}

let pedido: PedidoReloj | null = typeof location === 'undefined' ? null : tomaReloj(location, history)
const oyen = new Set<() => void>()
export const leeReloj = () => pedido
export const oyeReloj = (f: () => void) => { oyen.add(f); return () => { oyen.delete(f) } }
/** Abre la hoja de emparejar un reloj; nulo la cierra y olvida el código. */
export function ponReloj(p: PedidoReloj | null) { pedido = p; oyen.forEach((f) => f()) }
