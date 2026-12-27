/**
 * `pnpm base` levanta PostgreSQL (compose.yaml) y deja `BD_CLAVE` en .env: con eso la API y la siembra lo usan solas.
 * `pnpm base parar` lo detiene sin borrar datos.
 */
import { randomBytes } from 'node:crypto'
import { appendFileSync, copyFileSync, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { docker, RAIZ } from './docker.ts'

const env = join(RAIZ, '.env')
if (!existsSync(env)) copyFileSync(join(RAIZ, '.env.example'), env)
if (!/^BD_CLAVE=.+$/m.test(readFileSync(env, 'utf8'))) {
  // La última definición gana, así que añadir al final vale aunque haya una línea vacía.
  appendFileSync(env, `\nBD_CLAVE=${randomBytes(18).toString('base64url')}\n`)
  console.log('Se creó BD_CLAVE en .env')
}

if (process.argv[2] === 'parar') docker(['compose', 'stop'])
else {
  docker(['compose', 'up', '-d', '--wait'])
  console.log('PostgreSQL listo en 127.0.0.1. Para empezar de cero: pnpm cuenta (docs/arranque.md). Para datos inventados: pnpm sembrar y pnpm api')
}
