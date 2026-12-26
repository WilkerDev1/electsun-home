import type { Perfil } from '@electsun/contratos'
import { type Consulta, ErrorModbus, type Grabador, LectorPerfil, Maestro, type TramaVista, type Transporte, type Vuelta } from '@electsun/modbus'
import { conBluetooth, ErrorBluetooth } from '@electsun/modbus/bluetooth'
import { deModelo, type Modelo } from '@electsun/perfiles'
import type { EquipoLeido } from './inversor.ts'

/** La única familia que se sabe que habla por su Bluetooth, y solo por donde se ha visto. Cuál es de ella, lo dice él al conectar. */
const FAMILIA = 'senergy'
const MODO = 'config.modoTrabajo'
/** Lo que se espera cada respuesta. En el equipo real tarda menos de una décima. */
const ESPERA_MS = 3000

export interface AjustesBluetooth { nombre?: string; buscarMs?: number; conectarMs?: number; reposoMs?: number; esperaMs?: number }
export interface Ronda { vuelta: Vuelta; ms: number; ajenas: number }
interface Mirar {
  grabador?: Grabador
  /** Todas menos las que llevan la serie. */
  mirar?: (t: TramaVista) => void
  /** Todas, para contarlas. `deVuelta: false`, las de preguntar quién es. */
  contar?: (t: TramaVista, deVuelta: boolean) => void
  alOir?: (dbm: number) => void
  alConectar?: () => void
  /** Ya está suelto. */
  alSoltar?: () => void
}
export interface Seguir extends Mirar {
  /** Lo que se le deja respirar entre su respuesta y la siguiente pregunta. */
  aireMs: number
  /** Cada cuánto se lee también lo que cambia despacio. */
  lentaMs: number
  /** Tras cada vuelta (`null`: no contestó). Espera lo que toque y dice si se sigue o se suelta. `corte` salta si se cae el enlace. */
  tras: (r: (Ronda & { preguntas: number }) | null, t0: number, corte: AbortSignal) => Promise<boolean>
}

/** No contestó, o contestó algo sin sentido. */
class Callo extends Error {}
/** A la primera que calla no pregunta nada más: lo que queda de la vuelta se deja. */
class MaestroPrudente extends Maestro {
  preguntas = 0
  override async leer(c: Consulta): Promise<number[]> {
    this.preguntas++
    try { return await super.leer(c) } catch (e) {
      throw e instanceof ErrorModbus && e.fallo !== 'excepcion' && e.fallo !== 'cerrado' ? new Callo(e.message) : e
    }
  }
}

