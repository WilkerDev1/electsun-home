import { FUNCIONES_LECTURA } from '@electsun/contratos'

export type Funcion = (typeof FUNCIONES_LECTURA)[number]
/**
 * Cómo se envuelve la petición:
 * - `rtu`: Modbus RTU de toda la vida.
 * - `lux`: la variante de Luxpower con el número de serie dentro de la trama y todo en little-endian.
 * - `tcp`: Modbus TCP (cabecera MBAP, sin CRC).
 */
export type Dialecto = 'rtu' | 'lux' | 'tcp'

export interface Peticion {
  id: number
  funcion: Funcion
  direccion: number
  cantidad: number
  dialecto?: Dialecto
  /** Solo `lux`: diez caracteres. Sin ella se manda en blanco. */
  serie?: string
  /** Solo `tcp`: número de transacción. */
  transaccion?: number
}

export function crc16(datos: Uint8Array): number {
  let crc = 0xffff
  for (const b of datos) {
    crc ^= b
    for (let i = 0; i < 8; i++) crc = crc & 1 ? (crc >> 1) ^ 0xa001 : crc >> 1
  }
  return crc
}

export function conCrc(cuerpo: Uint8Array): Buffer {
  const crc = crc16(cuerpo)
  return Buffer.concat([cuerpo, Buffer.from([crc & 0xff, crc >> 8])])
}

export const crcCorrecto = (t: Uint8Array): boolean =>
  t.length > 3 && crc16(t.subarray(0, -2)) === (t[t.length - 2]! | (t[t.length - 1]! << 8))

export const LARGO_SERIE = 10
const SERIE_VACIA = '\0'.repeat(LARGO_SERIE)

export function construirPeticion(p: Peticion): Buffer {
  if (!Number.isInteger(p.direccion) || p.direccion < 0 || p.direccion > 0xffff) throw new RangeError(`Dirección fuera de rango: ${p.direccion}`)
  if (!Number.isInteger(p.cantidad) || p.cantidad < 1 || p.cantidad > 125 || p.direccion + p.cantidad > 0x10000) {
    throw new RangeError(`Cantidad fuera de rango: ${p.cantidad}`)
  }
  if (!Number.isInteger(p.id) || p.id < 0 || p.id > 255) throw new RangeError(`ID fuera de rango: ${p.id}`)
  if (p.dialecto === 'lux') {
    const b = Buffer.alloc(16)
    b[0] = p.id
    b[1] = p.funcion
    b.write((p.serie ?? SERIE_VACIA).padEnd(LARGO_SERIE, '\0').slice(0, LARGO_SERIE), 2, 'latin1')
    b.writeUInt16LE(p.direccion, 12)
    b.writeUInt16LE(p.cantidad, 14)
    return conCrc(b)
  }
  const pdu = Buffer.alloc(6)
  pdu[0] = p.id
  pdu[1] = p.funcion
  pdu.writeUInt16BE(p.direccion, 2)
  pdu.writeUInt16BE(p.cantidad, 4)
  if (p.dialecto !== 'tcp') return conCrc(pdu)
  const cabecera = Buffer.alloc(6)
  cabecera.writeUInt16BE((p.transaccion ?? 0) & 0xffff, 0)
  cabecera.writeUInt16BE(6, 4)
  return Buffer.concat([cabecera, pdu])
}

/** Interpreta una petición de lectura completa y exacta. Devuelve null si es cualquier otra cosa. */
export function leerPeticion(t: Uint8Array, dialecto: Dialecto): Required<Peticion> | null {
  const b = Buffer.from(t.buffer, t.byteOffset, t.length)
  const base = { dialecto, serie: '', transaccion: 0 }
  let r: Required<Peticion>
  if (dialecto === 'tcp') {
    if (b.length !== 12 || b.readUInt16BE(2) !== 0 || b.readUInt16BE(4) !== 6) return null
    r = { ...base, id: b[6]!, funcion: b[7]! as Funcion, direccion: b.readUInt16BE(8), cantidad: b.readUInt16BE(10), transaccion: b.readUInt16BE(0) }
  } else if (dialecto === 'lux') {
    if (b.length !== 18 || !crcCorrecto(b)) return null
    r = { ...base, id: b[0]!, funcion: b[1]! as Funcion, direccion: b.readUInt16LE(12), cantidad: b.readUInt16LE(14), serie: b.toString('latin1', 2, 12) }
  } else {
    if (b.length !== 8 || !crcCorrecto(b)) return null
    r = { ...base, id: b[0]!, funcion: b[1]! as Funcion, direccion: b.readUInt16BE(2), cantidad: b.readUInt16BE(4) }
  }
  if (!FUNCIONES_LECTURA.includes(r.funcion) || r.cantidad < 1 || r.cantidad > 125) return null
  return r
}

export type Respuesta =
  | { tipo: 'datos'; palabras: number[]; serie?: string; inicio: number; fin: number }
  | { tipo: 'excepcion'; codigo: number; inicio: number; fin: number }

/**
 * Busca en lo recibido la respuesta a `p`, empezando en cualquier byte: así se recupera de ruido,
 * del eco del propio adaptador y de restos de otra trama. Solo acepta lo que cuadra en ID, función, largo y CRC.
 */
