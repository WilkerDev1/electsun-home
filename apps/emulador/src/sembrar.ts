import { spawn } from 'node:child_process'
import { setPriority } from 'node:os'
import { fileURLToPath } from 'node:url'
import { ConfigPlanta } from './config.ts'
import { Operacion, recuperar } from './operacion.ts'

/**
 * La primera vez hay que simular la planta desde su instalación. Se hace en un proceso aparte y breve:
 * las plantas van a la vez y el emulador no se queda con esa memoria.
 */
export async function sembrar(config: ConfigPlanta, archivo: string, senal?: AbortSignal): Promise<void> {
  if (recuperar(config, archivo)) return
  const hijo = spawn(process.execPath, [fileURLToPath(import.meta.url), archivo], { stdio: ['pipe', 'inherit', 'inherit'], ...(senal && { signal: senal }) })
  // Simular meses ocupa un núcleo entero: que lo demás de la máquina vaya primero.
  try { setPriority(hijo.pid!, 10) } catch { /* ya terminó, o el sistema no deja */ }
  hijo.stdin.on('error', () => {}).end(JSON.stringify(config))
  const codigo = await new Promise((ok, no) => { hijo.once('exit', ok); hijo.once('error', no) })
  if (codigo !== 0) throw new Error(`${config.nombre}: no se pudo simular su historia`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let s = ''
  for await (const d of process.stdin) s += d
  new Operacion(ConfigPlanta.parse(JSON.parse(s)), process.argv[2]!)
}
