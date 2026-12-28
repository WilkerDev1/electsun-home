/** Cabeceras de todo lo que se sirve. La política deja pasar lo que la app usa y nada de fuera. */
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { FastifyRequest } from 'fastify'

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
  // Solo la propia app: la oficina ve en un marco cómo queda el teléfono de un cliente.
  "frame-ancestors 'self'",
].join('; ')

/** Las que llevan guiones dentro: la app y la que sale cuando no hay servicio. */
const PAGINAS = ['index.html', 'fuera.html']

/** `web` es la carpeta exportada, si la hay. Las páginas se vuelven a mirar cuando cambian: exportar no pide reiniciar. */
export function cabecerasDeSeguridad(web: string | null): () => Record<string, string> {
  let visto = '', csp = politica('')
  return () => {
    const suyas = web ? PAGINAS.map((n) => join(web, n)).map((f) => [f, statSync(f, { throwIfNoEntry: false })?.mtimeMs ?? 0] as const).filter(([, m]) => m) : []
    const cambio = suyas.join()
    if (cambio !== visto) {
      visto = cambio
      csp = politica(suyas.map(([f]) => readFileSync(f, 'utf8')).join('\n'))
    }
    return {
      'content-security-policy': csp,
      'x-content-type-options': 'nosniff',
      // La dirección puede llevar un código de acceso: no se le cuenta a nadie de dónde se viene.
      'referrer-policy': 'no-referrer',
      'x-frame-options': 'SAMEORIGIN',
      // Es para la gente de Electsun y sus clientes, no para un buscador.
      'x-robots-tag': 'noindex, nofollow',
    }
  }
}

/** Entró con candado, según el paso que hay delante (`trustProxy`). */
export const conCandado = (req: FastifyRequest) => req.protocol === 'https'

/**
 * Con la app publicada en https (`URL_APP`), a dónde mandar lo que llega sin candado, o la orden de no volver a venir sin él.
 * Solo por ese nombre y si el paso dice por dónde entró: por la red de casa, o sin decirlo, saltar sería dar vueltas.
 */
export function candado(urlApp: string): (req: FastifyRequest) => { salta?: string; obliga?: true } {
  const casa = urlApp.startsWith('https://') ? new URL(urlApp).host : null
  return (req) => {
    if (!casa || req.headers.host !== casa) return {}
    if (conCandado(req)) return { obliga: true }
    return req.headers['x-forwarded-proto'] === 'http' ? { salta: `https://${casa}${req.url}` } : {}
  }
}