export const CALLA = 'El inversor conecta por Bluetooth, pero no contesta'
/** Explicado para quien lee el registro: sin nombres, que llevan parte de la serie. */
export function textoFallo(e: unknown): string {
  if (e instanceof Callo) return CALLA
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

/** Qué clase de fallo es: calló él, se cayó el enlace estando conectado, o ni siquiera se llegó a conectar. */
export function claseDe(e: unknown): 'calla' | 'corte' | 'sin enlace' {
  if (e instanceof Callo) return 'calla'
  return e instanceof ErrorBluetooth && e.fallo !== 'otro' ? 'sin enlace' : 'corte'
}

/**
 * Lee el inversor a ratos (`ronda`: conecta, pregunta lo de una vuelta y suelta, para que cualquier otro pueda conectarse entre
 * medias) o seguido (`seguir`: una conexión y muchas vueltas). Quién es se pregunta una vez. Después basta el nombre, que acaba como su serie.
 */
export class InversorBluetooth {
  readonly #perfiles: readonly Perfil[]
  /** Hasta que dice quién es, la base de su familia. */
  modelo: Modelo
  equipo: EquipoLeido | null = null
  readonly #o: AjustesBluetooth
  #nombre: string | undefined
  /** Lo que ha estado conectado en cada una de las últimas vueltas. */
  readonly conectado: number[] = []
  /** Lo que tardó en conectar la última vez. Mientras, el inversor sigue libre. */
  esperaMs = 0

  constructor(perfiles: readonly Perfil[], o: AjustesBluetooth) {
    const base = perfiles.find((x) => x.id === FAMILIA)
    if (!base) throw new Error(`Falta el perfil ${FAMILIA}`)
    this.#perfiles = perfiles
    this.modelo = { perfil: base, modelo: null, deFamilia: true }
    this.#o = o
    this.#nombre = o.nombre
  }

  get perfil() { return this.modelo.perfil }
  /** El modo de trabajo se lee cada minuto y él solo, que es como ha contestado el equipo real; los demás ajustes, no. */
  get #seguido(): Perfil {
    const p = this.perfil
    return {
      ...p, bloques: p.bloques.filter((b) => !p.registros.some((r) => r.clave === MODO && r.direccion >= b.direccion && r.direccion < b.direccion + b.cantidad)),
      registros: p.registros.map((r) => (r.clave === MODO ? { ...r, ritmo: 'lenta' } : r)),
    }
  }

  ronda(senal: AbortSignal, o: Mirar = {}): Promise<Ronda> {
    const alMedir = (ms: number, espera: number) => { this.esperaMs = espera; this.conectado.push(ms); if (this.conectado.length > 60) this.conectado.shift() }
    return this.#hablar(() => this.perfil, senal, { ...o, alMedir }, (t) => new Maestro(t, { reintentos: 0 }), async (lector, m) => {
      const t0 = Date.now()
      // Los totales van en los mismos bloques que lo demás: leerlos no cuesta ninguna pregunta.
      const vuelta = await lector.leer('rapida', 'lenta')
      return { vuelta, ms: Date.now() - t0, ajenas: m.ajenas }
    })
  }

  /** Conecta una vez y da vueltas hasta que `tras` diga que no, se caiga el enlace o se pare. Al salir ya está suelto. */
  seguir(senal: AbortSignal, o: Seguir): Promise<void> {
    return this.#hablar(() => this.#seguido, senal, o, (t) => new MaestroPrudente(t, { reintentos: 0 }), async (lector, m, t) => {
      m.pausaMs = o.aireMs
      const corte = new AbortController(), quitar = t.alCerrar(() => corte.abort())
      let lenta = -Infinity, ajenas = 0
      try {
        for (;;) {
          const t0 = Date.now(), toca = t0 - lenta >= o.lentaMs, antes = m.preguntas
          let r: Parameters<Seguir['tras']>[0] = null
          try {
            const vuelta = await lector.leer('rapida', ...(toca ? ['lenta' as const] : []))
            r = { vuelta, ms: Date.now() - t0, ajenas: m.ajenas - ajenas, preguntas: m.preguntas - antes }
            if (toca) lenta = t0
          } catch (e) { if (!(e instanceof Callo)) throw e }
          ajenas = m.ajenas
          if (!(await o.tras(r, t0, corte.signal))) return
        }
      } finally { quitar() }
    })
  }

  #hablar<M extends Maestro, T>(perfil: () => Perfil, senal: AbortSignal, o: Mirar & { alMedir?: (ms: number, espera: number) => void }, maestro: (t: Transporte) => M, usar: (l: LectorPerfil, m: M, t: Transporte) => Promise<T>): Promise<T> {
    const { esperaMs = ESPERA_MS, ...ajustes } = this.#o
    let conSerie = false
    return conBluetooth({
      ...ajustes, ...(this.#nombre && { nombre: this.#nombre }), senal, ...(o.grabador && { grabador: o.grabador }),
      ...(o.alOir && { alOir: o.alOir }), ...(o.alConectar && { alConectar: o.alConectar }), alSoltar: (ms, espera) => { o.alMedir?.(ms, espera); o.alSoltar?.() },
      // Las tramas que llevan la serie no se enseñan.
      mirar: (t) => { o.contar?.(t, !conSerie); if (!conSerie) o.mirar?.(t) },
    }, async (t, nombre) => {
      const m = maestro(t), lector = () => new LectorPerfil(m, perfil(), this.perfil.comunicacion.ids[0]!)
      m.esperaMs = esperaMs
      if (!this.equipo) {
        conSerie = true
        const { valores: v, huboRespuesta } = await lector().leer('unica')
        conSerie = false
        const serie = v['identidad.serie'], modelo = v['identidad.modelo']
        if (huboRespuesta) {
          if (typeof serie !== 'string' || !serie.endsWith(nombre.slice(-6))) throw new ErrorBluetooth('La serie no es la que anuncia', 'servicios')
          const firmware = Object.keys(v).filter((k) => k.startsWith('identidad.firmware')).sort().map((k) => v[k]).join(' ')
          // Los de solo red comparten el Bluetooth y no el mapa: darían una batería al 0 %.
          if (v['crudo.inversor.tipo'] === 'De solo red') throw new ErrorBluetooth('Es de solo red: no hay mapa para él', 'servicios')
          this.modelo = deModelo(this.#perfiles, this.perfil, v)
          this.equipo = {
            perfil: this.perfil.id, perfilVersion: this.perfil.version, marca: this.perfil.marca, modelo: typeof modelo === 'string' ? modelo : null,
            serie: null, firmware: firmware || null, puerto: null, candidatos: [],
          }
          this.#nombre = nombre
        }
      }
      return usar(lector(), m, t)
    })
  }
}
