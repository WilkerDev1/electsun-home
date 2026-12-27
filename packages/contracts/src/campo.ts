/**
 * Lo que el técnico va dejando en la visita y no es una respuesta de la hoja: cómo cortó la corriente, notas, dibujos, la
 * firma. Cada dato tiene su clave y su hora: dos aparatos no se pisan, y lo que llega tarde de una cola no borra lo nuevo.
 */
import { z } from 'zod'

const ts = z.iso.datetime()
/** El identificador de un breaker, un puesto, una pieza… Lo pone la app; aquí solo se guarda. */
const clave = z.string().regex(/^[\w#:-]{1,80}$/)
const por = <T extends z.ZodType>(valor: T) => z.record(clave, valor)
/** Lo que se manda: solo lo que cambia. Nulo quita ese dato. */
const cambia = <T extends z.ZodType>(valor: T) => z.record(clave, valor.nullable()).optional()

export const TOPES_CAMPO = {
  /** Lo que ocupa un dato: una nota, los trazos de una foto, la firma. */
  dato: 200 * 1024,
  /** Lo de toda la visita. */
  visita: 2 * 1024 * 1024,
  /** Claves en una visita. */
  claves: 600,
} as const

/** Un trazo de SVG: solo órdenes y números, para poder pintarlo sin mirarlo dos veces. */
const Dibujo = z.string().min(1).max(60_000).regex(/^[MmLlHhVvCcSsQqTtAaZz0-9eE\s.,+-]+$/)
export const Trazo = z.union([Dibujo, z.strictObject({ d: Dibujo, fino: z.literal(true) })])
const Trazos = z.array(Trazo).max(600)

/** Una lectura del multímetro. `sesion`: desde qué entrada a la visita se midió. */
export const PruebaCorte = z.discriminatedUnion('q', [
  z.strictObject({ q: z.literal('vivo'), ok: z.boolean(), cuando: ts, sesion: z.string().max(80).optional() }),
  z.strictObject({ q: z.literal('mide'), en: clave, v: z.number(), cuando: ts, sesion: z.string().max(80).optional() }),
])
export const PropuestaCampo = z.strictObject({ tipo: z.enum(['mejora', 'expansion']), que: z.string().trim().min(1).max(200), n: z.int().min(1).max(999), por: z.string().max(1000) })
/** `trazos`: en una caja de 200 × 80. Si quien recibe no estaba, se dice; no se inventa una firma. */
export const Firma = z.union([
  z.strictObject({ trazos: Trazos.min(1), nombre: z.string().trim().min(1).max(120), cuando: ts }),
  z.strictObject({ ausente: z.literal(true), cuando: ts }),
])

const Nota = z.string().max(4000), Gastadas = z.number().min(0).max(9999)
/** Los minutos que dice la etiqueta del inversor. */
const Espera = z.number().min(0).max(1440)
/** Se deja apagado a propósito, y por qué. */
const Apagado = z.string().trim().min(1).max(500)
/** El paso o el puesto donde se quedó. */
const PasoActual = z.string().trim().min(1).max(80)

/** Lo que hay guardado. Lo que nadie ha anotado no sale, o sale nulo. */
export const CampoVisita = z.strictObject({
  paso: PasoActual.nullable(),
  corte: z.strictObject({
    /** Cuándo se hizo cada paso previo, se abrió o se volvió a cerrar cada breaker, y se confirmó cada cosa antes de abrir. */
    previo: por(ts), abierto: por(ts), cerrado: por(ts), seguro: por(ts),
    /** Cada prueba con su identificador: dos aparatos suman las suyas. */
    pruebas: por(PruebaCorte),
    esperaMin: Espera.nullable(), apagado: Apagado.nullable(),
  }),
  /** Lo escrito en cada puesto. */
  notas: por(Nota),
  /** Lo mismo, a mano: en una caja de 160 × 100. Son internas, como las escritas: al cliente no le llegan. */
  manos: por(Trazos),
  /** Lo marcado encima de cada foto, por su `id`: 100 de ancho y, de alto, lo que mida en proporción. */
  marcas: por(Trazos),
  /** Cuántas se gastaron de cada una. */
  piezas: por(Gastadas),
  /** Solo al cliente, que no recibe `llevar`: cómo se llama cada una de `piezas`. */
  piezasNombres: por(z.string()).optional(),
  propuestas: por(PropuestaCampo),
  firma: Firma.nullable(),
  /** De cuándo es cada dato: `notas.tablero`, `corte.abierto.b1`, `firma`… Al cliente no le llega. */
  cuando: z.record(z.string(), ts).nullable(),
  /** Bytes. */
  ocupa: z.int(),
  tope: z.int(),
})

/** Solo lo que cambia. Cada clave se mezcla por su cuenta: lo que no viene no se toca. */
export const EntradaCampoVisita = z.strictObject({
  /** Cuándo se anotó, con el reloj del aparato. Si ese dato ya tiene algo más nuevo, se queda lo nuevo. */
  hecho: ts,
  paso: PasoActual.nullable().optional(),
  corte: z.strictObject({
    previo: cambia(ts), abierto: cambia(ts), cerrado: cambia(ts), seguro: cambia(ts), pruebas: cambia(PruebaCorte),
    esperaMin: Espera.nullable().optional(), apagado: Apagado.nullable().optional(),
  }).optional(),
  notas: cambia(Nota),
  manos: cambia(Trazos),
  /** Por el `id` de la foto o el `clienteId` con que se subió. */
  marcas: cambia(Trazos),
  piezas: cambia(Gastadas),
  propuestas: cambia(PropuestaCampo),
  firma: Firma.nullable().optional(),
})
export const GuardadoCampo = z.strictObject({
  /** Las claves que quedaron como se mandaron, también si ya lo estaban. */
  guardadas: z.array(z.string()),
  /** Las que ya tenían algo más nuevo: no se tocaron. Con `GET` se ve lo que hay. */
  atrasadas: z.array(z.string()),
  ocupa: z.int(),
  tope: z.int(),
})

export type Trazo = z.infer<typeof Trazo>
export type PruebaCorte = z.infer<typeof PruebaCorte>
export type PropuestaCampo = z.infer<typeof PropuestaCampo>
export type Firma = z.infer<typeof Firma>
export type CampoVisita = z.infer<typeof CampoVisita>
export type EntradaCampoVisita = z.infer<typeof EntradaCampoVisita>
export type GuardadoCampo = z.infer<typeof GuardadoCampo>
