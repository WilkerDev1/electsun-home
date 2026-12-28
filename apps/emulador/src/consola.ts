import { spawn } from 'node:child_process'
import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { brotliCompress, constants, gzip } from 'node:zlib'

/** La consola visual (apps/consola), los edificios y los equipos, servidos desde donde viven: aquí no se copia nada. */
const APPS = fileURLToPath(new URL('../../', import.meta.url))
const CONSOLA = join(APPS, 'consola')
const SALIDA = resolve(APPS, '../packages/escenas/salida')
/** `/escenas/casa/…` es `salida/casa/…`; `/equipos/…`, `salida/equipos/…`. */
const RAICES: [string, RegExp][] = [['/escenas/', /^\/escenas\//], ['/equipos/', /^\//]]
const FUENTES = ['consola/src', 'consola/fuentes', 'consola/index.html', 'consola/links.html', 'consola/icono.png', 'consola/vite.config.ts', '../docs/rediseno/tokens.ts', '../packages/tokens/src', '../packages/modbus/src/decodificar.ts']
const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.ttf': 'font/ttf', '.woff2': 'font/woff2',
}
const SEGURIDAD = {
  'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; frame-ancestors 'self'",
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
}

const reciente = (ruta: string): number => {
  const s = statSync(ruta, { throwIfNoEntry: false })
  if (!s) return 0
  return s.isDirectory() ? readdirSync(ruta).reduce((m, f) => Math.max(m, reciente(join(ruta, f))), 0) : s.mtimeMs
}

let montando: Promise<string | null> | null = null
/** Se monta la primera vez que alguien la abre, y de nuevo si cambió su código. Devuelve el error, o nulo. */
function montar(): Promise<string | null> {
  const hecha = reciente(join(CONSOLA, 'dist/index.html'))
  if (hecha && !FUENTES.some((f) => reciente(join(APPS, f)) > hecha)) return Promise.resolve(null)
  return montando ??= new Promise<string | null>((ok) => {
    let dicho = ''
    const h = spawn(process.execPath, [join(CONSOLA, 'node_modules/vite/bin/vite.js'), 'build', '--logLevel', 'warn'], { cwd: CONSOLA, stdio: ['ignore', 'pipe', 'pipe'] })
    for (const s of [h.stdout, h.stderr]) s.on('data', (d) => { dicho = (dicho + d).slice(-4000) })
    h.once('error', (e) => ok(e.message))
    h.once('exit', (c) => ok(c === 0 ? null : dicho || `vite terminó con ${c}`))
  }).finally(() => { montando = null })
}

/**
 * El texto viaja comprimido: por la red del teléfono son varias veces menos bytes. Se comprime la primera vez que alguien lo pide.
 * El navegador solo acepta brotli en páginas seguras; por Tailscale la dirección es http, y ahí va gzip.
 */
const br = promisify(brotliCompress), gz = promisify(gzip)
const apretados = new Map<string, { de: number; dato: Promise<Buffer> }>()
function apretar(archivo: string, de: number, como: 'br' | 'gzip'): Promise<Buffer> {
  const clave = `${como} ${archivo}`
  let x = apretados.get(clave)
  if (x?.de !== de) apretados.set(clave, x = { de, dato: como === 'br' ? br(readFileSync(archivo), { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }) : gz(readFileSync(archivo), { level: 9 }) })
  return x.dato
}
export const acepta = (req: IncomingMessage): 'br' | 'gzip' | null => { const a = String(req.headers['accept-encoding'] ?? ''); return /\bbr\b/.test(a) ? 'br' : /\bgzip\b/.test(a) ? 'gzip' : null }

/** Atiende un archivo de la consola. Falso si esa ruta no es suya. */
export async function servirConsola(ruta: string, req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  let camino: string
  try { camino = decodeURIComponent(ruta) } catch { return false }
  if (camino.includes('\0')) return false
  if (camino === '/') camino = '/index.html'
  if (camino === '/index.html' || camino === '/links.html') {
    const fallo = await montar()
    if (fallo) console.error(`La consola no se pudo montar:\n${fallo}`)
    if (!existsSync(join(CONSOLA, 'dist/index.html'))) {
      res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' }).end(`La consola no se pudo montar. Prueba «pnpm install» y «pnpm --filter @electsun/consola montar».\n\n${fallo}`)
      return true
    }
  }
  const de = RAICES.find(([r]) => camino.startsWith(r))
  const raiz = de ? SALIDA : join(CONSOLA, 'dist')
  const archivo = resolve(raiz, `.${de ? camino.replace(de[1], '/') : camino}`)
  const tipo = TIPOS[extname(archivo)]
  const s = tipo && archivo.startsWith(raiz + sep) ? statSync(archivo, { throwIfNoEntry: false }) : undefined
  if (!s?.isFile()) return false
  // Lo de /piezas lleva su huella en el nombre; lo demás se vuelve a preguntar.
  const etiqueta = `"${s.size.toString(36)}-${Math.trunc(s.mtimeMs).toString(36)}"`
  const cabeza = { 'content-type': tipo, 'cache-control': camino.startsWith('/piezas/') ? 'public, max-age=31536000, immutable' : 'no-cache', etag: etiqueta, vary: 'accept-encoding', ...SEGURIDAD }
  if (req.headers['if-none-match'] === etiqueta) { res.writeHead(304, cabeza).end(); return true }
  const como = /text|javascript|json|svg/.test(tipo!) && s.size > 1000 ? acepta(req) : null
  if (como) {
    const dato = await apretar(archivo, s.mtimeMs, como)
    res.writeHead(200, { ...cabeza, 'content-encoding': como, 'content-length': dato.length }).end(dato)
    return true
  }
  res.writeHead(200, { ...cabeza, 'content-length': s.size })
  createReadStream(archivo).on('error', () => res.destroy()).pipe(res)
  return true
}
