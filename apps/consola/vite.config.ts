import { transformAsync } from '@babel/core'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'

const ruta = (r: string) => fileURLToPath(new URL(r, import.meta.url))
const APP = ruta('../app/')
const deLaApp = createRequire(`${APP}package.json`)

/**
 * La consola usa las piezas de la app tal cual, sin Metro. Aquí se hace lo poco que él haría por ellas:
 * los `require` de imágenes y letras pasan a `import`, y Reanimated recibe sus worklets.
 */
function comoMetro(): Plugin {
  const nuestro = /\/apps\/(app|consola)\/src\/.*\.tsx?$/
  return {
    name: 'como-metro',
    enforce: 'pre',
    // Las librerías traen su variante `.web.js` al lado; Metro la prefiere aunque el import diga `.js`.
    resolveId(que, desde) {
      if (!desde?.includes('/react-native-') || !que.startsWith('.')) return
      const web = `${resolve(dirname(desde), que).replace(/\.js$/, '')}.web.js`
      return existsSync(web) ? web : undefined
    },
    async transform(codigo, id) {
      if (!nuestro.test(id)) return
      let n = 0
      const usos: string[] = []
      const s = codigo.replace(/\brequire\(\s*'([^']+\.(?:webp|png|svg|ttf))'\s*\)/g, (_, r: string) => { usos.push(`import recurso${n} from '${r}'`); return `(recurso${n++} as unknown)` })
      const animado = /react-native-(reanimated|worklets)/.test(s)
      if (!usos.length && !animado) return
      const junto = `${usos.join(';')}${usos.length ? ';' : ''}${s}`
      if (!animado) return { code: junto, map: null }
      const r = await transformAsync(junto, {
        filename: id, babelrc: false, configFile: false, sourceMaps: true,
        parserOpts: { plugins: ['typescript', ...(id.endsWith('x') ? ['jsx' as const] : [])] },
        plugins: [[deLaApp.resolve('react-native-worklets/plugin'), {}]],
      })
      return { code: r!.code!, map: r!.map as never }
    },
  }
}

export default defineConfig({
  root: ruta('./'),
  publicDir: false,
  plugins: [comoMetro()],
  resolve: {
    extensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.mjs', '.js', '.json'],
    alias: [
      { find: /^@\//, replacement: `${APP}src/` },
      { find: /^expo-image$/, replacement: ruta('./src/ui/ImagenExpo.tsx') },
      { find: /^@react-native\/assets-registry\/registry$/, replacement: `${APP}node_modules/react-native-web/dist/modules/AssetRegistry/index.js` },
      { find: /^react-native$/, replacement: `${APP}node_modules/react-native-web/dist/index.js` },
      // Las mismas versiones que la app: una sola copia de React y de Reanimated.
      { find: /^(react|react-dom|react-native-(?:reanimated|worklets|svg|gesture-handler))(\/.*)?$/, replacement: `${APP}node_modules/$1$2` },
    ],
  },
  define: { __DEV__: 'false', 'process.env.NODE_ENV': '"production"', 'process.env.EXPO_PUBLIC_API_URL': '"consola"', 'process.env.JEST_WORKER_ID': 'undefined', global: 'globalThis' },
  build: { outDir: 'dist', emptyOutDir: true, assetsDir: 'piezas', assetsInlineLimit: 0, target: 'es2023', chunkSizeWarningLimit: 1500,
    // Partes nativas que en la web nadie llama, y avisos de «use client» que aquí no significan nada.
    rolldownOptions: { shimMissingExports: true, onwarn: (a, d) => { if (a.code !== 'MODULE_LEVEL_DIRECTIVE') d(a) } },
  },
})
