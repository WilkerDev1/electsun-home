import { setTimeout as dormir } from 'node:timers/promises'
import { ambigua, EscrituraBloqueada } from './bloqueo.ts'
import { Separador, type TramaOida } from './escucha.ts'
import { buscarRespuesta, construirPeticion, type Dialecto, type Funcion, hex, textoExcepcion } from './trama.ts'
import type { Transporte } from './transporte.ts'
import { exigirPermitido, LecturaVedada, type Pariente } from './vedados.ts'

export type Fallo = 'silencio' | 'ruido' | 'eco' | 'excepcion' | 'cerrado'
export class ErrorModbus extends Error {
  override name = 'ErrorModbus'
  readonly fallo: Fallo
  readonly codigo: number | undefined
  readonly recibido: string | undefined
  constructor(fallo: Fallo, mensaje: string, codigo?: number, recibido?: string) {
    super(mensaje)
    this.fallo = fallo
    this.codigo = codigo
    this.recibido = recibido
  }
}
export const esExcepcion = (e: unknown): e is ErrorModbus => e instanceof ErrorModbus && e.fallo === 'excepcion'

export interface OpcionesMaestro {
  esperaMs?: number
  pausaMs?: number
  /** Intentos extra tras silencio o ruido. Una excepción es una respuesta: no se repite, salvo «ocupado». */
  reintentos?: number
  dialecto?: Dialecto
  serie?: string
}
export interface Consulta { id: number; funcion: Funcion; direccion: number; cantidad: number; dialecto?: Dialecto; serie?: string }

const RECIBIDO_MAX = 4096

/** Pregunta de una en una, respetando el silencio entre tramas. Cualquier número de tareas puede compartirlo: hacen cola. */
export class Maestro {
  esperaMs: number
  pausaMs: number
  reintentos: number
  dialecto: Dialecto
  serie: string | undefined
  readonly #quitar: () => void
  #cola: Promise<unknown> = Promise.resolve()
  #recibido: Buffer = Buffer.alloc(0)
  #ultimoByte = 0
  #ultimoEnvio = 0
  #avisar: () => void = () => {}
  #transaccion = 0
  /** Pregunta que quedó sin respuesta: podría llegar tarde y confundirse con la siguiente. */
  #pendiente: Consulta | null = null

  /**
   * Tramas válidas que no son nuestras ni para nosotros: otro equipo pregunta por el mismo cable. RTU no dice a qué
   * pregunta corresponde una respuesta, así que lo leído mientras esto sube puede ser de otro registro.
   */
  ajenas = 0
  readonly #oido = new Separador()
  /** Lo último que preguntamos y aún puede contestarse, aunque sea tarde. */
  #esperadas: { funcion: number; trama: string }[] = []

  /** Quién hay en cada dirección, para las zonas vedadas que son de una sola familia. */
  readonly #quien = new Map<number, Pariente>()

  readonly transporte: Transporte

