import { sql } from 'drizzle-orm'
import { bigint, boolean, check, date, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid, type AnyPgColumn } from 'drizzle-orm/pg-core'
import type { Hecho, Semana } from '@electsun/agenda'
import type { Api, Funcion, MsgEquipo, MsgEstado } from '@electsun/contratos'
import type { PorVer, Rato } from '../dominio/golpe.ts'
import type { DeDondePv, VanDia, VanTramo } from '../dominio/planta.ts'

const id = () => uuid().primaryKey().defaultRandom()
const ts = () => timestamp({ withTimezone: true, mode: 'date' })
const sistemaRef = () => uuid().notNull().references(() => sistemas.id, { onDelete: 'cascade' })

/** El cliente es también su contacto principal: su teléfono y su correo son los de esta fila. */
export const clientes = pgTable('clientes', {
  id: id(),
  nombre: text().notNull(),
  correo: text(),
  telefono: text(),
  /** Quién contesta, si no es el propio cliente: la persona de una empresa. */
  contacto: text(),
  contactoQue: text(),
  /** Desde cuándo es cliente. Nulo: no se anotó. */
  desde: date(),
})

/** A quién más se llama. El principal no está aquí. */
export const contactos = pgTable('contactos', {
  id: id(),
  clienteId: uuid().notNull().references(() => clientes.id, { onDelete: 'cascade' }),
  nombre: text().notNull(),
  que: text(),
  telefono: text(),
  correo: text(),
  sistemaId: uuid().references((): AnyPgColumn => sistemas.id, { onDelete: 'set null' }),
  orden: integer().notNull(),
}, (t) => [index().on(t.clienteId)])

export const usuarios = pgTable('usuarios', {
  id: id(),
  nombre: text().notNull(),
  correo: text().notNull().unique(),
  rol: text().$type<Api.Rol>().notNull(),
  claveHash: text().notNull(),
  clienteId: uuid().references(() => clientes.id),
  /** Cuándo puso su clave. Nulo: la cuenta nació con una al azar y nadie la sabe. */
  clavePuesta: ts(),
  /** La última vez que usó la app, con una hora de margen. */
  ultimaEntrada: ts(),
  /** De un técnico: de dónde sale y qué horas trabaja. Nulos mientras no se diga. */
  baseLatitud: doublePrecision(),
  baseLongitud: doublePrecision(),
  semana: jsonb().$type<Semana>(),
  /** De un técnico: su teléfono y las provincias que cubre. */
  telefono: text(),
  provincias: jsonb().$type<string[]>().notNull().default([]),
  /** De una cuenta del equipo: desde cuándo no puede entrar. No se borra a nadie: lo suyo sigue con su nombre. */
  sinAcceso: ts(),
  /** Con rol `administrador`: cierta, da y quita accesos a la gente de Electsun («Administrador»); falsa, «Oficina». */
  daAccesos: boolean().notNull().default(false),
})

export const sesiones = pgTable('sesiones', {
  tokenHash: text().primaryKey(),
  usuarioId: uuid().notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  vence: ts().notNull(),
  /**
   * Con esto la sesión es de un reloj: solo lee, su token empieza por `DE_RELOJ` y dura mientras se use. Va en la misma fila
   * para que muera con cualquiera de los caminos que cierran sesiones. Nulos en todas las demás.
   */
  reloj: uuid().unique(),
  relojNombre: text(),
  relojDesde: ts(),
  relojVisto: ts(),
})

/**
 * Un reloj que enseña su código y espera (`consultas/relojes.ts`). Del código y del secreto, solo la huella. `sal` es la mitad
 * que falta para calcular el token a partir del secreto: se borra con la fila. `conSesion`: la huella de la sesión que lo
 * confirmó, sin clave foránea como en `aparatos`; si esa se cierra antes de que el reloj recoja, ya no recoge.
 */
export const relojesPedidos = pgTable('relojes_pedidos', {
  secretoHuella: text().primaryKey(),
  codigoHuella: text().notNull().unique(),
  sal: text().notNull(),
  nombre: text().notNull(),
  vence: ts().notNull(),
  /** Nulos hasta que alguien lo confirma. */
  usuarioId: uuid().references(() => usuarios.id, { onDelete: 'cascade' }),
  conSesion: text(),
  relojId: uuid(),
  desde: ts(),
})

/** El enlace pendiente para que un cliente ponga su clave. Uno por cuenta; de él solo queda la huella. */
export const accesos = pgTable('accesos', {
  usuarioId: uuid().primaryKey().references(() => usuarios.id, { onDelete: 'cascade' }),
  huella: text().notNull().unique(),
  vence: ts().notNull(),
  creadoPor: uuid().references(() => usuarios.id, { onDelete: 'set null' }),
  creado: ts(),
})

/** Cada enlace que se usó: quién lo creó y cuándo. */
export const accesosUsados = pgTable('accesos_usados', {
  id: id(),
  usuarioId: uuid().notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  creadoPor: uuid().references(() => usuarios.id, { onDelete: 'set null' }),
  creado: ts(),
  usado: ts().notNull(),
}, (t) => [index().on(t.usuarioId)])

export interface FacturaGuardada { distribuidora: Api.Distribuidora; codigo: string; quien: Api.FuenteTarifa['quien']; anotada: string }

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
  /** Quién dijo la tarifa, cuándo y de dónde la sacó. Sin esto, la tarifa no se usa para calcular nada. */
  tarifaFuente: jsonb().$type<Api.FuenteTarifa>(),
  /** Quién le cobra la luz y con qué tarifa. Con esto manda el cuadro de cada periodo; `tarifaKwh` se guarda por si se vuelve a él. */
  facturaLuz: jsonb().$type<FacturaGuardada>(),
  contrato: jsonb().$type<NonNullable<Api.Sistema['contrato']>>(),
  /** Nombre de la planta en el emulador; nulo si no es emulada. */
  plantaEmulada: text(),
  direccion: text(),
  /** Marcado como averiado por un técnico. */
  averia: jsonb().$type<NonNullable<Api.SistemaResumen['averiado']>>(),
  provincia: text(),
  /** RD$ que costó la instalación. Sin él no se habla de retorno. */
  costoInstalacion: doublePrecision(),
  /** El último inversor que dijo ser lo que contesta, para notar que lo cambiaron. */
  inversorVisto: jsonb().$type<IdentidadInversor>(),
  /** Desde cuándo se guarda lo de cada inversor por su lado. Lo de antes lo leía uno solo, el de `historiaDe` (su `puesto`). */
  variosDesde: ts(),
  historiaDe: uuid(),
  /** Calibre, conductores y protección de cada tramo, tal como los anotó quien instaló. */
  circuito: jsonb().$type<Api.TramoAnotado[]>(),
  /** La luz de la calle que le llega, anotada por alguien en la casa. Parte de «cómo está conectada» (docs/instalacion.md). */
  red: jsonb().$type<Api.Acometida>(),
  /** Hasta qué carga baja la batería en un apagón, anotada por alguien. No se lee del inversor. */
  reservaPct: doublePrecision(),
  /** Para qué está la batería, anotado por el técnico o la oficina. Nulo: no se sabe. */
  usoBateria: text().$type<Api.UsoBateria>(),
  /** El rato de inestabilidad en la red en curso, se cuente o no todavía. */
  golpe: jsonb().$type<Rato>(),
  /** El último salto visto, mientras la lectura siguiente no diga si fue de la propia casa. */
  golpePorVer: jsonb().$type<PorVer>(),
  /** Cuándo se anotó `red`. Nulo en lo de antes: solo se sabe su día. */
  redPuesta: ts(),
  /** Quién dio de alta el sistema: si repite el alta sin señal, es el mismo. */
  creadoPor: uuid().references((): AnyPgColumn => usuarios.id, { onDelete: 'set null' }),
}, (t) => [index().on(t.clienteId)])

