/**
 * Entrar y salir de «Ver como». La dirección lo dice (`/como/<quién>/<sistema>/…`), así que al recargar se sigue mirando. Se
 * entra y se sale cargando la página: nada de lo que se tenía en memoria pasa de un lado al otro.
 */
import { mirando, ponMirando, type Como } from '../../ui/mirar.ts'

const RUTA = /^\/como\/(cliente|tecnico)\/([0-9a-fA-F-]{36})(?=\/|$)/
/** Lo apuntado en la pestaña al entrar: detrás en el historial está la ficha de donde se vino. */
const DE_AQUI = 'electsun.mira'
/** Y cuál de las entradas del historial es, si el navegador las nombra. */
const ENTRADA = 'electsun.mira.entrada'

export const prefijo = () => (mirando ? `/como/${mirando.como}/${mirando.sistema}` : '')
export const sinPrefijo = (ruta: string) => (mirando ? ruta.replace(RUTA, '') || '/' : ruta)

interface Navegacion { currentEntry: { key: string } | null; entries(): { key: string }[]; traverseTo(k: string): { committed: Promise<unknown>; finished: Promise<unknown> } }

const navegacion = () => (globalThis as { navigation?: Navegacion }).navigation
const marca = () => (history.state as { mira?: number; encima?: number } | null) ?? {}

/** Al cargar: si la dirección es de mirar, se apunta. */
export function alCargar() {
  const m = typeof location === 'undefined' ? null : RUTA.exec(location.pathname)
  if (!m) return
  ponMirando({ como: m[1] as Como, sistema: m[2]!.toLowerCase(), sinDinero: false })
  cuentaPasos()
}
/** Cada entrada del historial sabe a cuántas está de la primera mirando: es lo que hay que deshacer al salir. */
export function cuentaPasos() {
  const mete = history.pushState.bind(history), cambia = history.replaceState.bind(history)
  history.pushState = (s: object | null, t: string, u?: string | URL | null) => mete({ ...s, mira: (marca().mira ?? 0) + 1 }, t, u)
  history.replaceState = (s: object | null, t: string, u?: string | URL | null) => cambia({ ...s, mira: marca().mira ?? 0 }, t, u)
}

/** Se entra desde una hoja o un menú: primero que se cierre y deje su sitio en el historial. */
export const verComo = (como: Como, sistema: string, ajusta = false) => entra(`/como/${como}/${sistema}${ajusta ? '?ajusta=1' : ''}`, sistema)
export function entra(a: string, sistema: string) {
  const va = (vueltas: number) => {
    if (marca().encima && vueltas) return void setTimeout(() => va(vueltas - 1), 30)
    try { sessionStorage.setItem(DE_AQUI, sistema); sessionStorage.setItem(ENTRADA, navegacion()?.currentEntry?.key ?? '') } catch { /* sin almacén: al salir se va a la ficha */ }
    location.assign(a)
  }
  setTimeout(() => va(30), 30)
}

/** A la ficha de donde se vino, deshaciendo los pasos dados mirando; si se abrió por la dirección, se va a ella. */
export const dejarDeMirar = () => { if (mirando) vuelve(`/sistemas/${mirando.sistema}`) }
export function vuelve(ficha: string) {
  if (!mirando) return
  let detras = false
  try { detras = sessionStorage.getItem(DE_AQUI) === mirando.sistema } catch { /* sin almacén */ }
  if (!detras) return location.replace(ficha)
  const reloj = setTimeout(() => location.replace(ficha), 1500)
  addEventListener('pagehide', () => clearTimeout(reloj), { once: true })
  // Se va derecho a la ficha: lo que se anduvo en el teléfono del marco también está en el historial y no lleva cuenta.
  const N = navegacion(), k = N && sessionStorage.getItem(ENTRADA)
  if (k && N.entries().some((e) => e.key === k)) { const r = N.traverseTo(k); for (const p of [r.committed, r.finished]) p.catch(() => {}); return }
  history.go(-((marca().mira ?? 0) + 1))
}
