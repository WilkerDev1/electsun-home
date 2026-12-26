import type { Imagen } from './imagen.ts'

/** Modbus RTU del lado del equipo. Implementación propia, sin nada de packages/modbus, para que una no tape los errores de la otra. */
const TABLA = Uint16Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xa001 : c >>> 1; return c })
export function crc(b: Uint8Array): number { let c = 0xffff; for (const x of b) c = (c >>> 8) ^ TABLA[(c ^ x) & 0xff]!; return c }
export function sellar(cuerpo: Buffer): Buffer {
  const b = Buffer.alloc(cuerpo.length + 2)
  cuerpo.copy(b)
  b.writeUInt16LE(crc(cuerpo), cuerpo.length)
  return b
}
const valida = (b: Buffer) => b.length >= 4 && crc(b.subarray(0, -2)) === b.readUInt16LE(b.length - 2)

const ESCRITURAS = new Set([0x05, 0x06, 0x0f, 0x10, 0x16, 0x17])
const esEscritura = (f: number) => ESCRITURAS.has(f)

export interface Peticion {
  id: number
  funcion: number
  direccion: number
  cantidad: number
  /** `lux`: trama del fabricante, con los 10 caracteres de la serie en medio. */
  trama: 'rtu' | 'lux'
  serie: Buffer | null
}

/** Largo que tendrá la petición, o 0 si aún no se sabe. */
function largo(b: Buffer): number {
  const f = b[1]
  if (f === undefined) return 0
  if (f <= 6) return 8
  if (f === 0x0f || f === 0x10) return b.length > 6 ? 9 + b[6]! : 0
  if (f === 0x16) return 10
  if (f === 0x17) return b.length > 10 ? 13 + b[10]! : 0
  return 0
}

/** Reconoce una petición completa al principio del búfer. `lux` solo se intenta si el equipo habla esa variante. */
export function reconocer(b: Buffer, lux: boolean): { peticion: Peticion; largo: number } | null {
  const n = largo(b)
  if (n && b.length >= n && valida(b.subarray(0, n))) {
    return { largo: n, peticion: { id: b[0]!, funcion: b[1]!, direccion: b.readUInt16BE(2), cantidad: b.readUInt16BE(4), trama: 'rtu', serie: null } }
  }
  if (lux && b.length >= 18 && valida(b.subarray(0, 18))) {
    return { largo: 18, peticion: { id: b[0]!, funcion: b[1]!, direccion: b.readUInt16LE(12), cantidad: b.readUInt16LE(14), trama: 'lux', serie: Buffer.from(b.subarray(2, 12)) } }
  }
  return null
}

export interface Respuesta { trama: Buffer; excepcion: number | null; escritura: boolean }

export class Esclavo {
  readonly id: number
  readonly imagen: Imagen
  readonly lux: boolean
  private readonly serie: string

  constructor(id: number, imagen: Imagen, serie: string) {
    this.id = id
    this.imagen = imagen
    this.serie = serie
    this.lux = imagen.perfil.comunicacion.tramaPropia === 'lux'
  }

  /** Nulo = silencio: la petición era para otro. */
  responder(p: Peticion): Respuesta | null {
    const escritura = esEscritura(p.funcion)
    // En la trama Luxpower la dirección 0 vale para preguntar sin saber el ID; en Modbus estándar es difusión y nadie contesta.
    if (p.id !== this.id && !(p.id === 0 && p.trama === 'lux')) return p.id === 0 && escritura ? { trama: Buffer.alloc(0), excepcion: null, escritura } : null
    // En la trama Luxpower solo contesta el dueño de la serie; todo ceros vale como «cualquiera».
    if (p.serie && !p.serie.every((x) => x === 0) && p.serie.toString('latin1') !== this.serie.padEnd(10).slice(0, 10)) return null
    const mal = (codigo: number): Respuesta => ({ trama: this.excepcion(p, codigo), excepcion: codigo, escritura })
    if (escritura || !(this.imagen.perfil.comunicacion.funciones as number[]).includes(p.funcion)) return mal(1)
    if (p.cantidad < 1 || p.cantidad > Math.max(this.imagen.perfil.comunicacion.maxRegistros, ...this.imagen.perfil.bloques.map((b) => b.cantidad))) return mal(3)
    const w = p.direccion + p.cantidad > 65536 ? null : this.imagen.leer(p.funcion, p.direccion, p.cantidad)
    if (!w) return mal(2)
    const datos = Buffer.alloc(w.length * 2)
    w.forEach((x, i) => (p.trama === 'lux' ? datos.writeUInt16LE(x, i * 2) : datos.writeUInt16BE(x, i * 2)))
    return { trama: sellar(Buffer.concat([this.cabecera(p, p.funcion), Buffer.from([datos.length]), datos])), excepcion: null, escritura }
  }

  private cabecera(p: Peticion, funcion: number): Buffer {
    if (p.trama === 'rtu') return Buffer.from([this.id, funcion])
    const b = Buffer.alloc(14)
    b[0] = this.id
    b[1] = funcion
    b.write(this.serie.padEnd(10).slice(0, 10), 2, 'latin1')
    b.writeUInt16LE(p.direccion, 12)
    return b
  }

  private excepcion = (p: Peticion, codigo: number) => sellar(Buffer.concat([this.cabecera(p, p.funcion | 0x80), Buffer.from([codigo])]))
}
