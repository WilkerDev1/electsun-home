/**
 * Una alerta por dentro: qué fue, qué significa con sus propios números, la curva que lo prueba y las otras veces. Y todo lo
 * que le pasó a un sistema en un rato, para ponerlo en el mismo eje que las gráficas.
 */
import { z } from 'zod'
import { SerieDetalle } from './analisis.ts'
import { Alerta, Gravedad } from './api.ts'

const id = z.uuid()
const ts = z.iso.datetime()
const numero = z.number().nullable()

/** Por dónde va cada cosa en la línea de tiempo. `papeles`: cotizaciones y lo que está por vencer; solo llega si se pide. */
export const Carril = z.enum(['red', 'inversor', 'bateria', 'strings', 'conexion', 'visitas', 'cambios', 'papeles'])
export const Evento = z.strictObject({
  id: z.string(),
  carril: Carril,
  titulo: z.string(),
  desde: ts,
  /** Nulo: sigue, o fue de un momento (`abierto` dice cuál). */
  hasta: ts.nullable(),
  abierto: z.boolean(),
  /** Nula en las visitas y los cambios. */
  gravedad: Gravedad.nullable(),
  /** La ficha que se abre al tocarlo. */
  alertaId: id.nullable(),
  visitaId: id.nullable(),
  /** Lo que lo explica en pocas letras, según quién pregunta: «bajó a 10 %», «3 saltos, hasta 6.2 V». Nulo: no hay nada corto que decir. */
  dato: z.string().nullable(),
})
export const ConsultaEventos = z.strictObject({ desde: ts, hasta: ts, papeles: z.stringbool().optional() })
export const EventosSistema = z.strictObject({
  desde: ts,
  hasta: ts,
  /** Del más antiguo al más reciente. Entra también lo que empezó antes y llega hasta aquí. */
  eventos: z.array(Evento),
  /** Los que no caben, siempre los más antiguos. */
  faltan: z.int(),
})

/** Cuánto pasó cada día desde el principio, sin decir qué: para ver dónde se junta y llegar a una fecha sin pedirlo todo. */
export const ConsultaDiasEventos = z.strictObject({ papeles: z.stringbool().optional() })
export const DiasEventos = z.strictObject({
  /** Lo primero que hay. Nulo: nada. */
  primero: ts.nullable(),
  /** Del más antiguo al más reciente. Cada cosa cuenta una vez, el día en que empezó. */
  dias: z.array(z.strictObject({
    dia: z.iso.date(), carril: Carril, gravedad: Gravedad.nullable(), n: z.int(),
    /** Hasta qué día llegó la más larga. Nulo: ninguna pasó de ese día al siguiente. */
    hasta: z.iso.date().nullable(),
  })),
})

/** La curva de lo que activó una alerta, desde un poco antes hasta un poco después. */
export const PruebaAlerta = z.strictObject({
  desde: ts,
  hasta: ts,
  /** De qué salen los puntos: las lecturas tal como llegaron, o medias de tantos minutos. Nula: de ese rato no queda nada. */
  fuente: z.enum(['lecturas', 'medias']).nullable(),
  cadaMin: numero,
  /** Con varios inversores, de cuál son. */
  inversor: z.string().nullable(),
  series: z.array(SerieDetalle),
  /** Las que fallan, cuando se dibujan junto a las que sirven para comparar. */
  malas: z.array(z.string()),
  /** Lo que se da por normal de lo que se dibuja. `estimada`: nadie anotó la red de la casa y sale de lo que suele medirse. */
  banda: z.strictObject({ min: z.number(), max: z.number(), estimada: z.boolean() }).nullable(),
  /** Lo que se cruzó para que saltara. */
  limite: z.strictObject({ valor: z.number(), nombre: z.string() }).nullable(),
  /** Las lecturas de las que habla el texto. */
  puntos: z.array(z.strictObject({ clave: z.string(), ts, valor: z.number() })),
})
export const Rato = z.strictObject({ id, desde: ts, hasta: ts.nullable(), gravedad: Gravedad })
export const FichaAlerta = z.strictObject({
  sistema: z.strictObject({ id, nombre: z.string(), zona: z.string() }),
  alerta: Alerta,
  /** Por dónde va en la línea de tiempo. */
  carril: Carril,
  veces: z.int(),
  /** Cada vez que pasó, si se juntaron varias en la misma alerta. */
  episodios: z.array(z.strictObject({ desde: ts, hasta: ts.nullable() })),
  /** Qué pasó y qué significa, escrito para quien pregunta. */
  significa: z.string(),
  /** `quien`: a quién le toca. `nadie`: no hay nada que hacer. */
  hacer: z.strictObject({ texto: z.string(), quien: z.enum(['nadie', 'cliente', 'oficina', 'tecnico']) }),
  /** Nula: no sale de ninguna lectura (una garantía, el equipo anotado). */
  prueba: PruebaAlerta.nullable(),
  /** Solo para la gente de Electsun: la regla que la activó, su código y los valores exactos. */
  tecnico: z.strictObject({
    regla: z.string(), codigo: z.string(), fabricante: z.string().nullable(),
    valores: z.array(z.strictObject({ que: z.string(), valor: z.string() })),
  }).nullable(),
  /** La misma alerta en los últimos doce meses, sin esta, la más reciente primero. `total`: cuántas hay aunque no quepan. */
  otras: z.strictObject({ cuantas: z.int(), lista: z.array(Rato) }),
})

type S<T extends z.ZodType> = z.output<T>
export type Carril = S<typeof Carril>
export type Evento = S<typeof Evento>
export type EventosSistema = S<typeof EventosSistema>
export type DiasEventos = S<typeof DiasEventos>
export type PruebaAlerta = S<typeof PruebaAlerta>
export type FichaAlerta = S<typeof FichaAlerta>
