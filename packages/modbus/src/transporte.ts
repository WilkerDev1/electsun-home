import { connect } from 'node:net'
import type { Duplex } from 'node:stream'
import { SerialPort } from 'serialport'
import { exigirLectura } from './bloqueo.ts'
import { type AjustesPuerto, Grabador, type Linea } from './grabacion.ts'
import { buscarRespuesta, construirRespuesta, type Dialecto, hex, leerPeticion } from './trama.ts'

/** Una trama entera, para enseñarla. El sentido es el del inversor: `rx` le llega, `tx` contesta. */
export interface TramaVista {
  ts: string
  sentido: 'rx' | 'tx'
  /** Vacío si no llegó nada. */
  hex: string
  funcion: number
  direccion: number
  cantidad: number
  /** La envoltura con que se preguntó: dice dónde van los datos en `hex`. */
  dialecto?: Dialecto
  /** A qué velocidad se habló. Nulo por red. */
  baudios: number | null
  /** Por qué no sirvió: silencio, ruido o la excepción del equipo. */
  nota: string | null
  /** Solo en una respuesta entera, aunque sea un rechazo: lo que tardó desde que se empezó a preguntar. */
  ms?: number
}

export interface Transporte {
  readonly nombre: string
  readonly ajustes: AjustesPuerto | null
  /** Qué envolturas admite. La primera es la normal. */
  readonly dialectos: readonly Dialecto[]
  /** En una grabación no tiene sentido esperar: lo que no está, no va a llegar. */
  readonly instantaneo: boolean
  readonly abierto: boolean
  enviar(trama: Uint8Array): Promise<void>
  alRecibir(oyente: (trozo: Buffer) => void): () => void
  alCerrar(oyente: (error?: Error) => void): () => void
  cerrar(): Promise<void>
  /** Quien mira lo que pasa por el cable. No puede cambiarlo ni pararlo. */
  readonly mirar?: ((t: TramaVista) => void) | undefined
}

export type Abrir = (ajustes: AjustesPuerto) => Promise<Transporte>
export const AJUSTES: AjustesPuerto = { baudios: 9600, paridad: 'N', bitsParada: 1 }
export const textoAjustes = (a: AjustesPuerto) => `${a.baudios} 8${a.paridad}${a.bitsParada}`

/**
 * El único sitio del proyecto que escribe en un cable. Puerto serie, pty y TCP son todos un Duplex de Node,
 * así que comparten esta clase y el mismo bloqueo; el flujo es privado y nadie más puede alcanzarlo.
 */
class Cable implements Transporte {
  readonly instantaneo = false
  readonly #flujo: Duplex
  readonly #soloEscucha: boolean
  readonly #grabador: Grabador | undefined
  readonly #recibir = new Set<(t: Buffer) => void>()
  readonly #cierre = new Set<(e?: Error) => void>()
  #abierto = true
  #error: Error | undefined

  readonly nombre: string
  readonly ajustes: AjustesPuerto | null
  readonly dialectos: readonly Dialecto[]
  readonly mirar: ((t: TramaVista) => void) | undefined

