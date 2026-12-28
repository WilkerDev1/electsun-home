import react from '@vitejs/plugin-react'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { defineConfig, type Plugin } from 'vite'

const AQUI = import.meta.dirname, ESCENAS = path.resolve(AQUI, '../../packages/escenas/salida')
const DATOS = path.join(AQUI, 'src/datos'), FICTICIA = path.join(AQUI, 'src/fuentes/ficticia'), MOTOR = path.join(AQUI, 'src/fuentes/motor.ts')

/** Qué dibujos lleva la app y la huella de cada uno: así una actualización trae solo los que cambian (`scripts/movil-publica.ts`). */
const listaDeEscenas = () => JSON.stringify(Object.fromEntries(fs.readdirSync(ESCENAS, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  .map((f) => path.join(f.parentPath, f.name)).map((f) => [path.relative(ESCENAS, f).split(path.sep).join('/'), createHash('sha256').update(fs.readFileSync(f)).digest('hex')] as const).sort(([a], [b]) => (a < b ? -1 : 1))))

/** Las escenas y las fotos de los equipos viven en `packages/escenas`: en desarrollo se sirven de ahí y al construir se copian. */
const escenas = (lista: boolean): Plugin => {
  let salida = ''
  return {
    name: 'escenas',
    configResolved: (c) => { salida = path.resolve(c.root, c.build.outDir) },
    configureServer: (s) => {
      s.middlewares.use((q, r, n) => {
        const ruta = decodeURIComponent((q.url ?? '').split('?')[0]!)
        if (!ruta.startsWith('/escenas/')) return n()
        const f = path.join(ESCENAS, path.normalize(ruta.slice(9)))
        if (!f.startsWith(ESCENAS) || !fs.statSync(f, { throwIfNoEntry: false })?.isFile()) { r.statusCode = 404; return void r.end() }
        r.setHeader('content-type', f.endsWith('.json') ? 'application/json' : f.endsWith('.webp') ? 'image/webp' : 'application/octet-stream')
        r.setHeader('cache-control', 'max-age=600')
        fs.createReadStream(f).pipe(r)
      })
    },
    writeBundle: () => {
      fs.cpSync(ESCENAS, path.join(salida, 'escenas'), { recursive: true })
      if (lista) fs.writeFileSync(path.join(salida, 'escenas.json'), listaDeEscenas())
    },
  }
}
/** Cambia la fuente real por la del prototipo, archivo por archivo. Las vistas no se enteran. */
const fuenteFicticia = (): Plugin => ({
  name: 'fuente-ficticia',
  enforce: 'pre',
  async resolveId(que, quien) {
    if (!quien || quien.startsWith(FICTICIA)) return null
    const r = await this.resolve(que, quien, { skipSelf: true })
    if (!r) return null
    if (r.id === MOTOR) return path.join(FICTICIA, 'motor.ts')
    return r.id.startsWith(DATOS + path.sep) ? path.join(FICTICIA, 'datos', path.relative(DATOS, r.id)) : null
  },
})

/**
 * Mientras nadie haya revisado el corte (`REVISADO`), sus tablas y su hoja no entran en lo que se compila: en su lugar van las de `src/cerrado`.
 * El modo del diseñador y las pruebas usan siempre las de verdad.
 */
const CORTE = path.join(DATOS, 'corte.ts'), CERRADO: Record<string, string> = { [CORTE]: 'corte.ts', [path.join(AQUI, 'src/pantallas/visita/Corte.tsx')]: 'Corte.tsx' }
const sinCorte = (): Plugin => ({
  name: 'sin-corte',
  apply: 'build',
  enforce: 'pre',
  async resolveId(que, quien) {
    if (!quien || !/corte/i.test(que)) return null
    const r = await this.resolve(que, quien, { skipSelf: true }), va = r && CERRADO[r.id]
    return va ? path.join(AQUI, 'src/cerrado', va) : null
  },
})
const revisado = () => !/export const REVISADO\b[^=]*= null\b/.test(fs.readFileSync(CORTE, 'utf8'))

/** El commit corto, para saber con qué se veía lo que alguien cuenta. Sin git, se dice. */
const version = () => { try { return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: AQUI, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() } catch { return 'sin versión' } }

/**
 * Dentro de la app de Android (`--mode movil`) las pantallas van en el teléfono y la API, en una dirección completa.
 * `ELECTSUN_SERVIDOR` es la misma variable con la que se compila el binario; en depuración, la demo local desde el emulador.
 */
const servidorMovil = () => {
  const depurando = process.env.TAURI_ENV_DEBUG === 'true'
  const s = (process.env.ELECTSUN_SERVIDOR || (depurando ? 'http://10.0.2.2:8150' : 'https://app.electsun.net')).trim().replace(/\/+$/, '')
  // En claro, solo contra esta misma máquina. Y el binario de verdad tampoco dejaría salir de su servidor.
  if (!/^https:\/\/|^http:\/\/(10\.0\.2\.2|127\.0\.0\.1|localhost)(:\d+)?$/.test(s)) throw new Error('ELECTSUN_SERVIDOR va con https')
  return s
}

export default defineConfig(({ mode }) => {
  const api = process.env.API_URL ?? 'http://127.0.0.1:8150', movil = mode === 'movil'
  return {
    plugins: [...(mode === 'ficticia' ? [fuenteFicticia()] : revisado() ? [] : [sinCorte()]), react(), escenas(movil)],
    define: { __VERSION__: JSON.stringify(version()), ...(movil && { 'import.meta.env.VITE_API': JSON.stringify(`${servidorMovil()}/api`) }) },
    // El CSS va como se escribió: al encogerlo se cambia el orden de `font` y `font-variant-numeric`, y las cifras dejan de alinearse.
    build: { target: 'es2023', cssMinify: false, chunkSizeWarningLimit: 1200, ...(movil && { outDir: 'dist-movil', rollupOptions: { input: ['index.html', 'subir.html'].map((f) => path.join(AQUI, f)) } }) },
    server: { host: '127.0.0.1', port: 8141, strictPort: true, proxy: { '/api': { target: api, changeOrigin: false } } },
  }
})
