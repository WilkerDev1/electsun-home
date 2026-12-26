import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
const aqui = (r: string) => fileURLToPath(new URL(r, import.meta.url))
// Las pruebas corren en Node: de React Native solo hace falta lo mínimo, y las imágenes no se abren.
export default defineConfig({
  resolve: { alias: [{ find: 'react-native', replacement: aqui('./test/ayuda/nativo.ts') }, { find: '@/escena/catalogo', replacement: aqui('./test/ayuda/catalogo.ts') }, { find: /^@\//, replacement: aqui('./src/') }] },
})
