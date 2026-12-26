import { spawn } from 'node:child_process'
import { createReadStream, existsSync, readdirSync, statSync } from 'node:fs'
import type { ServerResponse } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

/** La consola visual (apps/consola) y los edificios de la app, servidos desde donde viven: aquí no se copia nada. */
const APPS = fileURLToPath(new URL('../../', import.meta.url))
const CONSOLA = join(APPS, 'consola')
const FUENTES = ['consola/src', 'consola/index.html', 'consola/vite.config.ts', 'app/src/cielo', 'app/src/escena', 'app/src/tema', 'app/src/ui', 'app/src/reloj', 'app/src/formato.ts', 'app/src/pantallas/plano.ts', 'app/src/datos/demo/situacion.ts', '../packages/tokens/src', '../packages/modbus/src/decodificar.ts']
const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.ttf': 'font/ttf', '.woff2': 'font/woff2',
}
const SEGURIDAD = {
  'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; frame-ancestors 'none'",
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

/** Atiende un archivo de la consola. Falso si esa ruta no es suya. */
export async function servirConsola(ruta: string, res: ServerResponse): Promise<boolean> {
  let camino: string
  try { camino = decodeURIComponent(ruta) } catch { return false }
  if (camino.includes('\0')) return false
  if (camino === '/' || camino === '/index.html') {
    camino = '/index.html'
    const fallo = await montar()
    if (fallo) console.error(`La consola no se pudo montar:\n${fallo}`)
    if (!existsSync(join(CONSOLA, 'dist/index.html'))) {
      res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' }).end(`La consola no se pudo montar. Prueba «pnpm install» y «pnpm --filter @electsun/consola montar».\n\n${fallo}`)
      return true
    }
  }
  const raiz = resolve(camino.startsWith('/escenas/') ? join(APPS, 'app/public') : join(CONSOLA, 'dist'))
  const archivo = resolve(raiz, `.${camino}`)
  const tipo = TIPOS[extname(archivo)]
  const s = tipo && archivo.startsWith(raiz + sep) ? statSync(archivo, { throwIfNoEntry: false }) : undefined
  if (!s?.isFile()) return false
  // Lo de /piezas lleva su huella en el nombre; lo demás se vuelve a preguntar.
  res.writeHead(200, { 'content-type': tipo, 'content-length': s.size, 'cache-control': camino.startsWith('/piezas/') ? 'public, max-age=31536000, immutable' : 'no-cache', ...SEGURIDAD })
  createReadStream(archivo).on('error', () => res.destroy()).pipe(res)
  return true
}
