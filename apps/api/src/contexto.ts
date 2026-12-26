import type { Bd } from './bd/conexion.ts'
import type { Config } from './config.ts'
import type { Vivo } from './vivo.ts'

export interface Ctx {
  bd: Bd
  config: Config
  vivo: Vivo
  ahora(): Date
  /** Publica en MQTT. Solo existe el canal `orden`, y ninguna orden escribe en el inversor. */
  publicar(tema: string, carga: string): Promise<void>
  /** Respuestas de escaneo que se esperan, por id de la orden. */
  esperas: Map<string, { linkId: string; resolver(r: import('@electsun/contratos').MsgRespuesta): void }>
}

export class ErrorHttp extends Error {
  estado: number
  codigo: string
  faltan?: { campo: string; texto: string }[]
  constructor(estado: number, codigo: string, mensaje: string, faltan?: { campo: string; texto: string }[]) {
    super(mensaje)
    this.estado = estado
    this.codigo = codigo
    this.faltan = faltan
  }
}
export const noExiste = () => new ErrorHttp(404, 'no_existe', 'No existe.')
