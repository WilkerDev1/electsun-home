import { randomBytes, randomInt } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { LinkId } from '@electsun/contratos'
import { z } from 'zod'

const Identidad = z.strictObject({ linkId: LinkId, clave: z.string().min(32), codigo: z.string().regex(/^\d{6}$/) })
export type Identidad = z.infer<typeof Identidad>

/** Sin letras ni cifras que se confundan al dictarlas (0/O, 1/I). */
const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const trozo = () => Array.from({ length: 4 }, () => LETRAS[randomInt(LETRAS.length)]).join('')

export function guardarPrivado(archivo: string, datos: unknown) {
  mkdirSync(dirname(archivo), { recursive: true, mode: 0o700 })
  writeFileSync(archivo + '.tmp', JSON.stringify(datos, null, 2) + '\n', { mode: 0o600 })
  renameSync(archivo + '.tmp', archivo)
}

/** Se crea una sola vez. Si el archivo está dañado se detiene: una identidad nueva dejaría huérfano el vínculo del cliente. */
export function cargarIdentidad(archivo: string): Identidad {
  if (existsSync(archivo)) {
    chmodSync(archivo, 0o600)
    try { return Identidad.parse(JSON.parse(readFileSync(archivo, 'utf8'))) } catch { throw new Error(`${archivo} está dañado. Restáuralo, o bórralo para crear un Link nuevo (habrá que vincularlo otra vez).`) }
  }
  const nueva = { linkId: `EL-${trozo()}-${trozo()}`, clave: randomBytes(32).toString('base64url'), codigo: String(randomInt(1_000_000)).padStart(6, '0') }
  guardarPrivado(archivo, nueva)
  return nueva
}

/** Cuándo arrancó un proceso: con el número solo no basta, porque Linux los reutiliza. */
const arranque = (pid: number) => { try { return readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1]!.split(' ')[19]! } catch { return '' } }

/**
 * Una sola copia por carpeta de datos: dos se quitarían la conexión una a otra y mezclarían la cola.
 * Falso si ya hay otra en marcha. El turno de un proceso que murió no cuenta.
 */
export function tomarTurno(archivo: string): boolean {
  mkdirSync(dirname(archivo), { recursive: true, mode: 0o700 })
  for (let intento = 0; intento < 2; intento++) {
    try {
      writeFileSync(archivo, `${process.pid} ${arranque(process.pid)}`, { flag: 'wx', mode: 0o600 })
      return true
    } catch {
      const [pid, desde] = readFileSync(archivo, 'utf8').split(' ')
      if (desde && arranque(Number(pid)) === desde) return false
      rmSync(archivo, { force: true })
    }
  }
  return false
}
