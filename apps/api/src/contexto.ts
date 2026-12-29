import { AsyncLocalStorage } from 'node:async_hooks'
import { z, ZodError } from 'zod'
import type { Api } from '@electsun/contratos'
import type { Bd } from './bd/conexion.ts'
import type { Config } from './config.ts'
import type { Vivo } from './vivo.ts'
import type { EstadoFunciones } from './funciones.ts'

export interface Ctx {
  bd: Bd
  config: Config
  vivo: Vivo
  ahora(): Date
  /** Desde cuándo atiende este servidor. Lo que un Link calló antes no es cosa suya: no había quien lo oyera. */
  arranque: Date
  /** Publica en MQTT. Solo existe el canal `orden`, y ninguna orden escribe en el inversor. */
  publicar(tema: string, carga: string): Promise<void>
  /** Respuestas de escaneo que se esperan, por id de la orden. */
  /** Hay mensajero: a un teléfono con ficha se le puede despertar. */
  despierta?: boolean
  /** Las funciones en prueba: cuáles están apagadas y cuándo cambiaron. */
  funciones: EstadoFunciones
  esperas: Map<string, { linkId: string; resolver(r: import('@electsun/contratos').MsgRespuesta): void }>
}

/** Quién hace lo que se está atendiendo: la agenda se lo dice a la base para no avisarle de su propio cambio. */
export const autor = new AsyncLocalStorage<string>()

const viejas = new WeakMap<Vivo, Set<string>>()
/** Sistemas a los que les cambió algo que pesa en la salud y aún no se les ha rehecho. */
export function porRehacer(ctx: Ctx): Set<string> {
  let s = viejas.get(ctx.vivo)
  if (!s) viejas.set(ctx.vivo, (s = new Set()))
  return s
}

export class ErrorHttp extends Error {
  estado: number
  codigo: string
  faltan?: { campo: string; texto: string }[]
  /** Lo demás que la respuesta lleva, según el código. */
  mas?: Pick<Api.ErrorApi, 'visita' | 'espera' | 'actual'> | undefined
  constructor(estado: number, codigo: string, mensaje: string, faltan?: { campo: string; texto: string }[], mas?: Pick<Api.ErrorApi, 'visita' | 'espera' | 'actual'>) {
    super(mensaje)
    this.estado = estado
    this.codigo = codigo
    this.faltan = faltan
    this.mas = mas
  }
}
export const noExiste = () => new ErrorHttp(404, 'no_existe', 'No existe.')

/** Lo que llega, con la forma que dice el contrato. */
export const entrada = <T>(esquema: z.ZodType<T> | undefined, dato: unknown): T => {
  if (!esquema) return undefined as T
  try { return esquema.parse(dato) } catch (e) {
    if (!(e instanceof ZodError)) throw e
    throw new ErrorHttp(400, 'datos_invalidos', e.issues.map((i) => `${i.path.join('.') || 'cuerpo'}: ${i.message}`).join('; ').slice(0, 500))
  }
}
