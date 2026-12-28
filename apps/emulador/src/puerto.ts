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
  /** Velocidad a la que habló cada uno. 0 por Bluetooth, que no tiene. */
  baudios: number
}
export interface Cuentas { peticiones: number; respuestas: number; excepciones: number; ilegibles: number; ajenas: number; /** Llegaron sin respetar el ritmo del equipo. */ apuradas: number; escrituras: number; ultimaEscritura: string | null; /** Lecturas que salieron bien, y las que se quedaron sin una respuesta sana con el equipo encendido. */ buenas: number; perdidas: number; ultimaBuena: string | null; /** Cada cuánto vuelve quien lee a la misma pregunta. */ vueltaMs: number | null }

export interface OpcionesPuerto {
  ruta: string
  baudios: number
  paridad: 'N' | 'E' | 'O'
  exigirVelocidad: boolean
  /** Tiempo mínimo entre dos consultas; las que llegan antes se quedan sin respuesta. */
  ritmoMs: number
  imperfecciones: Imperfecciones
  esclavo: Esclavo
  /** Los demás que cuelgan del mismo cable, cada uno en su dirección. */
  otros?: Esclavo[]
  /** Falso cuando el inversor está sin energía. */
  encendido: () => boolean
  alTrafico?: (t: Trafico) => void
  /** Falso cuando nadie mira: entonces no se arma ningún mensaje. */
  hayQuienMire?: () => boolean
  /** El cable no llega al inversor: lo que se pregunta se pierde por el camino. */
  suelto?: boolean
}

const espera = (ms: number) => new Promise<void>((ok) => { setTimeout(ok, ms) })

