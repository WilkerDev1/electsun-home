/**
 * La ficha de un sistema: una respuesta para pintar la pantalla entera, y aparte su historial y sus fotos, por páginas, y
 * las curvas de sus strings.
 *
 * Lo de campo (qué medir, qué llevar, los vecinos, el diagnóstico del Link) al cliente le llega nulo. Nada de aquí son
 * pasos de trabajo: son lecturas, límites y datos, cada uno con de dónde sale.
 */
import { z } from 'zod'
import { Acometida, Alerta, Cotizacion, Foto, Gravedad, Hallazgo, InversorSistema, ItemLlevar, Lectura, Salud, Sistema, Situacion, VisitaResumen } from './api.ts'
import { Dato, FichaMonitoreo, LecturaEquipo, Supuesto } from './analisis.ts'
import { Origen } from './mensajes.ts'

const id = z.uuid()
const ts = z.iso.datetime()
const dia = z.iso.date()
const numero = z.number().nullable()

// ── El circuito, tal como se instaló ───────────────────────────────────────
export const TramoCircuito = z.enum(['string', 'bateria', 'calle', 'salida', 'casa', 'generador', 'datos'])
const calibre = z.string().trim().min(1).max(40).nullable()
const tipoConductor = z.string().trim().min(1).max(80).nullable()
const conductores = z.int().min(1).max(24).nullable()
const proteccionA = z.number().positive().max(5000).nullable()
/** Lo anota la oficina o el técnico. Lo que no se anotó llega nulo o el tramo no viene: nunca se calcula. */
export const TramoAnotado = z.strictObject({
  tramo: TramoCircuito,
  /** Solo en `string`. */
  stringId: id.nullable(),
  /** El grueso del cable, como se escribe: «10 AWG», «6 mm²». */
  calibre,
  tipo: tipoConductor,
  conductores,
  /** Amperios del breaker o fusible que lo protege. */
  proteccionA,
  anotadoPor: z.string().nullable(),
  fecha: dia,
})
/** Se mezcla: solo cambia lo que se manda; `null` borra ese dato, y un tramo sin ningún dato desaparece. */
export const EntradaCircuito = z.strictObject({
  tramos: z.array(z.strictObject({
    tramo: TramoCircuito,
    stringId: id.nullable().optional(),
    calibre: calibre.optional(),
    tipo: tipoConductor.optional(),
    conductores: conductores.optional(),
    proteccionA: proteccionA.optional(),
  }).refine((t) => (t.tramo === 'string') === (typeof t.stringId === 'string'), 'El tramo de un string dice cuál; los demás, no.')).min(1).max(60),
})

// ── Diagnóstico ────────────────────────────────────────────────────────────
/** Estable: con ella se enlazan después los pasos que revise un técnico de Electsun. */
export const ClaveCaso = z.enum([
  'averiado', 'string_sin_corriente', 'falla_equipo', 'aviso_equipo', 'sin_red', 'voltaje_calle', 'suelto_de_calle', 'sin_comunicacion',
  'bateria_caliente', 'inversor_caliente', 'bateria_baja', 'bateria_sin_lectura', 'produccion_baja',
])
/** Una lectura que prueba el caso, con su límite. */
export const Prueba = z.strictObject({
  clave: z.string(), etiqueta: z.string(), unidad: z.string().nullable(), valor: Dato,
  limite: z.strictObject({ min: z.number().nullable(), max: z.number().nullable(), de: z.enum(['ficha', 'plantilla', 'seguridad']) }).nullable(),
  /** De cuándo es. */
  ts: ts.nullable(),
})
export const Medicion = z.strictObject({
  id: z.string(),
  que: z.string(),
  unidad: z.string().nullable(),
  /** Nulo en los dos: se mide, pero ni el equipo ni la plantilla dicen cuánto debe dar. */
  esperado: z.strictObject({ min: numero, max: numero }),
  /** `ficha`: el fabricante del equipo instalado. `plantilla`: el rango de la visita. `seguridad`: el umbral del aviso. */
  segun: z.enum(['ficha', 'plantilla', 'seguridad']).nullable(),
  /**
   * Se mide sobre algo vivo, o que hay que dar por vivo. Que esté en la lista no dice que lo demás esté cortado: la app no
   * puede presentar como «ya cortado» el sitio de una de estas medidas. `docs/investigacion/corte-seguro.md`.
   */
  conTension: z.boolean().optional(),
  /** No se da rango porque falta anotar ese dato del sistema. `red`: el servicio de la calle. */
  falta: z.literal('red').optional(),
})
export const Caso = z.strictObject({
  clave: ClaveCaso,
  /** Nulo: se deduce de las lecturas o de una marca, sin aviso abierto. */
  alertaId: id.nullable(),
  gravedad: Gravedad,
  titulo: z.string(),
  desde: ts.nullable(),
  equipoId: id.nullable(),
  /** La entrada del inversor afectada, con los strings que cuelgan de ella. */
  string: z.strictObject({ mppt: z.int(), ids: z.array(id), nombre: z.string() }).nullable(),
  /** Lo anotado frente a lo que se lee, si de algún grupo de paneles no ha llegado nada nunca. Solo para técnicos y administradores. */
  grupos: z.strictObject({ paneles: z.int(), anotados: z.int(), vistos: z.int() }).optional(),
  pruebas: z.array(Prueba),
  /** Lo que conviene dibujar: se pide en `/series`. */
  grafica: z.strictObject({ claves: z.array(z.string()), desde: ts }).nullable(),
  /** Lo que se ha dejado de producir desde `desde`. Siempre `estimado`. Nulo: el caso no quita producción, o no se estima. */
  perdidaKwh: Dato.nullable(),
  /** Otras veces que pasó lo mismo aquí, la más reciente primero. */
  antes: z.array(z.strictObject({ desde: ts, hasta: ts.nullable() })),
  /** Qué se toca al atenderlo, para avisar antes de meter la mano. No son pasos. */
  toca: z.array(z.enum(['continua', 'alterna', 'bateria'])),
  /** Los tres, solo para técnicos y administradores. */
  medir: z.array(Medicion).nullable(),
  llevar: z.array(ItemLlevar).nullable(),
  /** En un apagón: los sistemas cercanos que esa cuenta ve, para saber si es la calle o la casa. */
  vecinos: z.array(z.strictObject({ sistemaId: id, nombre: z.string(), km: z.number(), calle: Situacion.shape.calle })).nullable(),
})