export interface IdentidadInversor { perfil: string | null; marca: string | null; modelo: string | null; serie: string | null }

export const asignaciones = pgTable('asignaciones', {
  sistemaId: sistemaRef(),
  tecnicoId: uuid().notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.sistemaId, t.tecnicoId] }), index().on(t.tecnicoId)])

export interface GarantiaGuardada { concepto: string; vence: string; condiciones: string | null; da?: string | null }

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
  /** Los que se quitaron en una visita se conservan para el historial. */
  retirado: ts(),
  /** Nombre de quien lo instaló: se conserva aunque la cuenta se borre. */
  instaladoPor: text(),
  /** El equipo al que sustituyó. */
  reemplazaA: uuid(),
  /** Un inversor: la pinza de la entrada es la suya, y su lectura de la calle es la de todos. Como mucho uno por sistema. */
  conPinza: boolean().notNull().default(false),
}, (t) => [index().on(t.sistemaId)])

export const strings = pgTable('strings', {
  id: id(),
  sistemaId: sistemaRef(),
  mppt: integer().notNull(),
  nombre: text().notNull(),
  panelId: uuid().notNull().references(() => equipos.id, { onDelete: 'cascade' }),
  /** De qué inversor es. Nulo: del único que hay o, con varios, nadie lo ha dicho. */
  inversorId: uuid().references(() => equipos.id, { onDelete: 'set null' }),
  enSerie: integer().notNull(),
  azimut: doublePrecision(),
  inclinacion: doublePrecision(),
}, (t) => [index().on(t.sistemaId)])

/**
 * Todo lo que alguien anotó, añadió o quitó en la instalación. Solo se añade: la instalación se rehace con esto sobre lo que
 * sale de la ficha, así que no importa en qué orden llegue (`dominio/instalacion.ts`).
 */
export const cambiosInstalacion = pgTable('cambios_instalacion', {
  /** Lo pone el aparato. */
  id: uuid().primaryKey(),
  sistemaId: sistemaRef(),
  /** Tal como se mandó, sin `id` ni `cuando`. */
  cambio: jsonb().$type<CambioGuardado>().notNull(),
  /** Con el reloj del aparato, y nunca después de recibirlo. */
  cuando: ts().notNull(),
  recibido: ts().notNull(),
  usuarioId: uuid().references(() => usuarios.id, { onDelete: 'set null' }),
  /** Se conserva aunque la cuenta se borre. */
  quien: text().notNull(),
  /** De los que cambian la ficha: si ya se hizo. Falso: espera a otro que aún no llega. Nulo: no toca la ficha. */
  aplicado: boolean(),
  /** Qué le falta para hacerse, la última vez que se miró. */
  espera: text(),
  /** De un equipo que se quitó: cómo estaba, por si después llega un string que lo usaba. */
  quitado: jsonb().$type<Record<string, unknown>>(),
}, (t) => [index().on(t.sistemaId, t.cuando)])
type SinSuyo<T> = T extends unknown ? Omit<T, 'id' | 'cuando'> : never
export type CambioGuardado = SinSuyo<Api.CambioInstalacion> | { que: 'foto_quitada'; foto: Api.FotoPieza; clienteId: string | null } | { que: 'entera' }

/** Dónde va cada pieza en el dibujo. Sin usuario, la del sistema; con él, la que movió ese cliente para sí. */
export const dibujos = pgTable('dibujos', {
  sistemaId: sistemaRef(),
  usuarioId: uuid().references(() => usuarios.id, { onDelete: 'cascade' }),
  forma: text().$type<Api.FormaDibujo>().notNull(),
  /** Nulo: se quitó. La fila queda para que algo más viejo no la devuelva. */
  sitios: jsonb().$type<Api.Disposicion>(),
  cuando: ts().notNull(),
}, (t) => [unique('dibujos_uno').on(t.sistemaId, t.usuarioId, t.forma).nullsNotDistinct()])

/** Lo que marcaba el medidor de la calle. No se corrige una: se añade otra. */
export const lecturasMedidor = pgTable('lecturas_medidor', {
  /** Lo pone el aparato. */
  id: uuid().primaryKey(),
  sistemaId: sistemaRef(),
  ts: ts().notNull(),
  kwh: doublePrecision().notNull(),
  /** La otra cifra, si enseña lo entregado. */
  entregado: doublePrecision(),
  /** La que se escribió mal y esta sustituye. Puede llegar antes que ella. */
  enLugarDe: uuid(),
  recibido: ts().notNull(),
  usuarioId: uuid().references(() => usuarios.id, { onDelete: 'set null' }),
  quien: text().notNull(),
}, (t) => [index().on(t.sistemaId, t.ts)])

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
  /** Desde cuándo está en su sistema actual: lo que midió antes es de otro sitio. */
  vinculado: ts(),
  /** Hora en que dejó de verse, para la alerta de comunicación. */
  visto: ts(),
  /** Desde cuándo se anotan sus cortes: antes de eso no se sabe si estuvo conectado. */
  registradoDesde: ts(),
}, (t) => [index().on(t.sistemaId)])

/** Qué inversor lee cada Link. `canal`: su número en el cable, cuando un Link lea varios; cero, el único que lee. */
export const linkInversores = pgTable('link_inversores', {
  linkId: text().notNull().references(() => links.linkId, { onDelete: 'cascade' }),
  canal: integer().notNull().default(0),
  inversorId: uuid().notNull().references(() => equipos.id, { onDelete: 'cascade' }),
  /** El aparato que contestó la última vez, donde hay varios. Con uno solo se mira `sistemas.inversorVisto`. */
  visto: jsonb().$type<IdentidadInversor>(),
}, (t) => [primaryKey({ columns: [t.linkId, t.canal] }), uniqueIndex().on(t.inversorId)])

