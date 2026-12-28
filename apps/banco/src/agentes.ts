/**
 * Los Links emulados: el Link de verdad (`apps/link`), sin servidor, leyendo los puertos virtuales del emulador. Van en un proceso aparte, uno
 * para todos, y cada uno abre su ventana como lo haría en su propia máquina.
 */
import { fork } from 'node:child_process'
import { existsSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export interface Encargo { ruta: string; datos: string; puerto: number; ritmoS: number }

/** Solo una terminal virtual. Un adaptador es `/dev/ttyUSB…`; por aquí no se abre ninguno, ni el Bluetooth, ni nada por red. */
export function exigirVirtual(ruta: string): void {
  let real = ''
  try { real = realpathSync(ruta) } catch { /* no existe */ }
  if (!/^\/dev\/pts\/\d+$/.test(real)) throw new Error(`«${ruta}» no es un puerto del emulador`)
}

/** Arranca los que se le pidan. Se resuelve cuando todos tienen su ventana abierta. */
export async function encenderAgentes(encargos: readonly Encargo[]): Promise<{ parar: () => Promise<void> }> {
  // El Link va con su Node, el 24: con el 26 la librería del puerto serie retiene respuestas.
  const suyo = fileURLToPath(new URL('../../link/node_modules/.bin/node', import.meta.url))
  const hijo = fork(fileURLToPath(import.meta.url), [JSON.stringify(encargos)], {
    stdio: ['ignore', 'ignore', 'inherit', 'ipc'], execArgv: ['--max-semi-space-size=2', '--max-old-space-size=128'], ...(existsSync(suyo) && { execPath: suyo }),
  })
  const parar = async () => {
    if (hijo.exitCode !== null || hijo.signalCode !== null) return
    const fin = new Promise((ok) => hijo.once('exit', ok))
    hijo.kill('SIGTERM')
    const tope = setTimeout(() => hijo.kill('SIGKILL'), 5000)
    await fin
    clearTimeout(tope)
  }
  const fallo = await new Promise<string | null>((ok) => {
    hijo.once('message', (m: { fallo: string | null }) => ok(m.fallo))
    hijo.once('exit', () => ok('El Link emulado no arrancó'))
    hijo.once('error', (e) => ok(e.message))
  })
  if (fallo) { await parar(); throw new Error(fallo) }
  return { parar }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { Agente } = await import('../../link/src/agente.ts')
  const { cargarIdentidad } = await import('../../link/src/identidad.ts')
  const { Ventana } = await import('../../link/src/ventana.ts')
  const { cargarPerfiles } = await import('@electsun/perfiles')
  try {
    const perfiles = cargarPerfiles()
    const links = await Promise.all((JSON.parse(process.argv[2]!) as Encargo[]).map(async (x) => {
      exigirVirtual(x.ruta)
      const ventana = new Ventana({ vista: () => agente.vista(), perfil: () => agente.perfil })
      const agente: InstanceType<typeof Agente> = new Agente({
        identidad: cargarIdentidad(join(x.datos, 'identidad.json')), origen: 'emulado', destino: x.ruta, perfiles, datos: x.datos, ritmoS: x.ritmoS, mqtt: null,
        alCambiar: () => ventana.cambio(), mirar: (t) => ventana.trama(t),
      })
      await ventana.abrir(x.puerto)
      agente.arrancar()
      return { agente, ventana }
    }))
    let saliendo = false
    const salir = () => {
      if (saliendo) return
      saliendo = true
      void Promise.all(links.flatMap((l) => [l.agente.parar(), l.ventana.cerrar()])).finally(() => process.exit(0))
    }
    // Si la app muere, nadie se queda preguntando.
    process.on('disconnect', salir); process.on('SIGTERM', salir); process.on('SIGINT', () => {})
    process.send!({ fallo: null })
  } catch (e) { process.send!({ fallo: (e as Error).message }, () => process.exit(1)) }
}