/** Terminal virtual creada con socat: el lector abre `ruta` como abriría /dev/ttyUSB0. */
export class Puerto {
  readonly cuentas: Cuentas = { peticiones: 0, respuestas: 0, excepciones: 0, ilegibles: 0, ajenas: 0, apuradas: 0, escrituras: 0, ultimaEscritura: null, buenas: 0, perdidas: 0, ultimaBuena: null, vueltaMs: null }
  readonly opciones: OpcionesPuerto
  private hijo: ChildProcess | null = null
  private bufer = Buffer.alloc(0)
  private silencio: NodeJS.Timeout | undefined
  private ocupado = false
  private anterior = -Infinity
  private cerrado = false
  private otraVez: NodeJS.Timeout | undefined
  /** Cuándo se hizo cada pregunta por última vez. */
  private readonly preguntas = new Map<string, number>()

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
    hijo.on('exit', () => { if (!this.cerrado) { console.error(`${ruta}: socat terminó (${error.trim()}); se abre de nuevo`); this.otraVez = setTimeout(() => { void this.abrir().catch((e) => console.error(e)) }, 500) } })
    for (let i = 0; i < 100; i++) {
      if (existeEnlace(ruta)) return
      if (hijo.exitCode !== null) break
      await espera(20)
    }
    throw new Error(`No se pudo crear ${ruta}: ${error}`)
  }

  /** Otro equipo en el mismo cable: el adaptador se desenchufa y se vuelve a enchufar. Las cuentas siguen. */
  async cambiar(otras: Partial<OpcionesPuerto>): Promise<void> {
    for (let i = 0; i < 50 && this.ocupado; i++) await espera(20)
    await this.cerrar()
    Object.assign(this.opciones, otras)
    Object.assign(this.cuentas, { ultimaBuena: null, vueltaMs: null })
    this.preguntas.clear()
    this.bufer = Buffer.alloc(0)
    this.anterior = -Infinity
    this.cerrado = false
    await this.abrir()
  }

  async cerrar(): Promise<void> {
    this.cerrado = true
    clearTimeout(this.silencio)
    clearTimeout(this.otraVez) // si no, al volver a abrir habría dos a la vez
    const h = this.hijo
    if (h && h.exitCode === null && h.signalCode === null) { const fin = new Promise((ok) => h.once('exit', ok)); h.kill('SIGTERM'); await fin }
    borrarEnlace(this.opciones.ruta)
  }

  private recibir(d: Buffer): void {
    if (this.opciones.suelto) { this.cuentas.perdidas++; return this.anotar('rx', d, reconocer(d, this.opciones.esclavo.lux)?.peticion ?? null, 'el cable está desconectado') }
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
    this.cuentas.perdidas++
    this.anotar('rx', this.bufer, null, 'ilegible')
    this.bufer = Buffer.alloc(0)
  }

  private async atender(trama: Buffer, p: NonNullable<ReturnType<typeof reconocer>>['peticion']): Promise<void> {
    const { baudios, esclavo, imperfecciones: mal, encendido } = this.opciones
    this.ocupado = true
    try {
      const llego = performance.now()
      if (!encendido()) return this.anotar('rx', trama, p, 'el inversor está apagado')
      const oida = await this.velocidad()
      if (oida !== baudios) { this.cuentas.ilegibles++; this.cuentas.perdidas++; return this.anotar('rx', trama, null, 'velocidad equivocada', oida) }
      this.cuentas.peticiones++
      this.medirVuelta(p)
      let r = esclavo.responder(p)
      for (const otro of this.opciones.otros ?? []) r ??= otro.responder(p)
      const pronto = llego - this.anterior < this.opciones.ritmoMs * 0.9 // margen para relojes imprecisos
      this.anotar('rx', trama, p, !r ? `era para el equipo ${p.id}` : pronto ? 'preguntó demasiado pronto' : null)
      if (!r) { this.cuentas.ajenas++; this.cuentas.perdidas++; return }
      if (r.escritura) this.denunciar(trama, p.funcion)
      this.anterior = llego
      if (pronto) { this.cuentas.apuradas++; this.cuentas.perdidas++; return }
      if (!r.trama.length || Math.random() < mal.perdidas) { this.cuentas.perdidas++; return }
      // Lo que tardó la petición en el cable, más lo que el inversor se toma en pensar.
      const byteMs = 10_000 / baudios
      await espera(Math.max(0, trama.length * byteMs + 18 + Math.random() * 30 + mal.retrasoMs * (0.5 + Math.random()) - (performance.now() - llego)))
      const salida = Buffer.from(r.trama)
      const sucia = Math.random() < mal.ruido
      if (sucia) { const i = Math.floor(Math.random() * salida.length); salida[i] = salida[i]! ^ (1 << Math.floor(Math.random() * 8)) }
      await this.emitir(salida, byteMs)
      this.contar(r, salida, p, sucia)
    } finally { this.ocupado = false }
  }

  private contar(r: Respuesta, salida: Buffer, p: Parameters<Esclavo['responder']>[0], sucia: boolean): void {
    this.cuentas.respuestas++
    if (sucia) this.cuentas.perdidas++
    else if (r.excepcion) this.cuentas.excepciones++
    else { this.cuentas.buenas++; this.cuentas.ultimaBuena = new Date().toISOString() }
    this.anotar('tx', salida, p, sucia ? 'llegó con ruido' : r.excepcion ? `excepción ${String(r.excepcion).padStart(2, '0')}` : null)
  }

  /** Lo que tarda en repetirse una misma pregunta: la vuelta más corta de las últimas. */
  private medirVuelta(p: { funcion: number; direccion: number }): void {
    const ya = Date.now()
    const clave = `${p.funcion}:${p.direccion}`
    const antes = this.preguntas.get(clave)
    this.preguntas.set(clave, ya)
    if (this.preguntas.size > 200) this.preguntas.delete(this.preguntas.keys().next().value!)
    if (antes === undefined) return
    const v = ya - antes, c = this.cuentas.vueltaMs
    // Lo lento se repite cada minuto: manda la que más vuelve.
    this.cuentas.vueltaMs = c === null || v < c * 1.5 ? v : v > c * 4 && this.preguntas.size > 1 ? c : v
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

  /** La que fijó el lector en la terminal; si no es la del equipo, un RS485 real solo vería basura. La paridad no se puede comprobar: un pty la descarta. */
  private async velocidad(): Promise<number> {
    const { ruta, baudios, exigirVelocidad } = this.opciones
    if (!exigirVelocidad) return baudios
    // Con `-a` y no con `speed`: el stty de Ubuntu 26.04 no conoce esa palabra.
    try { return Number(/speed (\d+)/.exec((await ejecutar('stty', ['-F', ruta, '-a'], { env: { ...process.env, LC_ALL: 'C' } })).stdout)?.[1]) || baudios } catch { return baudios }
  }

  private anotar(sentido: 'rx' | 'tx', b: Buffer, p: { funcion: number; direccion: number; cantidad: number } | null, nota: string | null, baudios = this.opciones.baudios): void {
    if (this.opciones.hayQuienMire?.() === false) return
    this.opciones.alTrafico?.({
      ts: new Date().toISOString(), sentido, hex: b.toString('hex'), funcion: p?.funcion ?? null, direccion: p?.direccion ?? null, cantidad: p?.cantidad ?? null,
      claves: p && p.cantidad <= 125 ? this.opciones.esclavo.imagen.claves(p.funcion, p.direccion, p.cantidad) : [], nota, baudios,
    })
  }
}

const existeEnlace = (ruta: string) => { try { return lstatSync(ruta).isSymbolicLink() } catch { return false } }
/** Solo borra enlaces: si en esa ruta hay otra cosa, no es nuestra. */
function borrarEnlace(ruta: string): void { if (existeEnlace(ruta)) unlinkSync(ruta) }
