import type { MsgEquipo, MsgEvento, Perfil } from '@electsun/contratos'
import { abridor, type Actividad, adaptadores, AJUSTES, buscar, type Direccion, ErrorModbus, esDeRed, type Hallazgo, LectorPerfil, Maestro, oirCable, type OpcionesBusqueda, type OpcionesCable, reconocer, type Recordado, reencontrar, sigueSiendo, type Transporte, SIN_RED_V, type Vuelta } from '@electsun/modbus'
import { deModelo, type Modelo } from '@electsun/perfiles'

export type Evento = Omit<MsgEvento, 'v' | 'ts'>
export type EquipoLeido = Omit<MsgEquipo, 'v' | 'ts' | 'origen'>

const texto = (x: unknown) => (typeof x === 'string' ? x : null)

/**
 * El adaptador más probable. El número de ttyUSB cambia al reenchufar, por eso se busca cada vez.
 * El Link va solo: no prueba suerte con un USB que podría ser un módem o una placa. Ese hay que dárselo con --puerto.
 */
export function puertoUsb(lista = adaptadores()): { ruta: string | null; dudoso?: string } {
  const a = lista.find((x) => x.conversor)
  return a ? { ruta: a.ruta } : { ruta: null, ...(lista[0] && { dudoso: `${lista[0].ruta} (${lista[0].chip})` }) }
}

/** Oye el cable sin transmitir: hablar encima de otro equipo estropea lo suyo y lo nuestro. Por red no hay nada que oír. */
export async function oir(destino: string, conocida: Direccion | null, ms: number, senal: AbortSignal): Promise<Actividad> {
  if (!ms || esDeRed(destino)) return 'silencio'
  const primera = conocida?.ajustes ?? AJUSTES
  return oirCable(abridor(destino, { soloEscucha: true }), [primera, ...[9600, 19200, 115200].filter((b) => b !== primera.baudios).map((baudios) => ({ ...AJUSTES, baudios }))], ms, senal)
}

/** Un inversor abierto y reconocido. */
export class Inversor {
  readonly equipo: EquipoLeido
  readonly perfil: Perfil | null
  readonly modelo: Modelo | null
  readonly direccion: Direccion
  readonly #lector: LectorPerfil | null
  readonly #maestro: Maestro
  readonly #t: Transporte
  /** La serie leída al reconocerlo, para saber más tarde si sigue siendo él. */
  readonly #serie: string | null
  /** Lo que solo se lee una vez al conectar. */
  readonly fijos: Vuelta | null
  /** Para volver a dar con él sin empezar de cero. Nulo si no hay perfil o no dice su serie. */
  readonly recordado: Recordado | null

  private constructor(h: Hallazgo, maestro: Maestro, lector: LectorPerfil | null, fijos: Vuelta | null, modelo: Modelo | null) {
    this.#t = h.transporte
    this.#maestro = maestro
    this.#lector = lector
    this.#serie = h.serie
    this.recordado = h.perfil && h.serie ? { perfil: h.perfil.id, serie: h.serie, candidatos: h.puntajes.map((p) => ({ perfil: p.perfil.id, puntos: p.puntos })) } : null
    this.modelo = modelo
    const perfil = this.perfil = modelo?.perfil ?? null
    this.fijos = fijos
    this.direccion = { ajustes: h.ajustes, id: h.id, dialecto: h.dialecto }
    const v = fijos?.valores ?? {}
    const firmware = Object.keys(v).filter((k) => k.startsWith('identidad.firmware')).sort().map((k) => v[k]).join(' ')
    // Un código de tipo que el perfil no conoce no es un nombre de modelo.
    const tipos = Object.values(perfil?.registros.find((r) => r.clave === 'identidad.tipoEquipo')?.enums ?? {})
    this.equipo = {
      perfil: perfil?.id ?? null, perfilVersion: perfil?.version ?? null, marca: perfil?.marca ?? null,
      modelo: texto(v['identidad.modelo']) ?? tipos.find((t) => t === v['identidad.tipoEquipo']) ?? null, serie: texto(v['identidad.serie']) ?? h.serie, firmware: firmware || null,
      puerto: { baudios: h.ajustes.baudios, paridad: h.ajustes.paridad, idModbus: h.id },
      // Los de su familia comparten pruebas: no son una alternativa.
      candidatos: h.puntajes.filter((p) => p.perfil.id === perfil?.id || !perfil || (p.perfil.hereda ?? p.perfil.id) !== (perfil.hereda ?? perfil.id)).map((p) => ({ perfil: p.perfil.id, puntos: p.puntos })),
    }
  }

