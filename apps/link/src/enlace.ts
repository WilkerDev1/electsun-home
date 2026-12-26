import type { TramaVista } from '@electsun/modbus'

export interface VistaEnlace {
  via: 'bluetooth' | 'cable' | 'red'
  /** Conectado sin cortes desde. Nulo: ahora mismo suelto. */
  desde: string | null
  cortes: number
  /** Lo último medido, con su hora: estando conectado no se puede volver a medir. */
  senal: { dbm: number; ts: string } | null
  /** Desde que arrancó. */
  preguntas: { hechas: number; contestadas: number; ilegibles: number }
  /** De los últimos 5 minutos. */
  msPregunta: { ultimo: number; media: number; peor: number } | null
  /** Hasta 120 vueltas, la más nueva al final. */
  reciente: { ts: string; ms: number; hechas: number; contestadas: number }[]
}

const RATO_MS = 5 * 60_000
const VUELTAS = 120

/** Cómo va la conversación con el inversor, contado trama a trama. Lo que no se ha medido va nulo. */
export class Enlace {
  readonly #via: VistaEnlace['via']
  #desde: string | null = null
  #subio = false
  #cortes = 0
  #senal: VistaEnlace['senal'] = null
  readonly #total = { hechas: 0, contestadas: 0, ilegibles: 0 }
  #tiempos: { t: number; ms: number }[] = []
  readonly #reciente: VistaEnlace['reciente'] = []
  #vuelta = { desde: 0, hechas: 0, contestadas: 0 }

  constructor(via: VistaEnlace['via']) { this.#via = via }

  sube() { this.#desde ??= new Date().toISOString(); this.#subio = true }
  /** `corte`: se cayó, no se soltó a propósito. */
  baja(corte = false) {
    if (corte && this.#desde) this.#cortes++
    this.#desde = null
  }
  /** Por Bluetooth se sabe que fue un corte cuando ya consta como suelto. Si en este intento no llegó a conectar, no lo es. */
  corte(): boolean {
    if (!this.#subio) return false
    this.#subio = false
    this.#cortes++
    return true
  }
  oida(dbm: number) { this.#senal = { dbm, ts: new Date().toISOString() } }

  /** `deVuelta: false`: cuenta para el total, pero no es de ninguna vuelta (preguntar quién es). */
  trama(t: TramaVista, deVuelta = true) {
    const ahora = Date.now()
    if (t.sentido === 'rx') {
      this.#total.hechas++
      if (deVuelta && !this.#vuelta.hechas++) this.#vuelta.desde = ahora
    } else if (t.ms !== undefined) {
      this.#total.contestadas++
      if (deVuelta) this.#vuelta.contestadas++
      this.#tiempos.push({ t: ahora, ms: t.ms })
      this.#limpiar(ahora)
    } else if (t.hex) this.#total.ilegibles++
  }
  #limpiar(ahora: number) { while (this.#tiempos[0] && ahora - this.#tiempos[0].t > RATO_MS) this.#tiempos.shift() }

  empieza() {
    if (!this.#desde) this.#subio = false
    this.#vuelta = { desde: 0, hechas: 0, contestadas: 0 }
  }
  /** Sin `ms`, desde la primera pregunta. Una vuelta sin ninguna no cuenta. */
  acaba(ms?: number) {
    const { desde, hechas, contestadas } = this.#vuelta
    if (hechas) this.#reciente.push({ ts: new Date().toISOString(), ms: ms ?? Date.now() - desde, hechas, contestadas })
    if (this.#reciente.length > VUELTAS) this.#reciente.shift()
    this.empieza()
  }

  vista(): VistaEnlace {
    this.#limpiar(Date.now())
    const x = this.#tiempos.map((y) => y.ms)
    return {
      via: this.#via, desde: this.#desde, cortes: this.#cortes, senal: this.#senal, preguntas: { ...this.#total },
      msPregunta: x.length ? { ultimo: x.at(-1)!, media: Math.round(x.reduce((a, b) => a + b, 0) / x.length), peor: Math.max(...x) } : null,
      reciente: [...this.#reciente],
    }
  }
}
