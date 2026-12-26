import { defineConfig } from 'vitest/config'

// Cada archivo levanta su propio servidor y su propia base: en paralelo, pero pocos, que la memoria es compartida.
export default defineConfig({ test: { include: ['test/**/*.test.ts'], maxWorkers: 4, testTimeout: 30_000, hookTimeout: 90_000 } })
