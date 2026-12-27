/** Los clientes de la oficina: a quién llamar, si entra a la app y todo lo suyo en una respuesta. */
import { z } from 'zod'
import { Cotizacion, EntradaCotizacion, LineasCotizacion, NotaCotizacion } from './api.ts'
import { Flota, SistemaFlota } from './analisis.ts'
import { AccesoCliente, Cobros, Debe, FilaCotizacion, FilaFactura, FilaSolicitud, FilaVisita, PaginaCotizaciones } from './listas.ts'

const id = z.uuid()
const ts = z.iso.datetime()
const dia = z.iso.date()

export const ContactoCliente = z.strictObject({
  /** El del principal es el mismo del cliente. */
  id,
  nombre: z.string(),
  /** Para qué se le llama: «Pagos», «Abre la puerta». */
  que: z.string().nullable(),
  telefono: z.string().nullable(),
  /** El del principal es con el que se entra a la app. */
  correo: z.string().nullable(),
  /** Si es quien atiende en uno de sus sistemas. */
  sistemaId: id.nullable(),
  principal: z.boolean(),
})
const EntradaContacto = z.strictObject({
  /** El que ya tenía. Sin él, es nuevo. */
  id: id.optional(),
  nombre: z.string().trim().min(2).max(120),
  que: z.string().trim().max(80).nullable().default(null),
  telefono: z.string().trim().max(40).nullable().default(null),
  correo: z.email().max(200).nullable().default(null),
  sistemaId: id.nullable().default(null),
})
/** La lista entera; el primero es el principal. */
const Contactos = z.array(EntradaContacto).min(1).max(20)

export const EntradaCliente = z.strictObject({
  nombre: z.string().trim().min(2).max(120),
  /** Desde cuándo es cliente. Si no se dice, desde hoy. */
  desde: dia.optional(),
  /** Si no se dan, el principal es el propio cliente, sin teléfono ni correo. */
  contactos: Contactos.optional(),
})
/** Solo cambia lo que se manda. De `contactos` va la lista entera: el que falte, se quita. */
export const EditarCliente = z.strictObject({ nombre: EntradaCliente.shape.nombre.optional(), desde: dia.nullable().optional(), contactos: Contactos.optional() })
  .refine((x) => Object.values(x).some((v) => v !== undefined), 'No hay nada que cambiar.')

/** A quien todavía no tiene sistema, o a uno de los suyos sin que haya un hallazgo. */
export const EntradaCotizacionCliente = EntradaCotizacion.extend({
  motivo: z.string().trim().min(3).max(200),
  /** Uno suyo. Sin él, la cotización es del cliente. */
  sistemaId: id.nullable().default(null),
  /** Si no se dice, dentro de 30 días. */
  vence: dia.optional(),
})
/** Corregir un borrador: solo cambia lo que se manda. Cambiar la moneda no convierte los precios. */
export const EditarCotizacion = z.strictObject({
  motivo: EntradaCotizacionCliente.shape.motivo.optional(),
  moneda: z.enum(['DOP', 'USD']).optional(),
  lineas: LineasCotizacion.optional(),
  vence: dia.optional(),
  /** Vacía o nula: se quita. */
  nota: NotaCotizacion.nullable().optional(),
  duracionMin: EntradaCotizacion.shape.duracionMin.unwrap().nullable().optional(),
}).refine((x) => Object.values(x).some((v) => v !== undefined), 'No hay nada que cambiar.')
/** Como `Cotizacion`, y además las que son de un cliente que aún no tiene sistema. */
export const CotizacionCliente = Cotizacion.extend({ sistemaId: id.nullable(), clienteId: id })
export const FilaCotizacionTodas = FilaCotizacion.extend({
  /** Nulo: es para quien aún no tiene sistema, o no se ha dicho cuál. */
  sistemaId: id.nullable(), sistema: z.string().nullable(), clienteId: id,
})
export const PaginaCotizacionesTodas = PaginaCotizaciones.extend({ filas: z.array(FilaCotizacionTodas) })

export const SistemaDeCliente = SistemaFlota.extend({
  instalado: dia.nullable(),
  /** La última que se cerró. */
  ultimaVisita: ts.nullable(),
  /** La primera por hacer. */
  proximaVisita: z.strictObject({ id, programada: ts, tecnico: z.string().nullable() }).nullable(),
  /** Al técnico, nulo. */
  debe: z.array(Debe).nullable(),
})

export const FichaCliente = z.strictObject({
  ts,
  id,
  nombre: z.string(),
  /** Lo anotado o, si es antes, la primera instalación. Nulo: no se sabe. */
  desde: dia.nullable(),
  /** El principal primero. */
  contactos: z.array(ContactoCliente).min(1),
  acceso: AccesoCliente,
  /** Los suyos. A un técnico, solo los que atiende. */
  sistemas: z.array(SistemaDeCliente),
  potenciaKwp: z.number().nullable(),
  alertas: Flota.shape.alertas,
  vencimientos: Flota.shape.vencimientos,
  /** Las últimas 100, de la más nueva a la más vieja. Las demás, en `/listas/visitas?cliente=`. */
  visitas: z.array(FilaVisita),
  /** Las últimas 100. Al técnico, nulo, como todo lo de dinero. */
  cotizaciones: z.array(FilaCotizacionTodas).nullable(),
  /** Todas las que debe y, de las demás, las últimas hasta 100. */
  facturas: z.array(FilaFactura).nullable(),
  /** Las últimas 100. */
  solicitudes: z.array(FilaSolicitud),
  /** Lo que debe y lo cobrado mes a mes, por moneda. */
  cobros: Cobros.nullable(),
  debe: z.array(Debe).nullable(),
  /** Cuántas hay en total de cada cosa. */
  totales: z.strictObject({ visitas: z.int(), cotizaciones: z.int().nullable(), facturas: z.int().nullable(), solicitudes: z.int() }),
})

type S<T extends z.ZodType> = z.infer<T>
export type ContactoCliente = S<typeof ContactoCliente>
export type EntradaCliente = S<typeof EntradaCliente>
export type EditarCliente = S<typeof EditarCliente>
export type EntradaCotizacionCliente = S<typeof EntradaCotizacionCliente>
export type CotizacionCliente = S<typeof CotizacionCliente>
export type EditarCotizacion = S<typeof EditarCotizacion>
export type FilaCotizacionTodas = S<typeof FilaCotizacionTodas>
export type PaginaCotizacionesTodas = S<typeof PaginaCotizacionesTodas>
export type SistemaDeCliente = S<typeof SistemaDeCliente>
export type FichaCliente = S<typeof FichaCliente>
