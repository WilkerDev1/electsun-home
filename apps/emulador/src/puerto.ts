import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { lstatSync, mkdirSync, unlinkSync } from 'node:fs'
import { dirname } from 'node:path'
import { promisify } from 'node:util'
import { type Esclavo, reconocer, type Respuesta } from './esclavo.ts'

const ejecutar = promisify(execFile)
export interface Imperfecciones { ruido: number; perdidas: number; retrasoMs: number; eco: boolean }
/** Una trama vista en el cable. */
export interface Trafico {
  ts: string
  /** `rx`: lo que le llega al inversor. `tx`: lo que contesta. */
  sentido: 'rx' | 'tx'
  hex: string
  funcion: number | null
  direccion: number | null
  cantidad: number | null
  claves: string[]
  /** Por qué no se contestó, o con qué excepción. */
  nota: string | null
}
export interface Cuentas { peticiones: number; respuestas: number; excepciones: number; ilegibles: number; ajenas: number; /** Llegaron sin respetar el ritmo del equipo. */ apuradas: number; escrituras: number; ultimaEscritura: string | null }

export interface OpcionesPuerto {
  ruta: string
  baudios: number
  paridad: 'N' | 'E' | 'O'
  exigirVelocidad: boolean
  /** Tiempo mínimo entre dos consultas; las que llegan antes se quedan sin respuesta. */
  ritmoMs: number
  imperfecciones: Imperfecciones
  esclavo: Esclavo
  /** Falso cuando el inversor está sin energía. */
  encendido: () => boolean
  alTrafico?: (t: Trafico) => void
  /** Falso cuando nadie mira: entonces no se arma ningún mensaje. */
  hayQuienMire?: () => boolean
}

const espera = (ms: number) => new Promise<void>((ok) => { setTimeout(ok, ms) })

/** Terminal virtual creada con socat: el lector abre `ruta` como abriría /dev/ttyUSB0. */
export class Puerto {
  readonly cuentas: Cuentas = { peticiones: 0, respuestas: 0, excepciones: 0, ilegibles: 0, ajenas: 0, apuradas: 0, escrituras: 0, ultimaEscritura: null }
  readonly opciones: OpcionesPuerto
  private hijo: ChildProcess | null = null
  private bufer = Buffer.alloc(0)
  private silencio: NodeJS.Timeout | undefined
  private ocupado = false
  private anterior = -Infinity
  private cerrado = false

  constructor(opciones: OpcionesPuerto) { this.opciones = opciones }

  async abrir(): Promise<void> {
    const { ruta, baudios } = this.opciones
    mkdirSync(dirname(ruta), { recursive: true })
    borrarEnlace(ruta)
    const hijo = spawn('socat', ['-b', '256', `PTY,link=${ruta},rawer,b${baudios},mode=660`, 'STDIO'], { stdio: ['pipe', 'pipe', 'pipe'] })
    this.hijo = hijo
    let error = ''
    hijo.stderr!.on('data', (d) => { error += d })
    hijo.stdin!.on('error', () => {})
    hijo.stdout!.on('data', (d: Buffer) => this.recibir(d))
    hijo.on('exit', () => { if (!this.cerrado) { console.error(`${ruta}: socat terminó (${error.trim()}); se abre de nuevo`); setTimeout(() => { if (!this.cerrado) void this.abrir().catch((e) => console.error(e)) }, 500) } })
    for (let i = 0; i < 100; i++) {
      if (existeEnlace(ruta)) return
      if (hijo.exitCode !== null) break
      await espera(20)
    }
    throw new Error(`No se pudo crear ${ruta}: ${error}`)
  }

  async cerrar(): Promise<void> {
    this.cerrado = true
    clearTimeout(this.silencio)
    const h = this.hijo
    if (h && h.exitCode === null && h.signalCode === null) { const fin = new Promise((ok) => h.once('exit', ok)); h.kill('SIGTERM'); await fin }
    borrarEnlace(this.opciones.ruta)
  }

  private recibir(d: Buffer): void {
    const { eco } = this.opciones.imperfecciones
    if (eco) this.hijo?.stdin?.write(d)
    if (this.ocupado) { this.cuentas.ilegibles++; return } // en un bus de dos hilos, hablar a la vez es chocar
    this.bufer = Buffer.concat([this.bufer, d]).subarray(-300)
    clearTimeout(this.silencio)
    const r = reconocer(this.bufer, this.opciones.esclavo.lux)
    if (r) { const trama = this.bufer.subarray(0, r.largo); this.bufer = Buffer.alloc(0); void this.atender(trama, r.peticion) }
    else this.silencio = setTimeout(() => this.descartar(), 25)
  }

