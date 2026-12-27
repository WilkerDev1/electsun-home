import { type ChildProcess, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type Duplex, duplexPair } from 'node:stream'
import { setTimeout as dormir } from 'node:timers/promises'
import type { Perfil } from '@electsun/contratos'
import { SerialPort } from 'serialport'
import { type Abrir, type AjustesPuerto, AJUSTES, cablear, construirRespuesta, crcCorrecto, type OpcionesCable, textoAjustes } from '../src/index.ts'

/** Inversor de mentira para las pruebas, con las averías de un bus de verdad. */
export interface OpcionesEsclavo {
  id?: number
  ajustes?: AjustesPuerto
  dialecto?: 'rtu' | 'lux' | 'tcp'
  serie?: string
  /** función → dirección → valor */
  registros: Record<number, Record<number, number>>
  /** Qué hace ante una dirección que no tiene. */
  huecos?: 'excepcion' | 'cero' | 'silencio'
  funciones?: number[]
  retrasoMs?: number
  eco?: boolean
  ruido?: boolean
  /** Entrega la respuesta en trozos de este tamaño. */
  trozos?: number
  /** Pierde un byte en una de cada N respuestas. */
  pierdeCada?: number
  /** No contesta una de cada N preguntas. */
  callaCada?: number
  maxRegistros?: number
}

export class Esclavo {
  o: OpcionesEsclavo
  /** Todo lo que llegó, para comprobar que nunca llega otra cosa que lecturas. */
  recibido: Buffer[] = []
  peticiones: { funcion: number; direccion: number; cantidad: number; t: number }[] = []
  constructor(o: OpcionesEsclavo) { this.o = o }

  atender(flujo: Duplex) {
    let b = Buffer.alloc(0)
    const largo = { rtu: 8, lux: 18, tcp: 12 }[this.o.dialecto ?? 'rtu']
    flujo.on('error', () => {})
    flujo.on('data', (t: Buffer) => {
      this.recibido.push(t)
      b = Buffer.concat([b, t])
      while (b.length >= largo) {
        const p = b.subarray(0, largo)
        b = b.subarray(largo)
        void this.#contestar(flujo, p)
      }
    })
  }

  async #contestar(flujo: Duplex, p: Buffer) {
    const { o } = this
    const escribir = (x: Uint8Array) => { if (!flujo.destroyed && flujo.writable) flujo.write(x) }
    if (o.eco) escribir(p)
    const tcp = o.dialecto === 'tcp', lux = o.dialecto === 'lux'
    if (!tcp && !crcCorrecto(p)) return
    const pdu = tcp ? p.subarray(6) : p
    if (pdu[0] !== (o.id ?? 1) && !(lux && pdu[0] === 0)) return
    const funcion = pdu[1]!
    const direccion = lux ? p.readUInt16LE(12) : pdu.readUInt16BE(2)
    const cantidad = lux ? p.readUInt16LE(14) : pdu.readUInt16BE(4)
    this.peticiones.push({ funcion, direccion, cantidad, t: Date.now() })
    const n = this.peticiones.length
    if (o.callaCada && n % o.callaCada === 0) return
    const mapa = o.registros[funcion] ?? {}
    const claves = Array.from({ length: cantidad }, (_, i) => mapa[direccion + i])
    const mudo = (o.huecos ?? 'excepcion') === 'silencio'
    let codigo = 0
    if (!(o.funciones ?? [3, 4]).includes(funcion)) codigo = 1
    else if (cantidad > (o.maxRegistros ?? 125)) codigo = 3
    else if (o.huecos !== 'cero' && claves.includes(undefined)) codigo = 2
    if (codigo && mudo) return
    let r = construirRespuesta(
      { id: o.id ?? 1, funcion: funcion as 3, direccion, cantidad, dialecto: o.dialecto ?? 'rtu', serie: o.serie ?? '', transaccion: tcp ? p.readUInt16BE(0) : 0 },
      codigo ? { codigo } : { palabras: claves.map((x) => x ?? 0) },
    )
    if (o.pierdeCada && n % o.pierdeCada === 0) r = Buffer.concat([r.subarray(0, 4), r.subarray(5)])
    if (o.retrasoMs) await dormir(o.retrasoMs)
    if (o.ruido) escribir(Buffer.from([0x00, 0xff, pdu[0]!, funcion, 0x7e]))
    const k = o.trozos ?? r.length
    for (let i = 0; i < r.length; i += k) {
      escribir(r.subarray(i, i + k))
      if (i + k < r.length) await dormir(4)
    }
    if (o.ruido) escribir(Buffer.from([0xa5, 0x00]))
  }

  /** Bus en memoria: si la velocidad no es la suya, solo llega basura, como en un cable real. */
  abridor(extra: OpcionesCable = {}): Abrir {
    return async (ajustes) => {
      const [a, b] = duplexPair()
      const tcp = this.o.dialecto === 'tcp'
      if (tcp || textoAjustes(ajustes) === textoAjustes(this.o.ajustes ?? AJUSTES)) this.atender(b)
      else b.on('data', (t: Buffer) => b.write(basura(t)))
      a.on('close', () => b.destroy())
      return cablear('memoria', a, tcp ? null : ajustes, tcp ? ['tcp'] : ['rtu', 'lux'], extra)
    }
  }
}