/** Cada inversor de un Link que lee varios en el mismo cable. `canal`: su dirección Modbus. Con uno solo aquí no hay filas. */
export const linkCanales = pgTable('link_canales', {
  linkId: text().notNull().references(() => links.linkId, { onDelete: 'cascade' }),
  canal: integer().notNull(),
  equipo: jsonb().$type<MsgEquipo>(),
  ultimaLectura: ts(),
}, (t) => [primaryKey({ columns: [t.linkId, t.canal] })])

/** Cada vez que un Link deja de estar conectado. `hasta` nulo: sigue fuera. */
export const linkCortes = pgTable('link_cortes', {
  linkId: text().notNull().references(() => links.linkId, { onDelete: 'cascade' }),
  sistemaId: sistemaRef(),
  desde: ts().notNull(),
  hasta: ts(),
}, (t) => [
  index().on(t.linkId, t.sistemaId, t.desde),
  // Nunca dos abiertos del mismo equipo, aunque lo noten a la vez el broker y su última voluntad.
  uniqueIndex('link_cortes_abierto_unico').on(t.linkId).where(sql`hasta is null`),
])

/** Las órdenes que alguien mandó a un Link, con quién y cómo acabaron. */
export const ordenesLink = pgTable('ordenes_link', {
  id: uuid().primaryKey(),
  linkId: text().notNull(),
  sistemaId: sistemaRef(),
  /** Se conserva aunque la cuenta se borre: su nombre queda escrito. */
  usuarioId: uuid().references(() => usuarios.id, { onDelete: 'set null' }),
  quien: text().notNull(),
  accion: text().$type<'ritmo' | 'identificar'>().notNull(),
  segundos: integer(),
  pedido: ts().notNull(),
  respondido: ts(),
  ok: boolean(),
  error: text(),
}, (t) => [index().on(t.sistemaId, t.pedido)])

/** Lecturas tal como llegaron, solo las recientes. */
export const crudo = pgTable('crudo', {
  sistemaId: sistemaRef(),
  ts: ts().notNull(),
  origen: text().$type<Api.Lectura['origen']>().notNull(),
  valores: jsonb().$type<Api.Lectura['valores']>().notNull(),
  fallidas: jsonb().$type<string[]>().notNull(),
}, (t) => [primaryKey({ columns: [t.sistemaId, t.ts] })])

/** De cuántos inversores sale un total y qué claves no se pueden dar, con su porqué. */
export interface EstadoPlanta { leidos: number; de: number; ausentes: NonNullable<Api.Lectura['ausentes']>; pvEstimado: boolean; cargaCalculada: boolean; bateriaEstimada?: boolean }

/** Último valor de cada clave. Sobrevive a la purga de crudo y sirve para los datos de ritmo lento. */
export const ultimos = pgTable('ultimos', {
  sistemaId: uuid().primaryKey().references(() => sistemas.id, { onDelete: 'cascade' }),
  ts: ts().notNull(),
  origen: text().$type<Api.Lectura['origen']>().notNull(),
  /** Segundos entre las dos últimas lecturas. */
  ritmo: integer().notNull(),
  fallidas: jsonb().$type<string[]>().notNull(),
  valores: jsonb().$type<Record<string, [number | string, number]>>().notNull(),
  /** Con varios inversores, `valores` es lo que suman, y esto, de cuántos sale y qué no se puede dar. Nulo: hay uno. */
  planta: jsonb().$type<EstadoPlanta>(),
})

/** Foto diaria del índice de salud, para su gráfica. */
export const saludes = pgTable('saludes', {
  sistemaId: sistemaRef(),
  dia: date().notNull(),
  /** Nulo: calculada, y no había datos para dar un número. */
  puntaje: doublePrecision(),
}, (t) => [primaryKey({ columns: [t.sistemaId, t.dia] })])

/** Cubos de 5 minutos: potencias medias (W), SOC y el último contador de energía visto en el cubo. */
export const cubos = pgTable('cubos', {
  sistemaId: sistemaRef(),
  ts: ts().notNull(),
  origen: text().$type<Api.Lectura['origen']>().notNull().default('emulado'),
  /** La tensión de red más baja del cubo: con ella se sabe si hubo calle. */
  tension: doublePrecision(),
  generador: doublePrecision(),
  pv: doublePrecision(),
  carga: doublePrecision(),
  red: doublePrecision(),
  bateria: doublePrecision(),
  soc: doublePrecision(),
  contadores: jsonb().$type<Record<string, number>>().notNull().default({}),
  /** La media de todo lo demás que se leyó en el tramo, para graficarlo. Se guarda menos tiempo que el cubo. */
  medidas: jsonb().$type<Record<string, number>>().notNull().default({}),
  /** Todo lo del tramo llegó con atraso, de la cola del Link. Nulo: de antes de anotarlo. */
  tarde: boolean(),
  /** Con varios inversores, los totales a los que les falta el de alguno, con lo que suman los demás: su columna queda nula. */
  van: jsonb().$type<VanTramo>(),
  /** Algún inversor no da sus entradas por separado: no se pudo comprobar que no cuente lo de otro. Nulo: había un solo inversor. */
  pvEstimado: boolean(),
}, (t) => [primaryKey({ columns: [t.sistemaId, t.ts] })])

/** Totales de un día local, en kWh. */
export const diarios = pgTable('diarios', {
  sistemaId: sistemaRef(),
  dia: date().notNull(),
  pv: doublePrecision(),
  carga: doublePrecision(),
  /** Falso solo si `carga` la contó el equipo. Nulo en lo guardado antes de anotarlo: no se sabe, y no se da por medida. */
  cargaCalculada: boolean(),
  importada: doublePrecision(),
  exportada: doublePrecision(),
  cargaBateria: doublePrecision(),
  descargaBateria: doublePrecision(),
  /** De la calle a la batería, solo si el equipo lo cuenta. Nulo: se deduce de los demás. */
  bateriaDeCalle: doublePrecision(),
  origenSolar: doublePrecision(),
  origenBateria: doublePrecision(),
  origenRed: doublePrecision(),
  /** Lo que dio la planta eléctrica y cuánto de eso gastó la casa. Nulo: el equipo no la mide. */
  generador: doublePrecision(),
  origenGenerador: doublePrecision(),
  /** Con qué reglas se repartió. Nulo: con las de antes, y hay que rehacerlo. Cero: ya no están sus tramos y solo se le puso tope al sol. */
  regla: integer(),
  /** Porción del día con datos, 0 a 1. Sin batería, de las horas de sol. */
  cobertura: doublePrecision().notNull(),
  origen: text().$type<Api.Lectura['origen']>().notNull().default('emulado'),
  /** Por clave, [mínimo, media, máximo] del día. */
  medidas: jsonb().$type<Record<string, [number, number, number]>>(),
  /** Como en `cubos`. `leidos`: aquellos de los que se sabe el día entero. */
  van: jsonb().$type<VanDia>(),
  pvEstimado: boolean(),
  /** Varios inversores leen la misma batería: se contó una vez. */
  bateriaEstimada: boolean(),
}, (t) => [primaryKey({ columns: [t.sistemaId, t.dia] })])

