/**
 * La serie del inversor no sale en las tramas que se enseñan. Qué registros son la serie lo dice cada perfil. Se tapan sus bytes con «*»
 * (también en la cabecera de la trama de Luxpower) y se rehace el CRC: con el original se podría calcular lo tapado. Todo lo demás, el largo
 * incluido, sale como pasó.
 */
import type { Perfil } from '@electsun/contratos'
import { conCrc, type TramaVista } from '@electsun/modbus'

const TAPA = 0x2a
const palabra = (funcion: number, direccion: number) => funcion * 0x10000 + direccion
const esSerie = (clave: string) => clave === 'identidad.serie' || clave.startsWith('identidad.serie.')

interface Mapa { serie: Set<number>; otras: Set<number> }
function mapaDe(p: Perfil): Mapa {
  const serie = new Set<number>(), otras = new Set<number>()
  for (const r of p.registros) for (const en of [r, ...(r.copias ?? [])]) {
    for (let i = 0; i < r.palabras; i++) (esSerie(r.clave) ? serie : otras).add(palabra(en.funcion, en.direccion + i))
  }
  return { serie, otras }
}

export class Tapador {
  /** Lo que algún perfil llama serie. */
  readonly #todas: Set<number>
  readonly #mapas = new WeakMap<Perfil, Mapa>()
  #pregunta = ''

  constructor(perfiles: readonly Perfil[]) {
    this.#todas = new Set(perfiles.flatMap((p) => [...mapaDe(p).serie]))
  }

  /**
   * `perfil`: el del inversor al que se le habla, si ya se sabe. Sin él se tapa lo que cualquiera llame serie. Con él, además de la suya,
   * lo de los demás donde él no tiene otra cosa: así su firmware no se tapa porque otra marca guarde ahí la serie.
   */
  tapar(t: TramaVista, perfil: Perfil | null): TramaVista {
    if (t.sentido === 'rx') this.#pregunta = t.hex
    if (!t.hex) return t
    const b = Buffer.from(t.hex, 'hex')
    // Lo que no forma una respuesta puede ser media respuesta, o una que llegó tarde: no hay forma de saber dónde caería la serie.
    if (t.sentido === 'tx' && t.ms === undefined) {
      const eco = this.#pregunta && t.hex.replaceAll(this.#pregunta, '') === ''
      return eco ? { ...t, hex: this.tapar({ ...t, sentido: 'rx', hex: this.#pregunta }, perfil).hex.repeat(t.hex.length / this.#pregunta.length) } : { ...t, hex: Buffer.alloc(b.length, TAPA).toString('hex') }
    }
    if (!t.dialecto) return { ...t, hex: Buffer.alloc(b.length, TAPA).toString('hex') }
    let tocada = false
    const tapa = (desde: number, hasta: number) => { b.fill(TAPA, desde, hasta); tocada = true }
    const lux = t.dialecto === 'lux'
    // Pregunta y respuesta de Luxpower llevan la serie en la cabecera. A ceros no dice nada.
    if (lux && b.subarray(2, 12).some((x) => x !== 0)) tapa(2, 12)
    const funcion = t.dialecto === 'tcp' ? b[7] : b[1]
    if (t.sentido === 'tx' && funcion === t.funcion) {
      const datos = lux ? 15 : t.dialecto === 'tcp' ? 9 : 3
      const suyo = perfil && (this.#mapas.get(perfil) ?? this.#mapas.set(perfil, mapaDe(perfil)).get(perfil)!)
      for (let i = 0; i < t.cantidad; i++) {
        const w = palabra(t.funcion, t.direccion + i)
        if (suyo ? suyo.serie.has(w) || (this.#todas.has(w) && !suyo.otras.has(w)) : this.#todas.has(w)) tapa(datos + i * 2, datos + i * 2 + 2)
      }
    }
    if (!tocada) return t
    return { ...t, hex: (t.dialecto === 'tcp' ? b : conCrc(b.subarray(0, -2))).toString('hex') }
  }
}
