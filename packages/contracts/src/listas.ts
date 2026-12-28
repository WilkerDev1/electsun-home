/**
 * Las tablas del escritorio, filtradas, ordenadas y paginadas en el servidor, y el buscador global.
 * Cualquiera se puede pedir como CSV con `formato=csv` (entonces salen todas las filas que pasan el filtro).
 */
import { z } from 'zod'
import { Alerta, Asunto, Cotizacion, EstadoVisita, EquipoInstalado, Factura, Gravedad, Linea, Solicitud, TipoSistema, TipoSolicitud, VisitaResumen } from './api.ts'
import { EstadoFlota, SistemaFlota } from './analisis.ts'

const id = z.uuid()
const ts = z.iso.datetime()
const dia = z.iso.date()

export const Formato = z.enum(['json', 'csv']).default('json')

const comun = {
  /** Texto libre: todas las palabras, sin importar acentos ni mayúsculas. */
  q: z.string().trim().max(100).optional(),
  /** Un campo de la fila; con `-` delante, al revés. Los vacíos van al final en los dos sentidos. */
  orden: z.string().max(40).optional(),
  pagina: z.coerce.number().int().min(1).max(100_000).default(1),
  porPagina: z.coerce.number().int().min(1).max(200).default(25),
  formato: Formato,
}
const texto = z.string().max(80).optional()

export const ConsultaSistemas = z.strictObject({ ...comun, estado: EstadoFlota.optional(), tipo: TipoSistema.optional(), provincia: texto, tecnico: id.optional() })
export const ConsultaClientes = z.strictObject({
  ...comun, provincia: texto, cuenta: z.stringbool().optional(), acceso: z.enum(['entra', 'invitado', 'sin']).optional(),
  /** Los que deben algo desde hace al menos estos días; 0, los que deben algo. */
  debeDias: z.coerce.number().int().min(0).max(10_000).optional(),
  /** Los que tienen algún sistema sin plan vigente. */
  sinPlan: z.stringbool().optional(),
})
export const ConsultaVisitas = z.strictObject({
  ...comun, estado: EstadoVisita.optional(), tipo: VisitaResumen.shape.tipo.optional(), sistema: id.optional(), cliente: id.optional(), tecnico: id.optional(), provincia: texto,
  desde: dia.optional(), hasta: dia.optional(),
})
export const ConsultaAlertas = z.strictObject({
  ...comun, gravedad: Gravedad.optional(), abierta: z.stringbool().optional(), asunto: Asunto.optional(), sistema: id.optional(), desde: dia.optional(), hasta: dia.optional(),
  provincia: texto, tecnico: id.optional(),
  /** Las que empezaron antes de ese momento. */
  antes: z.iso.datetime().optional(),
  /** `false`: sin las de garantías y contratos por vencer, que tienen su propia lista. */
  vencimientos: z.stringbool().optional(),
})
export const ConsultaEquipos = z.strictObject({
  ...comun, tipo: EquipoInstalado.shape.tipo.optional(), marca: texto, sistema: id.optional(), garantia: z.enum(['vigente', 'por_vencer', 'vencida', 'sin_garantia']).optional(),
  /** Los de un modelo del catálogo. */
  catalogo: z.string().max(120).optional(),
})
export const ConsultaCotizaciones = z.strictObject({ ...comun, estado: Cotizacion.shape.estado.optional(), sistema: id.optional(), cliente: id.optional(), desde: dia.optional(), hasta: dia.optional() })
export const ConsultaFacturas = z.strictObject({
  ...comun, estado: Factura.shape.estado.optional(), sistema: id.optional(), cliente: id.optional(), desde: dia.optional(), hasta: dia.optional(),
  /** Solo para el administrador: ver las anuladas en vez de las que valen. */
  anuladas: z.stringbool().optional(),
})
/** `desde` y `hasta` van por el día en que se pidió. */
export const ConsultaSolicitudes = z.strictObject({
  ...comun, estado: Solicitud.shape.estado.optional(), tipo: TipoSolicitud.optional(), sistema: id.optional(), cliente: id.optional(), desde: dia.optional(), hasta: dia.optional(),
})

