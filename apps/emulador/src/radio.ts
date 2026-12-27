import type { FaseLink, Perfil } from '@electsun/contratos'
import type { Ritmo, TramaVista, Transporte, Vuelta } from '@electsun/modbus'
import { setTimeout as dormir } from 'node:timers/promises'
import { Enlace } from '../../link/src/enlace.ts'
import type { LinkResumen } from './enlace.ts'
import { type Esclavo, reconocer } from './esclavo.ts'
import type { Trafico } from './puerto.ts'

/** Los tiempos del equipo real (bitácora del WeCo XTS), en ms. */
export const TIEMPOS = {
  /** Conectar tarda entre 8,5 y 9,4 s. */
  conectar: [8500, 9400], /** No se oye: se deja de buscar. */ buscar: 15_000,
  /** Lo que tarda cada respuesta. */ responder: [70, 110], /** Entre pregunta y pregunta. */ aire: 300,
  /** Cada cuánto da una vuelta: se espacia si va mal. */ espacios: [5000, 10_000, 30_000, 60_000], lenta: 60_000,
  /** Se suelta antes de la media hora, por si otro quiere entrar. */ sesion: 29 * 60_000, suelto: 15_000,
} as const satisfies Record<string, number | readonly number[]>
export type Tiempos = { [K in keyof typeof TIEMPOS]: (typeof TIEMPOS)[K] extends readonly number[] ? readonly number[] : number }

/** Señal en dBm: a un metro, a cinco, y desde donde ya no se oye. Con −95 el real aguantó 47 vueltas; más abajo es supuesto. */
export const SENAL = { mejor: -55, normal: -74, floja: -95, sorda: -98, peor: -100 } as const
const FALLOS_MAX = 3, APRETAR = 6

export interface OpcionesRadio {
  perfil: Perfil
  esclavo: () => Esclavo
  encendido: () => boolean
  alTrafico: (t: Trafico) => void
  alCambiar?: () => void
  tiempos?: Partial<Tiempos>
  azar?: () => number
}
class NoConecta extends Error {}

