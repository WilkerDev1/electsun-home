/**
 * Lo arranca la app (`src-tauri`), y a mano `pnpm --filter @electsun/banco navegador`. Dice en una línea de JSON por dónde se abre, y se para
 * al cerrarse su entrada: así no queda suelto aunque la app muera de golpe, también en Windows, que no tiene señales.
 */
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { abrir } from './banco.ts'

const dice = (x: object) => console.log(JSON.stringify(x))
const numero = (k: string) => { const n = Number(process.env[k] || 0); if (!Number.isInteger(n) || n < 0 || n > 65535) throw new Error(`${k} no es un puerto`); return n }
const deLaApp = process.argv.includes('--de-la-app')
try {
  const datos = resolve(process.env.BANCO_DATOS || join(homedir(), '.local/share/net.electsun.banco'))
  const banco = await abrir({ datos, puerto: numero('BANCO_PUERTO'), ventanas: numero('BANCO_VENTANAS') })
  dice({ puerto: banco.puerto })
  if (!deLaApp) console.log(`Abre http://127.0.0.1:${banco.puerto}/links.html`)
  let saliendo = false
  const salir = () => { if (!saliendo) { saliendo = true; void banco.parar().finally(() => process.exit(0)) } }
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(s, salir)
  if (deLaApp) { process.stdin.resume(); process.stdin.on('end', salir).on('close', salir) }
} catch (e) {
  const fallo = (e as NodeJS.ErrnoException).code === 'ENOENT' && /socat/.test((e as Error).message) ? 'Falta socat, que hace los puertos virtuales.' : (e as Error).message
  dice({ fallo })
  process.exit(1)
}
