import type { AjustesPuerto } from './grabacion.ts'
import { crcCorrecto, hex, textoExcepcion } from './trama.ts'
import type { Abrir } from './transporte.ts'

/** Tramas oídas en un bus donde hablan otros. Aquí sí se reconocen escrituras: las manda otro equipo, no nosotros. */
export type TramaOida = { hex: string; texto: string } & (
  | { tipo: 'pregunta'; formato: 'rtu' | 'lux'; id: number; funcion: number; direccion: number; cantidad: number }
  | { tipo: 'respuesta'; formato: 'rtu' | 'lux'; id: number; funcion: number; palabras: number[]; direccion: number | null }
  | { tipo: 'escritura'; formato: 'rtu' | 'lux'; id: number; funcion: number; direccion: number; palabras: number[] }
  | { tipo: 'excepcion'; formato: 'rtu' | 'lux'; id: number; funcion: number; codigo: number }
  | { tipo: 'pylontech' }
  | { tipo: 'desconocida' }
)

const LARGO_MAX = 270

/** Va recibiendo trozos y separa las tramas que reconoce. Lo demás sale como `desconocida`, sin perder ni un byte. */
export class Separador {
  #b: Buffer = Buffer.alloc(0)
  #pregunta: { id: number; funcion: number; direccion: number; cantidad: number } | null = null

  /** `silencio`: el bus se calló, así que lo que quede ya no va a completarse. */
  meter(trozo: Uint8Array, silencio = false): TramaOida[] {
    this.#b = Buffer.concat([this.#b, trozo])
    const salida: TramaOida[] = []
    let i = 0
    let desde = 0
    const soltar = (hasta: number) => {
      if (hasta > desde) {
        const h = hex(this.#b.subarray(desde, hasta))
        salida.push({ tipo: 'desconocida', hex: h, texto: `${hasta - desde} bytes sin reconocer` })
      }
    }
    while (i < this.#b.length) {
      const t = this.#en(i)
      if (!t) { i++; continue }
      soltar(i)
      salida.push(t.trama)
      i += t.largo
      desde = i
    }
    const conservar = silencio ? this.#b.length : Math.max(desde, this.#b.length - LARGO_MAX)
    soltar(conservar)
    this.#b = this.#b.subarray(conservar)
    return salida
  }

  #en(i: number): { trama: TramaOida; largo: number } | null {
    const b = this.#b.subarray(i)
    if (b[0] === 0x7e) {
      const fin = b.indexOf(0x0d)
      if (fin > 12 && /^[0-9A-F]+$/.test(b.toString('latin1', 1, fin))) {
        return { largo: fin + 1, trama: { tipo: 'pylontech', hex: hex(b.subarray(0, fin + 1)), texto: `Trama ASCII de batería (tipo Pylontech), ${fin + 1} bytes` } }
      }
    }
    const id = b[0]!, f = b[1] ?? 0
    if (id > 247 || b.length < 5) return null
    const vale = (n: number) => b.length >= n && crcCorrecto(b.subarray(0, n))
    const dar = (n: number, x: DistributivoSinHex, texto: string) => ({ largo: n, trama: { ...x, hex: hex(b.subarray(0, n)), texto } as TramaOida })

    if (f & 0x80) {
      if (vale(5)) return dar(5, { tipo: 'excepcion', formato: 'rtu', id, funcion: f & 0x7f, codigo: b[2]! }, `ID ${id}: rechaza la función ${f & 0x7f} (${textoExcepcion(b[2]!)})`)
      if (vale(17)) return dar(17, { tipo: 'excepcion', formato: 'lux', id, funcion: f & 0x7f, codigo: b[14]! }, `ID ${id}: rechaza la función ${f & 0x7f} (${textoExcepcion(b[14]!)})`)
      return null
    }
    const n = b[2] ?? 0
    // La respuesta va antes que la pregunta: con la misma longitud solo una cuadra, y aquí ya se sabe qué se preguntó.
    if ((f === 3 || f === 4) && n >= 2 && n % 2 === 0 && vale(n + 5)) {
      const p = this.#pregunta
      const direccion = p && p.id === id && p.funcion === f && p.cantidad * 2 === n ? p.direccion : null
      const palabras = Array.from({ length: n / 2 }, (_, k) => b.readUInt16BE(3 + k * 2))
      return dar(n + 5, { tipo: 'respuesta', formato: 'rtu', id, funcion: f, palabras, direccion }, `ID ${id}: contesta ${n / 2} registros${direccion === null ? '' : ` desde ${direccion}`}`)
    }
    if (f >= 1 && f <= 4 && vale(8)) {
      const p = { id, funcion: f, direccion: b.readUInt16BE(2), cantidad: b.readUInt16BE(4) }
      this.#pregunta = p
      return dar(8, { tipo: 'pregunta', formato: 'rtu', ...p }, `Alguien pregunta al ID ${id}: función ${f}, ${p.cantidad} desde ${p.direccion}`)
    }
    if ((f === 5 || f === 6 || f === 15 || f === 16) && vale(8)) {
      const palabras = f === 6 || f === 5 ? [b.readUInt16BE(4)] : []
      return dar(8, { tipo: 'escritura', formato: 'rtu', id, funcion: f, direccion: b.readUInt16BE(2), palabras }, `Otro equipo escribe en el ID ${id}: función ${f}, dirección ${b.readUInt16BE(2)}`)
    }
    if (f === 16 && b.length > 6 && vale(9 + b[6]!)) {
      const palabras = Array.from({ length: b[6]! >> 1 }, (_, k) => b.readUInt16BE(7 + k * 2))
      return dar(9 + b[6]!, { tipo: 'escritura', formato: 'rtu', id, funcion: f, direccion: b.readUInt16BE(2), palabras }, `Otro equipo escribe en el ID ${id}: función ${f}, dirección ${b.readUInt16BE(2)}`)
    }
    if (b.length >= 18 && (f === 3 || f === 4 || f === 6)) {
      const direccion = b.readUInt16LE(12)
      if (f !== 6 && b[14]! >= 2 && vale(17 + b[14]!)) {
        const palabras = Array.from({ length: b[14]! >> 1 }, (_, k) => b.readUInt16LE(15 + k * 2))
        return dar(17 + b[14]!, { tipo: 'respuesta', formato: 'lux', id, funcion: f, palabras, direccion }, `Luxpower ID ${id}: contesta ${palabras.length} registros desde ${direccion}`)
      }
      if (vale(18)) {
        const cantidad = b.readUInt16LE(14)
        return f === 6
          ? dar(18, { tipo: 'escritura', formato: 'lux', id, funcion: f, direccion, palabras: [cantidad] }, `Otro equipo escribe en un Luxpower, dirección ${direccion}`)
          : dar(18, { tipo: 'pregunta', formato: 'lux', id, funcion: f, direccion, cantidad }, `Alguien pregunta a un Luxpower: función ${f}, ${cantidad} desde ${direccion}`)
      }
    }
    return null
  }
}
type SinHex<T> = T extends unknown ? Omit<T, 'hex' | 'texto'> : never
type DistributivoSinHex = SinHex<TramaOida>

