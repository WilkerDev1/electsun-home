/**
 * La instalación de un sistema: sus piezas y sus cables, tal como los anotó alguien, con lo que se deduce de la ficha.
 *
 * Las formas son las de `@electsun/instalacion`: aquí están escritas como contrato y una prueba comprueba que son las mismas.
 * Un dato que nadie anotó no viene o viene nulo. Nada de aquí son pasos de trabajo ni dice que algo se pueda tocar.
 */
import { z } from 'zod'

const uuid = z.uuid()
const ts = z.iso.datetime()
const dia = z.iso.date()
/** De una pieza o de un cable. Los de la plantilla son fijos; los demás los pone quien la añade. */
const Id = z.string().min(1).max(200)
const amperios = z.number().positive().max(10_000)

// ── Las formas del paquete ─────────────────────────────────────────────────
export const ClasePieza = z.enum([
  'calle', 'medidor', 'pinza', 'transferencia', 'bypass', 'generador', 'transformador', 'tablero', 'breaker', 'fusible', 'seccionador',
  'protector', 'tierra', 'panel', 'bateria', 'inversor', 'monitoreo', 'carga',
])
/** Quién y cuándo, en milisegundos. */
export const Anotado = z.strictObject({ quien: z.string(), cuando: z.number() })
/** Lo que se puede anotar de una pieza. Qué significa cada campo está en `packages/instalacion/src/tipos.ts`. */
const DATOS_PIEZA = {
  marca: z.string().trim().max(80).nullable().optional(),
  modelo: z.string().trim().max(120).nullable().optional(),
  amperios: amperios.nullable().optional(),
  cuantos: z.int().min(1).max(50).nullable().optional(),
  polos: z.union([z.literal(1), z.literal(2), z.literal(3)]).nullable().optional(),
  al100: z.boolean().optional(),
  dentro: Id.optional(),
  completo: z.boolean().optional(),
  resto: z.boolean().optional(),
  motor: z.boolean().nullable().optional(),
  posicion: Id.nullable().optional(),
  puesto: z.boolean().nullable().optional(),
  sinPinza: z.boolean().optional(),
  directo: z.boolean().nullable().optional(),
  multiplicador: z.number().positive().max(10_000).nullable().optional(),
  registros: z.enum(['dos', 'neto']).nullable().optional(),
  visto: z.strictObject({ estado: z.enum(['bien', 'mal']), fecha: dia }).nullable().optional(),
}
const Nombre = z.string().trim().min(1).max(80)
export const Pieza = z.strictObject({
  id: Id, clase: ClasePieza, nombre: z.string(),
  /** El equipo de la ficha, y en `panel` su string. Vienen de ella: no se anotan aquí. */
  equipo: Id.optional(), string: Id.optional(),
  /** En la pinza de la entrada, la pieza del inversor que la lee. Sale de `como.pinzaDe`: tampoco se anota aquí. */
  inversor: Id.nullable().optional(),
  ...DATOS_PIEZA,
  /** Nulo: la puso la plantilla y nadie la ha anotado. */
  anotado: Anotado.nullable().optional(),
})
export const PuertoInversor = z.templateLiteral(['pv.', z.number()]).or(z.enum(['bateria', 'red', 'respaldo', 'generador', 'datos']))
const DATOS_CABLE = {
  calibre: z.string().trim().min(1).max(40).nullable().optional(),
  material: z.enum(['cobre', 'aluminio']).nullable().optional(),
  porPolo: z.int().min(1).max(24).nullable().optional(),
  largoM: z.number().positive().max(5000).nullable().optional(),
  va: z.enum(['tubo', 'aire']).nullable().optional(),
  aguantaA: amperios.nullable().optional(),
  tipo: z.string().trim().min(1).max(80).nullable().optional(),
}
export const Cable = z.strictObject({ id: Id, de: Id, a: Id, puerto: PuertoInversor.optional(), ...DATOS_CABLE, anotado: Anotado.nullable().optional() })
const SERVICIO = {
  voltaje: z.enum(['120/240', '120/208', '277/480']).nullable(),
  fases: z.union([z.literal(1), z.literal(3)]).nullable(),
  amperios: amperios.nullable(),
  medicionNeta: z.boolean().nullable(),
  contrato: z.string().trim().max(60).nullable().optional(),
}
/** El voltaje y las fases son los de `ficha.red`: es el mismo dato visto desde aquí. */
export const Servicio = z.strictObject(SERVICIO)
const numero = z.number().nullable()
export const EquipoDeInstalacion = z.strictObject({
  id: Id, catalogoId: z.string().nullable(), tipo: z.enum(['panel', 'inversor', 'bateria', 'monitoreo', 'otro']), modelo: z.string(), cantidad: z.number(),
  tecnica: z.discriminatedUnion('tipo', [
    z.strictObject({ tipo: z.literal('panel'), potenciaW: numero, vocV: numero, iscA: numero, vmpV: numero, impA: numero }),
    z.strictObject({ tipo: z.literal('inversor'), potenciaKw: numero, mpptMinV: numero, mpptMaxV: numero, entradas: numero, tensionMaxV: numero, corrientePorEntradaA: numero }),
    z.strictObject({ tipo: z.literal('bateria'), capacidadKwh: numero, tensionV: numero, corrienteMaxA: numero }),
  ]).nullable(),
})
export const StringDeInstalacion = z.strictObject({
  id: Id, mppt: z.number(), nombre: z.string(), panelId: Id, enSerie: z.number(),
  /** De qué inversor es, si hay varios. Nulo: no se sabe. */
  inversorId: Id.nullable().optional(),
})
export const SupuestoInstalacion = z.enum([
  'factor_potencia', 'reparto_fases', 'vatios_de_amperios', 'baterias_iguales', 'servicio_120_240', 'fases_iguales', 'salida_como_calle', 'transferencia_en_calle',
  'bypass_sin_poner', 'como_se_anoto', 'nada_antes', 'pinza_en_entrada', 'pinza_en_inversor', 'tabla_cable', 'cable_caliente', 'cuentan_igual', 'historia_incompleta',
  'a_prorrata', 'sigue_igual', 'registro_consumo', 'no_se_tapan', 'entregado_no_cuenta', 'segun_el_sol', 'entrada_sola',
  'misma_bateria', 'solo_sus_paneles', 'sin_perdidas', 'potencia_aparente', 'aparente_de_antes',
])
export const PorqueInstalacion = z.enum([
  'sin_monitoreo', 'sin_lectura', 'no_lo_ve', 'falta_pinza', 'bypass_puesto', 'quizas_bypass', 'cuelga_antes', 'comparten_entrada', 'luz_o_breaker', 'falta_polos',
  'falta_amperios', 'falta_cable', 'no_aplica', 'falta_largo', 'sin_calle', 'falta_lectura', 'falta_historia', 'no_cuadra',
  'falta_pinza_de', 'falta_inversor', 'faltan_inversores', 'bateria_compartida', 'del_grupo', 'salida_sin_signo',
])
/** Un número con lo que hubo que suponer, o por qué falta. `SUPUESTOS` y `PORQUES` del paquete lo dicen en palabras. */
export const ValorInstalacion = z.union([
  z.strictObject({ valor: z.number(), tipo: z.enum(['medido', 'calculado', 'estimado']), supone: z.array(SupuestoInstalacion).optional() }),
  z.strictObject({
    valor: z.null(), motivo: z.enum(['sin_datos', 'sin_medida', 'sin_capacidad', 'sin_calle', 'sin_historia', 'incompleto']), porque: PorqueInstalacion,
    /** Lo que suman los inversores que sí se leen: «4 de 5». `valor` no se enseña nunca sin eso. */
    van: z.strictObject({ valor: z.number(), leidos: z.number(), de: z.number() }).optional(),
  }),
])
export const FaltaInstalacion = z.strictObject({ donde: z.string(), datos: z.array(z.string()), gana: z.string(), abre: z.array(z.string()) })

