/**
 * La pantalla en la que se dejó la app. Si Android la cierra para hacer sitio, al abrirla se vuelve a ella; la vuelta se acaba a la hora.
 * Solo donde abrir es empezar por el inicio: la app de Android y la instalada desde el navegador. En una pestaña manda su dirección.
 */
import { mirando } from './mirar.ts'

const CLAVE = 'electsun.dejada', ABIERTA = 'electsun.abierta', VALE = 3_600_000
export interface Dejada { dir: string; en: number; /** Quién estaba: otra persona, o la misma con otro rol, empieza por el inicio. */ quien: string }
/** A dónde se vuelve, o nulo. Un reloj movido hacia atrás no vale. */
export function vuelta(d: Partial<Dejada> | null, quien: string, ahora: number): string | null {
  if (!d || d.quien !== quien || typeof d.dir !== 'string' || !/^\/(?!\/)/.test(d.dir) || typeof d.en !== 'number') return null
  const hace = ahora - d.en; return d.dir !== '/' && hace >= 0 && hace < VALE ? d.dir : null
}
export const olvidaDejada = () => { try { localStorage.removeItem(CLAVE) } catch { /* sin almacén no hay nada */ } }
const instalada = () => 'electsunNativo' in globalThis || (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches)

let quien: string | null = null
/** Al ocultarse es lo último que se puede hacer: Android no avisa antes de cerrar. */
const apunta = () => { if (!document.hidden || !quien) return; try { localStorage.setItem(CLAVE, JSON.stringify({ dir: location.pathname, en: Date.now(), quien } satisfies Dejada)) } catch { /* sin sitio: se abre por el inicio */ } }
/** Ya se sabe quién está dentro y aún no se pintó nada. Nulo: salió. */
export function siguePor(u: { id: string; rol: string } | null) {
  if (typeof document === 'undefined' || !instalada() || mirando) return
  if (!u) { quien = null; return olvidaDejada() }
  if (!quien) document.addEventListener('visibilitychange', apunta)
  quien = `${u.id} ${u.rol}`
  // Recargarla no es abrirla: quien pide el inicio desde un fallo no vuelve al fallo.
  try {
    if (sessionStorage.getItem(ABIERTA)) return
    sessionStorage.setItem(ABIERTA, '1'); const a = location.pathname === '/' ? vuelta(JSON.parse(localStorage.getItem(CLAVE) ?? 'null') as Dejada | null, quien, Date.now()) : null
    if (a) history.replaceState(null, '', a)
  } catch { /* lo guardado no vale: por el inicio */ }
}
