// Sirve dist/ en local (u otra carpeta de la app con DIST=dist-algo), con las rutas de la app cayendo en index.html. Lo que se deja comprimir va en brotli. node herramientas/servir.mjs [puerto]
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, constants } from 'node:zlib'
const RAIZ = fileURLToPath(new URL(`../${process.env.DIST ?? 'dist'}/`, import.meta.url))
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.ico': 'image/x-icon' }
const COMPRIME = new Set(['.html', '.js', '.json', '.css', '.svg', '.ttf']), guardado = new Map()
export const servir = (puerto = 0) => new Promise((listo) => {
  const s = createServer(async (req, res) => {
    const ruta = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
    const dar = async (f) => {
      const x = extname(f), cabeza = { 'content-type': TIPOS[x] ?? 'application/octet-stream', 'cache-control': f.startsWith('/_expo') || f.startsWith('/assets') ? 'public, max-age=31536000, immutable' : 'no-cache' }
      let b = await readFile(join(RAIZ, f))
      if (COMPRIME.has(x)) {
        cabeza.vary = 'accept-encoding'
        if (/\bbr\b/.test(req.headers['accept-encoding'] ?? '')) { if (guardado.get(f)?.n !== b.length) guardado.set(f, { n: b.length, br: brotliCompressSync(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }) }); b = guardado.get(f).br; cabeza['content-encoding'] = 'br' }
      }
      res.writeHead(200, cabeza).end(b)
    }
    try { await dar(extname(ruta) ? ruta : '/index.html') } catch { res.writeHead(404).end() }
  }).listen(puerto, '127.0.0.1', () => listo({ url: `http://127.0.0.1:${s.address().port}`, cerrar: () => { s.closeAllConnections(); s.close() } }))
})
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log((await servir(Number(process.argv[2]) || 8092)).url)
