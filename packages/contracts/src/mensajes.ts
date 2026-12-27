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

/** La dirección Modbus de un inversor. Solo se manda cuando el Link lee varios en el mismo cable: dice de cuál es el mensaje. */
export const IdModbus = z.int().min(1).max(247)
const deCual = { idModbus: IdModbus.optional() }

/** De dónde salen los datos. La app avisa siempre que no sea `real`. */
export const Origen = z.enum(['real', 'emulado', 'grabado'])
export const Valor = z.union([z.number(), z.string()])

/** En qué anda el Link con el inversor. */
export const FaseLink = z.enum([
  'arrancando', 'sin_adaptador',
  /** Escucha antes de preguntar, para no estorbar. */
  'oyendo',
  /** Otro equipo usa el cable, o hay ruido: no pregunta. */
  'cable_ocupado',
  'buscando', 'leyendo', 'no_contesta', 'dormido',
  /** Contesta, pero no hay perfil para entenderlo. */
  'desconocido',
])
/** Cómo habla el Link con el inversor. `red`: un adaptador Modbus TCP o un inversor en la red local. */
export const ViaInversor = z.enum(['bluetooth', 'rs485', 'red'])
/** Por dónde sale a internet. */
export const SalidaInternet = z.enum(['ethernet', 'wifi', 'movil', 'otra'])

export const MsgEstado = z.strictObject({
  ...sobre,
  enLinea: z.boolean(),
  firmware: z.string().optional(),
  /** El inversor no contesta porque es de noche y así está previsto en su perfil. No es una avería. */
  inversorDormido: z.boolean().optional(),
  plataforma: z.enum(['linux', 'esp32']).optional(),
  ip: z.string().optional(),
  /** dBm. Solo si el equipo la da: lo que no, no se manda. */
  senal: z.number().optional(),
  enCola: z.int().min(0).optional(),
  red: SalidaInternet.optional(),
  fase: FaseLink.optional(),
  /** Segundos entre lecturas. */
  ritmoS: z.number().positive().max(3600).optional(),
  via: ViaInversor.optional(),
  /** El puerto por el que habla con el inversor y el chip del adaptador. */
  adaptador: z.strictObject({ puerto: z.string().max(200), chip: z.string().max(100).nullable() }).optional(),
  /** Desde que arrancó. `ilegibles`: llegaron bytes que no se entienden, o de otro equipo. */
  lecturas: z.strictObject({ buenas: z.int().min(0), fallidas: z.int().min(0), ilegibles: z.int().min(0) }).optional(),
  arrancado: ts.optional(),
  /** Lo que tardó la última lectura completa. */
  respuestaMs: z.int().min(0).optional(),
  otroEquipo: z.boolean().optional(),
  /** Las direcciones que lee, solo si son varias. */
  inversores: z.array(IdModbus).min(2).max(32).optional(),
})

export const MsgEquipo = z.strictObject({
  ...sobre,
  ...deCual,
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
  ...deCual,
  seq: z.int().min(0),
  origen: Origen,
  /** Solo lo que se leyó. Lo que falta no se manda; nunca se rellena con cero. */
  valores: z.record(z.string(), Valor),
  /** Claves que se intentaron leer y fallaron en esta vuelta. */
  fallidas: z.array(z.string()).default([]),
})

export const MsgEvento = z.strictObject({
  ...sobre,
  ...deCual,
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
  /** `forzar`: vuelve a buscar aunque lo que hay siga contestando (lo pide un técnico, no el alta). Solo lee. */
  z.strictObject({ ...sobre, id: z.uuid(), orden: z.literal('identificar'), forzar: z.boolean().optional() }),
  /** `idModbus`: a cuál, cuando lee varios. Sin decirlo, al primero. */
  z.strictObject({ ...sobre, ...deCual, id: z.uuid(), orden: z.literal('escaneo_profundo') }),
  z.strictObject({ ...sobre, id: z.uuid(), orden: z.literal('ritmo'), segundos: z.int().min(2).max(300) }),
])

export const MsgRespuesta = z.strictObject({
  ...sobre,
  ...deCual,
  id: z.uuid(),
  ok: z.boolean(),
  error: z.string().optional(),
  /** En `escaneo_profundo`: todo lo legible, incluida la configuración. */
  valores: z.record(z.string(), Valor).optional(),
  fallidas: z.array(z.string()).optional(),
  duracionMs: z.int().optional(),
})

export type FaseLink = z.infer<typeof FaseLink>
export type SalidaInternet = z.infer<typeof SalidaInternet>
export type ViaInversor = z.infer<typeof ViaInversor>
export type MsgEstado = z.infer<typeof MsgEstado>
export type MsgEquipo = z.infer<typeof MsgEquipo>
export type MsgTelemetria = z.infer<typeof MsgTelemetria>
export type MsgEvento = z.infer<typeof MsgEvento>
export type MsgOrden = z.infer<typeof MsgOrden>
export type MsgRespuesta = z.infer<typeof MsgRespuesta>