/** Qué se oye en un cable. `ruido`: hay actividad seguida, pero no se entiende a ninguna velocidad. */
export type Actividad = 'silencio' | 'otro_equipo' | 'ruido'

/**
 * Oye antes de hablar. `abrir` tiene que ir en modo escucha. Un cable callado se da por libre en la primera velocidad;
 * con actividad se prueban las demás hasta entenderla.
 */
export async function oirCable(abrir: Abrir, velocidades: readonly AjustesPuerto[], ms: number, senal?: AbortSignal): Promise<Actividad> {
  let ruido = false
  for (const [i, ajustes] of velocidades.entries()) {
    const t = await abrir(ajustes)
    const sep = new Separador()
    let bytes = 0, rafagas = 0, ultimo = 0, respuestas = 0, otro = false
    const quitar = t.alRecibir((b) => {
      const ahora = Date.now()
      if (ahora - ultimo > 60) rafagas++
      ultimo = ahora
      bytes += b.length
      for (const x of sep.meter(b)) {
        // Una respuesta suelta puede ser la que nos debían de antes de abrir; una pregunta siempre es de otro.
        if (x.tipo === 'respuesta' || x.tipo === 'excepcion') { if (++respuestas > 1) otro = true } else if (x.tipo !== 'desconocida') otro = true
      }
    })
    try {
      for (const fin = Date.now() + ms; Date.now() < fin && t.abierto && !otro && !senal?.aborted;) await new Promise((ok) => setTimeout(ok, 50))
    } finally { quitar(); await t.cerrar() }
    if (otro) return 'otro_equipo'
    // Unos bytes sueltos al abrir son normales en un adaptador sin resistencias.
    if (bytes >= 8 && rafagas > 1) ruido = true
    if (senal?.aborted || (i === 0 && !ruido)) return 'silencio'
  }
  return ruido ? 'ruido' : 'silencio'
}