  constructor(transporte: Transporte, o: OpcionesMaestro = {}) {
    this.transporte = transporte
    this.esperaMs = o.esperaMs ?? 1000
    this.pausaMs = o.pausaMs ?? 50
    this.reintentos = o.reintentos ?? 1
    this.dialecto = o.dialecto ?? transporte.dialectos[0]!
    this.serie = o.serie
    this.#quitar = transporte.alRecibir((t) => {
      this.#recibido = Buffer.concat([this.#recibido, t]).subarray(-RECIBIDO_MAX)
      this.#ultimoByte = Date.now()
      if (this.dialecto !== 'tcp') this.#oido.meter(t).forEach((x) => this.#atribuir(x))
      this.#avisar()
    })
  }
  soltar() { this.#quitar() }
  /** Desde aquí, a esa dirección no se le pregunta lo vedado de su familia, lo pida quien lo pida. */
  conoce(id: number, perfil: Pariente) { this.#quien.set(id, perfil) }

  #atribuir(x: TramaOida) {
    if (x.tipo === 'desconocida') return
    // Muchos adaptadores devuelven el eco de lo que se manda.
    if (x.tipo === 'pregunta' && this.#esperadas.some((p) => p.trama === x.hex)) return
    const i = x.tipo === 'respuesta' || x.tipo === 'excepcion' ? this.#esperadas.findIndex((p) => p.funcion === x.funcion) : -1
    if (i < 0) this.ajenas++
    else this.#esperadas.splice(i, 1)
  }

  leer(c: Consulta): Promise<number[]> {
    try { exigirPermitido(c, this.#quien.get(c.id) ?? null) } catch (e) { return Promise.reject(e as Error) }
    const turno = this.#cola.then(() => this.#conReintentos(c))
    this.#cola = turno.catch(() => {})
    return turno
  }

  async #conReintentos(c: Consulta): Promise<number[]> {
    for (let i = 0; ; i++) {
      try {
        return await this.#una(c)
      } catch (e) {
        if (!(e instanceof ErrorModbus) || e.fallo === 'cerrado' || i >= this.reintentos) throw e
        if (e.fallo === 'excepcion' && e.codigo !== 5 && e.codigo !== 6) throw e
        await this.#dormir(this.pausaMs * (i + 1))
      }
    }
  }

  /** Enseñar lo que pasa no puede estropear la lectura. */
  #ver(c: Consulta & { dialecto: Dialecto }, sentido: 'rx' | 'tx', t: Uint8Array, nota: string | null = null, ms?: number) {
    try { this.transporte.mirar?.({ ts: new Date().toISOString(), sentido, hex: hex(t), funcion: c.funcion, direccion: c.direccion, cantidad: c.cantidad, dialecto: c.dialecto, baudios: this.transporte.ajustes?.baudios ?? null, nota, ...(ms !== undefined && { ms }) }) } catch { /* quien mira tiene su propio problema */ }
  }

  #dormir(ms: number) { return this.transporte.instantaneo || ms <= 0 ? Promise.resolve() : dormir(ms) }

  /** Espera a que el bus lleve `ms` callado, con un tope por si alguien no se calla nunca. */
  async #silencio(ms: number) {
    const tope = Date.now() + ms + 500
    for (;;) {
      // También cuenta desde la última pregunta: algún fabricante pide un mínimo entre consultas aunque no haya contestado.
      const falta = Math.max(this.#ultimoByte, this.#ultimoEnvio) + ms - Date.now()
      if (falta <= 0 || Date.now() > tope) return
      await this.#dormir(falta)
      if (this.transporte.instantaneo) return
    }
  }

  async #una(c: Consulta): Promise<number[]> {
    if (!this.transporte.abierto) throw new ErrorModbus('cerrado', 'El puerto está cerrado')
    const p = { dialecto: this.dialecto, serie: this.serie, ...c, transaccion: ++this.#transaccion }
    while (p.dialecto === 'tcp' && ambigua(construirPeticion(p))) p.transaccion = ++this.#transaccion
    const v = this.#pendiente
    // RTU no dice a qué dirección corresponde una respuesta. Si la anterior se quedó colgada y esta tiene la misma forma,
    // se le da tiempo a aparecer para no tomarla por buena.
    if (v && p.dialecto === 'rtu' && v.id === c.id && v.funcion === c.funcion && v.cantidad === c.cantidad && v.direccion !== c.direccion) {
      await this.#dormir(this.esperaMs)
    }
    this.#pendiente = null
    await this.#silencio(this.pausaMs)
    this.#recibido = Buffer.alloc(0)

    const trama = construirPeticion(p)
    this.#ultimoEnvio = Date.now()
    this.#esperadas = [...this.#esperadas.slice(-3), { funcion: c.funcion, trama: hex(trama) }]
    try {
      await this.transporte.enviar(trama)
    } catch (e) {
      if (e instanceof EscrituraBloqueada || e instanceof LecturaVedada || (this.transporte.abierto && !(e as NodeJS.ErrnoException).code)) throw e
      throw new ErrorModbus('cerrado', 'El puerto se cerró al preguntar')
    }
    this.#ver(p, 'rx', trama)
    const baudios = this.transporte.ajustes?.baudios ?? 9600
    // Lo que tardan pregunta y respuesta en recorrer el cable no cuenta como espera del equipo.
    const viajeMs = this.transporte.instantaneo ? 0 : ((trama.length * 2 + c.cantidad * 2 + 20) * 11_000) / baudios
    const inicio = Date.now()
    const tope = inicio + (this.transporte.instantaneo ? 15 : this.esperaMs + viajeMs)
    let limite = tope
    for (;;) {
      const r = buscarRespuesta(this.#recibido, p)
      if (r) this.#ver(p, 'tx', this.#recibido.subarray(r.inicio, r.fin), r.tipo === 'excepcion' ? textoExcepcion(r.codigo) : null, Date.now() - this.#ultimoEnvio)
      if (r?.tipo === 'datos') return r.palabras
      if (r) throw new ErrorModbus('excepcion', textoExcepcion(r.codigo), r.codigo)
      if (!this.transporte.abierto) throw new ErrorModbus('cerrado', 'El puerto se cerró esperando la respuesta')
      // Si justo están llegando bytes al vencer, se les deja terminar; el tope evita esperar para siempre con ruido continuo.
      if (this.#recibido.length) limite = Math.max(limite, Math.min(this.#ultimoByte + 80, tope + 1000))
      const falta = limite - Date.now()
      if (falta <= 0) break
      await this.#esperarBytes(falta)
    }
    this.#pendiente = c
    const b = this.#recibido
    const h = hex(b)
    const e = !b.length ? new ErrorModbus('silencio', 'Sin respuesta')
      : h.replaceAll(hex(trama), '') === '' ? new ErrorModbus('eco', 'Solo volvió el eco de la pregunta', undefined, h)
      : new ErrorModbus('ruido', `Llegaron ${b.length} bytes que no forman una respuesta válida`, undefined, h)
    this.#ver(p, 'tx', b, e.message)
    throw e
  }

  #esperarBytes(ms: number): Promise<void> {
    return new Promise((ok) => {
      const fin = () => { clearTimeout(t); quitar(); this.#avisar = () => {}; ok() }
      const t = setTimeout(fin, ms)
      const quitar = this.transporte.alCerrar(fin)
      this.#avisar = fin
    })
  }
}