// ── Datos de ficha técnica ─────────────────────────────────────────────────
/** Lo del fabricante, por unidad y en números. Nulo lo que el catálogo no diga. */
export const Tecnica = z.discriminatedUnion('tipo', [
  z.strictObject({ tipo: z.literal('panel'), potenciaW: numero, vocV: numero, iscA: numero, vmpV: numero, impA: numero }),
  z.strictObject({ tipo: z.literal('inversor'), potenciaKw: numero, mpptMinV: numero, mpptMaxV: numero, entradas: numero, tensionMaxV: numero, corrientePorEntradaA: numero,
    /** La de cada entrada, en su orden. Si no son iguales, `corrientePorEntradaA` es nula: no hay una que valga para todas. */
    corrientesPorEntradaA: z.array(z.number()).nullable().optional() }),
  /** `corrienteMaxA`: la de descarga; si el catálogo solo trae una, esa. */
  z.strictObject({ tipo: z.literal('bateria'), capacidadKwh: numero, tensionV: numero, corrienteMaxA: numero }),
])

// ── Puesta en marcha ───────────────────────────────────────────────────────
export const PuestaEnMarcha = z.strictObject({
  instalado: dia.nullable(),
  /** La primera lectura que llegó de este sistema. */
  primeraLectura: ts.nullable(),
  /** Desde qué día habrá puntaje de salud: hasta llevar siete no lo hay. */
  saludDesde: dia.nullable(),
  pasos: z.array(z.strictObject({
    clave: z.enum(['link_en_linea', 'strings_medidos', 'aislamiento', 'respaldo_probado', 'carga_completa', 'primer_dia', 'siete_dias', 'cliente_informado']),
    titulo: z.string(),
    /** Nulo: no se puede saber. */
    hecho: z.boolean().nullable(),
    detalle: z.string().nullable(),
  })),
})