/*
 * Lo de cada inversor, solo donde hay dos o más: de aquí sale lo de la planta, que sigue en las tablas de arriba.
 *
 * `puesto` es el primer inversor que hubo en ese sitio: quien lo sustituye sigue su historia, y el relevo parte los contadores.
 * De un Link que no se sabe a cuál lee, sale del Link hasta que se sepa. No es una clave foránea: la historia se queda aunque
 * el equipo se quite de la ficha.
 */
export const crudoInversor = pgTable('crudo_inversor', {
  sistemaId: sistemaRef(),
  puesto: uuid().notNull(),
  ts: ts().notNull(),
  origen: text().$type<Api.Lectura['origen']>().notNull(),
  valores: jsonb().$type<Api.Lectura['valores']>().notNull(),
  fallidas: jsonb().$type<string[]>().notNull(),
}, (t) => [primaryKey({ columns: [t.sistemaId, t.puesto, t.ts] })])

export const ultimosInversor = pgTable('ultimos_inversor', {
  sistemaId: sistemaRef(),
  puesto: uuid().notNull(),
  ts: ts().notNull(),
  origen: text().$type<Api.Lectura['origen']>().notNull(),
  ritmo: integer().notNull(),
  fallidas: jsonb().$type<string[]>().notNull(),
  valores: jsonb().$type<Record<string, [number | string, number]>>().notNull(),
}, (t) => [primaryKey({ columns: [t.sistemaId, t.puesto] })])

export const cubosInversor = pgTable('cubos_inversor', {
  sistemaId: sistemaRef(),
  puesto: uuid().notNull(),
  ts: ts().notNull(),
  origen: text().$type<Api.Lectura['origen']>().notNull(),
  tension: doublePrecision(),
  generador: doublePrecision(),
  pv: doublePrecision(),
  /** De dónde sale `pv`: lo que declara, lo que suman sus entradas porque declaraba lo del grupo, o sin poder comprobarlo. */
  pvDe: text().$type<DeDondePv>().notNull().default('declarado'),
  carga: doublePrecision(),
  red: doublePrecision(),
  bateria: doublePrecision(),
  soc: doublePrecision(),
  contadores: jsonb().$type<Record<string, number>>().notNull().default({}),
  medidas: jsonb().$type<Record<string, number>>().notNull().default({}),
  tarde: boolean(),
}, (t) => [primaryKey({ columns: [t.sistemaId, t.puesto, t.ts] })])

export const diariosInversor = pgTable('diarios_inversor', {
  sistemaId: sistemaRef(),
  puesto: uuid().notNull(),
  dia: date().notNull(),
  pv: doublePrecision(),
  importada: doublePrecision(),
  exportada: doublePrecision(),
  cargaBateria: doublePrecision(),
  descargaBateria: doublePrecision(),
  generador: doublePrecision(),
  /** Se sabe todo lo que dio ese día: contado, o medido casi sin huecos. */
  entero: boolean().notNull(),
  pvEstimado: boolean().notNull().default(false),
  cobertura: doublePrecision().notNull(),
  origen: text().$type<Api.Lectura['origen']>().notNull(),
  medidas: jsonb().$type<Record<string, [number, number, number]>>(),
}, (t) => [primaryKey({ columns: [t.sistemaId, t.puesto, t.dia] })])

/** Uno de los inversores de un aviso. */
export interface Afectado {
  inversorId: string; nombre: string
  /** De ese inversor, los strings a los que les pasa. Vacío: es de él entero. */
  strings: { id: string; nombre: string }[]
  tecnico: string | null
  /** Quién lo sostiene: la lectura, un evento del Link. */
  fuentes: string[]
  desde: string; hasta: string | null
  /** Cuánto da frente a los iguales: -0.2 es un 20 % menos. */
  diferencia?: number
}

export const alertas = pgTable('alertas', {
  id: id(),
  sistemaId: sistemaRef(),
  codigo: text().notNull(),
  clase: text().$type<'red' | 'equipo' | 'bateria' | 'comunicacion' | 'garantia'>().notNull(),
  gravedad: text().$type<Api.Alerta['gravedad']>().notNull(),
  titulo: text().notNull(),
  detalle: text().notNull(),
  accion: text().$type<Api.Alerta['accion']>().notNull().default('ninguna'),
  asunto: text().$type<Api.Asunto>().notNull().default('aviso_equipo'),
  /** En las de la calle, quién la sostiene (la lectura, el Link, el inversor): es un solo apagón. */
  fuentes: jsonb().$type<string[]>().notNull().default([]),
  tecnico: text(),
  desde: ts().notNull(),
  hasta: ts(),
  veces: integer().notNull().default(1),
  /** Las veces que se dio por acabada y volvió a saltar: para la agenda, cada una es otro motivo. */
  reabierta: integer().notNull().default(0),
  /** En los apagones, cada corte por separado [desde, hasta]: el aviso los agrupa por día. Nulo: uno solo. */
  episodios: jsonb().$type<[string, string | null][]>(),
  /** Los strings que este aviso da por sin corriente. Nulo: no va de eso. */
  strings: jsonb().$type<string[]>(),
  /** Con varios inversores, a cuáles les pasa o les ha pasado. Nulo: es del sistema entero, o hay uno solo. */
  afectados: jsonb().$type<Afectado[]>(),
  /** En la inestabilidad de la red, cuántos saltos fueron, el mayor y si el inversor se soltó. */
  golpe: jsonb().$type<Api.Alerta['golpe']>(),
}, (t) => [
  index().on(t.sistemaId, t.codigo),
  // Nunca dos abiertas con el mismo código, aunque se evalúen a la vez.
  uniqueIndex('alertas_abierta_unica').on(t.sistemaId, t.codigo).where(sql`hasta is null`),
])

/** Las veces que había pasado, su gravedad y a cuántos les pasaba. */
export interface Oculta { veces: number; gravedad: Api.Alerta['gravedad']; cuantos: number }
/** Los avisos que cada uno ya vio en la campana. */
export const avisosLeidos = pgTable('avisos_leidos', {
  usuarioId: uuid().notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  alertaId: uuid().notNull().references(() => alertas.id, { onDelete: 'cascade' }),
  /** Cuántas veces había pasado al verlo: si vuelve a pasar, está otra vez sin leer. */
  veces: integer().notNull(),
  leido: ts().notNull(),
  /** La quitó de sus vistas previas, y cómo estaba al hacerlo: si se repite o empeora, vuelve a salir. Nulo: no la ha quitado. */
  oculta: jsonb().$type<Oculta>(),
}, (t) => [primaryKey({ columns: [t.usuarioId, t.alertaId] })])

