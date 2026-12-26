import { styleText } from 'node:util'

/** Con --json, por la salida normal solo va el resultado; lo que es para personas va por la de errores. */
export class Consola {
  readonly json: boolean
  constructor(json: boolean) { this.json = json }
  #sale(t: string) { if (this.json) process.stderr.write(t); else process.stdout.write(t) }
  di(t = '') { this.#limpiar(); this.#sale(t + '\n') }
  titulo(t: string) { this.di('\n' + styleText('bold', t)) }
  bien(t: string) { this.di(styleText('green', '✔ ') + t) }
  ojo(t: string) { this.di(styleText('yellow', '! ') + t) }
  mal(t: string) { this.di(styleText('red', '✘ ') + t) }
  resultado(datos: unknown) { if (this.json) process.stdout.write(JSON.stringify(datos, null, 2) + '\n') }

  #hayProgreso = false
  /** Una línea que se reescribe sola. Fuera de una terminal no se imprime, para no llenar registros. */
  progreso(t: string) {
    if (!process.stderr.isTTY) return
    process.stderr.write('\r\x1b[2K' + t.slice(0, (process.stderr.columns ?? 80) - 1))
    this.#hayProgreso = true
  }
  #limpiar() {
    if (this.#hayProgreso) process.stderr.write('\r\x1b[2K')
    this.#hayProgreso = false
  }
  tabla(filas: (string | number)[][]) {
    const f = filas.map((x) => x.map(String))
    const ancho = (f[0] ?? []).map((_, i) => Math.max(...f.map((x) => (x[i] ?? '').length)))
    for (const x of f) this.di('  ' + x.map((c, i) => (i === x.length - 1 ? c : c.padEnd(ancho[i]!))).join('  '))
  }
}

/** Error que se le explica a la persona tal cual, sin traza. */
export class Aviso extends Error {
  readonly codigo: number
  constructor(mensaje: string, codigo = 1) { super(mensaje); this.codigo = codigo }
}
