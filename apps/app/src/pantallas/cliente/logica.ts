/** Lo que las pantallas del cliente calculan sin dibujar nada, para poder probarlo. */
import type { Api } from '@electsun/contratos'

const TIPOS: readonly Api.Solicitud['tipo'][] = ['problema', 'revision', 'mantenimiento', 'expansion', 'garantia', 'otro']
/** El tipo que dice la dirección; si no es ninguno, «otra cosa». */
export const tipoDeSolicitud = (x: string | undefined): Api.Solicitud['tipo'] => TIPOS.find((t) => t === x) ?? 'otro'

const LINK = /(?<![A-Z0-9])EL-?([A-Z0-9]{4})-?([A-Z0-9]{4})(?![A-Z0-9])/
/**
 * Lo que dice el código de la caja: la dirección `…/vincular?l=EL-XXXX-XXXX&c=123456` que imprime el Link,
 * o el identificador y los seis números escritos juntos. El código es opcional: se puede teclear después.
 */
export function leerCodigo(texto: string): { linkId: string; codigo: string | null } | null {
  const x = texto.trim()
  let l: string | null = null, c: string | null = null
  try {
    const u = new URL(x)
    l = u.searchParams.get('l'); c = u.searchParams.get('c')
  } catch { /* no era una dirección */ }
  const m = LINK.exec((l ?? x).toUpperCase())
  if (!m) return null
  const codigo = c ?? (l ? null : /(?<![A-Z0-9])(\d{6})(?!\d)/.exec(x.toUpperCase().replace(m[0], ' '))?.[1] ?? null)
  return { linkId: `EL-${m[1]}-${m[2]}`, codigo: codigo && /^\d{6}$/.test(codigo) ? codigo : null }
}

/** Lo que se va tecleando del identificador, con los guiones puestos. */
export function escribirLink(texto: string): string {
  const todo = texto.toUpperCase().replace(/[^A-Z0-9]/g, '')
  // La «E» sola todavía puede ser el principio de «EL».
  if (todo === 'E' || todo === 'EL') return todo
  const limpio = todo.replace(/^EL/, '').slice(0, 8)
  return limpio && `EL-${limpio.slice(0, 4)}${limpio.length > 4 ? `-${limpio.slice(4)}` : ''}`
}