/** Lo que va por el aire: la pregunta llega al inversor emulado y su respuesta vuelve en trozos. No toca ningún Bluetooth de esta máquina. */
class Aire implements Transporte {
  readonly nombre = 'bluetooth'
  readonly ajustes = null
  readonly dialectos = ['rtu'] as const
  readonly instantaneo = false
  readonly mirar: (t: TramaVista) => void
  #abierto = true
  readonly #recibir = new Set<(t: Buffer) => void>()
  readonly #cierre = new Set<(e?: Error) => void>()
  readonly #responde: (trama: Buffer) => Promise<Buffer | null>
  constructor(responde: (trama: Buffer) => Promise<Buffer | null>, mirar: (t: TramaVista) => void) { this.#responde = responde; this.mirar = mirar }
  get abierto() { return this.#abierto }
  async enviar(trama: Uint8Array): Promise<void> {
    const copia = Buffer.from(trama)
    void this.#responde(copia).then((r) => {
      for (let i = 0; r && this.#abierto && i < r.length; i += 180) for (const f of this.#recibir) f(r.subarray(i, i + 180))
    })
  }
  alRecibir(f: (t: Buffer) => void) { this.#recibir.add(f); return () => { this.#recibir.delete(f) } }
  alCerrar(f: (e?: Error) => void) { this.#cierre.add(f); return () => { this.#cierre.delete(f) } }
  async cerrar() {
    if (!this.#abierto) return
    this.#abierto = false
    for (const f of [...this.#cierre]) f()
  }
}

/**
 * Un Electsun Link que lee el inversor emulado por Bluetooth, con los tiempos y los tropiezos del de verdad. Pregunta con su mismo paquete
 * `modbus`, así que lo que se ve en la ficha son lecturas de los registros emulados. Todo pasa dentro de este proceso.
 */
export class Radio {
  /** A cuánto está puesto. Lo que se mide al conectar baila un poco alrededor. */
  senal: number = SENAL.normal
  readonly #o: OpcionesRadio
  readonly #t: Tiempos
  readonly #azar: () => number
  #fin: AbortController | null = null
  #bucle: Promise<void> = Promise.resolve()
  #aire: Aire | null = null
  #enlace = new Enlace('bluetooth')
  #fase: FaseLink = 'arrancando'
  #desde = new Date().toISOString()
  #dice: string | null = null
  #equipo: LinkResumen['equipo'] = null
  #ultima: LinkResumen['ultima'] = null
  #vueltas = { buenas: 0, mudas: 0, mezcladas: 0 }
  #leidos = new Set<string>()
  #nivel = 0

  constructor(o: OpcionesRadio) { this.#o = o; this.#t = { ...TIEMPOS, ...o.tiempos }; this.#azar = o.azar ?? Math.random }

  get activa() { return this.#fin !== null }
  get conectada() { return this.#aire?.abierto ?? false }

  encender(): void {
    if (this.#fin) return
    this.#fin = new AbortController()
    this.#enlace = new Enlace('bluetooth')
    this.#equipo = this.#ultima = null
    this.#vueltas = { buenas: 0, mudas: 0, mezcladas: 0 }
    this.#leidos.clear()
    this.#nivel = 0
    this.#bucle = this.#correr(this.#fin.signal)
  }
  async apagar(): Promise<void> {
    this.#fin?.abort()
    this.#fin = null
    await this.#aire?.cerrar()
    await this.#bucle
  }
  /** La conexión se cae, como cuando alguien se lleva el Link a otro cuarto. */
  async cortar(): Promise<void> { await this.#aire?.cerrar() }

  vista(): LinkResumen {
    return {
      v: 1, ts: new Date().toISOString(), origen: 'emulado', link: 'EL-SIMULADO', version: 'simulado', fase: this.#fase, desde: this.#desde, dice: this.#dice,
      adaptador: { ruta: 'bluetooth', chip: null }, equipo: this.#equipo, busqueda: null, ritmoS: this.#t.espacios[this.#nivel]! / 1000,
      servidor: { conectado: true, enCola: 0 }, // no manda nada a ningún servidor: que no parezca que le falta
      vueltas: { ...this.#vueltas }, ultima: this.#ultima, enlace: this.#enlace.vista(), leidos: this.#leidos.size,
    }
  }

  #pasar(f: FaseLink, dice = this.#dice): void {
    if (f !== this.#fase) this.#desde = new Date().toISOString()
    this.#fase = f
    this.#dice = dice
    this.#o.alCambiar?.()
  }
  #entre([a, b]: readonly number[]) { return a! + (b! - a!) * this.#azar() }
  async #espera(ms: number, s: AbortSignal) { await dormir(ms, undefined, { signal: s }).catch(() => {}) }

  async #correr(s: AbortSignal): Promise<void> {
    let fallos = 0
    const { espacios } = this.#t
    while (!s.aborted) {
      const nuevo = !this.#equipo
      try {
        this.#enlace.empieza()
        if (nuevo && !fallos) this.#pasar('buscando', 'Busco el Bluetooth del inversor')
        await this.#sesion(s, () => { fallos = 0 })
        if (s.aborted) break
        this.#pasar(this.#fase, `Libero el Bluetooth ${this.#t.suelto / 1000} s por si otro quiere entrar`)
        await this.#espera(this.#t.suelto, s)
      } catch (e) {
        if (s.aborted) break
        this.#vueltas.mudas++
        fallos++
        if (!(e instanceof NoConecta)) this.#enlace.corte()
        this.#enlace.acaba()
        this.#nivel = Math.min(this.#nivel + 1, espacios.length - 1)
        if (fallos >= FALLOS_MAX) this.#nivel = espacios.length - 1
        this.#pasar(fallos >= FALLOS_MAX ? 'no_contesta' : this.#fase, (e as Error).message)
        await this.#espera(espacios[this.#nivel]!, s)
      } finally {
        await this.#aire?.cerrar()
        this.#aire = null
        this.#enlace.baja()
      }
    }
    this.#pasar('arrancando', null)
  }

  /** Una conexión y muchas vueltas. Acaba bien si se suelta a propósito; si se cae o calla, con un error. */
  async #sesion(s: AbortSignal, bien: () => void): Promise<void> {
    const t = this.#t
    // La señal solo se mide al buscarlo: ya conectado, no hay forma.
    const oida = Math.round(this.senal + 6 * (this.#azar() - 0.5))
    if (oida < SENAL.sorda || !this.#o.encendido()) { await this.#espera(t.buscar, s); throw new NoConecta('No oigo el Bluetooth del inversor') }
    this.#enlace.oida(oida)
    this.#o.alCambiar?.()
    await this.#espera(this.#entre(t.conectar), s)
    if (s.aborted) return
    if (this.#seCae(4)) throw new NoConecta('Lo oigo, pero no llega a conectar')

    const { LectorPerfil, Maestro } = await import('@electsun/modbus') // solo lo carga quien lo usa
    let deVuelta = false
    const aire = this.#aire = new Aire((x) => this.#inversor(x), (x) => this.#ver(x, deVuelta))
    this.#enlace.sube()
    this.#o.alCambiar?.()
    const esclavo = this.#o.esclavo(), maestro = new Maestro(aire, { reintentos: 0 }), lector = new LectorPerfil(maestro, this.#o.perfil, esclavo.id)
    maestro.pausaMs = t.aire
    const leer = async (...ritmos: Ritmo[]): Promise<Vuelta> => {
      const v = await lector.leer(...ritmos)
      if (!v.huboRespuesta) throw new Error('El inversor no responde')
      for (const k of Object.keys(v.valores)) this.#leidos.add(k)
      return v
    }
    this.#presentar(await leer('unica'), esclavo.id)
    let lenta = 0, buenas = 0
    for (const nacio = Date.now(); !s.aborted && Date.now() - nacio < t.sesion;) {
      const t0 = Date.now(), toca = t0 - lenta >= t.lenta
      if (toca) lenta = t0
      this.#enlace.empieza()
      deVuelta = true
      const v = await leer(...(toca ? ['rapida', 'lenta'] as const : ['rapida'] as const))
      deVuelta = false
      const ms = Date.now() - t0
      this.#enlace.acaba(ms)
      this.#vueltas.buenas++
      this.#ultima = { ts: new Date().toISOString(), ms, fallidas: v.fallidas, ausentes: v.ausentes }
      if (++buenas % APRETAR === 0) this.#nivel = Math.max(0, this.#nivel - 1)
      bien()
      this.#pasar('leyendo', this.#dice)
      if (this.#seCae(1)) await aire.cerrar()
      const falta = this.#t.espacios[this.#nivel]! - (Date.now() - t0)
      const cae = new AbortController(), quitar = aire.alCerrar(() => cae.abort())
      if (aire.abierto) await this.#espera(Math.max(0, falta), AbortSignal.any([s, cae.signal]))
      quitar()
      if (!aire.abierto && !s.aborted) throw new Error('Se cortó el Bluetooth')
    }
  }

  /** Con mala señal, a ratos no hay quien lo aguante. */
  #seCae(veces: number): boolean {
    const falta = SENAL.floja - this.senal
    return falta > 0 && this.#azar() < Math.min(0.9, 0.04 * falta ** 1.6 * veces)
  }

  #presentar(v: Vuelta, id: number): void {
    const x = (k: string) => (typeof v.valores[k] === 'string' ? v.valores[k] : null), { perfil: p } = this.#o, serie = x('identidad.serie')
    const firmware = Object.keys(v.valores).filter((k) => k.startsWith('identidad.firmware')).sort().map((k) => v.valores[k]).filter(Boolean).join(' ')
    this.#equipo = {
      perfil: p.id, perfilVersion: p.version, marca: p.marca, modelo: x('identidad.modelo'), serie: serie && `…${serie.slice(-4)}`, firmware: firmware || null,
      puerto: { baudios: p.comunicacion.baudios[0]!, paridad: p.comunicacion.paridad, idModbus: id }, candidatos: [], visto: new Date().toISOString(),
    }
    this.#pasar('leyendo', `Reconocido: ${p.marca} (${p.id})`)
  }

  /** Lo que haría el inversor al llegarle una pregunta. Apagado, calla. */
  async #inversor(trama: Buffer): Promise<Buffer | null> {
    const s = this.#fin?.signal, esclavo = this.#o.esclavo(), r = reconocer(trama, false)
    if (!s || !r || !this.#o.encendido()) return null
    await this.#espera(this.#entre(this.#t.responder), s)
    return esclavo.responder(r.peticion)?.trama ?? null
  }

  #ver(t: TramaVista, deVuelta: boolean): void {
    this.#enlace.trama(t, deVuelta)
    this.#o.alTrafico({ ts: t.ts, sentido: t.sentido, hex: t.hex, funcion: t.funcion, direccion: t.direccion, cantidad: t.cantidad, claves: this.#o.esclavo().imagen.claves(t.funcion, t.direccion, t.cantidad), nota: t.nota, baudios: 0 })
  }
}