/** Para los desplegables: lo que hay entre todo lo que esa cuenta ve, con cuántas filas tiene cada valor. */
const Opciones = z.record(z.string(), z.array(z.strictObject({ valor: z.string(), etiqueta: z.string(), n: z.int() })))
/** `totalFilas`: las que pasan el filtro, no las de esta página. */
const pagina = <T extends z.ZodType>(fila: T) => z.strictObject({ filas: z.array(fila), totalFilas: z.int(), pagina: z.int(), porPagina: z.int(), opciones: Opciones })
/** Lo que suman las filas filtradas, por moneda. */
const Sumas = z.array(z.strictObject({ moneda: z.enum(['DOP', 'USD']), total: z.number(), n: z.int() }))

export const FilaSistema = SistemaFlota.extend({ instalado: dia.nullable() })
/** Si el cliente usa la app. */
export const AccesoCliente = z.strictObject({
  /** `entra`: ya puso su clave. `invitado`: se le hizo un enlace y no la ha puesto. `sin`: nadie lo ha invitado. */
  estado: z.enum(['entra', 'invitado', 'sin']),
  /** Con el que entra. Nulo: no tiene cuenta, le falta un correo. */
  correo: z.string().nullable(),
  /** La última vez que usó la app, con una hora de margen. Nulo: nunca, o de antes de anotarlo. */
  ultimaEntrada: ts.nullable(),
  /** El enlace sin usar: cuándo se hizo y hasta cuándo sirve, aunque ya haya vencido. */
  enlace: z.strictObject({ creado: ts.nullable(), vence: ts, vencido: z.boolean() }).nullable(),
})
/** Lo pendiente de cobro en una moneda, y la fecha de la factura más vieja. */
export const Debe = z.strictObject({ moneda: z.enum(['DOP', 'USD']), total: z.number(), facturas: z.int(), desde: dia })
export const FilaCliente = z.strictObject({
  id, nombre: z.string(), correo: z.string().nullable(), telefono: z.string().nullable(),
  /** Solo los que esa cuenta atiende. */
  sistemas: z.array(z.strictObject({ id, nombre: z.string() })),
  provincias: z.array(z.string()),
  potenciaKwp: z.number().nullable(),
  alertas: z.int(),
  proximaVisita: ts.nullable(),
  /** Ya puso su clave. */
  cuenta: z.boolean(),
  /** A quién se llama, si no es el propio cliente. */
  contacto: z.strictObject({ nombre: z.string(), que: z.string().nullable() }).nullable().optional(),
  acceso: AccesoCliente.optional(),
  /** La última que se cerró en cualquiera de los suyos. */
  ultimaVisita: ts.nullable().optional(),
  /** Desde cuándo espera el que más lleva sin visita; si no tuvo ninguna, desde que se instaló. Nulo: sin sistemas o sin fecha. */
  esperaDesde: dia.nullable().optional(),
  /** Una entrada por moneda; vacía, no debe nada. Al técnico, nulo. */
  debe: z.array(Debe).nullable().optional(),
  /** De `de` sistemas, cuántos tienen contrato vigente. */
  planes: z.strictObject({ vigentes: z.int(), de: z.int() }).optional(),
  /** Lo anotado o, si es antes, la primera instalación. Nulo: no se sabe. */
  desde: dia.nullable().optional(),
})
export const FilaVisita = VisitaResumen.extend({ provincia: z.string().nullable(), cliente: z.string().nullable() })
export const FilaAlerta = z.strictObject({ sistemaId: id, sistema: z.string(), provincia: z.string().nullable(), alerta: Alerta })
export const FilaEquipo = z.strictObject({
  id, sistemaId: id, sistema: z.string(), tipo: EquipoInstalado.shape.tipo, catalogoId: z.string().nullable(),
  marca: z.string(), modelo: z.string(), cantidad: z.int(),
  /** Al cliente, enmascarada. */
  serie: z.string().nullable(),
  instalado: dia.nullable(),
  /** La que antes vence de las que siguen vigentes; si no queda ninguna, la última que venció. */
  garantiaVence: dia.nullable(),
  garantiaEstado: z.enum(['vigente', 'por_vencer', 'vencida']).nullable(),
  imagen: z.string().nullable(),
})
export const FilaCotizacion = z.strictObject({
  id, numero: z.string(), sistemaId: id, sistema: z.string(), cliente: z.string().nullable(), motivo: z.string(),
  estado: Cotizacion.shape.estado, vence: dia, moneda: z.enum(['DOP', 'USD']), total: z.number(), cubierto: Cotizacion.shape.cubierto,
  enviada: ts.nullable().optional(),
  lineas: z.array(Linea).optional(),
  subtotal: z.number().optional(),
  impuesto: z.number().optional(),
  hallazgoId: id.nullable().optional(),
  /** La que quedó en la agenda al aceptarla. */
  visita: z.strictObject({ id, programada: ts }).nullable().optional(),
  duracionMin: z.int().nullable().optional(),
  seguimiento: Cotizacion.shape.seguimiento,
  nota: Cotizacion.shape.nota, anotada: Cotizacion.shape.anotada, salio: Cotizacion.shape.salio, noSeDeshace: Cotizacion.shape.noSeDeshace,
})
export const FilaFactura = z.strictObject({
  id, numero: z.string(), sistemaId: id, sistema: z.string(), cliente: z.string().nullable(), estado: Factura.shape.estado,
  emitida: dia, moneda: z.enum(['DOP', 'USD']), total: z.number(), pagada: dia.nullable(), formaPago: Factura.shape.formaPago,
  concepto: Factura.shape.concepto,
  apuntada: Factura.shape.apuntada,
  cotizacionId: id.nullable().optional(),
  periodo: Factura.shape.periodo,
  comprobante: Factura.shape.comprobante,
  anulada: Factura.shape.anulada,
  deshacerHasta: Factura.shape.deshacerHasta,
})
export const FilaSolicitud = z.strictObject({
  id, sistemaId: id, sistema: z.string(), sector: z.string(), cliente: z.string().nullable(), tipo: TipoSolicitud, detalle: z.string(), creada: ts,
  estado: Solicitud.shape.estado, alertaId: id.nullable(), equipoId: id.nullable(), nota: z.string().nullable(),
  /** La visita con la que se resuelve. */
  visita: z.strictObject({ id, programada: ts, tecnico: z.string().nullable() }).nullable(),
  /** Cuándo se cerró y quién. Nula: sigue abierta, o se cerró antes de anotarlo. */
  cerrada: z.strictObject({ ts, por: z.string().nullable() }).nullable(),
  /** De una recién atendida sin visita: hasta cuándo se puede volver a abrir. */
  deshacerHasta: ts.optional(),
})

