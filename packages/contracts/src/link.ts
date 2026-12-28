/**
 * El idioma de servicio de un Electsun Link: lo que contesta a quien lo tiene delante (la app de los Link, la consola), sea emulado, un Linux
 * o un ESP32, y viaje por donde viaje. No es el de `mensajes.ts`, que es el del Link con el servidor.
 *
 * Aquí no hay nada que cambie el inversor ni nada que lea un registro suelto. Lo que un Link no sabe hacer no lo anuncia en `sabe`.
 */
import { z } from 'zod'
import { FaseLink, LinkId, MsgEquipo, MsgEvento, Origen, Valor } from './mensajes.ts'

/** Sube solo si algo deja de entenderse. Un campo nuevo no la cambia: quien no lo conoce lo descarta. */
export const CONTRATO_LINK = 1

const ts = z.iso.datetime()
const n = z.number()

/** Cómo va la conversación con el inversor. Lo que no se ha medido va nulo. */
export const EnlaceLink = z.object({
  via: z.enum(['bluetooth', 'cable', 'red']),
  /** Conectado sin cortes desde. Nulo: ahora mismo suelto. */
  desde: ts.nullable(),
  cortes: n,
  /** Lo último medido, con su hora: estando conectado no se puede volver a medir. */
  senal: z.object({ dbm: n, ts }).nullable(),
  /** Desde que arrancó. */
  preguntas: z.object({ hechas: n, contestadas: n, ilegibles: n }),
  /** De los últimos 5 minutos. */
  msPregunta: z.object({ ultimo: n, media: n, peor: n }).nullable(),
  /** Las últimas vueltas, la más nueva al final. */
  reciente: z.array(z.object({ ts, ms: n, hechas: n, contestadas: n })),
})

/** El aparato que hace de Link. Nada que lo identifique, y nulo lo que no pueda medir. */
export const MaquinaLink = z.object({
  arranque: ts,
  cpuPct: n.nullable(),
  tempC: n.nullable(),
  memoria: z.object({ usadaMb: n, totalMb: n }).nullable(),
  discoLibreGb: n.nullable(),
  bateria: z.object({ pct: n, enchufada: z.boolean() }).nullable(),
  red: z.object({ via: z.enum(['wifi', 'cable']), dbm: n.nullable() }).nullable(),
})

/** Lo que contesta a `estado`. Los campos opcionales no los cuenta un Link de antes. */
export const VistaLink = z.object({
  v: z.literal(CONTRATO_LINK),
  /** Su hora al contestar. Las demás se comparan con esta, no con la de quien mira. */
  ts,
  /**
   * `enHora: false`: acaba de encender y aún no sabe qué día es. Sus horas son el tiempo que lleva encendido contado desde 1970: sirven para
   * decir hace cuánto, nunca para poner una hora. Sin este campo, está en hora.
   */
  reloj: z.object({ enHora: z.boolean() }).optional(),
  /** Qué se le puede pedir. Un Link de antes no lo dice: solo se mira. */
  sabe: z.array(z.string().max(40)).max(40).optional(),
  origen: Origen,
  link: LinkId,
  version: z.string(),
  fase: FaseLink,
  /** Desde cuándo está en esa fase. */
  desde: ts,
  /** Lo último que dijo del inversor o del cable, en palabras. */
  dice: z.string().nullable(),
  adaptador: z.object({ ruta: z.string(), chip: z.string().nullable() }).nullable(),
  /**
   * El último que contestó, también mientras se vuelve a buscar: `visto` dice de cuándo es lo suyo y `fase`, si sigue ahí.
   * La serie, solo con sus cuatro últimas cifras.
   */
  equipo: z.object({ ...MsgEquipo.omit({ v: true, ts: true, origen: true }).shape, visto: ts }).nullable(),
  /** Solo en familias que comparten mapa: el modelo exacto, o nulo si no consta, y cómo contarlo («WeCo, modelo sin confirmar»). */
  modelo: z.object({ exacto: z.string().nullable(), texto: z.string() }).optional(),
  /** Mientras busca: lo que va a probar, por orden, y por cuál va (`lista[van]`). `id` nulo: la trama de Luxpower, que no necesita dirección. */
  busqueda: z.object({ van: n, lista: z.array(z.object({ baudios: n, id: n.nullable() })) }).nullable().optional(),
  ritmoS: n,
  servidor: z.object({ conectado: z.boolean(), enCola: n }),
  /** Vueltas de lectura desde que arrancó. */
  vueltas: z.object({ buenas: n, mudas: n, mezcladas: n }),
  ultima: z.object({ ts, ms: n, fallidas: z.array(z.string()), ausentes: z.array(z.string()) }).nullable(),
  /** Lo último que se sabe de cada métrica, con su hora. Lo que no se ha leído no está. */
  valores: z.record(z.string(), z.object({ valor: Valor, ts })),
  /** Lo que sigue activo. */
  avisos: z.array(z.object(MsgEvento.omit({ v: true }).shape)),
  enlace: EnlaceLink.optional(),
  maquina: MaquinaLink.optional(),
})

/** Una trama del cable tal como la enseña el Link, con la serie del inversor ya tapada. El sentido es el del inversor. */
export const TramaLink = z.object({
  ts,
  sentido: z.enum(['rx', 'tx']),
  hex: z.string().regex(/^([0-9a-f]{2})*$/),
  funcion: n,
  direccion: n,
  cantidad: n,
  dialecto: z.enum(['rtu', 'lux', 'tcp']).optional(),
  baudios: n.nullable(),
  nota: z.string().nullable(),
  ms: n.optional(),
})

export type EnlaceLink = z.infer<typeof EnlaceLink>
export type MaquinaLink = z.infer<typeof MaquinaLink>
export type VistaLink = z.infer<typeof VistaLink>
export type TramaLink = z.infer<typeof TramaLink>

/** Lo que el Link sabe contestar hoy. Todo es mirar. */
export const SABE_MIRAR = ['estado', 'perfil', 'vivo'] as const

/** Lo que se le puede decir a un Link, para la ficha del protocolo. Lo previsto está en `docs/banco-link.md` y no se anuncia hasta que exista. */
export const PROTOCOLO_LINK = {
  nombre: 'Electsun Link',
  version: CONTRATO_LINK,
  /** Con quien lo tiene delante. */
  servicio: [
    { que: 'estado', texto: 'Qué hace, qué lee y cómo está' },
    { que: 'perfil', texto: 'El protocolo con que lee el inversor' },
    { que: 'vivo', texto: 'Cada cambio y cada trama, según pasan' },
  ] satisfies { que: (typeof SABE_MIRAR)[number]; texto: string }[],
  /** Con el servidor, por MQTT: `mensajes.ts`. */
  servidor: [
    { que: 'estado', sentido: 'sale', texto: 'Cómo está el Link' },
    { que: 'equipo', sentido: 'sale', texto: 'Qué inversor hay' },
    { que: 'telemetria', sentido: 'sale', texto: 'Lo leído en cada vuelta' },
    { que: 'evento', sentido: 'sale', texto: 'Alarmas y cortes' },
    { que: 'respuesta', sentido: 'sale', texto: 'Resultado de una orden' },
    { que: 'orden', sentido: 'entra', texto: 'Identificar, escaneo profundo y ritmo' },
  ],
} as const
