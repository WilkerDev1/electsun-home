/** Corre la suite contra un PostgreSQL 18 desechable: sin volumen, se borra al terminar. `pnpm test:pg` */
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { docker } from '../../../scripts/docker.ts'

const clave = randomBytes(12).toString('hex')
const nombre = `electsun-prueba-${process.pid}`
docker(['run', '-d', '--rm', '--name', nombre, '--tmpfs', '/var/lib/postgresql', '--memory', '512m',
  '-e', `POSTGRES_PASSWORD=${clave}`, '-p', '127.0.0.1::5432', 'postgres:18-alpine', '-c', 'fsync=off'], { capturar: true })
let salida = 1
try {
  const puerto = docker(['port', nombre, '5432'], { capturar: true }).split(':').at(-1)
  const limite = Date.now() + 60_000
  for (;;) {
    // Por TCP: el arranque inicial atiende antes solo por el socket local.
    try { docker(['exec', nombre, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres'], { capturar: true }); break } catch (e) {
      if (Date.now() > limite) throw e
      await new Promise((ok) => setTimeout(ok, 500))
    }
  }
  salida = spawnSync('npx', ['vitest', 'run', ...process.argv.slice(2)], {
    stdio: 'inherit', env: { ...process.env, PRUEBAS_PG: `postgres://postgres:${clave}@127.0.0.1:${puerto}/postgres` },
  }).status ?? 1
} finally {
  docker(['stop', nombre], { capturar: true })
}
process.exit(salida)
