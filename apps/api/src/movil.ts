/**
 * Lo de la app de Android: su origen, el único de fuera que puede pedir a la API, y los archivos de sus actualizaciones.
 * La sesión va por `Authorization`: sin galletas, así que CORS va sin credenciales.
 */
import { createReadStream } from 'node:fs'
import { lstat } from 'node:fs/promises'
import type { IncomingHttpHeaders } from 'node:http'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { VER_COMO } from '@electsun/contratos'
import { noExiste } from './contexto.ts'

/** El de las pantallas dentro de la app (Tauri con `useHttpsScheme`). Ningún otro. */
export const ORIGEN_APP = 'https://tauri.localhost'

/** Para lo que responde a la app. Vacío si no es ella quien pide. */
export const corsDeLaApp = (cabeceras: IncomingHttpHeaders): Record<string, string> =>
  cabeceras.origin === ORIGEN_APP ? { 'access-control-allow-origin': ORIGEN_APP, 'access-control-expose-headers': 'retry-after', vary: 'Origin' } : {}

/** Lo que se contesta al permiso previo (`OPTIONS`): los métodos de la API y las cabeceras que la app manda. */
export const PERMISO_PREVIO = {
  'access-control-allow-methods': 'GET, POST, PUT, DELETE',
  'access-control-allow-headers': `authorization, content-type, accept, ${VER_COMO}`,
  'access-control-max-age': '600',
}

/** Un nombre de archivo suelto: sin carpetas ni ocultos. */
const NOMBRE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/
const TIPOS: Record<string, string> = { json: 'application/json; charset=utf-8', minisig: 'text/plain; charset=utf-8', gz: 'application/gzip', apk: 'application/vnd.android.package-archive' }
/** El paquete de pantallas lleva su número en el nombre: ese no cambia nunca. El manifiesto y su firma, siempre al día. */
const guardado = (n: string) => (/\.(json|minisig)$/.test(n) ? 'no-store' : /^pantallas-[a-z]+-\d+\.tar\.gz$/.test(n) ? 'public, max-age=31536000, immutable' : 'no-cache')

export const PAQUETE_APP = 'net.electsun.home'

/**
 * Lo que Android lee para que los enlaces de este servidor abran la app (`autoVerify`): qué app y con qué certificados va
 * firmada. Sin huellas, no existe.
 */
export function enlacesRutas(app: FastifyInstance, huellas: string[]) {
  app.get('/.well-known/assetlinks.json', async (_req, res) => {
    if (!huellas.length) throw noExiste()
    return res.header('cache-control', 'public, max-age=300').send([
      { relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: PAQUETE_APP, sha256_cert_fingerprints: huellas } },
    ])
  })
}

/** Solo archivos de esa carpeta, sin listar, sin seguir enlaces. */
export function movilRutas(app: FastifyInstance, carpeta: string | undefined) {
  app.get('/movil/:nombre', async (req, res) => {
    const nombre = (req.params as { nombre: string }).nombre
    const ruta = carpeta && NOMBRE.test(nombre) ? join(carpeta, nombre) : null
    const datos = ruta ? await lstat(ruta).catch(() => null) : null
    if (!ruta || !datos?.isFile()) throw noExiste()
    return res.type(TIPOS[nombre.split('.').at(-1)!] ?? 'application/octet-stream').header('content-length', datos.size).header('cache-control', guardado(nombre))
      .header('x-content-type-options', 'nosniff').send(createReadStream(ruta))
  })
}
