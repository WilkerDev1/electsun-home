/** PGlite no aguanta dos procesos sobre la misma carpeta: se pierden filas sin ningún error. */
import { closeSync, openSync, readFileSync, rmSync, writeSync } from 'node:fs'

/** Cuándo arrancó un proceso: con el número solo no basta, porque Linux los reutiliza. */
const arranque = (pid: number) => { try { return readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1]!.split(' ')[19]! } catch { return '' } }

/** Devuelve cómo soltarlo, o nulo si lo tiene un proceso vivo. El de uno que murió no cuenta. */
export function tomarTurno(archivo: string): (() => void) | null {
  for (let intento = 0; intento < 2; intento++) {
    let fd: number
    try { fd = openSync(archivo, 'wx', 0o600) } catch (e) {
      // Solo «ya existe» habla de otro proceso: sin permiso o sin sitio se dice como es.
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
      const [pid, desde] = readFileSync(archivo, 'utf8').split(' ')
      if (desde && arranque(Number(pid)) === desde) return null
      rmSync(archivo, { force: true })
      continue
    }
    try {
      writeSync(fd, `${process.pid} ${arranque(process.pid)}`)
      return () => rmSync(archivo, { force: true })
    } catch (e) {
      rmSync(archivo, { force: true })
      throw e
    } finally { closeSync(fd) }
  }
  return null
}
