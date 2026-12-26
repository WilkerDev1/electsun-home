import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'
import { defineConfig, type Plugin } from 'vite'

const SALIDA = path.resolve(__dirname, '../../../packages/escenas/salida')
/** Sirve las escenas y los equipos desde packages/escenas/salida. */
const escenas = (): Plugin => {
  const sirve = (m: { use: (f: (q: any, s: any, n: () => void) => void) => void }) => m.use((q, s, n) => {
    const r = decodeURIComponent((q.url ?? '').split('?')[0]!); if (!r.startsWith('/escenas/')) return n()
    const f = path.join(SALIDA, path.normalize(r.slice(9))); if (!f.startsWith(SALIDA) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { s.statusCode = 404; return s.end() }
    s.setHeader('content-type', f.endsWith('.json') ? 'application/json' : f.endsWith('.webp') ? 'image/webp' : 'application/octet-stream'); s.setHeader('cache-control', 'max-age=600'); fs.createReadStream(f).pipe(s)
  })
  return { name: 'escenas', configureServer: (s) => { sirve(s.middlewares) }, configurePreviewServer: (s) => { sirve(s.middlewares) } }
}
export default defineConfig({ base: './', plugins: [react(), escenas()], build: { target: 'es2022', chunkSizeWarningLimit: 900 }, server: { fs: { allow: ['..'] } } })
