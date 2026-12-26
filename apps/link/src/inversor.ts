import type { MsgEquipo, MsgEvento, Perfil } from '@electsun/contratos'
import { abridor, adaptadores, buscar, type Direccion, ErrorModbus, esDeRed, type Hallazgo, LectorPerfil, Maestro, type OpcionesCable, type Transporte, SIN_RED_V, type Vuelta } from '@electsun/modbus'

export type Evento = Omit<MsgEvento, 'v' | 'ts'>
export type EquipoLeido = Omit<MsgEquipo, 'v' | 'ts' | 'origen'>

const texto = (x: unknown) => (typeof x === 'string' ? x : null)

/** El adaptador más probable. El número de ttyUSB cambia al reenchufar, por eso se busca cada vez. */
export const puertoUsb = (): string | null => adaptadores()[0]?.ruta ?? null

/** Un inversor abierto y reconocido. */
export class Inversor {
  readonly equipo: EquipoLeido
  readonly perfil: Perfil | null
  readonly direccion: Direccion
  readonly #lector: LectorPerfil | null
  readonly #t: Transporte
  /** Lo que solo se lee una vez al conectar. */
  readonly fijos: Vuelta | null

  private constructor(h: Hallazgo, lector: LectorPerfil | null, fijos: Vuelta | null) {
    this.#t = h.transporte
    this.#lector = lector
    this.perfil = h.perfil
    this.fijos = fijos
    this.direccion = { ajustes: h.ajustes, id: h.id, dialecto: h.dialecto }
    const v = fijos?.valores ?? {}
    const firmware = Object.keys(v).filter((k) => k.startsWith('identidad.firmware')).sort().map((k) => v[k]).join(' ')
    // Un código de tipo que el perfil no conoce no es un nombre de modelo.
    const tipos = Object.values(h.perfil?.registros.find((r) => r.clave === 'identidad.tipoEquipo')?.enums ?? {})
    this.equipo = {
      perfil: h.perfil?.id ?? null, perfilVersion: h.perfil?.version ?? null, marca: h.perfil?.marca ?? null,
      modelo: texto(v['identidad.modelo']) ?? tipos.find((t) => t === v['identidad.tipoEquipo']) ?? null, serie: texto(v['identidad.serie']) ?? h.serie, firmware: firmware || null,
      puerto: { baudios: h.ajustes.baudios, paridad: h.ajustes.paridad, idModbus: h.id },
      candidatos: h.puntajes.map((p) => ({ perfil: p.perfil.id, puntos: p.puntos })),
    }
  }

  static async conectar(destino: string, perfiles: readonly Perfil[], conocida: Direccion | null, senal: AbortSignal, o: OpcionesCable): Promise<Inversor | null> {
    const { hallazgo: h } = await buscar(abridor(destino, o), { perfiles, red: esDeRed(destino), senal, ...(conocida && { conocida }) })
    if (!h) return null
    try {
      const c = h.perfil?.comunicacion
      const m = new Maestro(h.transporte, { dialecto: h.dialecto, ...(c && { pausaMs: c.pausaMs, esperaMs: c.esperaMs }) })
      const lector = h.perfil ? new LectorPerfil(m, h.perfil, h.id) : null
      return new Inversor(h, lector, lector ? await lector.leer('unica') : null)
    } catch (e) { await h.transporte.cerrar(); throw e }
  }

  async leer(...ritmos: Parameters<LectorPerfil['leer']>): Promise<Vuelta> {
    if (!this.#lector) throw new Error('No conozco este equipo: no hay perfil para leerlo')
    return this.#lector.leer(...ritmos)
  }
  get abierto() { return this.#t.abierto }
  cerrar() { return this.#t.cerrar() }
}

export const seCerro = (e: unknown) => e instanceof ErrorModbus && e.fallo === 'cerrado'

/** Un aviso activo de un registro del inversor. */
export type Alarma = Evento & { registro: string }

/**
 * Convierte lecturas en avisos de «apareció» y «se fue», una sola vez cada uno.
 * Una alarma solo se da por terminada si su registro se leyó y ya no la trae: un fallo de lectura no la apaga.
 */
export class Alarmas {
  readonly #activas: Map<string, Alarma>
  constructor(activas: Alarma[] = []) { this.#activas = new Map(activas.map((a) => [a.codigo, a])) }
  get lista() { return [...this.#activas.values()] }
  registro(codigo: string) { return this.#activas.get(codigo)?.registro }

  revisar(v: Vuelta, perfil: Perfil): Evento[] {
    const eventos: Evento[] = []
    const vistos = new Set(v.avisos.map((a) => a.codigo))
    for (const { registro, ...a } of v.avisos) if (!this.#activas.has(a.codigo)) {
      const e: Evento = { ...a, activo: true }
      this.#activas.set(a.codigo, { ...e, registro })
      eventos.push(e)
    }
    // Si ahora hay otro equipo, los registros del anterior no se volverán a leer: lo suyo se da por terminado.
    for (const [codigo, { registro, ...e }] of this.#activas) if (!vistos.has(codigo) && (v.avisosLeidos.includes(registro) || !perfil.registros.some((r) => r.clave === registro))) {
      this.#activas.delete(codigo)
      eventos.push({ ...e, activo: false })
    }
    return eventos
  }
}

/** Apagón: la tensión de red cae casi a cero en dos lecturas seguidas. Sin dato no se opina. */
export class VigiaRed {
  #hay: boolean | null
  #seguidas = 0
  /** `hay`: lo último que se contó. Falso si hay un apagón sin terminar. */
  constructor(hay: boolean | null = null) { this.#hay = hay }
  revisar(tension: unknown): Evento | null {
    if (typeof tension !== 'number') return null
    const hay = tension > SIN_RED_V
    if (this.#hay === hay) { this.#seguidas = 0; return null }
    if (++this.#seguidas < 2) return null
    const antes = this.#hay
    this.#hay = hay
    this.#seguidas = 0
    return antes === null && hay ? null : { tipo: 'red', codigo: 'sin_red', texto: 'Sin red eléctrica', gravedad: 'aviso', clase: 'red', asunto: 'apagon', activo: !hay }
  }
}
