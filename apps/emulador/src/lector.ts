import { fork, type ChildProcess } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import type { Puerto } from './puerto.ts'

/**
 * Alguien que pregunta. Si no hay un Electsun Link leyendo la planta, el bus está callado y no hay nada que ver:
 * este lector abre el puerto como lo haría el Link, con su mismo paquete `modbus`, y pregunta de verdad.
 * Va en un proceso aparte que solo existe mientras alguien lo pide desde la consola.
 */
export class Lector {
  private hijo: ChildProcess | null = null
  get activo() { return this.hijo !== null }

  /** Nulo si quedó preguntando; si no, por qué no pudo. */
  async empezar(puerto: Puerto, perfil: string): Promise<string | null> {
    if (this.hijo) return null
    const { ruta, baudios, paridad, esclavo } = puerto.opciones
    const hijo = fork(fileURLToPath(import.meta.url), [JSON.stringify({ ruta, baudios, paridad, id: esclavo.id, perfil })], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'], execArgv: ['--max-semi-space-size=2', '--max-old-space-size=64'] })
    this.hijo = hijo
    hijo.once('exit', () => { if (this.hijo === hijo) this.hijo = null })
    const fallo = await new Promise<string | null>((ok) => { hijo.once('message', (m: { fallo: string | null }) => ok(m.fallo)); hijo.once('exit', () => ok('No se pudo abrir el puerto')); hijo.once('error', (e) => ok(e.message)) })
    if (fallo) await this.parar()
    return fallo
  }

  async parar(): Promise<void> {
    const h = this.hijo
    this.hijo = null
    if (!h || h.exitCode !== null || h.signalCode !== null) return
    const fin = new Promise((ok) => h.once('exit', ok))
    h.kill('SIGTERM')
    await fin
  }
}

export interface Encargo { ruta: string; baudios: number; paridad: 'N' | 'E' | 'O'; id: number; perfil: string }

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { abrirSerie, LectorPerfil, Maestro } = await import('@electsun/modbus')
  const { cargarPerfiles } = await import('@electsun/perfiles')
  const o = JSON.parse(process.argv[2]!) as Encargo
  process.on('disconnect', () => process.exit(0)) // si el emulador muere, nadie sigue preguntando
  try {
    const perfil = cargarPerfiles().find((p) => p.id === o.perfil)!
    // El puerto se abre en exclusiva: si ya lo tiene un Link, aquí falla y no se estorban.
    const cable = await abrirSerie(o.ruta, { baudios: o.baudios, paridad: o.paridad, bitsParada: 1 })
    cable.alCerrar(() => process.exit(0))
    process.send!({ fallo: null })
    const lector = new LectorPerfil(new Maestro(cable, { reintentos: 0 }), perfil, o.id)
    for (let vuelta = 0; ; vuelta++) {
      const v = await lector.leer(...(vuelta % 6 === 1 ? ['rapida', 'lenta'] as const : ['rapida'] as const))
      await new Promise((ok) => setTimeout(ok, v.huboRespuesta ? 700 : 4000))
    }
  } catch (e) { process.send!({ fallo: /lock|busy|ocupad/i.test((e as Error).message) ? 'Ya hay un Link leyendo esta planta' : (e as Error).message }, () => process.exit(1)) }
}