export interface SistemaGuardado { equipos: (typeof equipos.$inferSelect)[]; strings: (typeof strings.$inferSelect)[] }

export const visitas = pgTable('visitas', {
  id: id(),
  sistemaId: sistemaRef(),
  tipo: text().$type<Api.VisitaResumen['tipo']>().notNull(),
  estado: text().$type<Api.VisitaResumen['estado']>().notNull(),
  /** Solo en las de antes de la agenda, y ya no se escribe: la hora se calcula (`consultas/agenda.ts`). */
  programada: ts(),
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
  /** La vigente, la que enseña el informe. */
  lectura: jsonb().$type<Api.Lectura>(),
  /** Las que se tomaron antes en esta misma visita. */
  lecturasAnteriores: jsonb().$type<Api.Lectura[]>().notNull().default([]),
  /** Minutos previstos. Nulo: los de su tipo. */
  duracionMin: integer(),
  /** Qué llevar, desde que alguien lo toca. Nulo: la propuesta del momento. */
  llevar: jsonb().$type<Api.ItemLlevar[]>(),
  /** Respuestas que puso una lectura y nadie ha tocado: solo esas cambia la siguiente. Nulo en las visitas de antes. */
  delInversor: jsonb().$type<string[]>(),
  proxima: date(),
  motivo: text(),
  alertaId: uuid().references(() => alertas.id, { onDelete: 'set null' }),
  solicitudId: uuid(),
  hallazgoId: uuid(),
  /** Equipos agregados, reemplazados o retirados; se aplican al cerrar. */
  cambios: jsonb().$type<Api.CambioEquipo[]>().notNull().default([]),
  /** Ya tiene algo anotado por alguien: no se puede mover. Lo que rellena el monitoreo no cuenta. */
  trabajada: boolean().notNull().default(false),
  cancelada: ts(),
  motivoCancelada: text(),
  /** Equipos y strings tal como estaban al empezar. */
  sistemaInicial: jsonb().$type<SistemaGuardado>(),
  /** Cuándo se empezó y cuándo se envió, con el reloj del servidor: su diferencia es lo que duró. */
  empezada: ts(),
  enviada: ts(),
  // ── Lo que decidió una persona. Con `tecnicoId`, `duracionMin` y `cancelada`, es la `Visita` de `@electsun/agenda` ──
  /** Sin día o sin técnico, está por agendar. */
  dia: date(),
  orden: doublePrecision().notNull().default(0),
  /** Lo que se le dijo al cliente además del día, en minutos de ese día. */
  dichoDesde: integer(),
  dichoHasta: integer(),
  confirmada: ts(),
  confirmadaPor: text(),
  /** Los que había al decidirla. */
  motivos: jsonb().$type<string[]>().notNull().default([]),
  sigue: uuid(),
  /** Se cerró sin resolver aquello por lo que iba, y no nació de nada más: sigue por agendar. */
  sinResolver: boolean().notNull().default(false),
  acompanan: jsonb().$type<string[]>(),
  deja: jsonb().$type<string[]>(),
  /** Quién la tuvo antes: lo que marcó sin señal se sigue aceptando. */
  tuvieron: jsonb().$type<string[]>().notNull().default([]),
  /** Cuándo dejó de ser de cada uno de ellos. Pasados unos días, lo que manden ya no entra. */
  dejaron: jsonb().$type<Record<string, string>>().notNull().default({}),
  /** La última vez que quien la llevaba la soltó. `id` lo pone el teléfono: repetirlo no la suelta otra vez. */
  soltada: jsonb().$type<{ id: string; quien: string; motivo: string; dia: string; fecha: string }>(),
  /** Los hallazgos, fotos y cambios que se quitaron: ni vuelven por un envío repetido ni quitarlos dos veces es un error. */
  quitados: jsonb().$type<string[]>().notNull().default([]),
  /** Cuándo se contestó cada pregunta, con el reloj del aparato, y quién. Lo que puso el inversor no está. */
  respondidas: jsonb().$type<Record<string, { cuando: string; quien: string }>>().notNull().default({}),
  /** Cuándo terminó según el técnico. */
  terminada: ts(),
  /**
   * Llegó trabajo de quien ya no la llevaba, o después de cancelarla. `faltan`: lo que quedó sin contestar al enviarla.
   * Con ella se escribe y no se ve la casa, hasta que la oficina la vuelve a poner (`dada`).
   */
  llego: jsonb().$type<{ porque: 'cancelada' | 'reasignada'; motivo: string | null; fecha: string; faltan?: string[]; dada?: true }>(),
  /** La visita que ahora es de otro: esta guarda lo que hizo en ella `tecnicoId`. */
  aparteDe: uuid(),
}, (t) => [index().on(t.sistemaId), index().on(t.tecnicoId), uniqueIndex('visitas_aparte').on(t.aparteDe, t.tecnicoId)])

/** Lo que se anota en la visita fuera de la hoja, un dato por fila (`notas.tablero`, `corte.abierto.b1`, `firma`). Aparte porque pesa: las listas no lo leen. */
export const campoVisita = pgTable('campo_visita', {
  visitaId: uuid().notNull().references(() => visitas.id, { onDelete: 'cascade' }),
  clave: text().notNull(),
  /** Nulo: se quitó. La fila queda para que algo más viejo no lo devuelva. */
  valor: jsonb(),
  /** Cuándo se anotó, con el reloj del aparato. */
  cuando: ts().notNull(),
  usuarioId: uuid().references(() => usuarios.id, { onDelete: 'set null' }),
  ocupa: integer().notNull(),
}, (t) => [primaryKey({ columns: [t.visitaId, t.clave] })])

/** Lo que marca el técnico, con la hora de su teléfono. No se cambia: se añade, o se borra un toque equivocado. */
export const hechosVisita = pgTable('hechos_visita', {
  /** Lo pone el teléfono: repetirlo no cuenta dos veces. */
  id: uuid().primaryKey(),
  visitaId: uuid().notNull().references(() => visitas.id, { onDelete: 'cascade' }),
  tecnicoId: uuid().notNull().references(() => usuarios.id),
  que: text().$type<Hecho['que']>().notNull(),
  cuando: ts().notNull(),
  /** Solo en «terminé». */
  resueltos: jsonb().$type<string[]>(),
  nota: text(),
  recibido: ts().notNull(),
  /** Quién lo dice. Lo que se supuso al enviar el informe cede ante lo que diga el técnico. */
  dijo: text().$type<'tecnico' | 'oficina' | 'nadie'>().notNull().default('tecnico'),
}, (t) => [index().on(t.visitaId), index().on(t.cuando)])

export const ausencias = pgTable('ausencias', {
  id: uuid().primaryKey(),
  tecnicoId: uuid().notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  desde: date().notNull(),
  hasta: date().notNull(),
  /** Por qué, si lo dijo. */
  nota: text(),
}, (t) => [index().on(t.tecnicoId)])