// ── Cómo es el sistema ─────────────────────────────────────────────────────
/** De lo que sale el dibujo de partida. Nulo: nadie lo ha dicho, y se dibuja lo normal. */
export const ComoEs = z.strictObject({
  tipo: z.enum(['inyeccion', 'hibrido', 'aislado']),
  casa: z.enum(['toda', 'respaldo']).nullable(),
  generador: z.enum(['no', 'inversor', 'red', 'transferencia']).nullable(),
  bypass: z.boolean().nullable(),
  pinza: z.enum(['inversor', 'entrada', 'no']).nullable(),
  /** De qué inversor es la pinza de la entrada, si hay varios. Nulo: nadie lo ha dicho. */
  pinzaDe: uuid.nullable().optional(),
})

// ── Dónde va cada cosa en el dibujo ────────────────────────────────────────
/** `alta`: el teléfono. `ancha`: la pantalla ancha. `montaje`: la de los equipos grandes, en escritorio. */
export const FormaDibujo = z.enum(['alta', 'ancha', 'montaje'])
/** La esquina de cada tarjeta, en pasos de rejilla. Lo que no está se ordena solo. */
const paso = z.number().min(-5000).max(5000)
export const Disposicion = z.record(Id, z.tuple([paso, paso])).refine((x) => Object.keys(x).length <= 1200, 'Son demasiadas piezas.')
/**
 * `sitios`: la disposición entera; vacía, se ordena sola. Nulo: quitarla (la del cliente deja ver otra vez la del técnico).
 * `cuando`: si ya hay una más nueva, no cambia nada.
 */