  static async conectar(destino: string, perfiles: readonly Perfil[], conocida: Direccion | null, senal: AbortSignal, o: OpcionesCable, busqueda: Pick<OpcionesBusqueda, 'ids' | 'otrosIds' | 'alListar' | 'alProbar' | 'recordado'> = {}): Promise<Inversor | null> {
    const { hallazgo: h } = await buscar(abridor(destino, o), { ...busqueda, perfiles, red: esDeRed(destino), senal, ...(conocida && { conocida }) })
    if (!h) return null
    try {
      const c = h.perfil?.comunicacion
      const m = new Maestro(h.transporte, { dialecto: h.dialecto, ...(c && { pausaMs: c.pausaMs, esperaMs: c.esperaMs }) })
      return await Inversor.#armar(h, m, perfiles)
    } catch (e) { await h.transporte.cerrar(); throw e }
  }

  static async #armar(h: Hallazgo, m: Maestro, perfiles: readonly Perfil[]): Promise<Inversor> {
    if (!h.perfil) return new Inversor(h, m, null, null, null)
    const fijos = await new LectorPerfil(m, h.perfil, h.id).leer('unica'), modelo = deModelo(perfiles, h.perfil, fijos.valores)
    return new Inversor(h, m, new LectorPerfil(m, modelo.perfil, h.id), fijos, modelo)
  }

  /**
   * Otro inversor en el mismo cable que `de`: comparten puerto y turno, así que nunca se pregunta a dos a la vez.
   * Primero una sola pregunta corta: si no asoma nadie, se vuelve enseguida para no hacer esperar a los demás. Solo lee.
   */
  static async enElMismoCable(de: Inversor, id: number, perfiles: readonly Perfil[], senal: AbortSignal, recordado: Recordado | null = null): Promise<Inversor | null> {
    const m = de.#maestro, sonda = de.perfil?.identificacion.pruebas.find((p) => p.puntos > 0 && p.regla.tipo !== 'excepcion')
    m.esperaMs = Math.min(de.perfil?.comunicacion.esperaMs ?? 600, 600)
    m.reintentos = 0
    const asoma = await m.leer(sonda ? { id, funcion: sonda.funcion, direccion: sonda.direccion, cantidad: sonda.cantidad } : { id, funcion: 3, direccion: 0, cantidad: 1 }).then(
      () => true,
      (e: unknown) => { if (!(e instanceof ErrorModbus) || e.fallo === 'cerrado') throw e; return e.fallo === 'excepcion' })
    if (!asoma) return null
    const d = { ajustes: de.direccion.ajustes, id, dialecto: de.direccion.dialecto }
    const h = (recordado && await reencontrar(m, d, recordado, perfiles)) ?? await reconocer(m, d, perfiles, senal)
    return Inversor.#armar(h, m, perfiles)
  }

  /**
   * Antes de preguntarle, cuando el cable es de varios: cada uno con sus tiempos. `sinInsistir`: la vez anterior calló,
   * y repetir la pregunta solo haría esperar a los demás.
   */
  turno(sinInsistir: boolean): void {
    const c = this.perfil?.comunicacion
    if (c) { this.#maestro.pausaMs = c.pausaMs; this.#maestro.esperaMs = c.esperaMs }
    this.#maestro.reintentos = sinInsistir ? 0 : 1
  }

  async leer(...ritmos: Parameters<LectorPerfil['leer']>): Promise<Vuelta> {
    if (!this.#lector) throw new Error('No conozco este equipo: no hay perfil para leerlo')
    return this.#lector.leer(...ritmos)
  }
  /** false: en la misma dirección contesta otra cosa. null: no se pudo saber. */
  esElMismo(): Promise<boolean | null> {
    return this.perfil ? sigueSiendo(this.#maestro, this.direccion.id, this.perfil, this.#serie) : Promise.resolve(null)
  }
  /** Cuántas tramas de otro equipo se han colado. Si sube durante una vuelta, esa vuelta no es de fiar. */
  get ajenas() { return this.#maestro.ajenas }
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
