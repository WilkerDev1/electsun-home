/** Cabeceras de todo lo que se sirve. La política deja pasar lo que la app usa y nada de fuera. */
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

/** Los guiones escritos dentro de la página (el cielo del arranque) entran por su huella, no con permiso general. */
const huellas = (pagina: string) => [...pagina.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)]
  .map(([, guion]) => ` 'sha256-${createHash('sha256').update(guion!).digest('base64')}'`).join('')

const politica = (pagina: string) => [
  "default-src 'self'",
  `script-src 'self'${huellas(pagina)}`,
  // La app escribe sus estilos al vuelo.
  "style-src 'self' 'unsafe-inline'",
  // Las fotos recién tomadas y las imágenes de la escena salen de memoria.
  "img-src 'self' data: blob:",
  "connect-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

/** `web` es la carpeta exportada, si la hay. La página se vuelve a mirar cuando cambia: exportar no pide reiniciar. */
export function cabecerasDeSeguridad(web: string | null): () => Record<string, string> {
  let visto = 0, csp = politica('')
  return () => {
    const indice = web && join(web, 'index.html')
    const cambio = indice ? (statSync(indice, { throwIfNoEntry: false })?.mtimeMs ?? 0) : 0
    if (indice && cambio && cambio !== visto) {
      visto = cambio
      csp = politica(readFileSync(indice, 'utf8'))
    }
    return {
      'content-security-policy': csp,
      'x-content-type-options': 'nosniff',
      // La dirección puede llevar un código de acceso: no se le cuenta a nadie de dónde se viene.
      'referrer-policy': 'no-referrer',
      'x-frame-options': 'DENY',
    }
  }
}