export const EntradaDibujo = z.strictObject({ forma: FormaDibujo, sitios: Disposicion.nullable(), cuando: ts.optional() })
export const Dibujo = z.strictObject({
  alta: Disposicion, ancha: Disposicion, montaje: Disposicion.optional(),
  /** Verdadero: es la del propio cliente, no la del técnico. */
  propio: z.strictObject({ alta: z.boolean(), ancha: z.boolean(), montaje: z.boolean().optional() }),
})

// ── Cambios ────────────────────────────────────────────────────────────────
/** Solo cambia lo que se manda; nulo lo borra. Vacío: alguien lo miró y está como se ve. */
const DatosPieza = z.strictObject({ ...Object.fromEntries(Object.entries(DATOS_PIEZA).map(([k, v]) => [k, v.nullable()])) as { [K in keyof typeof DATOS_PIEZA]: z.ZodNullable<(typeof DATOS_PIEZA)[K]> }, nombre: Nombre.optional() })
const DatosCable = z.strictObject(DATOS_CABLE)
const PiezaNueva = z.strictObject({ id: Id, clase: ClasePieza, nombre: Nombre, ...DATOS_PIEZA })
const CableNuevo = Cable.omit({ anotado: true })
/** Uno del catálogo, o lo que se sepa de uno que no está. Sin modelo: se sabe que lo hay, no cuál es. */
const QueEquipo = z.union([
  z.strictObject({ catalogoId: z.string().max(200) }),
  z.strictObject({ tipo: z.enum(['panel', 'inversor', 'bateria', 'otro']), marca: z.string().trim().max(80).nullable().optional(), modelo: z.string().trim().max(120).nullable().optional() }),
])
/** `id` y `cuando` los pone el aparato, con su reloj. Repetirlo no lo cuenta dos veces, y no importa en qué orden lleguen: vale lo último que se hizo. */
const cambio = { id: uuid, cuando: ts }
export const CambioInstalacion = z.discriminatedUnion('que', [
  z.strictObject({ ...cambio, que: z.literal('pieza'), pieza: Id, datos: DatosPieza }),
  z.strictObject({ ...cambio, que: z.literal('cable'), cable: Id, datos: DatosCable }),
  /** El voltaje va con sus fases. */
  z.strictObject({ ...cambio, que: z.literal('servicio'), datos: z.strictObject(SERVICIO).partial().refine((x) => (x.voltaje === undefined) === (x.fases === undefined) && !x.voltaje === !x.fases, 'El voltaje y las fases van juntos.') }),
  z.strictObject({ ...cambio, que: z.literal('como'), datos: ComoEs.partial() }),
  /** Una pieza en medio de un cable. `nuevo`: el identificador del trozo que queda detrás de ella. */
  z.strictObject({ ...cambio, que: z.literal('insertar'), cable: Id, pieza: PiezaNueva, nuevo: Id }),
  /** Colgar algo que no va en medio de un cable, como un circuito de un tablero, o recablear. `quita`: piezas o cables. */
  z.strictObject({ ...cambio, que: z.literal('armar'), piezas: z.array(PiezaNueva).max(100).default([]), cables: z.array(CableNuevo).max(200).default([]), quita: z.array(Id).max(300).default([]) }),
  /** Si estaba en medio de un cable, se vuelve a unir. */
  z.strictObject({ ...cambio, que: z.literal('quitar'), pieza: Id }),
  /** Como si ese otro cambio no se hubiera hecho. Deshacer un `deshacer` lo rehace. No vale con los de la ficha (`equipo`, `string`…). */
  z.strictObject({ ...cambio, que: z.literal('deshacer'), cambio: uuid }),
  /** Añadir un equipo a la ficha o corregirlo. Cambiarlo de verdad por otro es cosa de una visita. Los inversores, de uno en uno. */
  z.strictObject({ ...cambio, que: z.literal('equipo'), equipo: uuid, datos: z.strictObject({
    es: QueEquipo.optional(), cantidad: z.int().min(1).max(500).optional(), serie: z.string().trim().max(60).nullable().optional(),
    instalado: dia.nullable().optional(), instaladoPor: z.string().trim().min(2).max(120).nullable().optional(),
  }) }),
  /** Uno que se puso por error. */
  z.strictObject({ ...cambio, que: z.literal('quitar_equipo'), equipo: uuid }),
  z.strictObject({ ...cambio, que: z.literal('string'), string: uuid, datos: z.strictObject({
    mppt: z.int().min(1).max(12).optional(), nombre: z.string().trim().min(1).max(40).optional(), panelId: uuid.optional(), enSerie: z.int().min(1).max(30).optional(),
    /** De qué inversor es. Nulo: no se sabe. */
    inversorId: uuid.nullable().optional(),
    azimut: z.number().min(0).max(360).nullable().optional(), inclinacion: z.number().min(0).max(90).nullable().optional(),
  }) }),
  z.strictObject({ ...cambio, que: z.literal('quitar_string'), string: uuid }),
])
export const EntradaCambios = z.strictObject({ cambios: z.array(CambioInstalacion).min(1).max(300) })
/** La instalación entera, tal como quedó en pantalla. `id`: lo pone el aparato; repetirlo no cambia nada. Con otra `version`, 409. */
export const EntradaInstalacion = z.strictObject({
  id: uuid, version: z.string(), piezas: z.array(Pieza).max(1200), cables: z.array(Cable).max(2400), servicio: Servicio.nullable(),
})
/** Uno que se guardó y no se ve: lo que nombra no está, o ya no. */
export const CambioSuelto = z.strictObject({ id: z.string(), que: z.string(), donde: z.string(), porque: z.string(), quien: z.string(), cuando: ts })
/** Uno del registro. `antes`: lo que decía en esos campos; nulo si no era una anotación. */
export const CambioAnotado = z.strictObject({
  cambio: CambioInstalacion, quien: z.string(), recibido: ts, deshecho: z.boolean(), antes: z.record(z.string(), z.unknown()).nullable(),
})

