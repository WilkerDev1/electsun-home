import { sql } from 'drizzle-orm'
import { boolean, date, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import type { Api, MsgEquipo, MsgEstado } from '@electsun/contratos'

const id = () => uuid().primaryKey().defaultRandom()
const ts = () => timestamp({ withTimezone: true, mode: 'date' })
const sistemaRef = () => uuid().notNull().references(() => sistemas.id, { onDelete: 'cascade' })

export const clientes = pgTable('clientes', {
  id: id(),
  nombre: text().notNull(),
  correo: text(),
  telefono: text(),
})

export const usuarios = pgTable('usuarios', {
  id: id(),
  nombre: text().notNull(),
  correo: text().notNull().unique(),
  rol: text().$type<Api.Rol>().notNull(),
  claveHash: text().notNull(),
  clienteId: uuid().references(() => clientes.id),
})

export const sesiones = pgTable('sesiones', {
  tokenHash: text().primaryKey(),
  usuarioId: uuid().notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  vence: ts().notNull(),
})

export const sistemas = pgTable('sistemas', {
  id: id(),
  clienteId: uuid().notNull().references(() => clientes.id),
  nombre: text().notNull(),
  tipo: text().$type<Api.TipoSistema>().notNull(),
  escena: text().$type<Api.Escena>().notNull().default('casa'),
  sector: text().notNull(),
  latitud: doublePrecision().notNull(),
  longitud: doublePrecision().notNull(),
  zonaHoraria: text().notNull().default('America/Santo_Domingo'),
  instalado: date(),
  tarifaKwh: doublePrecision(),
  contrato: jsonb().$type<NonNullable<Api.Sistema['contrato']>>(),
  /** Nombre de la planta en el emulador; nulo si no es emulada. */
  plantaEmulada: text(),
})

export const asignaciones = pgTable('asignaciones', {
  sistemaId: sistemaRef(),
  tecnicoId: uuid().notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.sistemaId, t.tecnicoId] })])

export interface GarantiaGuardada { concepto: string; vence: string; condiciones: string | null }

export const equipos = pgTable('equipos', {
  id: id(),
  sistemaId: sistemaRef(),
  catalogoId: text(),
  tipo: text().$type<Api.EquipoInstalado['tipo']>().notNull(),
  marca: text().notNull(),
  modelo: text().notNull(),
  cantidad: integer().notNull(),
  serie: text(),
  instalado: date(),
  garantias: jsonb().$type<GarantiaGuardada[]>().notNull().default([]),
  notas: text(),
  orden: integer().notNull().default(0),
})

export const strings = pgTable('strings', {
  id: id(),
  sistemaId: sistemaRef(),
  mppt: integer().notNull(),
  nombre: text().notNull(),
  panelId: uuid().notNull().references(() => equipos.id, { onDelete: 'cascade' }),
  enSerie: integer().notNull(),
  azimut: doublePrecision(),
  inclinacion: doublePrecision(),
})

export const links = pgTable('links', {
  linkId: text().primaryKey(),
  claveHash: text().notNull(),
  codigoHash: text().notNull(),
  sistemaId: uuid().references(() => sistemas.id, { onDelete: 'set null' }),
  metodo: text().$type<Api.Monitoreo['metodo']>(),
  enLinea: boolean().notNull().default(false),
  estado: jsonb().$type<MsgEstado>(),
  equipo: jsonb().$type<MsgEquipo>(),
  /** Hora de la última telemetría recibida. */
  ultimaLectura: ts(),
  /** Hora en que dejó de verse, para la alerta de comunicación. */
  visto: ts(),
}, (t) => [uniqueIndex().on(t.sistemaId)])

/** Lecturas tal como llegaron, solo las recientes. */
export const crudo = pgTable('crudo', {
  sistemaId: sistemaRef(),
  ts: ts().notNull(),
  origen: text().$type<Api.Lectura['origen']>().notNull(),
  valores: jsonb().$type<Api.Lectura['valores']>().notNull(),
  fallidas: jsonb().$type<string[]>().notNull(),
}, (t) => [primaryKey({ columns: [t.sistemaId, t.ts] })])

/** Último valor de cada clave. Sobrevive a la purga de crudo y sirve para los datos de ritmo lento. */
export const ultimos = pgTable('ultimos', {
  sistemaId: uuid().primaryKey().references(() => sistemas.id, { onDelete: 'cascade' }),
  ts: ts().notNull(),
  origen: text().$type<Api.Lectura['origen']>().notNull(),
  /** Segundos entre las dos últimas lecturas. */
  ritmo: integer().notNull(),
  fallidas: jsonb().$type<string[]>().notNull(),
  valores: jsonb().$type<Record<string, [number | string, number]>>().notNull(),
})

/** Foto diaria del índice de salud, para su gráfica. */
export const saludes = pgTable('saludes', {
  sistemaId: sistemaRef(),
  dia: date().notNull(),
  puntaje: doublePrecision().notNull(),
}, (t) => [primaryKey({ columns: [t.sistemaId, t.dia] })])

/** Cubos de 5 minutos: potencias medias (W), SOC y el último contador de energía visto en el cubo. */
export const cubos = pgTable('cubos', {
  sistemaId: sistemaRef(),
  ts: ts().notNull(),
  pv: doublePrecision(),
  carga: doublePrecision(),
  red: doublePrecision(),
  bateria: doublePrecision(),
  soc: doublePrecision(),
  contadores: jsonb().$type<Record<string, number>>().notNull().default({}),
}, (t) => [primaryKey({ columns: [t.sistemaId, t.ts] })])

