// Sirve dist/ en local, con las rutas de la app cayendo en index.html. node herramientas/servir.mjs [puerto]
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
const RAIZ = fileURLToPath(new URL('../dist/', import.meta.url))
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.ttf': 'font/ttf', '.ico': 'image/x-icon' }
export const servir = (puerto = 0) => new Promise((listo) => {
  const s = createServer(async (req, res) => {
    const ruta = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
    const dar = async (f) => { const b = await readFile(join(RAIZ, f)); res.writeHead(200, { 'content-type': TIPOS[extname(f)] ?? 'application/octet-stream', 'cache-control': f.startsWith('/_expo') || f.startsWith('/assets') ? 'max-age=31536000' : 'no-cache' }).end(b) }
    try { await dar(extname(ruta) ? ruta : '/index.html') } catch { res.writeHead(404).end() }
  }).listen(puerto, '127.0.0.1', () => listo({ url: `http://127.0.0.1:${s.address().port}`, cerrar: () => { s.closeAllConnections(); s.close() } }))
})
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log((await servir(Number(process.argv[2]) || 8092)).url)
