import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const ruta = (r: string) => fileURLToPath(new URL(r, import.meta.url))

export default defineConfig({
  root: ruta('./'),
  publicDir: false,
  // Solo al montar: las pruebas usan los contratos enteros.
  plugins: [{ name: 'contratos-ligeros', enforce: 'pre', apply: 'build', resolveId: (que) => (que === '@electsun/contratos' ? ruta('./src/base/contratos.ts') : undefined) }],
  resolve: { alias: [{ find: /^@\//, replacement: ruta('./src/casa/') }] },
  define: { 'process.env.NODE_ENV': '"production"' },
  build: { outDir: 'dist', emptyOutDir: true, assetsDir: 'piezas', assetsInlineLimit: 0, target: 'es2023', rolldownOptions: { input: [ruta('./index.html'), ruta('./links.html')] } },
})
