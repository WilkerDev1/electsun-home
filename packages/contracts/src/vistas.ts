/**
 * Las vistas que cada quien personaliza: la forma de cada capa y lo que viaja por las rutas. El catálogo de tarjetas y las
 * cuentas (qué se ve, quién puede qué) están en `packages/vistas`; aquí solo la forma. Diseño en `docs/personalizar.md`.
 */
import { z } from 'zod'

export const NombreVista = z.enum(['inicio-cliente', 'energia-cliente', 'equipos-cliente', 'inicio-tecnico', 'inicio-admin', 'sistema-tecnico', 'sistema-admin'])
/** El tipo de tarjeta y, solo en las que se repiten, cuál de ellas: `bateria`, `grafica:x1`. */
export const IdCarta = z.string().regex(/^[a-z][a-z0-9-]{0,29}(:[a-z0-9-]{1,36})?$/)
/** Qué mide una gráfica propia, sobre cuánto tiempo y con qué dibujo. Las claves, las de `METRICAS`. */
export const ConfigGrafica = z.strictObject({
  medidas: z.array(z.string().min(1).max(80)).min(1).max(3),
  periodo: z.enum(['dia', 'semana', 'mes', 'anio']),
  forma: z.enum(['linea', 'area', 'barras']),
})

const ids = z.array(IdCarta).max(120)
const Anadida = z.strictObject({ id: IdCarta, config: ConfigGrafica.optional() })
const EnTalla = z.strictObject({ id: IdCarta, t: z.int().min(0).max(9) })
/** Lo que solo vale en el teléfono o solo en la computadora: lo que ya se había ordenado antes, cada aparato con lo suyo. */
const EnUnaForma = z.strictObject({ puestas: z.array(Anadida).max(120).optional(), quitadas: ids.optional() })

/** Lo que cambia una capa sobre las de debajo. Solo lo que cambia: lo que no nombra, sigue como venga. */
export const Cambios = z.strictObject({
  puestas: z.array(Anadida).max(120).optional(),
  quitadas: ids.optional(),
  recogidas: ids.optional(),
  /** Las que abajo vienen recogidas y aquí se abren. */
  abiertas: ids.optional(),
  orden: z.strictObject({ movil: ids.optional(), ancho: z.array(EnTalla).max(120).optional() }).optional(),
  en: z.strictObject({ movil: EnUnaForma.optional(), ancho: EnUnaForma.optional() }).optional(),
  /** Solo en las de la oficina: no las quita el cliente; ni se le ofrecen; las de oficina que se le abren. */
  fijas: ids.optional(),
  ocultas: ids.optional(),
  ofrecidas: ids.optional(),
  /** Solo en las de cada persona: lo que ya ha visto. Lo que llegue de la oficina y no esté aquí va como «Nueva». */
  conocidas: z.array(IdCarta).max(300).optional(),
})

const version = z.int().min(0)
const ts = z.iso.datetime()
/** Una capa guardada. `version`: la que hay que mandar para sustituirla; 0 si no hay nada. */
export const CapaGuardada = z.strictObject({ cambios: Cambios, version, quien: z.string().nullable(), cuando: ts.nullable() })

/** Lo que una cuenta del cliente cambió: para todas sus casas y para esta. */
export const DelCliente = z.strictObject({ quien: z.string(), todos: Cambios, mio: Cambios })

export const VistaGuardada = z.strictObject({
  vista: NombreVista,
  sistemaId: z.uuid().nullable(),
  /** La plantilla del sistema. Al cliente, sin nombre ni nada suyo: solo lo que le cambia. */
  plantilla: CapaGuardada.extend({ id: z.uuid().nullable(), nombre: z.string().nullable() }).nullable(),
  /** Lo que la oficina ajustó para este sistema. */
  sistema: CapaGuardada.nullable(),
  /** Lo mío para todos los sistemas. */
  todos: CapaGuardada,
  /** Lo mío para este sistema. Nulo: la vista no es de un sistema. */
  mio: CapaGuardada.nullable(),
  /** Los tipos de tarjeta que se pueden ver y añadir aquí. A un cliente no le llega lo que no está. */
  disponibles: z.array(z.string()),
  /** A la oficina, lo que cambió en esta vista cada cuenta de ese cliente, para decirlo y no pisarlo. Solo las que cambiaron algo. A los demás, nulo. */
  delCliente: z.array(DelCliente).nullable(),
})

export const EntradaCapa = z.strictObject({ cambios: Cambios, version })

const nombre = z.string().trim().min(1).max(60)
/** Las plantillas tocan solo lo que ve un cliente. */
export const VistasDePlantilla = z.strictObject({ 'inicio-cliente': Cambios.optional(), 'energia-cliente': Cambios.optional(), 'equipos-cliente': Cambios.optional() })
export const PlantillaVista = z.strictObject({ id: z.uuid(), nombre, vistas: VistasDePlantilla, version, quien: z.string().nullable(), cuando: ts, sistemas: z.array(z.uuid()) })
export const PlantillasVista = z.strictObject({
  plantillas: z.array(PlantillaVista),
  /** Los sistemas que además tienen ajustes propios, y en qué vistas. */
  ajustados: z.array(z.strictObject({ sistemaId: z.uuid(), vistas: z.array(NombreVista) })),
})
export const EntradaPlantilla = z.strictObject({ nombre, vistas: VistasDePlantilla })
export const EntradaPlantillaCambio = z.strictObject({ nombre: nombre.optional(), vistas: VistasDePlantilla.optional(), version })
export const EntradaAsignar = z.strictObject({ plantillaId: z.uuid().nullable(), sistemas: z.array(z.uuid()).min(1).max(500) })

export type NombreVista = z.output<typeof NombreVista>
export type ConfigGrafica = z.output<typeof ConfigGrafica>
export type Cambios = z.output<typeof Cambios>
export type CapaGuardada = z.output<typeof CapaGuardada>
export type DelCliente = z.output<typeof DelCliente>
export type VistaGuardada = z.output<typeof VistaGuardada>
export type PlantillaVista = z.output<typeof PlantillaVista>
export type PlantillasVista = z.output<typeof PlantillasVista>
export type VistasDePlantilla = z.output<typeof VistasDePlantilla>
