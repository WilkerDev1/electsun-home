/** Ejecuta Docker aunque la sesión todavía no tenga el grupo `docker` (se aplica al volver a entrar). */
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const RAIZ = fileURLToPath(new URL('../', import.meta.url))
const comillas = (x: string) => `'${x.replaceAll("'", "'\\''")}'`
let directo: boolean | undefined

export function docker(args: string[], o: { capturar?: boolean } = {}) {
  directo ??= spawnSync('docker', ['info'], { stdio: 'ignore' }).status === 0
  const stdio = ['pipe', o.capturar ? 'pipe' : 'inherit', 'inherit'] as ['pipe', 'pipe' | 'inherit', 'inherit']
  const r = directo
    ? spawnSync('docker', args, { cwd: RAIZ, stdio, encoding: 'utf8' })
    : spawnSync('newgrp', ['docker'], { cwd: RAIZ, stdio, encoding: 'utf8', input: `exec docker ${args.map(comillas).join(' ')}\n` })
  if (r.status !== 0) throw new Error(`docker ${args.slice(0, 2).join(' ')} falló`)
  return r.stdout?.trim() ?? ''
}
