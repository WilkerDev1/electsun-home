import { closeSync, mkdirSync, openSync, readFileSync, writeSync } from 'node:fs'
import { dirname } from 'node:path'
import { hex } from './trama.ts'

export interface AjustesPuerto {
  baudios: number
  paridad: 'N' | 'E' | 'O'
  bitsParada: 1 | 2
}

/** Una línea del JSONL. `abre` guarda los ajustes con los que se habló desde ahí. */
export type Linea =
  | { ts: string; s: 'abre'; puerto: string; ajustes: AjustesPuerto | null }
  | { ts: string; s: 'tx' | 'rx'; h: string }
  | { ts: string; s: 'nota'; texto: string }

/** Escribe cada trama en el acto: si se corta la luz o se pulsa Ctrl-C, lo grabado ya está en el disco. */
export class Grabador {
  #fd: number | null
  readonly archivo: string
  constructor(archivo: string) {
    this.archivo = archivo
    mkdirSync(dirname(archivo), { recursive: true, mode: 0o700 })
    this.#fd = openSync(archivo, 'a', 0o600)
  }
  #linea(l: Record<string, unknown>) {
    if (this.#fd !== null) writeSync(this.#fd, JSON.stringify({ ts: new Date().toISOString(), ...l }) + '\n')
  }
  abre(puerto: string, ajustes: AjustesPuerto | null) { this.#linea({ s: 'abre', puerto, ajustes }) }
  trama(s: 'tx' | 'rx', t: Uint8Array) { this.#linea({ s, h: hex(t) }) }
  nota(texto: string) { this.#linea({ s: 'nota', texto }) }
  cerrar() {
    if (this.#fd !== null) closeSync(this.#fd)
    this.#fd = null
  }
}

/** Lee una grabación. Una última línea a medias (corte de luz) se ignora. */
export function leerGrabacion(archivo: string): Linea[] {
  const lineas = readFileSync(archivo, 'utf8').split('\n').filter(Boolean)
  return lineas.flatMap((l, i) => {
    try {
      return [JSON.parse(l) as Linea]
    } catch (e) {
      if (i === lineas.length - 1) return []
      throw new Error(`${archivo}:${i + 1}: línea ilegible`, { cause: e })
    }
  })
}