// ── Fotos y lecturas del medidor ───────────────────────────────────────────
/** `placa`: enseña series, y al cliente no le llega. */
export const QueFoto = z.enum(['placa', 'tablero', 'medidor', 'otra'])
export const FotoPieza = z.strictObject({
  id: uuid, url: z.string(), pieza: z.string(), que: QueFoto, rotulo: z.string(), tomada: ts, recibida: ts, quien: z.string().nullable(),
  /** La lectura del medidor que enseña. */
  lecturaId: uuid.nullable(),
})
/** Un registro: no se corrige una, se añade otra. `enLugarDe`: la que se escribió mal, que deja de contar. */
export const EntradaLecturaMedidor = z.strictObject({
  id: uuid, ts, kwh: z.number().min(0).max(100_000_000), entregado: z.number().min(0).max(100_000_000).nullable().default(null), enLugarDe: uuid.optional(),
})
export const LecturaMedidor = z.strictObject({
  id: uuid, ts, kwh: z.number(), entregado: z.number().nullable(), quien: z.string().nullable(), foto: z.string().nullable(),
  /** La que la sustituyó. Nulo: vale. */
  cambiadaPor: uuid.nullable(),
})
export const Medidor = z.strictObject({
  /** La más reciente primero. */
  lecturas: z.array(LecturaMedidor),
  /** Lo que debería marcar ahora. Nulo: nadie ha anotado ninguna. */
  marca: z.strictObject({
    desdeId: uuid, marca: ValorInstalacion, entregado: ValorInstalacion, alMenos: ValorInstalacion, comprado: ValorInstalacion, vendido: ValorInstalacion,
    huecos: z.array(z.strictObject({ desde: ts, hasta: ts })),
  }).nullable(),
  /** Entre cada dos seguidas, la más reciente primero: lo que dice el medidor (`real`: lo comprado, menos lo entregado si se anotaron las dos cifras), lo mismo según el inversor (`visto`) y la diferencia (`fuera`). */
  comparaciones: z.array(z.strictObject({ desdeId: uuid, hastaId: uuid, dias: z.number(), real: ValorInstalacion, visto: ValorInstalacion, fuera: ValorInstalacion, fueraAlDia: ValorInstalacion })),
})

