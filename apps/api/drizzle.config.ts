import { defineConfig } from 'drizzle-kit'

export default defineConfig({ dialect: 'postgresql', schema: './src/bd/esquema.ts', out: './migraciones', casing: 'snake_case' })
