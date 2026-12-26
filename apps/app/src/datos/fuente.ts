import type { Api, NombreRuta, RUTAS, Salida } from '@electsun/contratos'

type R<N extends NombreRuta> = (typeof RUTAS)[N]
type De<N extends NombreRuta, K extends string> = R<N> extends Record<K, { _zod: { input: infer I } }> ? I : undefined
export interface Peticion<N extends NombreRuta> { id?: string; consulta?: De<N, 'consulta'>; entrada?: De<N, 'entrada'> }

export type Aviso =
  | { event: 'lectura'; data: Api.Lectura }
  | { event: 'alerta'; data: Api.Alerta }
  | { event: 'monitoreo'; data: Api.Monitoreo | null }

/** De dónde salen los datos. Las pantallas solo conocen esto. */
export interface Fuente {
  demo: boolean
  pedir<N extends NombreRuta>(nombre: N, p?: Peticion<N>): Promise<Salida<N>>
  /** Vivo por SSE. Devuelve cómo dejar de escuchar. */
  escuchar(sistemaId: string, alLlegar: (a: Aviso) => void): () => void
  ponerToken(t: string | null): void
}

export class ErrorDatos extends Error {
  readonly estado: number
  readonly codigo: string
  readonly faltan: { campo: string; texto: string }[]
  constructor(estado: number, codigo: string, mensaje: string, faltan: { campo: string; texto: string }[] = []) {
    super(mensaje)
    this.estado = estado; this.codigo = codigo; this.faltan = faltan
  }
}
