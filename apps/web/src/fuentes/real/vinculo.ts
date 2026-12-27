/**
 * El enlace del código QR de un Electsun Link, `/vincular?l=EL-XXXX-XXXX&c=123456`, y lo que queda pendiente de vincular.
 * El código vive en memoria y en ningún otro sitio: sale de la dirección al cargar y no se guarda ni viaja en una cola.
 */

/** Lo que trae un QR, o lo que alguien pega: el enlace entero o solo el identificador. */
export function leerEnlace(texto: string): { linkId: string; codigo: string | null } | null {
  const x = texto.trim()
  let l: string | null = null, c: string | null = null
  try { const u = new URL(x); l = u.searchParams.get('l'); c = u.searchParams.get('c') } catch { /* no era una dirección */ }
  const m = /EL-[A-Z0-9]{4}-[A-Z0-9]{4}(?![A-Z0-9])/.exec((l ?? x).toUpperCase())
  return m ? { linkId: m[0], codigo: c && /^\d{6}$/.test(c) ? c : null } : null
}
/** El identificador mientras se escribe: en mayúsculas y con sus guiones. */
export function escribirLink(texto: string): string {
  const todo = texto.toUpperCase().replace(/[^A-Z0-9]/g, '')
  // La «E» sola todavía puede ser el principio de «EL».
  if (todo === 'E' || todo === 'EL') return todo
  const limpio = todo.replace(/^EL/, '').slice(0, 8)
  return limpio && `EL-${limpio.slice(0, 4)}${limpio.length > 4 ? `-${limpio.slice(4)}` : ''}`
}

export interface Pedido { sistema?: string; linkId?: string; codigo?: string; /** Cómo se supo cuál es. */ por?: 'qr' }
/** Saca el enlace de la dirección y la deja limpia en el acto. Nulo: no se abrió esa página. */
export function tomaVinculo(d: Pick<Location, 'pathname' | 'search'>, h: Pick<History, 'replaceState'>): Pedido | null {
  if (d.pathname.replace(/\/+$/, '') !== '/vincular') return null
  const q = new URLSearchParams(d.search), e = leerEnlace(q.get('l') ?? ''), c = q.get('c')?.trim() ?? ''
  h.replaceState(null, '', '/')
  return e ? { linkId: e.linkId, ...(/^\d{6}$/.test(c) && { codigo: c }), por: 'qr' } : {}
}

let pedido: Pedido | null = typeof location === 'undefined' ? null : tomaVinculo(location, history)
const oyen = new Set<() => void>()
export const leePedido = () => pedido
export const oyePedido = (f: () => void) => { oyen.add(f); return () => { oyen.delete(f) } }
/** Abre la hoja de vincular; nulo la cierra y olvida el código. */
export function ponPedido(p: Pedido | null) { pedido = p; oyen.forEach((f) => f()) }