/** Por qué motivos ya no hace falta ir. No cierra nada de donde nacieron. */
export const descartes = pgTable('descartes', {
  /** El del motivo. */
  id: text().primaryKey(),
  sistemaId: sistemaRef(),
  cuando: ts().notNull(),
  quien: text().notNull(),
  nota: text().notNull(),
}, (t) => [index().on(t.sistemaId)])

export const fotos = pgTable('fotos', {
  id: id(),
  /** O es de una visita, o de una pieza de un sistema (`sistemaId`). */
  visitaId: uuid().references(() => visitas.id, { onDelete: 'cascade' }),
  sistemaId: uuid().references(() => sistemas.id, { onDelete: 'cascade' }),
  /** De una pieza: cuál, qué enseña, y la lectura del medidor si es de una. La pieza puede no haber llegado todavía. */
  pieza: text(),
  que: text().$type<Api.QueFoto>(),
  lecturaId: uuid(),
  quien: text(),
  hallazgoId: uuid(),
  campo: text(),
  tipo: text().$type<Api.Foto['tipo']>().notNull(),
  rotulo: text().notNull(),
  /** Cuándo se hizo, con el reloj del aparato. */
  tomada: ts().notNull(),
  /** Cuándo llegó. Nulo en las de antes de anotarlo, que tienen en `tomada` la hora de llegada. */
  recibida: ts(),
  sha256: text().notNull(),
  archivo: text().notNull(),
  /** Lo pone la app: un reintento devuelve la misma foto. */
  clienteId: uuid(),
}, (t) => [index().on(t.visitaId), index().on(t.sistemaId), uniqueIndex('fotos_reintento').on(t.visitaId, t.clienteId), uniqueIndex('fotos_pieza_reintento').on(t.sistemaId, t.clienteId),
  check('fotos_de_quien', sql`(${t.visitaId} is null) <> (${t.sistemaId} is null)`), check('fotos_de_pieza', sql`(${t.sistemaId} is null) = (${t.pieza} is null)`)])

/** Papeles de un sistema: planos, garantías, manuales. El archivo está en la carpeta `documentos`. */
export const documentos = pgTable('documentos', {
  id: id(),
  sistemaId: sistemaRef(),
  nombre: text().notNull(),
  tipo: text().$type<Api.TipoDocumento>().notNull(),
  ve: text().$type<Api.QuienVe>().notNull(),
  formato: text().$type<Api.Documento['formato']>().notNull(),
  bytes: integer().notNull(),
  sha256: text().notNull(),
  archivo: text().notNull(),
  subido: ts().notNull(),
  subidoPor: uuid().references(() => usuarios.id, { onDelete: 'set null' }),
  /** Lo pone la app: un reintento devuelve el mismo documento. */
  clienteId: uuid(),
}, (t) => [index().on(t.sistemaId), uniqueIndex('documentos_reintento').on(t.sistemaId, t.clienteId)])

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
  clienteId: uuid(),
  equipoId: uuid().references(() => equipos.id, { onDelete: 'set null' }),
  motivoDescarte: text(),
  /** Si quedó arreglado en la visita. Al cerrarla, lo que quedó `aqui` se da por resuelto. */
  queda: text().$type<NonNullable<Api.Hallazgo['queda']>>(),
}, (t) => [index().on(t.visitaId), uniqueIndex('hallazgos_reintento').on(t.visitaId, t.clienteId)])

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
  /** O es de un sistema, o de un cliente que aún no lo tiene: nunca de los dos. */
  sistemaId: uuid().references(() => sistemas.id, { onDelete: 'cascade' }),
  clienteId: uuid().references(() => clientes.id, { onDelete: 'cascade' }),
  motivo: text().notNull(),
  estado: text().$type<Api.Cotizacion['estado']>().notNull(),
  vence: date().notNull(),
  retornoAnios: doublePrecision(),
  hallazgoId: uuid().references(() => hallazgos.id, { onDelete: 'set null' }),
  cubierto: text().$type<NonNullable<Api.Cotizacion['cubierto']>>(),
  /** La pone el servidor al enviarla. */
  enviada: ts(),
  /** Lo que ocupa el trabajo, para agendarlo. */
  duracionMin: integer(),
  /** Enviada desde que se anota lo de abajo. En las de antes, que esté vacío no dice que no le llegara. */
  seguida: boolean().notNull().default(false),
  /** La primera vez que salió en una respuesta de su app. No dice que la abriera. */
  entregada: ts(),
  /** Cuándo la abrió el cliente: lo dice su app. */
  vista: ts(),
  /** Lo que se le escribe al cliente junto a los precios. */
  nota: text(),
  /** Si la respuesta la anotó la oficina y no él desde su app. */
  anotada: jsonb().$type<Api.Anotada>(),
  /** El `clienteId` de quien la creó: repetir el envío no hace otra. */
  reintento: uuid(),
}, (t) => [index().on(t.sistemaId), index().on(t.clienteId), uniqueIndex().on(t.reintento), check('cotizaciones_de_quien', sql`(${t.sistemaId} is null) <> (${t.clienteId} is null)`)])

/** Lo que la oficina puede deshacer: quién lo hizo, quién lo deshizo y cómo estaba antes. Solo se añade. */
export const registro = pgTable('registro', {
  /** En el orden en que pasó. */
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  que: text().$type<'cobro' | 'atendida' | 'enviada' | 'cobro_deshecho' | 'atendida_deshecha' | 'envio_deshecho' | 'respuesta' | 'respuesta_deshecha' | 'cuota_parada' | 'cuota_apuntada' | 'cuenta_creada' | 'cuenta_corregida' | 'cuenta_enlace' | 'acceso_quitado' | 'acceso_devuelto'>().notNull(),
  /** La factura, la solicitud, la cotización o el sistema. */
  de: uuid().notNull(),
  cuando: ts().notNull(),
  quien: text().notNull(),
  antes: jsonb().$type<Record<string, unknown>>(),
}, (t) => [index().on(t.de)])

/** Lo que alguien de Electsun contó desde la app porque algo iba mal. Lo leen la oficina y los administradores. */
export const problemas = pgTable('problemas', {
  /** El que le puso el aparato: un reintento no lo apunta dos veces. */
  id: uuid().primaryKey(),
  usuarioId: uuid().references(() => usuarios.id, { onDelete: 'set null' }),
  /** El nombre y el papel de entonces. */
  quien: text().notNull(),
  rol: text().$type<Api.ProblemaContado['rol']>().notNull(),
  texto: text().notNull(),
  pantalla: text().notNull(),
  /** Sin referencia: lo contado se queda aunque lo que se miraba se borre, o no llegue a existir. */
  sistemaId: uuid(),
  visitaId: uuid(),
  cuando: ts().notNull(),
  recibido: ts().notNull(),
  aparato: jsonb().$type<Api.AparatoDeProblema>().notNull(),
  errores: jsonb().$type<Api.ErrorVisto[]>().notNull(),
  /** La foto, en la carpeta `problemas`, con su huella. */
  archivo: text(),
  sha256: text(),
  arreglado: ts(),
  arregladoPor: text(),
}, (t) => [index().on(t.cuando), index().on(t.usuarioId, t.recibido)])