// ── La ficha ───────────────────────────────────────────────────────────────
export const HallazgoAbierto = Hallazgo.extend({ visitaId: id, fecha: dia })
export const FichaSistema = z.strictObject({
  /** De cuándo es esta foto del sistema. */
  ts,
  sistema: Sistema,
  salud: Salud,
  /** La vigente, sin lo que esa cuenta no ve. Para lo que no es de un equipo: la casa, la calle. */
  lectura: Lectura.nullable(),
  /** Uno por cada equipo de `sistema.equipos`, en su orden: sus lecturas con el límite de su ficha. */
  equipos: z.array(z.strictObject({
    id,
    /** La pieza del juego de imágenes. */
    imagen: z.string().nullable(),
    firmware: z.string().nullable(),
    /** Cuándo entró en lugar de otro. */
    cambiado: dia.nullable(),
    lecturas: z.array(LecturaEquipo),
    /** Nulo: ni panel, ni inversor, ni batería. */
    tecnica: Tecnica.nullable(),
  })),
  hoy: z.strictObject({ fecha: dia, pvKwh: Dato, consumoKwh: Dato, /** Un día normal de esta época. */ esperadoKwh: Dato, /** Lo supuesto en él. */ supuesto: z.array(Supuesto).optional() }),
  /** Nulo: el inversor de este sistema no lee generador. */
  generador: z.strictObject({ potenciaW: Dato, tensionV: Dato }).nullable(),
  circuito: z.array(TramoAnotado),
  /** La anotada. Si no la hay, al técnico y al administrador les llega la propuesta por lo medido, para confirmarla. */
  red: Acometida.nullable().optional(),
  /** Las abiertas. */
  alertas: z.array(Alerta),
  /** Lo que hay que atender, lo más grave primero. Vacío: todo bien. */
  casos: z.array(Caso),
  proximaVisita: VisitaResumen.nullable(),
  /** Cuándo toca el siguiente mantenimiento según la última visita. Nulo: nunca se ha visitado. */
  mantenimientoVence: dia.nullable(),
  monitoreo: FichaMonitoreo,
  /** Solo en un sistema recién instalado. */
  puesta: PuestaEnMarcha.nullable(),
  /** Los de visitas ya publicadas que siguen sin resolver. */
  hallazgos: z.array(HallazgoAbierto),
  /** Al técnico, sin `moneda` ni `total`. */
  cotizaciones: z.array(Cotizacion.pick({ id: true, numero: true, motivo: true, estado: true, vence: true, cubierto: true, hallazgoId: true }).extend({
    enviada: ts.nullable(), moneda: z.enum(['DOP', 'USD']).nullable(), total: numero, seguimiento: Cotizacion.shape.seguimiento, noSeDeshace: Cotizacion.shape.noSeDeshace,
  })),
})

// ── Historial y fotos ──────────────────────────────────────────────────────
export const TipoHecho = z.enum(['visita', 'cambio', 'hallazgo', 'alerta', 'apagon', 'corte_link', 'cotizacion', 'solicitud'])
export const Hecho = z.strictObject({
  /** Estable entre páginas. */
  id: z.string(),
  tipo: TipoHecho,
  ts,
  /** En lo que dura: un aviso, un apagón o un corte. Nulo también si sigue. */
  hasta: ts.nullable(),
  abierto: z.boolean(),
  titulo: z.string(),
  detalle: z.string().nullable(),
  /** Nombre del técnico, si es de una visita. Sin teléfono ni correo. */
  quien: z.string().nullable(),
  equipoId: id.nullable(),
  visitaId: id.nullable(),
  gravedad: Gravedad.nullable(),
  visita: z.strictObject({
    tipo: VisitaResumen.shape.tipo,
    /** Lo que duró, de empezarla a enviarla. Nulo si no se anotó o no es creíble (se mandó tarde, sin señal). */
    duracionMin: z.int().nullable(),
    salud: numero,
    /** Lo que se midió, con su unidad; `malo`: fuera de lo que admite la plantilla. */
    medidas: z.array(z.strictObject({ campo: z.string(), etiqueta: z.string(), valor: z.number(), unidad: z.string().nullable(), malo: z.boolean() })),
    fotos: z.int(),
    hallazgos: z.int(),
    cambios: z.int(),
    portada: z.string().nullable(),
  }).nullable(),
})
const pagina = {
  pagina: z.coerce.number().int().min(1).max(100_000).default(1),
  porPagina: z.coerce.number().int().min(1).max(100).default(20),
}
/** `tipos`, separados por comas; sin él, todos. */
export const ConsultaHistorial = z.strictObject({ ...pagina, tipos: z.string().max(200).optional() })
/** La más reciente primero. */
export const PaginaHistorial = z.strictObject({ filas: z.array(Hecho), totalFilas: z.int(), pagina: z.int(), porPagina: z.int() })

export const FotoSistema = Foto.extend({ visitaId: id, fecha: dia, visitaTipo: VisitaResumen.shape.tipo })
export const ConsultaFotosSistema = z.strictObject(pagina)
export const PaginaFotos = z.strictObject({ filas: z.array(FotoSistema), totalFilas: z.int(), pagina: z.int(), porPagina: z.int() })

