import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'

const ruta = (r: string) => fileURLToPath(new URL(r, import.meta.url))
const APP = ruta('../app/')

/**
 * El cielo, la casa y las cuentas del sol son los de la app, tal cual. Lo que ellos piden a React Native y a Reanimated es muy poco:
 * se lo da `src/base`, y así el teléfono no se baja dos bibliotecas enteras para abrir la consola.
 */
function piezasDeLaApp(): Plugin {
  const cambios: [RegExp, string][] = [
    [/^react-native-reanimated$/, './src/base/animado.ts'], [/^react-native$/, './src/base/nativo.ts'], [/^(@|.*\/app\/src)\/reloj\/Reloj$/, './src/base/reloj.ts'],
    [/^\.\/EscenaFija$/, './src/base/EscenaFija.tsx'], [/^@electsun\/contratos$/, './src/base/contratos.ts'],
  ]
  return {
    name: 'piezas-de-la-app', enforce: 'pre', apply: 'build',
    resolveId: (que) => { const x = cambios.find(([r]) => r.test(que)); return x && ruta(x[1]) },
    // Metro convierte cada `require` de una imagen en su dirección; aquí es un `import`.
    transform(codigo, id) {
      if (!/\/apps\/app\/src\/.*\.tsx?$/.test(id)) return
      const usos: string[] = []
      const s = codigo.replace(/\brequire\(\s*'([^']+\.webp)'\s*\)/g, (_, r: string) => { usos.push(`import recurso${usos.length} from '${r}'`); return `(recurso${usos.length - 1} as unknown)` })
      return usos.length ? { code: `${usos.join(';')};${s}`, map: null } : undefined
    },
  }
}

export default defineConfig({
  root: ruta('./'),
  publicDir: false,
  plugins: [piezasDeLaApp()],
  resolve: {
    extensions: ['.web.tsx', '.web.ts', '.tsx', '.ts', '.mjs', '.js', '.json'],
    alias: [
      { find: /^@\//, replacement: `${APP}src/` },
      // La misma versión que la app: una sola copia de React.
      { find: /^(react|react-dom)(\/.*)?$/, replacement: `${existsSync(resolve(APP, 'node_modules/react')) ? APP : ruta('./')}node_modules/$1$2` },
    ],
  },
  define: { __DEV__: 'false', 'process.env.NODE_ENV': '"production"' },
  build: { outDir: 'dist', emptyOutDir: true, assetsDir: 'piezas', assetsInlineLimit: 0, target: 'es2023' },
})
