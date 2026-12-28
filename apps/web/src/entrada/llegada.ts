/**
 * Los enlaces de fuera dentro de la app de Android: el QR de un Link leído con la cámara del teléfono, o uno tocado en
 * WhatsApp. El binario ya comprobó que es de nuestro servidor y de una pantalla (`apps/movil/nucleo/src/enlace.rs`).
 *
 * Es un dato, no una orden: solo mueve de pantalla. Antes de entrar se deja como dirección, y al entrar se llega ahí. Con la
 * app abierta lo atiende `pantallas/Enlaces.tsx`, que mira primero si hay algo a medias.
 */
import { FLOTA } from '../datos/flota.ts'
import { atiendeEnlace, demo, verDe, type Papel, type Ver } from '../fuentes/motor.ts'
import { alEnlace, esApp, tomaEnlace } from '../nativo/puente.ts'
import { RUTAS } from '../ui/Navegacion'

/** Por qué una dirección no le vale a esta cuenta. Nulo: vale. */
export function malEnlace(v: Ver, papel: Papel): string | null {
  if (demo) return null
  return v.id === 'sistema' ? (FLOTA.some((x) => x.id === v.de) ? null : 'Ese sistema no está en tu lista') : v.id === 'inicio' || RUTAS[papel].includes(v.id) ? null : 'Esa página no existe'
}

/** Como la leería el navegador: `ruta` empieza por `/` y no puede irse a otro sitio. */
export const comoDireccion = (ruta: string) => new URL(`https://app${ruta}`)

let atiende: ((ruta: string) => void) | null = null
/** La app, ya pintada, se hace cargo. Devuelve cómo dejarlo. */
export function atiendeLlegadas(f: (ruta: string) => void) { atiende = f; return () => { if (atiende === f) atiende = null } }

function llega(ruta: string) {
  if (atiende) return atiende(ruta)
  // En la entrada o cargando: no hay nada que perder. Lo que lleva código se guarda en memoria y lo demás queda de dirección.
  const u = comoDireccion(ruta)
  if (!atiendeEnlace(u)) history.replaceState(null, '', u.pathname)
}
const recoge = async () => { const r = await tomaEnlace(); if (r?.startsWith('/') && !r.startsWith('//')) llega(r) }

/** Se llama antes de pintar, para que el enlace con el que se abrió la app cuente como su dirección. No espera más de un momento. */
export function escuchaEnlaces(): Promise<unknown> {
  if (!esApp) return Promise.resolve()
  alEnlace(() => void recoge())
  return Promise.race([recoge(), new Promise((r) => setTimeout(r, 1500))])
}