// ── Todo junto ─────────────────────────────────────────────────────────────
export const InstalacionSistema = z.strictObject({
  /** Cambia cuando cambia algo de lo que se dibuja, también si es de la ficha. */
  version: z.string(),
  /** Nadie la ha tocado: sale entera de la ficha. */
  deducida: z.boolean(),
  como: ComoEs,
  servicio: Servicio.nullable(),
  servicioAnotado: Anotado.nullable(),
  piezas: z.array(Pieza), cables: z.array(Cable), equipos: z.array(EquipoDeInstalacion), strings: z.array(StringDeInstalacion),
  dibujo: Dibujo,
  fotos: z.array(FotoPieza),
  medidor: Medidor,
  /** Lo que queda por anotar, lo que más abre primero. Al cliente no le llega. */
  faltan: z.strictObject({
    /** De la ficha: sin ello falta una parte del dibujo. */
    ficha: z.array(z.strictObject({ que: z.enum(['inversor', 'paneles', 'strings', 'bateria']), gana: z.string() })),
    piezas: z.array(FaltaInstalacion),
  }).nullable(),
  /** Lo que se anotó y no se ve, para que nadie crea que se perdió. Al cliente no le llega. */
  sueltos: z.array(CambioSuelto).nullable(),
})
export const RespuestaCambios = z.strictObject({
  /** Nula: quien lo mandó ya no atiende esa casa. */
  instalacion: InstalacionSistema.nullable(),
  /** Los que no se guardaron y repetirlos no sirve. */
  rechazados: z.array(z.strictObject({ id: uuid, codigo: z.string(), mensaje: z.string() })),
})

type S<T extends z.ZodType> = z.infer<T>
export type ClasePieza = S<typeof ClasePieza>
export type Pieza = S<typeof Pieza>
export type Cable = S<typeof Cable>
export type Servicio = S<typeof Servicio>
export type ComoEs = S<typeof ComoEs>
export type FormaDibujo = S<typeof FormaDibujo>
export type Disposicion = S<typeof Disposicion>
export type Dibujo = S<typeof Dibujo>
export type CambioInstalacion = S<typeof CambioInstalacion>
export type CambioAnotado = S<typeof CambioAnotado>
export type CambioSuelto = S<typeof CambioSuelto>
export type QueFoto = S<typeof QueFoto>
export type FotoPieza = S<typeof FotoPieza>
export type EntradaLecturaMedidor = S<typeof EntradaLecturaMedidor>
export type LecturaMedidor = S<typeof LecturaMedidor>
export type Medidor = S<typeof Medidor>
export type ValorInstalacion = S<typeof ValorInstalacion>
export type InstalacionSistema = S<typeof InstalacionSistema>
export type RespuestaCambios = S<typeof RespuestaCambios>