/** Totales de un día local, en kWh. */
export const diarios = pgTable('diarios', {
  sistemaId: sistemaRef(),
  dia: date().notNull(),
  pv: doublePrecision(),
  carga: doublePrecision(),
  importada: doublePrecision(),
  exportada: doublePrecision(),
  cargaBateria: doublePrecision(),
  descargaBateria: doublePrecision(),
  origenSolar: doublePrecision(),
  origenBateria: doublePrecision(),
  origenRed: doublePrecision(),
  /** Porción del día con datos, 0 a 1. */
  cobertura: doublePrecision().notNull(),
}, (t) => [primaryKey({ columns: [t.sistemaId, t.dia] })])

export const alertas = pgTable('alertas', {
  id: id(),
  sistemaId: sistemaRef(),
  codigo: text().notNull(),
  clase: text().$type<'red' | 'equipo' | 'bateria' | 'comunicacion' | 'garantia'>().notNull(),
  gravedad: text().$type<Api.Alerta['gravedad']>().notNull(),
  titulo: text().notNull(),
  detalle: text().notNull(),
  accion: text().$type<Api.Alerta['accion']>().notNull().default('ninguna'),
  tecnico: text(),
  desde: ts().notNull(),
  hasta: ts(),
  veces: integer().notNull().default(1),
}, (t) => [
  index().on(t.sistemaId, t.codigo),
  // Nunca dos abiertas con el mismo código, aunque se evalúen a la vez.
  uniqueIndex('alertas_abierta_unica').on(t.sistemaId, t.codigo).where(sql`hasta is null`),
])

export const visitas = pgTable('visitas', {
  id: id(),
  sistemaId: sistemaRef(),
  tipo: text().$type<Api.VisitaResumen['tipo']>().notNull(),
  estado: text().$type<Api.VisitaResumen['estado']>().notNull(),
  programada: ts().notNull(),
  cerrada: ts(),
  tecnicoId: uuid().references(() => usuarios.id),
  plantilla: jsonb().$type<Api.Plantilla>().notNull(),
  respuestas: jsonb().$type<Record<string, Api.Respuesta>>().notNull().default({}),
  resumen: text(),
  /** Salud calculada con lo medido y la validada al cerrar. */
  saludCalculada: jsonb().$type<{ puntaje: number | null; parcial: boolean; concluyente: boolean }>(),
  salud: doublePrecision(),
  /** Por qué el administrador cambió la salud calculada. */
  motivoAjuste: text(),
  lectura: jsonb().$type<Api.Lectura>(),
  proxima: date(),
  motivo: text(),
  alertaId: uuid().references(() => alertas.id, { onDelete: 'set null' }),
  solicitudId: uuid(),
  hallazgoId: uuid(),
}, (t) => [index().on(t.sistemaId)])

export const fotos = pgTable('fotos', {
  id: id(),
  visitaId: uuid().notNull().references(() => visitas.id, { onDelete: 'cascade' }),
  hallazgoId: uuid(),
  campo: text(),
  tipo: text().$type<Api.Foto['tipo']>().notNull(),
  rotulo: text().notNull(),
  tomada: ts().notNull(),
  sha256: text().notNull(),
  archivo: text().notNull(),
})

export const hallazgos = pgTable('hallazgos', {
  id: id(),
  visitaId: uuid().notNull().references(() => visitas.id, { onDelete: 'cascade' }),
  tipo: text().$type<Api.Hallazgo['tipo']>().notNull(),
  severidad: text().$type<Api.Hallazgo['severidad']>().notNull(),
  titulo: text().notNull(),
  descripcion: text().notNull(),
  estado: text().$type<Api.Hallazgo['estado']>().notNull().default('abierto'),
  /** Campo de la plantilla que lo sugirió; evita sugerirlo dos veces. */
  campo: text(),
})

const importes = () => ({
  numero: text().notNull().unique(),
  sistemaId: sistemaRef(),
  visitaId: uuid().references(() => visitas.id, { onDelete: 'set null' }),
  moneda: text().$type<'DOP' | 'USD'>().notNull(),
  lineas: jsonb().$type<Api.Factura['lineas']>().notNull(),
  subtotal: doublePrecision().notNull(),
  impuesto: doublePrecision().notNull(),
  total: doublePrecision().notNull(),
})

export const cotizaciones = pgTable('cotizaciones', {
  id: id(),
  ...importes(),
  motivo: text().notNull(),
  estado: text().$type<Api.Cotizacion['estado']>().notNull(),
  vence: date().notNull(),
  retornoAnios: doublePrecision(),
  hallazgoId: uuid().references(() => hallazgos.id, { onDelete: 'set null' }),
  cubierto: text().$type<NonNullable<Api.Cotizacion['cubierto']>>(),
})

export const facturas = pgTable('facturas', {
  id: id(),
  ...importes(),
  estado: text().$type<Api.Factura['estado']>().notNull(),
  emitida: date().notNull(),
  cotizacionId: uuid().references(() => cotizaciones.id, { onDelete: 'set null' }),
})

export const solicitudes = pgTable('solicitudes', {
  id: id(),
  sistemaId: sistemaRef(),
  tipo: text().$type<Api.Solicitud['tipo']>().notNull(),
  detalle: text().notNull(),
  creada: ts().notNull(),
  estado: text().$type<Api.Solicitud['estado']>().notNull().default('enviada'),
  alertaId: uuid().references(() => alertas.id, { onDelete: 'set null' }),
  equipoId: uuid().references(() => equipos.id, { onDelete: 'set null' }),
})

export const escaneos = pgTable('escaneos', {
  id: id(),
  sistemaId: sistemaRef(),
  resultado: jsonb().$type<Api.Escaneo>().notNull(),
})