/** Lo que ve un adaptador cuando habla a otra velocidad o paridad: bytes, pero rotos. */
const basura = (t: Buffer) => Buffer.from(Array.from({ length: Math.ceil(t.length / 2) + 3 }, (_, i) => ((t[i % t.length]! << 1) ^ 0xe1) & 0xff))

export interface ParPty { maestro: string; esclavo: string; carpeta: string; proceso: ChildProcess; cerrar(): void }
/** Dos puertos serie virtuales unidos por socat. */
export async function parPty(): Promise<ParPty> {
  const carpeta = mkdtempSync(join(tmpdir(), 'electsun-pty-'))
  const maestro = join(carpeta, 'maestro'), esclavo = join(carpeta, 'esclavo')
  const proceso = spawn('socat', [`pty,raw,echo=0,link=${maestro}`, `pty,raw,echo=0,link=${esclavo}`], { stdio: 'ignore' })
  for (let i = 0; i < 100 && !(existsSync(maestro) && existsSync(esclavo)); i++) await dormir(20)
  return { maestro, esclavo, carpeta, proceso, cerrar: () => { proceso.kill(); rmSync(carpeta, { recursive: true, force: true }) } }
}

/** Conecta el esclavo al otro extremo de un par de pty. Varios cuelgan del mismo par de hilos: cada uno contesta solo a lo suyo. */
export async function esclavoEnPty(e: Esclavo | Esclavo[], ruta: string): Promise<{ cerrar(): Promise<void> }> {
  const p = await new Promise<SerialPort>((ok, no) => { const s = new SerialPort({ path: ruta, baudRate: 9600 }, (x) => (x ? no(x) : ok(s))) })
  const latido = setInterval(() => {}, 5)
  for (const uno of [e].flat()) uno.atender(p)
  return { cerrar: () => new Promise((ok) => { clearInterval(latido); p.close(() => ok()) }) }
}

/** Perfil mínimo para probar el lector sin depender de los mapas reales. */
export const perfilPrueba = (extra: Partial<Perfil> = {}): Perfil => ({
  esquema: 1, id: 'prueba', version: '0.1.0', marca: 'Prueba', familia: 'P', modelos: ['P'], catalogo: [], tipoSistema: 'hibrido', estado: 'documentado',
  comunicacion: { baudios: [9600], paridad: 'N', bitsParada: 1, ids: [1], funciones: [3, 4], maxRegistros: 40, pausaMs: 0, esperaMs: 80, duermeSinSol: false },
  identificacion: { umbral: 2, pruebas: [{ funcion: 4, direccion: 0, cantidad: 1, regla: { tipo: 'igual', valores: [7] }, puntos: 2, descripcion: 'código 7' }] },
  bloques: [], derivados: [], notas: [], registros: [], ...extra,
})
