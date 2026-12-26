import { z } from 'zod'
import { AsuntoAviso, ClaseAviso } from './perfil.ts'

/**
 * Mensajes entre el Electsun Link y el servidor, en JSON sobre MQTT.
 *
 *   electsun/v1/{linkId}/estado       Link → servidor   retenido, con última voluntad
 *   electsun/v1/{linkId}/equipo       Link → servidor   retenido: qué hay conectado
 *   electsun/v1/{linkId}/telemetria   Link → servidor   QoS 0 en vivo, QoS 1 al reenviar lo guardado
 *   electsun/v1/{linkId}/evento       Link → servidor   QoS 1
 *   electsun/v1/{linkId}/respuesta    Link → servidor   QoS 1
 *   electsun/v1/{linkId}/orden        servidor → Link   QoS 1. No existe ninguna orden de escritura al inversor.
 *
 * El Link se identifica con usuario = linkId y su clave propia; solo puede usar su rama.
 */
export const TEMA = 'electsun/v1'
export const tema = (linkId: string, canal: 'estado' | 'equipo' | 'telemetria' | 'evento' | 'respuesta' | 'orden') =>
  `${TEMA}/${linkId}/${canal}`

export const LinkId = z.string().regex(/^EL-[A-Z0-9]{4}-[A-Z0-9]{4}$/)
const ts = z.iso.datetime()
const sobre = { v: z.literal(1), ts }

/** De dónde salen los datos. La app avisa siempre que no sea `real`. */
export const Origen = z.enum(['real', 'emulado', 'grabado'])
export const Valor = z.union([z.number(), z.string()])

export const MsgEstado = z.strictObject({
  ...sobre,
  enLinea: z.boolean(),
  firmware: z.string().optional(),
  /** El inversor no contesta porque es de noche y así está previsto en su perfil. No es una avería. */
  inversorDormido: z.boolean().optional(),
  plataforma: z.enum(['linux', 'esp32']).optional(),
  ip: z.string().optional(),
  /** dBm */
  senal: z.number().optional(),
  enCola: z.int().min(0).optional(),
})

export const MsgEquipo = z.strictObject({
  ...sobre,
  origen: Origen,
  perfil: z.string().nullable(),
  perfilVersion: z.string().nullable(),
  marca: z.string().nullable(),
  modelo: z.string().nullable(),
  serie: z.string().nullable(),
  firmware: z.string().nullable(),
  puerto: z.strictObject({ baudios: z.int(), paridad: z.string(), idModbus: z.int() }).nullable(),
  /** Puntos de cada perfil probado, para poder explicar la elección. */
  candidatos: z.array(z.strictObject({ perfil: z.string(), puntos: z.int() })).default([]),
})

export const MsgTelemetria = z.strictObject({
  ...sobre,
  seq: z.int().min(0),
  origen: Origen,
  /** Solo lo que se leyó. Lo que falta no se manda; nunca se rellena con cero. */
  valores: z.record(z.string(), Valor),
  /** Claves que se intentaron leer y fallaron en esta vuelta. */
  fallidas: z.array(z.string()).default([]),
})

export const MsgEvento = z.strictObject({
  ...sobre,
  tipo: z.enum(['alarma', 'falla', 'comunicacion', 'red', 'sistema']),
  codigo: z.string(),
  texto: z.string(),
  gravedad: z.enum(['info', 'aviso', 'critica']),
  /** Sale del perfil del equipo, no se adivina por el texto. */
  clase: ClaseAviso.default('equipo'),
  asunto: AsuntoAviso.default('otro'),
  activo: z.boolean(),
  /** El Link vuelve a contar algo que sigue activo, con la hora en que empezó. Nunca sale de su cola. */
  repetido: z.boolean().optional(),
})

export const MsgOrden = z.discriminatedUnion('orden', [
  z.strictObject({ ...sobre, id: z.uuid(), orden: z.literal('identificar') }),
  z.strictObject({ ...sobre, id: z.uuid(), orden: z.literal('escaneo_profundo') }),
  z.strictObject({ ...sobre, id: z.uuid(), orden: z.literal('ritmo'), segundos: z.int().min(2).max(300) }),
])

export const MsgRespuesta = z.strictObject({
  ...sobre,
  id: z.uuid(),
  ok: z.boolean(),
  error: z.string().optional(),
  /** En `escaneo_profundo`: todo lo legible, incluida la configuración. */
  valores: z.record(z.string(), Valor).optional(),
  fallidas: z.array(z.string()).optional(),
  duracionMs: z.int().optional(),
})

export type MsgEstado = z.infer<typeof MsgEstado>
export type MsgEquipo = z.infer<typeof MsgEquipo>
export type MsgTelemetria = z.infer<typeof MsgTelemetria>
export type MsgEvento = z.infer<typeof MsgEvento>
export type MsgOrden = z.infer<typeof MsgOrden>
export type MsgRespuesta = z.infer<typeof MsgRespuesta>