  constructor(nombre: string, ajustes: AjustesPuerto | null, dialectos: readonly Dialecto[], flujo: Duplex, o: OpcionesCable) {
    this.nombre = nombre
    this.ajustes = ajustes
    this.dialectos = dialectos
    this.#flujo = flujo
    this.#soloEscucha = o.soloEscucha ?? false
    this.#grabador = o.grabador
    this.mirar = o.mirar
    this.#grabador?.abre(nombre, ajustes)
    flujo.on('data', (t: Buffer) => {
      this.#grabador?.trama('rx', t)
      for (const f of this.#recibir) f(t)
    })
    flujo.on('error', (e: Error) => { this.#error = e })
    flujo.on('close', (e?: Error | boolean) => {
      this.#abierto = false
      const error = e instanceof Error ? e : this.#error
      for (const f of this.#cierre) f(error)
    })
  }
  get abierto() { return this.#abierto }

  async enviar(trama: Uint8Array): Promise<void> {
    // Copia privada: lo que se comprueba es exactamente lo que sale, aunque alguien cambie el original.
    const copia = Buffer.from(trama)
    exigirLectura(copia, this.dialectos)
    if (this.#soloEscucha) throw new Error('El puerto está en modo escucha: no transmite')
    if (!this.#abierto) throw new Error('Puerto cerrado')
    this.#grabador?.trama('tx', copia)
    await new Promise<void>((ok, no) => this.#flujo.write(copia, (e) => (e ? no(e) : ok())))
  }
  alRecibir(f: (t: Buffer) => void) { this.#recibir.add(f); return () => { this.#recibir.delete(f) } }
  alCerrar(f: (e?: Error) => void) { this.#cierre.add(f); return () => { this.#cierre.delete(f) } }
  async cerrar() {
    if (!this.#abierto) return
    await new Promise<void>((ok) => {
      this.#flujo.once('close', () => ok())
      if (this.#flujo instanceof SerialPort) this.#flujo.close(() => ok())
      else this.#flujo.destroy()
    })
    this.#abierto = false
  }
}

export interface OpcionesCable {
  grabador?: Grabador
  mirar?: (t: TramaVista) => void
  /** Solo recibe: cualquier intento de enviar falla, también las lecturas. */
  soloEscucha?: boolean
}

const PARIDAD = { N: 'none', E: 'even', O: 'odd' } as const

let avisado = false
/** Usa un campo interno de `serialport`; por eso su versión va fijada en package.json y se avisa si deja de existir. */
export function despertarAlLeer(puerto: { port?: unknown }): void {
  const interno = puerto.port as { poller?: { on?(e: string, f: () => void): void } } | undefined
  if (interno?.poller?.on) return void interno.poller.on('readable', () => setImmediate(() => {}))
  if (avisado) return
  avisado = true
  process.emitWarning('serialport ha cambiado por dentro y el arreglo para Node 26 ya no engancha. Se sigue leyendo, con hasta 20 ms más de demora. '
    + 'Vuelve a la versión fijada en packages/modbus/package.json o revisa abrirSerie().', 'AvisoSerialport')
}

/** Puerto serie real o pty. */
export async function abrirSerie(ruta: string, ajustes: AjustesPuerto = AJUSTES, o: OpcionesCable = {}): Promise<Transporte> {
  const puerto = await new Promise<SerialPort>((ok, no) => {
    const p = new SerialPort({
      path: ruta, baudRate: ajustes.baudios, dataBits: 8, parity: PARIDAD[ajustes.paridad], stopBits: ajustes.bitsParada,
    }, (e) => (e ? no(e) : ok(p)))
  })
  // Con Node 26, el aviso «hay datos» de serialport 13 deja una promesa pendiente que no avanza hasta que otra cosa
  // despierte a JavaScript: la respuesta se vería solo al vencer la espera. Se despierta en el acto, y por si acaso cada 20 ms.
  despertarAlLeer(puerto)
  const latido = setInterval(() => {}, 20)
  puerto.once('close', () => clearInterval(latido))
  return new Cable(ruta, ajustes, ['rtu', 'lux'], puerto, o)
}

/** Para pruebas y medios nuevos: cualquier Duplex, con el mismo bloqueo que los demás. */
export const cablear = (nombre: string, flujo: Duplex, ajustes: AjustesPuerto | null = AJUSTES, dialectos: readonly Dialecto[] = ['rtu', 'lux'], o: OpcionesCable = {}): Transporte =>
  new Cable(nombre, ajustes, dialectos, flujo, o)

async function abrirSocket(host: string, puerto: number, esperaMs: number) {
  return new Promise<ReturnType<typeof connect>>((ok, no) => {
    const s = connect({ host, port: puerto, noDelay: true, timeout: esperaMs })
    s.once('connect', () => { s.setTimeout(0); s.off('error', no); ok(s) })
    s.once('error', no)
    s.once('timeout', () => { s.destroy(); no(new Error(`${host}:${puerto} no contesta`)) })
  })
}

/**
 * No hay transporte de RTU crudo por TCP, a propósito. Un servidor Modbus TCP lee esos bytes corridos y una lectura legítima
 * se convierte en escritura: le basta con que la cantidad (6, 16…) o el CRC caiga donde espera la función. No se puede saber
 * quién hay al otro lado sin mandarle nada, así que un adaptador RS485 por red se usa en su modo Modbus TCP.
 */
/** Modbus TCP: inversores o dongles con red local. */
export async function abrirModbusTcp(host: string, puerto = 502, o: OpcionesCable & { esperaMs?: number } = {}): Promise<Transporte> {
  return new Cable(`modbus-tcp://${host}:${puerto}`, null, ['tcp'], await abrirSocket(host, puerto, o.esperaMs ?? 4000), o)
}

/** De una dirección escrita por una persona al transporte: `/dev/ttyUSB0` o `modbus-tcp://ip[:502]`. */
export function abridor(destino: string, o: OpcionesCable = {}): Abrir {
  const red = /^modbus-tcp:\/\/(\[[^\]]+\]|[^:/]+)(?::(\d+))?\/?$/.exec(destino)
  if (!red) {
    if (destino.startsWith('tcp://')) throw new Error('tcp:// no se admite: podría acabar en una escritura. Pon el adaptador en modo Modbus TCP y usa modbus-tcp://ip:puerto')
    if (destino.includes('://')) throw new Error(`Dirección no válida: ${destino}`)
    return (a) => abrirSerie(destino, a, o)
  }
  const host = red[1]!.replace(/^\[|\]$/g, '')
  return () => abrirModbusTcp(host, Number(red[2] ?? 502), o)
}
export const esDeRed = (destino: string) => destino.includes('://')
/** `ble` o `ble:NOMBRE`: el Bluetooth del propio inversor (`@electsun/modbus/bluetooth`). */
export function bluetoothDe(destino: string | undefined): { nombre?: string } | null {
  const m = /^ble(?::(.+))?$/i.exec(destino ?? '')
  return m && (m[1] ? { nombre: m[1] } : {})
}

type Respuestas = Map<string, { respuestas: Buffer[]; i: number }>
/** Lo último que se supo de cada registro, para contestar preguntas que aquel día no se hicieron igual. */
type Imagen = Map<string, number>
const claveImagen = (id: number, funcion: number, direccion: number) => `${id}:${funcion}:${direccion}`

/**
 * Reproduce una grabación: a cada petición contesta lo que contestó el equipo aquella vez, con los mismos ajustes de puerto.
 * Si la misma petición se grabó varias veces, avanza por ellas y al final repite la última. Una petición nueva se arma con
 * los registros que sí se grabaron; así sirve aunque el perfil agrupe hoy de otra manera.
 */
export function abridorGrabacion(lineas: Linea[], nombre = 'grabación'): Abrir {
  interface Sesion { respuestas: Respuestas; imagen: Imagen }
  const sesiones = new Map<string, Sesion>()
  const nueva = (): Sesion => ({ respuestas: new Map(), imagen: new Map() })
  let red = false
  let actual = nueva()
  let ultima: { h: string; respuestas: Buffer[] } | null = null
  let dialectos: Dialecto[] = ['rtu', 'lux']
  const cerrarUltima = () => {
    if (!ultima) return
    const { imagen } = actual
    for (const d of dialectos) {
      const p = leerPeticion(Buffer.from(ultima.h, 'hex'), d)
      const r = p && buscarRespuesta(ultima.respuestas.at(-1)!, p)
      if (p && r?.tipo === 'datos') r.palabras.forEach((x, i) => imagen.set(claveImagen(p.id, p.funcion, p.direccion + i), x))
    }
    ultima = null
  }
  for (const l of lineas) {
    if (l.s === 'abre') {
      cerrarUltima()
      const clave = l.ajustes ? textoAjustes(l.ajustes) : 'red'
      red ||= !l.ajustes
      if (l.puerto.startsWith('modbus-tcp')) dialectos = ['tcp']
      actual = sesiones.get(clave) ?? nueva()
      sesiones.set(clave, actual)
    } else if (l.s === 'tx') {
      cerrarUltima()
      const clave = claveTx(l.h, dialectos)
      const e = actual.respuestas.get(clave) ?? { respuestas: [], i: 0 }
      actual.respuestas.set(clave, e)
      e.respuestas.push(Buffer.alloc(0))
      ultima = { h: l.h, respuestas: e.respuestas }
    } else if (l.s === 'rx' && ultima) {
      ultima.respuestas[ultima.respuestas.length - 1] = Buffer.concat([ultima.respuestas.at(-1)!, Buffer.from(l.h, 'hex')])
    }
  }
  cerrarUltima()
  return async (ajustes) => {
    const s = sesiones.get(red ? 'red' : textoAjustes(ajustes)) ?? nueva()
    return new Reproduccion(nombre, red ? null : ajustes, dialectos, s.respuestas, s.imagen, null)
  }
}

/** Un volcado también se puede preguntar como si fuera el equipo. Lo que no se leyó aquel día contesta «no existe». */
export function abridorVolcado(v: { id: number; dialecto: string; registros: Record<string, Record<string, number>> }, nombre = 'volcado'): Abrir {
  const imagen: Imagen = new Map()
  for (const [f, regs] of Object.entries(v.registros)) for (const [d, x] of Object.entries(regs)) imagen.set(claveImagen(v.id, Number(f), Number(d)), x)
  return async (ajustes) => new Reproduccion(nombre, ajustes, ['rtu', 'lux'], new Map(), imagen, v.id)
}

/** En Modbus TCP el número de transacción cambia cada vez y no sirve para buscar. */
const claveTx = (h: string, d: readonly Dialecto[]) => (d[0] === 'tcp' ? h.slice(4) : h)

class Reproduccion implements Transporte {
  readonly instantaneo = true
  abierto = true
  readonly nombre: string
  readonly ajustes: AjustesPuerto | null
  readonly dialectos: readonly Dialecto[]
  readonly #oyentes = new Set<(t: Buffer) => void>()
  readonly #respuestas: Respuestas
  readonly #imagen: Imagen
  /** ID que contesta «no existe» en vez de callarse. */
  readonly #idPresente: number | null

  constructor(nombre: string, ajustes: AjustesPuerto | null, dialectos: readonly Dialecto[], respuestas: Respuestas, imagen: Imagen, idPresente: number | null) {
    this.nombre = nombre
    this.ajustes = ajustes
    this.dialectos = dialectos
    this.#respuestas = respuestas
    this.#imagen = imagen
    this.#idPresente = idPresente
  }
  async enviar(trama: Uint8Array) {
    exigirLectura(trama, this.dialectos)
    const e = this.#respuestas.get(claveTx(hex(trama), this.dialectos))
    const r = e ? Buffer.from(e.respuestas[e.i++] ?? e.respuestas.findLast((x) => x.length) ?? []) : this.#armar(trama)
    if (this.dialectos[0] === 'tcp' && r.length > 2) r.set(trama.subarray(0, 2), 0)
    if (r.length) setImmediate(() => { for (const f of this.#oyentes) f(r) })
  }
  #armar(trama: Uint8Array): Buffer {
    for (const d of this.dialectos) {
      const p = leerPeticion(trama, d)
      if (!p || (d === 'lux' && this.#idPresente !== null)) continue
      const w = Array.from({ length: p.cantidad }, (_, i) => this.#imagen.get(claveImagen(p.id, p.funcion, p.direccion + i)))
      if (!w.includes(undefined)) return construirRespuesta(p, { palabras: w as number[] })
      if (p.id === this.#idPresente || w.some((x) => x !== undefined)) return construirRespuesta(p, { codigo: 2 })
    }
    return Buffer.alloc(0)
  }
  alRecibir(f: (t: Buffer) => void) { this.#oyentes.add(f); return () => { this.#oyentes.delete(f) } }
  alCerrar() { return () => {} }
  async cerrar() { this.abierto = false }
}