  /** Pasó el silencio de fin de trama y no se entendió nada. */
  private descartar(): void {
    if (!this.bufer.length) return
    this.cuentas.ilegibles++
    this.anotar('rx', this.bufer, null, 'ilegible')
    this.bufer = Buffer.alloc(0)
  }

  private async atender(trama: Buffer, p: NonNullable<ReturnType<typeof reconocer>>['peticion']): Promise<void> {
    const { baudios, esclavo, imperfecciones: mal, encendido } = this.opciones
    this.ocupado = true
    try {
      const llego = performance.now()
      if (!encendido()) return this.anotar('rx', trama, p, 'el inversor está apagado')
      if (!await this.velocidadBuena()) { this.cuentas.ilegibles++; return this.anotar('rx', trama, null, 'velocidad equivocada') }
      this.cuentas.peticiones++
      const r = esclavo.responder(p)
      const pronto = llego - this.anterior < this.opciones.ritmoMs * 0.9 // margen para relojes imprecisos
      this.anotar('rx', trama, p, !r ? `era para el equipo ${p.id}` : pronto ? 'preguntó demasiado pronto' : null)
      if (!r) { this.cuentas.ajenas++; return }
      if (r.escritura) this.denunciar(trama, p.funcion)
      this.anterior = llego
      if (pronto) { this.cuentas.apuradas++; return }
      if (!r.trama.length || Math.random() < mal.perdidas) return
      // Lo que tardó la petición en el cable, más lo que el inversor se toma en pensar.
      const byteMs = 10_000 / baudios
      await espera(Math.max(0, trama.length * byteMs + 18 + Math.random() * 30 + mal.retrasoMs * (0.5 + Math.random()) - (performance.now() - llego)))
      const salida = Buffer.from(r.trama)
      if (Math.random() < mal.ruido) { const i = Math.floor(Math.random() * salida.length); salida[i] = salida[i]! ^ (1 << Math.floor(Math.random() * 8)) }
      await this.emitir(salida, byteMs)
      this.contar(r, salida, p)
    } finally { this.ocupado = false }
  }

  private contar(r: Respuesta, salida: Buffer, p: Parameters<Esclavo['responder']>[0]): void {
    this.cuentas.respuestas++
    if (r.excepcion) this.cuentas.excepciones++
    this.anotar('tx', salida, p, r.excepcion ? `excepción ${String(r.excepcion).padStart(2, '0')}` : null)
  }

  /** Suelta los bytes al paso de la línea, en trozos como los de un adaptador USB. */
  private async emitir(b: Buffer, byteMs: number): Promise<void> {
    const inicio = performance.now()
    const trozo = Math.max(1, Math.round(8 / byteMs))
    for (let i = 0; i < b.length; i += trozo) {
      const fin = Math.min(b.length, i + trozo)
      await espera(Math.max(0, fin * byteMs - (performance.now() - inicio)))
      this.hijo?.stdin?.write(b.subarray(i, fin))
    }
  }

  private denunciar(trama: Buffer, funcion: number): void {
    this.cuentas.escrituras++
    this.cuentas.ultimaEscritura = new Date().toISOString()
    console.error(`\x1b[41;97m ESCRITURA RECHAZADA \x1b[0m\x1b[31m ${this.opciones.ruta}: función ${funcion.toString(16).padStart(2, '0').toUpperCase()}, trama ${trama.toString('hex')}. Alguien rompió la regla de solo lectura.\x1b[0m`)
  }

  /** El lector fija la velocidad en la terminal; si no es la del equipo, un RS485 real solo vería basura. La paridad no se puede comprobar: un pty la descarta. */
  private async velocidadBuena(): Promise<boolean> {
    const { ruta, baudios, exigirVelocidad } = this.opciones
    if (!exigirVelocidad) return true
    try { return Number((await ejecutar('stty', ['-F', ruta, 'speed'])).stdout) === baudios } catch { return true }
  }

  private anotar(sentido: 'rx' | 'tx', b: Buffer, p: { funcion: number; direccion: number; cantidad: number } | null, nota: string | null): void {
    if (this.opciones.hayQuienMire?.() === false) return
    this.opciones.alTrafico?.({
      ts: new Date().toISOString(), sentido, hex: b.toString('hex'), funcion: p?.funcion ?? null, direccion: p?.direccion ?? null, cantidad: p?.cantidad ?? null,
      claves: p && p.cantidad <= 125 ? this.opciones.esclavo.imagen.claves(p.funcion, p.direccion, p.cantidad) : [], nota,
    })
  }
}

const existeEnlace = (ruta: string) => { try { return lstatSync(ruta).isSymbolicLink() } catch { return false } }
/** Solo borra enlaces: si en esa ruta hay otra cosa, no es nuestra. */
function borrarEnlace(ruta: string): void { if (existeEnlace(ruta)) unlinkSync(ruta) }