export const PaginaSistemas = pagina(FilaSistema)
export const PaginaClientes = pagina(FilaCliente)
export const PaginaVisitas = pagina(FilaVisita)
export const PaginaAlertas = pagina(FilaAlerta)
export const PaginaEquipos = pagina(FilaEquipo).extend({
  /** De cada modelo del catálogo, en cuántos sistemas de los que ve esa cuenta está y cuántas unidades suman. No cambia con los filtros. */
  modelos: z.array(z.strictObject({ catalogoId: z.string(), sistemas: z.int(), unidades: z.int() })),
})
export const PaginaCotizaciones = pagina(FilaCotizacion).extend({ sumas: Sumas })
export const PaginaFacturas = pagina(FilaFactura).extend({ sumas: Sumas })
export const PaginaSolicitudes = pagina(FilaSolicitud)

/** Lo que falta por cobrar y lo cobrado, una entrada por moneda: pesos y dólares no se suman. */
export const Cobros = z.strictObject({
  monedas: z.array(z.strictObject({
    moneda: z.enum(['DOP', 'USD']),
    porCobrar: z.number(),
    /** Cuántos cobros suman `porCobrar`. */
    facturas: z.int(),
    /** `porCobrar` repartido por los días que llevan emitidos. */
    tramos: z.strictObject({ hasta30: z.number(), de31a60: z.number(), masDe60: z.number() }),
    /** Doce meses, el último es el que corre. `facturado` va por el día de emisión y `cobrado` por el del pago. Nulo: antes del primer cobro anotado. */
    meses: z.array(z.strictObject({ mes: z.string().regex(/^[0-9]{4}-[0-9]{2}$/), facturado: z.number().nullable(), cobrado: z.number().nullable() })),
  })),
  /** Cotizaciones aceptadas que se quedaron sin cobro (se aceptaron con los cobros apagados): la oficina decide si se apuntan. Sin ninguna, no va. */
  porApuntar: z.array(z.strictObject({ cotizacionId: id, numero: z.string(), sistemaId: id, sistema: z.string(), concepto: z.string(), moneda: z.enum(['DOP', 'USD']), total: z.number(), cubierto: z.boolean() })).optional(),
})