/** Lo que ya no está averiado: desde cuándo y hasta cuándo lo estuvo. Lo de ahora va en `sistemas.averia`. */
export const averias = pgTable('averias', {
  id: id(),
  sistemaId: sistemaRef(),
  motivo: text().notNull(),
  desde: ts().notNull(),
  hasta: ts().notNull(),
}, (t) => [index().on(t.sistemaId, t.hasta)])

/** Hasta qué número se ha dado en cada serie (`COT-2027-`). No baja aunque se borre lo que lo llevaba. */
export const contadores = pgTable('contadores', {
  serie: text().primaryKey(),
  ultimo: integer().notNull(),
})

export const preferencias = pgTable('preferencias', {
  usuarioId: uuid().notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  clave: text().notNull(),
  valor: jsonb().$type<Api.Preferencia>().notNull(),
  puesta: ts().notNull(),
}, (t) => [primaryKey({ columns: [t.usuarioId, t.clave] })])

export const facturas = pgTable('facturas', {
  id: id(),
  ...importes(),
  estado: text().$type<Api.Factura['estado']>().notNull(),
  emitida: date().notNull(),
  cotizacionId: uuid().references(() => cotizaciones.id, { onDelete: 'set null' }),
  pagada: date(),
  formaPago: text().$type<NonNullable<Api.Factura['formaPago']>>(),
  /** Solo en los cobros del plan: su concepto y el período que cobran. */
  concepto: text(),
  periodoDesde: date(),
  periodoHasta: date(),
  comprobante: text(),
  /** No se cobra ni suma. La fila se queda: su período no se vuelve a generar. */
  anulada: jsonb().$type<NonNullable<Api.Factura['anulada']> & { por: string }>(),
}, (t) => [index().on(t.sistemaId), uniqueIndex().on(t.sistemaId, t.periodoDesde)])

export const solicitudes = pgTable('solicitudes', {
  id: id(),
  sistemaId: sistemaRef(),
  tipo: text().$type<Api.Solicitud['tipo']>().notNull(),
  detalle: text().notNull(),
  creada: ts().notNull(),
  estado: text().$type<Api.Solicitud['estado']>().notNull().default('enviada'),
  alertaId: uuid().references(() => alertas.id, { onDelete: 'set null' }),
  equipoId: uuid().references(() => equipos.id, { onDelete: 'set null' }),
  /** La visita con la que se resuelve. */
  visitaId: uuid().references(() => visitas.id, { onDelete: 'set null' }),
  nota: text(),
  /** Al darla por atendida sin visita; con visita, lo dice ella. */
  cerrada: jsonb().$type<NonNullable<Api.FilaSolicitud['cerrada']>>(),
}, (t) => [index().on(t.sistemaId)])

export const escaneos = pgTable('escaneos', {
  id: id(),
  sistemaId: sistemaRef(),
  resultado: jsonb().$type<Api.Escaneo>().notNull(),
}, (t) => [index().on(t.sistemaId)])

/** El clima de MET Norway por casilla de 0,1°: se conserva para no repetir consultas y para saber cómo fue un día. */
export const climaHoras = pgTable('clima_horas', {
  zona: text().notNull(),
  ts: ts().notNull(),
  /** Cuántas horas cubre. */
  horas: integer().notNull(),
  datos: jsonb().$type<import('../clima/comun.ts').Tiempo>().notNull(),
}, (t) => [primaryKey({ columns: [t.zona, t.ts] })])

export const climaZonas = pgTable('clima_zonas', {
  zona: text().primaryKey(),
  /** Antes de esto no se vuelve a preguntar. */
  expira: ts(),
  /** El `Last-Modified` tal cual, para preguntar solo si cambió. */
  modificado: text(),
  /** La última vez que la fuente contestó bien. */
  obtenido: ts(),
  /** La última vez que se intentó. */
  intento: ts(),
})

/** El sol que hubo cada día en los puntos de la rejilla de NASA POWER. Solo lo que se sabe: un día sin medir no tiene fila. */
export const solDias = pgTable('sol_dias', {
  dia: date().notNull(),
  latitud: doublePrecision().notNull(),
  longitud: doublePrecision().notNull(),
  /** kWh/m² en horizontal en todo el día. */
  kwh: doublePrecision().notNull(),
}, (t) => [primaryKey({ columns: [t.dia, t.latitud, t.longitud] })])

/** Lo que se pronosticó para cada día antes de que pasara: con ello se mide cuánto falla. */
export const pronosticos = pgTable('pronosticos', {
  sistemaId: sistemaRef(),
  dia: date().notNull(),
  kwh: doublePrecision().notNull(),
  creado: ts().notNull(),
}, (t) => [primaryKey({ columns: [t.sistemaId, t.dia] })])

/** Cada vez que el inversor que contesta pasó a ser otro: ahí los contadores dejan de seguir. */
export const relevos = pgTable('relevos', {
  id: id(),
  sistemaId: sistemaRef(),
  ts: ts().notNull(),
  antes: jsonb().$type<IdentidadInversor>().notNull(),
  despues: jsonb().$type<IdentidadInversor>().notNull(),
  /** En cuál de varios fue. Nulo: había uno solo. */
  puesto: uuid(),
}, (t) => [index().on(t.sistemaId, t.ts)])

/**
 * Los teléfonos a los que se les avisa. `sesion` es la huella de la sesión con la que se apuntó, sin clave foránea a
 * propósito: al restaurar una copia se vacían las sesiones y una cascada descuadraría la cuenta de filas. Solo se avisa a la
 * que tiene su sesión viva (`consultas/aparatos.ts`), y la que se cierra se la lleva.
 */
export const aparatos = pgTable('aparatos', {
  sesion: text().primaryKey(),
  /**
   * La ficha con la que el mensajero encuentra el teléfono. De una sola persona. No sale en registros ni en respuestas.
   * Nula: ese teléfono no tiene mensajero y pregunta él; nunca se le manda nada.
   */
  ficha: text().unique(),
  usuarioId: uuid().notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  plataforma: text().$type<Api.Plataforma>().notNull(),
  puesto: ts().notNull(),
}, (t) => [index().on(t.usuarioId)])

