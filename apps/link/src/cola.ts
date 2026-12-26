import { appendFileSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'

export interface Pendiente { canal: 'telemetria' | 'evento' | 'respuesta'; carga: string }

/** Cola en disco por orden de llegada, en archivos pequeños. Al llenarse se pierde lo más viejo, nunca lo nuevo. */
export class Cola {
  readonly #dir: string
  readonly #porArchivo: number
  readonly #maxArchivos: number
  #archivos: string[]
  #enUltimo: number
  #largo: number

  constructor(dir: string, maximo = 50_000, porArchivo = 500) {
    this.#dir = dir
    this.#porArchivo = porArchivo
    this.#maxArchivos = Math.max(2, Math.ceil(maximo / porArchivo))
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    this.#archivos = readdirSync(dir).filter((f) => /^\d{9}\.jsonl$/.test(f)).sort()
    // Tras un corte se empieza archivo nuevo: así una última línea a medias no estropea la siguiente.
    this.#enUltimo = porArchivo
    this.#largo = this.#archivos.reduce((n, f) => n + this.#leer(f).length, 0)
  }
  get largo() { return this.#largo }

  #leer(f: string): Pendiente[] {
    let texto: string
    // Con el disco lleno, un archivo puede no haber llegado a crearse.
    try { texto = readFileSync(join(this.#dir, f), 'utf8') } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return []; throw e }
    return texto.split('\n').flatMap((l) => { try { return l ? [JSON.parse(l) as Pendiente] : [] } catch { return [] } })
  }
  meter(p: Pendiente) {
    if (this.#enUltimo >= this.#porArchivo || !this.#archivos.length) {
      this.#archivos.push(`${String(Number(this.#archivos.at(-1)?.slice(0, 9) ?? 0) + 1).padStart(9, '0')}.jsonl`)
      this.#enUltimo = 0
      if (this.#archivos.length > this.#maxArchivos) this.#tirarPrimero()
    }
    appendFileSync(join(this.#dir, this.#archivos.at(-1)!), JSON.stringify(p) + '\n', { mode: 0o600 })
    this.#enUltimo++
    this.#largo++
  }
  #tirarPrimero(n = this.#leer(this.#archivos[0]!).length) {
    rmSync(join(this.#dir, this.#archivos.shift()!), { force: true })
    this.#largo -= n
  }
  /** Entrega en orden. Un archivo se borra cuando todo él llegó; si se corta a medias se repite, y el servidor ya ignora repetidos. */
  async vaciar(entregar: (p: Pendiente) => Promise<boolean>): Promise<boolean> {
    while (this.#archivos.length) {
      const f = this.#archivos[0]!
      // Lo que llegue mientras se vacía va a otro archivo.
      if (this.#archivos.length === 1) this.#enUltimo = this.#porArchivo
      const lote = this.#leer(f)
      for (const p of lote) if (!(await entregar(p))) return false
      if (this.#archivos[0] === f) this.#tirarPrimero(lote.length)
    }
    return true
  }
}
