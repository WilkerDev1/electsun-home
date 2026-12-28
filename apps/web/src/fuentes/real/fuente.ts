import type { Corte } from '../../ui/reintento.ts'
import type { Api, NombreApi as NombreRuta, RUTAS, Salida } from '@electsun/contratos'

type R<N extends NombreRuta> = (typeof RUTAS)[N]
type De<N extends NombreRuta, K extends string> = R<N> extends Record<K, { _zod: { input: infer I } }> ? I : undefined
export interface Peticion<N extends NombreRuta> { id?: string; consulta?: De<N, 'consulta'>; entrada?: De<N, 'entrada'>; /** Para dejar de esperarla. */ senal?: AbortSignal }

export type Aviso =
  | { event: 'lectura'; data: Api.Lectura }
  | { event: 'situacion'; data: Api.Situacion }
  | { event: 'alerta'; data: Api.Alerta }
  | { event: 'monitoreo'; data: Api.Monitoreo | null }
  | { event: 'funciones'; data: Api.Funciones }

export interface FotoNueva { uri: string; tipo: Api.Foto['tipo']; rotulo: string; campo: string; clienteId: string; /** Cuándo se hizo. */ tomada?: string }

/** La foto de una pieza o de una placa, sin visita. `lecturaId`: la lectura del medidor que enseña. */
export interface FotoPiezaNueva { uri: string; pieza: string; que: Api.QueFoto; rotulo: string; clienteId: string; tomada: string; lecturaId?: string }

/** Un papel del sistema: el archivo tal como se eligió. Repetir el mismo `clienteId` no lo sube dos veces. */
interface DocumentoNuevo { archivo: Blob; nombreArchivo: string; nombre: string; tipo: Api.Documento['tipo']; ve: Api.Documento['ve']; clienteId: string }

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
  /** Segundos hasta que el servidor deje probar otra vez, si lo dijo. */
  readonly espera: number | null
  constructor(estado: number, codigo: string, mensaje: string, faltan: { campo: string; texto: string }[] = [], espera: number | null = null) {
    super(mensaje)
    this.estado = estado; this.codigo = codigo; this.faltan = faltan; this.espera = espera
  }
}

/** Lo contesta quien va delante del servidor (el túnel, Cloudflare) o el de respaldo mientras espera: Electsun no está atendiendo. */
const SIN_SERVICIO = 'sin_servicio'
const nadieAtiende = (estado: number) => (estado >= 502 && estado <= 504) || (estado >= 520 && estado <= 530)
/** Una respuesta mala, ya como error. Un 5xx sin nuestro código (una página en HTML) tampoco es de la API. */
/** Lo que se le dice a quien lo pidió cuando algo no entra. */
export const porque = (e: unknown): string => (e instanceof ErrorDatos && e.estado === 0 ? 'Hace falta señal para esto.' : e instanceof Error ? e.message : 'No se pudo. Prueba otra vez.')
export function errorDe(estado: number, cuerpo: { codigo?: string; mensaje?: string; faltan?: { campo: string; texto: string }[]; espera?: number } | null, despues: string | null = null): ErrorDatos {
  if (nadieAtiende(estado) || (estado >= 500 && !cuerpo?.codigo)) return new ErrorDatos(estado, SIN_SERVICIO, 'Electsun no responde. Prueba en un rato.')
  const espera = cuerpo?.espera ?? Number(despues ?? NaN)
  return new ErrorDatos(estado, cuerpo?.codigo ?? 'error', cuerpo?.mensaje ?? (estado === 429 ? 'Demasiadas peticiones. Prueba en unos minutos.' : 'Algo falló en el servidor.'), cuerpo?.faltan, espera > 0 ? espera : null)
}
/** Quién falla, si es que no se llegó a hablar con Electsun. Un «no» de la API, o un fallo suyo en una sola cosa, no es un corte. */
export const corteDe = (e: unknown): Corte | null => (!(e instanceof ErrorDatos) ? null : e.estado === 0 ? 'internet' : e.codigo === SIN_SERVICIO ? 'servidor' : null)

/** El correo del cliente nuevo ya es de alguien que no atiendes: el mensaje del servidor, para ponerlo junto al campo. */
export const correoAjeno = (e: unknown) => (e instanceof ErrorDatos && e.codigo === 'correo_con_cuenta' ? e.message : null)