export const ConsultaBusqueda = z.strictObject({ q: z.string().trim().max(100).default(''), limite: z.coerce.number().int().min(1).max(20).default(6) })
/** Vacío con menos de dos letras. `totales` cuenta también lo que no cupo. */
export const Busqueda = z.strictObject({
  q: z.string(),
  sistemas: z.array(z.strictObject({ id, nombre: z.string(), sector: z.string(), provincia: z.string().nullable(), cliente: z.string().nullable() })),
  clientes: z.array(z.strictObject({ id, nombre: z.string(), sistemas: z.array(z.strictObject({ id, nombre: z.string() })) })),
  equipos: z.array(z.strictObject({ id, sistemaId: id, sistema: z.string(), tipo: EquipoInstalado.shape.tipo, nombre: z.string(), serie: z.string().nullable() })),
  visitas: z.array(z.strictObject({ id, sistemaId: id, sistema: z.string(), tipo: VisitaResumen.shape.tipo, estado: EstadoVisita, programada: ts })),
  totales: z.strictObject({ sistemas: z.int(), clientes: z.int(), equipos: z.int(), visitas: z.int() }),
})

type S<T extends z.ZodType> = z.infer<T>
export type ConsultaSistemas = S<typeof ConsultaSistemas>
export type ConsultaClientes = S<typeof ConsultaClientes>
export type ConsultaVisitas = S<typeof ConsultaVisitas>
export type ConsultaAlertas = S<typeof ConsultaAlertas>
export type ConsultaEquipos = S<typeof ConsultaEquipos>
export type ConsultaCotizaciones = S<typeof ConsultaCotizaciones>
export type ConsultaFacturas = S<typeof ConsultaFacturas>
export type ConsultaSolicitudes = S<typeof ConsultaSolicitudes>
export type ConsultaBusqueda = S<typeof ConsultaBusqueda>
export type FilaSistema = S<typeof FilaSistema>
export type FilaCliente = S<typeof FilaCliente>
export type AccesoCliente = S<typeof AccesoCliente>
export type Debe = S<typeof Debe>
export type FilaVisita = S<typeof FilaVisita>
export type FilaAlerta = S<typeof FilaAlerta>
export type FilaEquipo = S<typeof FilaEquipo>
export type FilaCotizacion = S<typeof FilaCotizacion>
export type FilaFactura = S<typeof FilaFactura>
export type FilaSolicitud = S<typeof FilaSolicitud>
export type PaginaSistemas = S<typeof PaginaSistemas>
export type PaginaClientes = S<typeof PaginaClientes>
export type PaginaVisitas = S<typeof PaginaVisitas>
export type PaginaAlertas = S<typeof PaginaAlertas>
export type PaginaEquipos = S<typeof PaginaEquipos>
export type PaginaCotizaciones = S<typeof PaginaCotizaciones>
export type PaginaFacturas = S<typeof PaginaFacturas>
export type PaginaSolicitudes = S<typeof PaginaSolicitudes>
export type Cobros = S<typeof Cobros>
export type Busqueda = S<typeof Busqueda>
