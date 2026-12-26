import type { Perfil } from '@electsun/contratos'
import { type Grabador, LectorPerfil, Maestro, type TramaVista, type Vuelta } from '@electsun/modbus'
import { conBluetooth, ErrorBluetooth } from '@electsun/modbus/bluetooth'
import type { EquipoLeido } from './inversor.ts'

/** Los únicos que se sabe que hablan por su Bluetooth, y solo por donde se ha visto. */
const PERFIL = 'weco-xts'
/** Lo que se espera cada respuesta. En el equipo real tarda menos de una décima. */
const ESPERA_MS = 3000

export interface AjustesBluetooth { nombre?: string; buscarMs?: number; conectarMs?: number; reposoMs?: number }
export interface Ronda { vuelta: Vuelta; ms: number; ajenas: number }

/** Explicado para quien lee el registro: sin nombres, que llevan parte de la serie. */
export function textoFallo(e: unknown): string {
  if (!(e instanceof ErrorBluetooth)) return 'Se cortó el Bluetooth a mitad: descarto esta lectura'
  switch (e.fallo) {
    case 'radio': return 'El Bluetooth de esta máquina está apagado o no existe'
    case 'no_se_oye': return 'Sin alcance por Bluetooth: no se oye el inversor, o está con otro teléfono'
    case 'varios': return 'Se oye más de un inversor. Di cuál con --puerto ble:NOMBRE'
    case 'ocupado': return 'Otro programa de esta máquina tiene el Bluetooth del inversor. Espero'
    case 'no_conecta': return 'Se oye el inversor, pero el Bluetooth no conecta'
    case 'servicios': return 'El Bluetooth del inversor no es como se esperaba. No pregunto'
    case 'otro': return 'Falló el Bluetooth'
  }
}

/**
 * Lee el inversor a ratos: conecta, pregunta lo de cada vuelta y suelta, para que cualquier otro pueda conectarse entre medias.
 * Quién es se pregunta una vez. Después basta el nombre, que acaba como su serie.
 */
export class InversorBluetooth {
  readonly perfil: Perfil
  equipo: EquipoLeido | null = null
  readonly #o: AjustesBluetooth
  #nombre: string | undefined
  /** Lo que ha estado conectado en cada una de las últimas vueltas. */
  readonly conectado: number[] = []

  constructor(perfiles: readonly Perfil[], o: AjustesBluetooth) {
    const p = perfiles.find((x) => x.id === PERFIL)
    if (!p) throw new Error(`Falta el perfil ${PERFIL}`)
    this.perfil = p
    this.#o = o
    this.#nombre = o.nombre
  }

  ronda(senal: AbortSignal, o: { grabador?: Grabador; mirar?: (t: TramaVista) => void } = {}): Promise<Ronda> {
    let conSerie = false
    return conBluetooth({
      ...this.#o, ...(this.#nombre && { nombre: this.#nombre }), senal, ...(o.grabador && { grabador: o.grabador }),
      // Las tramas que llevan la serie no se enseñan.
      mirar: (t) => { if (!conSerie) o.mirar?.(t) },
      alSoltar: (ms) => { this.conectado.push(ms); if (this.conectado.length > 60) this.conectado.shift() },
    }, async (t, nombre) => {
      const m = new Maestro(t, { reintentos: 0 }), lector = new LectorPerfil(m, this.perfil, this.perfil.comunicacion.ids[0]!)
      m.esperaMs = Math.max(m.esperaMs, ESPERA_MS)
      if (!this.equipo) {
        conSerie = true
        const { valores: v, huboRespuesta } = await lector.leer('unica')
        conSerie = false
        const serie = v['identidad.serie'], modelo = v['identidad.modelo']
        if (huboRespuesta) {
          if (typeof serie !== 'string' || !serie.endsWith(nombre.slice(-6))) throw new ErrorBluetooth('La serie no es la que anuncia', 'servicios')
          const firmware = Object.keys(v).filter((k) => k.startsWith('identidad.firmware')).sort().map((k) => v[k]).join(' ')
          this.equipo = {
            perfil: this.perfil.id, perfilVersion: this.perfil.version, marca: this.perfil.marca, modelo: typeof modelo === 'string' ? modelo : null,
            serie: null, firmware: firmware || null, puerto: null, candidatos: [],
          }
          this.#nombre = nombre
        }
      }
      const t0 = Date.now()
      // Los totales van en los mismos bloques que lo demás: leerlos no cuesta ninguna pregunta.
      const vuelta = await lector.leer('rapida', 'lenta')
      return { vuelta, ms: Date.now() - t0, ajenas: m.ajenas }
    })
  }
}