export function buscarRespuesta(b: Buffer, p: Peticion): Respuesta | null {
  for (let i = 0; i < b.length; i++) {
    const r = p.dialecto === 'tcp' ? respuestaTcp(b, i, p) : p.dialecto === 'lux' ? respuestaLux(b, i, p) : respuestaRtu(b, i, p)
    if (r) return r
  }
  return null
}

const palabrasDe = (d: Buffer, le = false) => Array.from({ length: d.length / 2 }, (_, k) => (le ? d.readUInt16LE(k * 2) : d.readUInt16BE(k * 2)))

function respuestaRtu(b: Buffer, i: number, p: Peticion): Respuesta | null {
  if (b[i] !== p.id) return null
  if (b[i + 1] === (p.funcion | 0x80)) {
    const t = b.subarray(i, i + 5)
    return t.length === 5 && crcCorrecto(t) ? { tipo: 'excepcion', codigo: t[2]!, inicio: i, fin: i + 5 } : null
  }
  const n = p.cantidad * 2
  if (b[i + 1] !== p.funcion || b[i + 2] !== n) return null
  const t = b.subarray(i, i + n + 5)
  return t.length === n + 5 && crcCorrecto(t) ? { tipo: 'datos', palabras: palabrasDe(t.subarray(3, 3 + n)), inicio: i, fin: i + n + 5 } : null
}

function respuestaLux(b: Buffer, i: number, p: Peticion): Respuesta | null {
  // Se pregunta al 0 y contesta con su propio ID.
  if ((p.id !== 0 && b[i] !== p.id) || i + 17 > b.length || b.readUInt16LE(i + 12) !== p.direccion) return null
  if (b[i + 1] === (p.funcion | 0x80)) {
    const t = b.subarray(i, i + 17)
    return crcCorrecto(t) ? { tipo: 'excepcion', codigo: t[14]!, inicio: i, fin: i + 17 } : null
  }
  const n = p.cantidad * 2
  if (b[i + 1] !== p.funcion || b[i + 14] !== n) return null
  const t = b.subarray(i, i + n + 17)
  if (t.length !== n + 17 || !crcCorrecto(t)) return null
  return { tipo: 'datos', palabras: palabrasDe(t.subarray(15, 15 + n), true), serie: t.toString('latin1', 2, 12), inicio: i, fin: i + n + 17 }
}

function respuestaTcp(b: Buffer, i: number, p: Peticion): Respuesta | null {
  if (i + 9 > b.length || b.readUInt16BE(i) !== ((p.transaccion ?? 0) & 0xffff) || b.readUInt16BE(i + 2) !== 0 || b[i + 6] !== p.id) return null
  const largo = b.readUInt16BE(i + 4)
  if (largo === 3 && b[i + 7] === (p.funcion | 0x80)) return { tipo: 'excepcion', codigo: b[i + 8]!, inicio: i, fin: i + 9 }
  const n = p.cantidad * 2
  if (b[i + 7] !== p.funcion || b[i + 8] !== n || largo !== n + 3 || i + 9 + n > b.length) return null
  return { tipo: 'datos', palabras: palabrasDe(b.subarray(i + 9, i + 9 + n)), inicio: i, fin: i + 9 + n }
}

/** Lo que contestaría un equipo. Solo lo usan la reproducción de grabaciones y las pruebas: nunca sale a un cable. */
export function construirRespuesta(p: Peticion, r: { palabras: number[] } | { codigo: number }): Buffer {
  const f = 'codigo' in r ? p.funcion | 0x80 : p.funcion
  const lux = p.dialecto === 'lux'
  const datos = 'codigo' in r ? [r.codigo] : [r.palabras.length * 2, ...r.palabras.flatMap((x) => (lux ? [x & 0xff, x >> 8] : [x >> 8, x & 0xff]))]
  if (lux) {
    const serie = Buffer.from((p.serie ?? '').padEnd(LARGO_SERIE, '\0').slice(0, LARGO_SERIE), 'latin1')
    return conCrc(Buffer.from([p.id, f, ...serie, p.direccion & 0xff, p.direccion >> 8, ...datos]))
  }
  if (p.dialecto !== 'tcp') return conCrc(Buffer.from([p.id, f, ...datos]))
  const t = p.transaccion ?? 0
  return Buffer.from([(t >> 8) & 0xff, t & 0xff, 0, 0, 0, datos.length + 2, p.id, f, ...datos])
}

const EXCEPCIONES: Record<number, string> = {
  1: 'función no admitida', 2: 'dirección que no existe', 3: 'cantidad no admitida', 4: 'fallo interno del equipo',
  5: 'recibido, aún procesando', 6: 'equipo ocupado', 10: 'pasarela sin ruta', 11: 'el equipo detrás de la pasarela no responde',
}
export const textoExcepcion = (codigo: number): string => EXCEPCIONES[codigo] ?? `excepción ${codigo}`

export const hex = (t: Uint8Array): string => Buffer.from(t.buffer, t.byteOffset, t.length).toString('hex')