// ── Qué quiere cada quien que le avisen (`docs/avisos.md`). Sin fila, lo de fábrica de su papel. ──
/** Lo que no es de ningún sistema. */
export const avisosAjustes = pgTable('avisos_ajustes', {
  usuarioId: uuid().primaryKey().references(() => usuarios.id, { onDelete: 'cascade' }),
  /** Nulas: las de fábrica. */
  general: jsonb().$type<Api.ReglaAvisos>(),
  mios: jsonb().$type<Api.ReglaAvisos>(),
  /** En minutos desde las 12 am. Nula: de noche suena igual que de día. */
  noche: jsonb().$type<Api.NocheAvisos>().default({ desde: 1260, hasta: 420 }),
  pausa: ts(),
})

/** La regla propia de un sistema y si es de los míos. Marcarlo no da permiso para verlo. */
export const avisosSistemas = pgTable('avisos_sistemas', {
  usuarioId: uuid().notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  sistemaId: sistemaRef(),
  regla: jsonb().$type<Api.ReglaAvisos>(),
  mio: boolean().notNull().default(false),
}, (t) => [primaryKey({ columns: [t.usuarioId, t.sistemaId] }), index().on(t.sistemaId)])

/** Un grupo de una persona: una lista a mano (`avisos_grupos_sistemas`) o un filtro, que recoge solos los sistemas nuevos. */
export const avisosGrupos = pgTable('avisos_grupos', {
  id: id(),
  usuarioId: uuid().notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  nombre: text().notNull(),
  de: text().$type<Api.CriterioGrupo['de']>().notNull(),
  /** Solo en los filtros: lo que no dicen, no filtra. */
  tipo: text().$type<Api.TipoSistema>(),
  provincia: text(),
  tecnicoId: uuid().references(() => usuarios.id, { onDelete: 'cascade' }),
  regla: jsonb().$type<Api.ReglaAvisos>().notNull(),
  creado: ts().notNull(),
}, (t) => [index().on(t.usuarioId)])

export const avisosGruposSistemas = pgTable('avisos_grupos_sistemas', {
  grupoId: uuid().notNull().references(() => avisosGrupos.id, { onDelete: 'cascade' }),
  sistemaId: sistemaRef(),
}, (t) => [primaryKey({ columns: [t.grupoId, t.sistemaId] }), index().on(t.sistemaId)])

/**
 * Qué fila cambió y cómo estaba. Lo apuntan disparadores de la base (migración 0038), en la misma operación que lo provoca:
 * ningún camino se lo salta. `avisos/anotar.ts` lo convierte en avisos y lo borra.
 */
export const sucesos = pgTable('sucesos', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  tabla: text().$type<'alertas' | 'visitas' | 'solicitudes' | 'cotizaciones'>().notNull(),
  fila: uuid().notNull(),
  /** Cómo estaba antes. Nulo: es nueva. */
  antes: jsonb().$type<Record<string, unknown>>(),
  /** Quién lo hizo, si se sabe (lo de la agenda): a quien lo hace no se le avisa. */
  autor: text(),
})

/** Un aviso para una persona, y a la vez su cola de envío. La llave es su causa: repetirla no hace otro. */
export const avisos = pgTable('avisos', {
  usuarioId: uuid().notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  llave: text().notNull(),
  /** Sale de la llave y la persona: el mismo tras un reinicio o en el servidor de respaldo, y no dice nada. */
  numero: bigint({ mode: 'number' }).notNull(),
  que: text().$type<Api.QueAviso | 'repasar'>().notNull(),
  sistemaId: uuid().references(() => sistemas.id, { onDelete: 'cascade' }),
  /** La alerta, visita, cotización o solicitud. Nulo: habla de varias. */
  ref: uuid(),
  datos: jsonb().$type<import('../avisos/reglas.ts').DatosAviso>().notNull().default({}),
  creado: ts().notNull(),
  /** Antes de esto no se hace nada con él: la espera, las 7 de la mañana o el reintento. */
  para: ts().notNull(),
  caduca: ts().notNull(),
  /** Desde cuándo lo puede pedir la app. Nulo: aún no toca. */
  liberado: ts(),
  /** Cuándo se le mandó al mensajero. Se apunta antes de mandar: un corte a mitad no lo repite. */
  empujado: ts(),
  intentos: integer().notNull().default(0),
  visto: ts(),
  descartado: ts(),
}, (t) => [primaryKey({ columns: [t.usuarioId, t.llave] }), index().on(t.ref), index().on(t.numero), index().on(t.para).where(sql`empujado is null and descartado is null`)])

// ── Las vistas personalizadas (`docs/personalizar.md`). Cada fila es una capa: solo lo que cambia. ──
/** Lo de cada persona: para un sistema, o (sin él) para todos. */
export const vistasPersonales = pgTable('vistas_personales', {
  usuarioId: uuid().notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  vista: text().$type<Api.NombreVista>().notNull(),
  sistemaId: uuid().references(() => sistemas.id, { onDelete: 'cascade' }),
  cambios: jsonb().$type<Api.Cambios>().notNull(),
  version: integer().notNull(),
  cuando: ts().notNull(),
}, (t) => [unique('vistas_personales_una').on(t.usuarioId, t.vista, t.sistemaId).nullsNotDistinct()])

/** Lo que la oficina ajustó para lo que ve el cliente de un sistema. */
export const vistasSistema = pgTable('vistas_sistema', {
  sistemaId: sistemaRef(),
  vista: text().$type<Api.NombreVista>().notNull(),
  cambios: jsonb().$type<Api.Cambios>().notNull(),
  version: integer().notNull(),
  usuarioId: uuid().references(() => usuarios.id, { onDelete: 'set null' }),
  /** Se conserva aunque la cuenta se borre. */
  quien: text().notNull(),
  cuando: ts().notNull(),
}, (t) => [primaryKey({ columns: [t.sistemaId, t.vista] })])

export const plantillas = pgTable('plantillas_vista', {
  id: id(),
  nombre: text().notNull(),
  vistas: jsonb().$type<Api.VistasDePlantilla>().notNull(),
  version: integer().notNull(),
  usuarioId: uuid().references(() => usuarios.id, { onDelete: 'set null' }),
  quien: text().notNull(),
  cuando: ts().notNull(),
})

/** Qué plantilla usa cada sistema. Sin fila, ninguna. */
export const plantillasDeSistema = pgTable('plantillas_vista_sistema', {
  sistemaId: uuid().primaryKey().references(() => sistemas.id, { onDelete: 'cascade' }),
  plantillaId: uuid().notNull().references(() => plantillas.id, { onDelete: 'cascade' }),
  quien: text().notNull(),
  cuando: ts().notNull(),
}, (t) => [index().on(t.plantillaId)])

/** Cada vez que alguien encendió o apagó una función en prueba. Manda la última; sin ninguna, lo de fábrica. */
export const funcionesCambios = pgTable('funciones_cambios', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  funcion: text().$type<Funcion>().notNull(),
  encendida: boolean().notNull(),
  cuando: ts().notNull(),
  quien: text().notNull(),
  usuarioId: uuid(),
})