// ── Strings ────────────────────────────────────────────────────────────────
/** `dia`: un punto por hora. `mes`: los treinta días que acaban en `fecha`, un punto por día con la media de las horas de sol. */
export const ConsultaStrings = z.strictObject({ periodo: z.enum(['dia', 'mes']).default('dia'), fecha: dia.optional(), inversor: id.optional() })
export const StringsSistema = z.strictObject({
  periodo: z.enum(['dia', 'mes']),
  desde: dia,
  hasta: dia,
  origen: Origen.nullable(),
  ts: z.array(ts),
  /** Una por entrada del inversor, que es lo que se mide: dos strings en la misma salen juntos. */
  entradas: z.array(z.strictObject({
    mppt: z.int(),
    /** Solo con varios inversores: la entrada 1 de cada uno es otra. Nulo: no se ha dicho de cuál son sus strings. */
    inversorId: id.nullable().optional(),
    stringIds: z.array(id),
    nombre: z.string(),
    paneles: z.int(),
    /** Se comparan entre sí las que comparten este valor: tantos paneles iguales y la misma orientación. */
    grupo: z.string(),
    tensionV: z.array(numero),
    corrienteA: z.array(numero),
    potenciaW: z.array(numero),
    /** Potencia frente a la mediana de las demás de su grupo: -0.2 es un 20 % menos. Nulo sin con quién comparar o casi sin sol. */
    diferencia: z.array(numero),
    /** La del periodo entero. */
    diferenciaPeriodo: Dato,
  })),
})

/** Un inversor, de una vez. Donde hay uno solo, dice lo del sistema. */
export const DetalleInversor = InversorSistema.extend({
  /** La última suya. Nula: nunca se le ha leído. */
  lectura: z.strictObject({ ts, valores: Lectura.shape.valores, fallidas: Lectura.shape.fallidas, antigua: z.boolean() }).nullable(),
  /** El día pedido, de cinco en cinco minutos, en W. Un hueco es nulo. */
  dia: z.strictObject({
    fecha: dia, origen: Origen.nullable(), ts: z.array(ts), pv: z.array(numero),
    /** Lo que saca al cuadro. Sin él, el equipo no lo da. */
    salida: z.array(numero).optional(),
    generacionKwh: Dato,
  }),
  /** Los avisos abiertos que le tocan. */
  alertas: z.array(Alerta),
  /** Los suyos ese día, comparados con los iguales de todo el sistema. */
  cadenas: StringsSistema,
})

export const ConsultaHistoriaInversores = z.strictObject({
  /** El día local; hoy si no se dice. */
  fecha: dia.optional(),
  /** Solo ese. */
  inversor: id.optional(),
  /** Con las curvas de cada entrada. Sin él, solo las de cada inversor, que pesan poco. */
  strings: z.stringbool().optional(),
})
/** El día de cada inversor, con los mismos tramos que `historia?periodo=dia`: un hueco es nulo, nunca cero. */
export const HistoriaInversores = z.strictObject({
  fecha: dia,
  origen: Origen.nullable(),
  /** El comienzo de cada tramo de 5 minutos. Todas las curvas van a su par. */
  ts: z.array(ts),
  inversores: z.array(z.strictObject({
    id, nombre: z.string(),
    /** Lo que dan sus paneles, en W. */
    pv: z.array(numero),
    /** Lo que saca al cuadro, en W. Sin él, ese día no lo dio. */
    salida: z.array(numero).optional(),
    /** Solo con `strings`. Una por entrada del inversor, como en `/strings`. */
    strings: z.array(z.strictObject({
      mppt: z.int(), stringIds: z.array(id), nombre: z.string(),
      potenciaW: z.array(numero), tensionV: z.array(numero), corrienteA: z.array(numero),
    })).optional(),
  })),
})

type S<T extends z.ZodType> = z.infer<T>
export type TramoCircuito = S<typeof TramoCircuito>
export type TramoAnotado = S<typeof TramoAnotado>
export type EntradaCircuito = S<typeof EntradaCircuito>
export type ClaveCaso = S<typeof ClaveCaso>
export type Prueba = S<typeof Prueba>
export type Tecnica = S<typeof Tecnica>
export type Medicion = S<typeof Medicion>
export type Caso = S<typeof Caso>
export type PuestaEnMarcha = S<typeof PuestaEnMarcha>
export type HallazgoAbierto = S<typeof HallazgoAbierto>
export type FichaSistema = S<typeof FichaSistema>
export type TipoHecho = S<typeof TipoHecho>
export type Hecho = S<typeof Hecho>
export type PaginaHistorial = S<typeof PaginaHistorial>
export type FotoSistema = S<typeof FotoSistema>
export type PaginaFotos = S<typeof PaginaFotos>
export type StringsSistema = S<typeof StringsSistema>
export type DetalleInversor = S<typeof DetalleInversor>
export type HistoriaInversores = S<typeof HistoriaInversores>
export type ConsultaHistoriaInversores = S<typeof ConsultaHistoriaInversores>
