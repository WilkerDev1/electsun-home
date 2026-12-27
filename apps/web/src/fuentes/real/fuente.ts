import type { Api, NombreApi as NombreRuta, RUTAS, Salida } from '@electsun/contratos'

type R<N extends NombreRuta> = (typeof RUTAS)[N]
type De<N extends NombreRuta, K extends string> = R<N> extends Record<K, { _zod: { input: infer I } }> ? I : undefined
export interface Peticion<N extends NombreRuta> { id?: string; consulta?: De<N, 'consulta'>; entrada?: De<N, 'entrada'>; /** Para dejar de esperarla. */ senal?: AbortSignal }

export type Aviso =
  | { event: 'lectura'; data: Api.Lectura }
  | { event: 'situacion'; data: Api.Situacion }
  | { event: 'alerta'; data: Api.Alerta }
  | { event: 'monitoreo'; data: Api.Monitoreo | null }

export interface FotoNueva { uri: string; tipo: Api.Foto['tipo']; rotulo: string; campo: string; clienteId: string; /** Cuándo se hizo. */ tomada?: string }

/** La foto de una pieza o de una placa, sin visita. `lecturaId`: la lectura del medidor que enseña. */
export interface FotoPiezaNueva { uri: string; pieza: string; que: Api.QueFoto; rotulo: string; clienteId: string; tomada: string; lecturaId?: string }

/** Un papel del sistema: el archivo tal como se eligió. Repetir el mismo `clienteId` no lo sube dos veces. */
export interface DocumentoNuevo { archivo: Blob; nombreArchivo: string; nombre: string; tipo: Api.Documento['tipo']; ve: Api.Documento['ve']; clienteId: string }

/** De dónde salen los datos. Las pantallas solo conocen esto. */
export interface Fuente {
  demo: boolean
  pedir<N extends NombreRuta>(nombre: N, p?: Peticion<N>): Promise<Salida<N>>
  /** Única ruta que no va en JSON. Repetir el mismo `clienteId` no duplica. */
  subirFoto(visitaId: string, f: FotoNueva, senal?: AbortSignal): Promise<Api.Foto>
  subirFotoPieza(sistemaId: string, f: FotoPiezaNueva, senal?: AbortSignal): Promise<Api.FotoPieza>
  subirDocumento(sistemaId: string, f: DocumentoNuevo, senal?: AbortSignal): Promise<Api.Documento>
  /** «Algo va mal». `foto` se pide ya tomada la sesión; si no está, sube sin ella. Repetir el mismo `clienteId` no lo apunta dos veces. */
  contarProblema(datos: Api.NuevoProblema, foto: (() => Promise<Blob | null>) | null, senal?: AbortSignal): Promise<{ id: string }>
  /** Cómo pintar una foto de la API: en nativo hace falta la sesión en la cabecera. */
  foto(url: string): { uri: string; headers?: Record<string, string> }
  /** Vivo por SSE. Devuelve cómo dejar de escuchar. */
  escuchar(sistemaId: string, alLlegar: (a: Aviso) => void): () => void
  ponerToken(t: string | null): void
  /** Avisa cuando el servidor deja de aceptar la sesión en uso. */
  alVencer(f: () => void): void
  /** Cierra en el servidor una sesión que ya no se usa aquí, sin tocar la actual. */
  cerrarSesion(token: string): Promise<void>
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

/** El correo del cliente nuevo ya es de alguien que no atiendes: el mensaje del servidor, para ponerlo junto al campo. */
export const correoAjeno = (e: unknown) => (e instanceof ErrorDatos && e.codigo === 'correo_con_cuenta' ? e.message : null)
