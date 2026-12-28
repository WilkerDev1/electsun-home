/**
 * Lo que se calcula a partir de lo medido y del clima: pronóstico, rendimiento, ahorro, batería, la calle, series,
 * fichas de equipo y la flota.
 *
 * Todo número que puede faltar es un `Dato`: o trae valor y de dónde sale, o trae por qué no está. Nunca un cero en su
 * lugar. En las series, un hueco es `null`.
 */
import { z } from 'zod'
import { Alerta, Asunto, CobroDelPlan, Cuota, DeCuantos, Escena, EquipoInstalado, ItemLlevar, Monitoreo, OrigenConsumo, Periodo, Punto, Situacion, Solicitud, TipoSistema, Van, VisitaResumen } from './api.ts'
import { DISTRIBUIDORAS } from './dinero.ts'
import { FaseLink, Origen, ViaInversor } from './mensajes.ts'

const id = z.uuid()
const ts = z.iso.datetime()
const dia = z.iso.date()
const numero = z.number().nullable()

/** Por qué falta un dato. La app elige qué decir con esto. */
export const Motivo = z.enum([
  /** No hay lecturas de ese momento o periodo. */
  'sin_datos',
  /** Está averiado, o lo estuvo tantos de esos días que con los demás no basta. */
  'averiado',
  /** El equipo no informa esa medida. */
  'sin_medida',
  /** Aún no hay días suficientes para calcularlo sin fingir. */
  'sin_historia',
  'sin_clima',
  /** No se sabe la potencia instalada. */
  'sin_potencia',
  'sin_bateria',
  /** Llena y sin adónde mandar lo que sobra: los paneles se frenan y lo producido no dice lo que pueden dar. */
  'bateria_llena',
  'sin_capacidad',
  'sin_tarifa',
  /** No se anotó lo que costó la instalación. */
  'sin_costo',
  /** No está conectado a la red eléctrica. */
  'sin_calle',
  /** De noche, o antes de que salga el sol. */
  'sin_sol',
  /** La batería no se está cargando ni usando: no hay hora que estimar. */
  'en_reposo',
  /** Faltan demasiados datos del periodo. */
  'incompleto',
  /** De una parte de lo gastado, más de un 5 %, nadie midió de dónde salió. */
  'sin_origen',
  'sin_permiso',
])
/** Lo que falta anotar de los paneles y se supone al calcular lo esperado: horizontales, o mirando al sur. */
export const Supuesto = z.enum(['inclinacion', 'orientacion'])
/** `medido`: lo contó un equipo. `calculado`: cuentas con lo medido. `estimado`: depende de un modelo o de un supuesto. */
export const Dato = z.union([
  z.strictObject({ valor: z.number(), tipo: z.enum(['medido', 'calculado', 'estimado']) }),
  // `van`: con varios inversores y alguno sin saberse, lo que suman los demás. Solo con `incompleto`.
  z.strictObject({ valor: z.null(), motivo: Motivo, van: Van.optional() }),
])

// ── Clima ──────────────────────────────────────────────────────────────────
export const Condicion = z.enum(['despejado', 'poco_nublado', 'parcialmente_nublado', 'nublado', 'niebla', 'llovizna', 'lluvia', 'aguaceros', 'tormenta'])
export const FuenteDeClima = z.enum(['met', 'emulador'])

/** Un tramo del pronóstico del sector. Todo es pronóstico de la fuente; nulo es lo que ella no da a esa distancia. */
export const HoraClima = z.strictObject({
  ts,
  /** Cuántas horas cubre: 1 al principio, 6 más lejos. */
  horas: z.int().min(1),
  condicion: Condicion.nullable(),
  temperaturaC: numero,
  sensacionC: numero,
  humedadPct: numero,
  vientoKmh: numero,
  /** De dónde viene, desde el norte hacia el este. */
  vientoDesdeGrados: numero,
  /** 0 despejado, 1 cubierto. */
  nubes: z.number().min(0).max(1).nullable(),
  lluviaMm: numero,
  /** Índice UV con el cielo despejado. */
  uvDespejado: numero,
  /** W/m² en horizontal, estimada con la posición del sol y las nubes: la fuente no la mide. */
  irradianciaEstimadaWm2: numero,
})

export const DiaClima = z.strictObject({
  fecha: dia,
  /** La que más se repite de día. */
  condicion: Condicion.nullable(),
  temperaturaMinC: numero,
  temperaturaMaxC: numero,
  sensacionMaxC: numero,
  humedadPct: numero,
  vientoMaxKmh: numero,
  nubes: z.number().min(0).max(1).nullable(),
  lluviaMm: numero,
  uvMaxDespejado: numero,
  irradiacionEstimadaKwhM2: numero,
  sale: ts.nullable(),
  pone: ts.nullable(),
  /** Falso si la fuente no cubre el día entero: los mínimos, máximos y sumas son solo de lo que queda. */
  completo: z.boolean(),
})

export const Clima = z.strictObject({
  fuente: FuenteDeClima.nullable(),
  /** Cuándo llegó de la fuente lo que se enseña. */
  obtenido: ts.nullable(),
  /** La última consulta falló o ya tocaba otra: esto es lo último que llegó. */
  atrasado: z.boolean(),
  /** Hay que enseñarlo junto a los datos. */
  atribucion: z.string().nullable(),
  /** La casilla de una décima de grado por la que se preguntó. */
  zona: z.strictObject({ latitud: z.number(), longitud: z.number() }),
  motivo: z.enum(['sin_clima']).nullable(),
  ahora: HoraClima.nullable(),
  /** Las próximas 48 horas. */
  horas: z.array(HoraClima),
  /** Hoy y los seis siguientes. */
  dias: z.array(DiaClima),
})

// ── Pronóstico de generación ───────────────────────────────────────────────
export const HoraPronostico = z.strictObject({
  ts,
  /** kWh estimados en esa hora. */
  kwh: numero,
  bajo: numero,
  alto: numero,
  /** Lo medido, en las horas que ya pasaron. */
  real: numero,
})
export const DiaPronostico = z.strictObject({ fecha: dia, kwh: Dato, bajo: numero, alto: numero })
/** Lo que se dijo de un día antes de que pasara y lo que dio. */
export const DiaPasado = z.strictObject({ fecha: dia, dichoKwh: z.number(), realKwh: z.number() })

export const Pronostico = z.strictObject({
  fuente: FuenteDeClima.nullable(),
  obtenido: ts.nullable(),
  atrasado: z.boolean(),
  motivo: z.enum(['sin_clima', 'sin_potencia']).nullable(),
  hoy: z.strictObject({
    fecha: dia,
    esperadoKwh: Dato,
    esperadoHastaAhoraKwh: Dato,
    producidoKwh: Dato,
    /** Producido entre esperado hasta ahora: 1 es lo previsto. */
    vsEsperado: Dato,
  }),
  /** Hoy y mañana, hora a hora. */
  horas: z.array(HoraPronostico),
  /** Hoy y los seis siguientes. */
  dias: z.array(DiaPronostico),
  /** Los últimos 7 días con pronóstico y casi todas sus lecturas, el más viejo primero. */
  pasados: z.array(DiaPasado).optional(),
  base: z.strictObject({
    kwp: numero,
    /** Lo que este sistema da frente al modelo. 1 es lo normal; sin historia se supone 1 y se dice. */
    rendimiento: Dato,
    diasDeHistoria: z.int(),
    diasDeError: z.int(),
  }),
  /** Cuánto se ha equivocado en días pasados, como fracción: 0.15 es ±15 %. */
  margen: Dato,
})

// ── Rendimiento ────────────────────────────────────────────────────────────
export const PuntoRendimiento = z.strictObject({
  diasIncompletos: z.int().min(1).optional(),
  /** El día; en `anio`, el primero de cada mes. */
  fecha: dia,
  kwh: numero,
  /** Un día al que le falta algún inversor: `kwh` va nulo, y aquí lo que suman los demás. */
  van: Van.optional(),
  kwhPorKwp: numero,
  /**
   * La línea de objetivo. En los sistemas reales, los días pasados van con el sol que hubo; los demás, y lo que no es
   * real, como un día normal de esa época.
   */
  esperadoKwh: numero,
  /** Solo en `anio`, en los meses que no cuentan enteros (el que corre y el del primer día con lecturas): lo esperado de esos días. */
  esperadoAlDiaKwh: z.number().optional(),
  /** Días con la batería llena y sin adónde mandar lo que sobra: ahí producir menos no es una falla. */
  diasLlenos: z.int().min(0).optional(),
})
export const Rendimiento = z.strictObject({
  periodo: Periodo,
  desde: dia,
  hasta: dia,
  origen: Origen.nullable(),
  cobertura: z.number().min(0).max(1),
  /** En varios días, a cuántos les falta algún inversor: suman solo lo que se supo, y no entran en medias, récords ni comparaciones. */
  diasIncompletos: z.int().min(1).optional(),
  potenciaKwp: numero,
  generacionKwh: Dato,
  /** Producción específica: también las horas equivalentes a potencia nominal. */
  kwhPorKwp: Dato,
  /** Horas de sol pico: kWh/m² estimados en horizontal con el clima de esos días. */
  horasSolPico: Dato,
  /** Lo supuesto en lo esperado, en el periodo entero. Vacío: todo está anotado. */
  supuesto: z.array(Supuesto).optional(),
  /** Los días que no entran en `frenteALoEsperado` ni en `frenteADespejado` por tener la batería llena. */
  diasLlenos: z.int().min(0).optional(),
  /** Producido entre lo esperado de esos mismos días: en los reales, con el sol que hubo. */
  frenteALoEsperado: Dato,
  /** Producido entre lo que habría dado sin una sola nube. */
  frenteADespejado: Dato,
  /** La mayor potencia solar media de cinco minutos. */
  pico: z.strictObject({ w: z.number(), ts }).nullable(),
  /** El mejor día de toda la historia. */
  record: z.strictObject({ fecha: dia, kwh: z.number() }).nullable(),
  puntos: z.array(PuntoRendimiento),
})

// ── Independencia, ahorro y dinero ─────────────────────────────────────────
export const Balance = z.strictObject({
  desde: dia,
  hasta: dia,
  /** En el periodo anterior de un día en curso, hasta qué hora se cuenta. */
  hastaHora: ts.nullable(),
  cobertura: z.number().min(0).max(1),
  /** En varios días, a cuántos les falta algún inversor: suman solo lo que se supo, y no entran en medias, récords ni comparaciones. */
  diasIncompletos: z.int().min(1).optional(),
  generacionKwh: Dato,
  consumoKwh: Dato,
  compradoKwh: Dato,
  entregadoKwh: Dato,
  /** Parte de lo generado que se quedó en casa (usado o a la batería), 0 a 1. */
  autoconsumo: Dato,
  /** Parte de lo consumido que no se compró a la calle, 0 a 1. */
  autosuficiencia: Dato,
  co2EvitadoKg: Dato,
  /** RD$ que no se pagaron a la calle. Al técnico le llega nulo. */
  ahorro: Dato.nullable(),
  /** RD$ de todo lo comprado a la calle, también lo que fue a la batería, con la misma tarifa y sin cargos fijos. Sumado al ahorro, lo que se pagaría sin paneles. */
  costoCalle: Dato.nullable().optional(),
  /** Lo que la casa gastó de sus paneles, directo o guardado en la batería: de aquí sale el ahorro. */
  propioKwh: Dato.optional(),
  /** Lo que la batería le devolvió a la casa y había entrado de la calle (o de la planta): no es ahorro. */
  calleEnBateriaKwh: Dato.optional(),
  /** Lo gastado de lo que no se sabe de dónde salió: no cuenta como ahorro. */
  sinSaberKwh: Dato.optional(),
})
/** Quién dijo la tarifa, cuándo y de dónde la sacó. */
export const FuenteTarifa = z.strictObject({ quien: z.enum(['cliente', 'oficina']), nota: z.string().nullable(), anotada: dia })
/** Cuánto de lo gastado no se compró, y cuánto del sol se quedó en casa, de 0 a 1. */
export const Propia = z.strictObject({
  autosuficiencia: Dato,
  autoconsumo: Dato,
  /** El primer día que entra en la cuenta y cuántos hay con lecturas. */
  desde: dia.nullable(),
  dias: z.int().min(0),
  /** Los kWh propios de esos días, y lo gastado de lo que no se sabe de dónde salió. Con la misma regla que el ahorro. */
  propioKwh: Dato.optional(),
  sinSaberKwh: Dato.optional(),
})
/** Quién cobra la luz. */
export const Distribuidora = z.enum(DISTRIBUIDORAS)
/** `caducado`: es el último cuadro conocido y ya pasó. `supuesto`: el primero conocido, usado para antes de él. */
export const EstadoCuadro = z.enum(['vigente', 'caducado', 'supuesto'])
export const LineaTramo = z.strictObject({ kwh: z.number(), precio: z.number(), rd: z.number() })
/** Una factura calculada, línea a línea, en RD$. `fijo` nulo: la resolución no lo publica, y no va en el total. */
const FacturaCalculada = z.strictObject({ energia: z.array(LineaTramo), fijo: numero, total: z.number() })
/** La cuenta de un mes entero. Con días sin leer o por venir (`leidos` < `de`), los kWh van al paso de los leídos. */
export const CuentaMes = z.strictObject({
  mes: z.string().regex(/^\d{4}-\d{2}$/),
  leidos: z.number(), de: z.int(),
  gastoKwh: z.number(), compraKwh: z.number(),
  /** Cero sin medición neta: entonces no descuenta. */
  mandaKwh: z.number(), creditoAntesKwh: z.number(), netoKwh: z.number(), creditoDespuesKwh: z.number(),
  sin: FacturaCalculada,
  con: FacturaCalculada.extend({ /** RD$ por cada kWh mandado, y lo que suma. Nulo: no se lo cobran. */ usoDeRed: z.strictObject({ precio: z.number(), rd: z.number() }).nullable() }),
  ahorro: z.number(),
  /** Lo que vale un kWh usado en casa y uno mandado a la red ese mes, ya quitado el cargo. Nulo: no hubo. */
  casaKwh: numero, redKwh: numero,
  cuadro: z.strictObject({ desde: dia, hasta: dia, resolucion: z.string(), estado: EstadoCuadro }),
})
/** Lo que se sabe de la factura de la luz y lo que sale de compararla con la que llegaría sin paneles. Falta en un aislado. */
export const FacturaLuz = z.strictObject({
  /** Con qué se calcula. Nulo: con el precio por kWh que alguien escribió, o con nada. */
  tarifa: z.strictObject({
    distribuidora: Distribuidora, codigo: z.string(),
    /** También le cobran por la potencia, y aquí no se cuenta. */
    potencia: z.boolean(),
  }).nullable(),
  /** Nulo: nadie lo ha dicho; lo que se manda a la red no cuenta y se pregunta. */
  medicionNeta: z.boolean().nullable(),
  /** La que le toca por donde está. Es una propuesta. */
  propuesta: Distribuidora.nullable(),
  /** Lo que habría ahorrado en `mes` con cada una, sin medición neta y con ella, y con el precio que tiene escrito. */
  prueba: z.strictObject({
    mes: z.string().regex(/^\d{4}-\d{2}$/), entero: z.boolean(), precio: numero,
    /** Lo que mandó a la red ese mes: sin nada, la medición neta no cambia la cuenta. Nulo: no se leyó, y entonces tampoco hay `con`. */
    mandaKwh: numero,
    opciones: z.array(z.strictObject({ distribuidora: Distribuidora, codigo: z.string(), clase: z.enum(['casa', 'negocio', 'potencia']), sin: z.number(), con: numero })),
  }).nullable(),
  /** Los últimos trece meses con datos. Vacío sin `tarifa`. */
  meses: z.array(CuentaMes),
  /** Solo con medición neta. `ahora`: el crédito que lleva; `alCierre`: el que quedaría en diciembre, y lo que pagan por él. */
  credito: z.strictObject({ ahoraKwh: z.number(), alCierreKwh: Dato, pago: Dato }).nullable(),
  /** El cargo por lo que manda a la red. `desde` nulo: su distribuidora no ha dicho cuándo. */
  cargo: z.strictObject({ precio: z.number(), desde: dia.nullable(), yaLoPaga: z.boolean() }).nullable(),
})
export const Dinero = z.strictObject({
  /** Una tarifa guardada sin saber quién la dijo no cuenta: `sin_tarifa`, y con ella todo lo que se calcula. Con tramos, lo que sale de media el kWh sin paneles. */
  tarifaKwh: Dato,
  fuenteTarifa: FuenteTarifa.nullable().optional(),
  ahorroAcumulado: Dato,
  /** Desde qué día se acumula. */
  desde: dia.nullable(),
  ahorroAnual: Dato,
  costo: Dato,
  /** Parte del costo ya recuperada, 0 en adelante. */
  retorno: Dato,
  recuperacionAnios: Dato,
  /**
   * Cuándo se recupera lo que costó. Con `yaRecuperado`, el día en que se cubrió; si no, el día estimado al ritmo
   * de lo ahorrado hasta ahora.
   */
  recuperacion: z.union([
    z.strictObject({ fecha: dia, yaRecuperado: z.boolean() }),
    z.strictObject({ fecha: z.null(), motivo: Motivo }),
  ]),
  /** Entre qué días se recupera, mientras haya menos de un año de historia. Va aparte de `recuperacion`: una app anterior no la entendería dentro. */
  recuperacionEntre: z.strictObject({ desde: dia, hasta: dia }).optional(),
  factura: FacturaLuz.optional(),
  /** Todos los meses con datos, del primero a hoy: cada uno con los tramos de entonces o, con un precio escrito, con el de ahora. Vacío sin tarifa. */
  porMes: z.array(z.strictObject({ mes: z.string().regex(/^\d{4}-\d{2}$/), ahorro: z.number(), acumulado: z.number() })),
})
export const Ahorro = z.strictObject({
  periodo: Periodo,
  origen: Origen.nullable(),
  actual: Balance,
  /** El periodo anterior, hasta el mismo punto. */
  anterior: Balance,
  /** Cambio relativo frente al anterior: 0.1 es un 10 % más. */
  cambio: z.strictObject({ generacion: Dato, consumo: Dato, autosuficiencia: Dato }),
  factorCo2: z.strictObject({ kgPorKwh: z.number(), fuente: z.string(), anio: z.int() }),
  /** El periodo, día a día (mes a mes en un año). */
  puntos: z.array(z.strictObject({
    fecha: dia, generacionKwh: Dato, consumoKwh: Dato, diasIncompletos: z.int().min(1).optional(),
    /** Consumo cubierto sin comprar a la calle: del sol o de la batería. */
    propioKwh: Dato,
    compradoKwh: Dato.optional(),
    entregadoKwh: Dato.optional(),
    co2Kg: Dato,
    /** Al técnico le llega nulo. */
    ahorro: Dato.nullable(),
  })),
  /** Al técnico le llega nulo, como todo importe. */
  dinero: Dinero.nullable(),
  /** Hoy, este mes, este año y desde que hay datos, sin importar el periodo pedido. */
  propia: z.strictObject({ hoy: Propia, mes: Propia, anio: Propia, siempre: Propia }).optional(),
})

// ── Batería ────────────────────────────────────────────────────────────────
export const Bateria = z.strictObject({
  periodo: Periodo,
  desde: dia,
  hasta: dia,
  origen: Origen.nullable(),
  motivo: z.enum(['sin_bateria']).nullable(),
  capacidadKwh: Dato,
  ahora: z.strictObject({
    estado: z.enum(['cargando', 'en_uso', 'en_reposo', 'sin_dato', 'no_tiene']),
    socPct: Dato,
    sohPct: Dato,
    potenciaW: Dato,
    tensionV: Dato,
    corrienteA: Dato,
    temperaturaC: Dato,
    ciclos: Dato,
    celdaMaxV: Dato,
    celdaMinV: Dato,
    diferenciaCeldasMv: Dato,
    autonomiaMin: Dato,
    /**
     * Cuántas horas aguantaría si la luz se fuera ahora: lo que hay sobre la reserva entre lo que se gasta, sin contar el sol ni
     * la planta. Sale también con la batería quieta. `supuesto`: la reserva no la anotó nadie. Falta sin batería y en un aislado.
     */
    siSeVaLaLuz: z.strictObject({ horas: Dato, supuesto: z.literal(true).optional() }).optional(),
    /** Lo que tiene dentro ahora, con su salud descontada. */
    guardadoKwh: Dato.optional(),
    /** Lo que se guarda para un apagón, con lo que se calcula lo que dura. `supuesta`: nadie lo anotó y es el valor de siempre. Nula sin batería. */
    reserva: z.strictObject({ pct: z.number(), supuesta: z.boolean() }).nullable().optional(),
    /** A qué hora estaría llena o vacía si sigue como ahora. */
    estimacion: z.union([
      z.strictObject({ tipo: z.enum(['llena', 'vacia']), ts }),
      z.strictObject({ tipo: z.null(), motivo: Motivo }),
    ]),
  }),
  resumen: z.strictObject({
    cargadoKwh: Dato,
    usadoKwh: Dato,
    /** Lo que devuelve de lo que se le mete, 0 a 1. */
    eficiencia: Dato,
    /** Ciclos equivalentes del periodo: lo usado entre la capacidad. */
    ciclos: Dato,
  }),
  puntos: z.array(z.strictObject({ fecha: dia, cargadoKwh: numero, usadoKwh: numero })),
})

// ── La calle ───────────────────────────────────────────────────────────────
export const Corte = z.strictObject({
  desde: ts, hasta: ts.nullable(), minutos: z.int().min(0),
  /** En los cortes del Link: lo medido mientras tanto llegó después, o sea que siguió leyendo y solo faltó internet. */
  llegoDespues: z.boolean().optional(),
  /** En los cortes de la calle, si la casa siguió con luz. Nulo: no se sabe. Falta sin batería. */
  cubrio: z.enum(['si', 'no']).nullable().optional(),
})
export const Calle = z.strictObject({
  periodo: Periodo,
  desde: dia,
  hasta: dia,
  motivo: z.enum(['sin_calle']).nullable(),
  horasSinLuz: Dato,
  apagones: Dato,
  /**
   * De cuántas horas leídas salen `horasSinLuz` y `apagones`, y cuántas lleva el periodo. `diasSinTramos`: días con totales de
   * los que no se guarda a qué horas se leyó; no suman en `horas`. Falta en un aislado.
   */
  leidas: z.strictObject({ horas: z.number(), de: z.number(), diasSinTramos: z.int().min(0) }).optional(),
  masLargoMin: Dato,
  /**
   * En cuántos de esos cortes la casa siguió con luz: la suma de los de `cortes`. `noSeSabe`: no quedó ninguna medida entera de mientras tanto, o duró
   * menos de cinco minutos. Nulo sin batería.
   */
  cubrio: z.strictObject({ si: z.int(), no: z.int(), noSeSabe: z.int() }).nullable().optional(),
  /** Línea de tiempo, el más reciente primero. */
  cortes: z.array(Corte),
  tensionMinV: Dato,
  tensionMaxV: Dato,
  tensionMediaV: Dato,
  frecuenciaMinHz: Dato,
  frecuenciaMaxHz: Dato,
  puntos: z.array(z.strictObject({
    fecha: dia, minutosSinLuz: z.int().nullable(), cortes: z.int().nullable(),
    /** Horas leídas del punto. Falta si hay algún día sin tramos: no se sabe. */
    horasLeidas: z.number().optional(),
    /** Los ratos leídos del día, en orden y sin tocarse. Vacía: no se leyó nada. Falta en `anio` y en un día sin tramos. */
    leido: z.array(z.strictObject({ desde: ts, hasta: ts })).optional(),
  })),
})

// ── El monitoreo, como un equipo más ───────────────────────────────────────
/** Una orden al propio Link. Nunca toca el inversor. */
export const AjusteMonitoreo = z.strictObject({
  id,
  pedido: ts,
  quien: z.string(),
  accion: z.enum(['ritmo', 'identificar']),
  segundos: z.int().nullable(),
  /** `pendiente`: el Link aún no ha contestado. */
  estado: z.enum(['pendiente', 'hecho', 'fallido']),
  error: z.string().nullable(),
})
/** Lo que mira quien va a arreglarlo. Cada dato es lo último que dijo el Link; nulo es que no lo dijo. */
export const DiagnosticoMonitoreo = z.strictObject({
  fase: FaseLink.nullable(),
  /** Nulo: un Link anterior, que no lo dice. No se deduce del puerto. */
  via: ViaInversor.nullable().optional(),
  /** El puerto del adaptador y su chip. */
  puerto: z.string().nullable(),
  chip: z.string().nullable(),
  baudios: z.int().nullable(),
  paridad: z.string().nullable(),
  /** La dirección Modbus del inversor. */
  direccion: z.int().nullable(),
  perfil: z.strictObject({ id: z.string(), version: z.string().nullable(), marca: z.string().nullable() }).nullable(),
  /** Cuánto de lo que se comprueba para reconocer ese perfil se cumplió. `segundo`: el que más se le acercó. */
  confianza: z.strictObject({
    valor: Dato, puntos: z.int(), umbral: z.int(), segundo: z.strictObject({ perfil: z.string(), puntos: z.int() }).nullable(),
  }).nullable(),
  equipo: z.strictObject({ marca: z.string().nullable(), modelo: z.string().nullable(), serie: z.string().nullable(), firmware: z.string().nullable() }).nullable(),
  ritmoS: z.number().nullable(),
  /** Mensajes guardados en el Link sin entregar. */
  enCola: z.int().nullable(),
  lecturas: z.strictObject({ buenas: z.int(), fallidas: z.int(), ilegibles: z.int(), desde: ts.nullable() }).nullable(),
  respuestaMs: z.int().nullable(),
  otroEquipo: z.boolean().nullable(),
  ip: z.string().nullable(),
})
export const FichaMonitoreo = z.strictObject({
  sistemaId: id,
  /** Nulo: el sistema no tiene monitoreo, y todo lo demás llega vacío. */
  monitoreo: Monitoreo.nullable(),
  /** La pieza del juego de imágenes. */
  imagen: z.string(),
  /** dBm. Solo si el equipo la da. */
  senalDbm: Dato,
  /** Parte del tiempo conectado en los últimos 30 días, o desde que se registra si es menos (`dias`). */
  disponibilidad: z.strictObject({ fraccion: Dato, desde: ts.nullable(), dias: z.number().min(0) }),
  /** Los últimos 50 de esos días, el más reciente primero. `hasta` nulo: sigue sin conexión. */
  cortes: z.array(Corte),
  /** Cuántos hubo en esos días, se devuelvan o no. */
  totalCortes: z.int().min(0),
  /**
   * Las lecturas de los últimos 14 días, por tramos del día, el más viejo primero. Nulo: no se esperaban (de noche sin
   * batería, antes de vincular o aún por venir).
   */
  llegadas: z.strictObject({
    intervaloMin: z.int(),
    dias: z.array(z.strictObject({ fecha: dia, tramos: z.array(z.enum(['llego', 'tarde', 'falta']).nullable()) })),
  }),
  /** Nulos para el cliente. */
  diagnostico: DiagnosticoMonitoreo.nullable(),
  ajustes: z.array(AjusteMonitoreo).nullable(),
})
export const EntradaRitmo = z.strictObject({ segundos: z.int().min(2).max(300) })

// ── Mapa de calor y series ─────────────────────────────────────────────────
export const DatoCalor = z.enum(['pv', 'carga', 'importada', 'exportada'])
export const Calor = z.strictObject({
  dato: DatoCalor,
  unidad: z.literal('kWh'),
  desde: dia,
  hasta: dia,
  origen: Origen.nullable(),
  /** El mayor valor de la rejilla, para la escala de color. */
  maximo: numero,
  /** Cada día trae sus 24 horas locales; nulo es hueco. */
  dias: z.array(z.strictObject({ fecha: dia, horas: z.array(numero) })),
})

/** Un día corriente de la casa, de media. */
export const RelojCasa = z.strictObject({
  desde: dia,
  hasta: dia,
  origen: Origen.nullable(),
  /** Días con alguna lectura del consumo. */
  dias: z.int().min(0),
  /** Las 24 horas. `kwh` nulo: esa hora no se ha medido nunca. `origenConsumo` nulo: se midió, pero no de dónde salió. */
  horas: z.array(z.strictObject({ hora: z.int().min(0).max(23), kwh: numero, origenConsumo: OrigenConsumo.nullable() })),
})

export const SerieDisponible = z.strictObject({ clave: z.string(), etiqueta: z.string(), unidad: z.string().nullable(), grupo: z.string() })
export const Serie = z.strictObject({
  clave: z.string(),
  etiqueta: z.string(),
  unidad: z.string().nullable(),
  motivo: Motivo.nullable(),
  /** Uno por cada instante de `ts`. */
  valores: z.array(numero),
  min: numero,
  max: numero,
  media: numero,
  /** Con `intervalo=dia`: el mínimo y el máximo de cada día; `valores` es entonces su media, y en `energia.hoy.*`, sus kWh. */
  minimos: z.array(numero).optional(),
  maximos: z.array(numero).optional(),
})
export const Series = z.strictObject({
  desde: ts,
  hasta: ts,
  /** Lo elige el servidor según lo ancho del rango. */
  intervaloMin: z.int(),
  origen: Origen.nullable(),
  ts: z.array(ts),
  series: z.array(Serie),
  /** Todo lo que se puede pedir de este sistema. */
  disponibles: z.array(SerieDisponible),
})

/**
 * Una curva de cerca. Cada una lleva sus propios instantes, porque no todo se lee al mismo ritmo: une cada punto con el
 * siguiente y corta donde `valores` sea nulo.
 */
export const SerieDetalle = z.strictObject({
  clave: z.string(),
  etiqueta: z.string(),
  unidad: z.string().nullable(),
  motivo: Motivo.nullable(),
  /** Segundos entre puntos: los del tramo si va agrupada; si no, los que suelen pasar entre lecturas. Nulo: sin datos. */
  pasoS: z.number().nullable(),
  /** Falso: cada punto es un dato guardado, tal cual. */
  agrupada: z.boolean(),
  /** Segundos desde `desde`. En una agrupada, el comienzo del tramo, que puede caer un poco antes. */
  t: z.array(z.number()),
  /** Agrupada, la media del tramo; en un contador, lo último que marcaba. Nulo: ahí empieza un hueco. */
  valores: z.array(numero),
  /** Solo si va agrupada y no es un contador: lo más bajo y lo más alto de cada tramo. */
  minimos: z.array(numero).optional(),
  maximos: z.array(numero).optional(),
  min: numero,
  max: numero,
})
const Guardado = z.strictObject({
  /** Los días que se conservan antes de borrarse. */
  dias: z.int(),
  /** Lo más antiguo que queda de este sistema. Nulo: nada. */
  desde: ts.nullable(),
})
export const DetalleSeries = z.strictObject({
  desde: ts,
  /** Nunca pasa de ahora. */
  hasta: ts,
  origen: Origen.nullable(),
  /**
   * De qué salen los puntos. `lecturas`: lo que mandó el equipo, con sus picos. `tramos`: medias de cinco minutos, porque de
   * ese rato ya no quedan lecturas; ahí `minimos` y `maximos` son de esas medias, y acercarse más no enseña nada nuevo.
   */
  fuente: z.enum(['lecturas', 'tramos']),
  /**
   * Hasta dónde se puede acercar: antes de `lecturas.desde` solo hay medias de cinco minutos, salvo en `ratos`, los de alrededor
   * de una alerta, que se conservan. Vienen los que caen en lo pedido.
   */
  guardado: z.strictObject({ lecturas: Guardado.extend({ ratos: z.array(z.strictObject({ desde: ts, hasta: ts })).optional() }), tramos: Guardado }),
  series: z.array(SerieDetalle),
})

// ── Ficha de un equipo ─────────────────────────────────────────────────────
export const LecturaEquipo = z.strictObject({
  clave: z.string(),
  etiqueta: z.string(),
  unidad: z.string().nullable(),
  /** El string al que pertenece, si es de uno. */
  grupo: z.string().nullable(),
  valor: Dato,
  /** `ficha`: lo que dice el fabricante. `seguridad`: el umbral con el que se avisa. */
  limite: z.strictObject({ min: numero, max: numero, de: z.enum(['ficha', 'seguridad']) }).nullable(),
  /** El valor sobre el máximo, 0 a 1 (puede pasarse). */
  uso: numero,
})
export const EquipoDetalle = z.strictObject({
  sistemaId: id,
  equipo: EquipoInstalado,
  /** La pieza del juego de imágenes (`packages/escenas/salida/equipos`). Nulo: aún no hay imagen de ese tipo. */
  imagen: z.string().nullable(),
  /** De cuándo son las lecturas. */
  ts: ts.nullable(),
  antigua: z.boolean(),
  lecturas: z.array(LecturaEquipo),
  /** Lo más reciente primero. */
  historial: z.array(z.strictObject({ fecha: dia, tipo: z.enum(['instalacion', 'visita', 'hallazgo', 'solicitud']), titulo: z.string(), visitaId: id.nullable() })),
})

// ── Desde siempre ──────────────────────────────────────────────────────────
/** Lo que evitó la energía de los paneles frente a comprarla a la red. Equivalencias aproximadas: siempre con «≈». */
export const Huella = z.strictObject({
  /** De cuánta energía sale. */
  kwh: z.number(),
  co2Kg: z.number(),
  /** Carbón que no se quemó. */
  carbonKg: z.number(),
  /** Árboles que guardarían ese CO₂ en sus primeros diez años. */
  arboles: z.int(),
})
/** La energía de un sistema desde su primera lectura hasta hoy, por meses; con más de tres años, por años. */
export const EnergiaTotal = z.strictObject({
  /** El primer día con lecturas. Nulo: ninguno. */
  desde: dia.nullable(),
  origen: Origen.nullable(),
  cada: z.enum(['mes', 'anio']),
  /** Seguidos, sin saltarse ninguno. Lo que no se leyó va nulo. */
  puntos: z.array(Punto.pick({ ts: true, pv: true, carga: true, cargaCalculada: true, importada: true, exportada: true, cargaBateria: true, descargaBateria: true, pvEstimado: true, bateriaEstimada: true, van: true, diasIncompletos: true })),
  /** Lo que lleva contado el inversor desde que se encendió, también lo de antes de leerlo. Nulo: no lo dice. */
  contador: z.strictObject({ pv: numero, importada: numero, exportada: numero, cargaBateria: numero, descargaBateria: numero }).nullable(),
  /** De todo lo producido: lo que cuenta el inversor o, si es más, lo que se fue sumando. */
  huella: Huella.nullable(),
})
/** Lo que han producido todos los sistemas de la empresa y lo que evitó. */
export const HitosEmpresa = z.strictObject({
  desde: dia.nullable(),
  /** De cuántos sale, y de cuántos no se sabe nada todavía. */
  sistemas: z.int(),
  sinDato: z.int(),
  huella: Huella.nullable(),
  /**
   * Lo que dan al día entre todos, con los días enteros leídos de los últimos 30: con ella se calcula cuándo llega el próximo.
   * Un día sin leer no cuenta como cero. Nulo: de demasiados sistemas hay pocos días para saberlo.
   */
  porDiaKwh: numero,
})

// ── Flota ──────────────────────────────────────────────────────────────────
/** Por qué un día no dice cómo rinde un sistema. `averia`: estaba averiado o con una falla grave del equipo. `sin_potencia`: no están anotados sus paneles. */
export const SinMedir = z.enum(['sin_datos', 'bateria_llena', 'averia', 'sin_potencia'])
/** Cada sistema, día a día, frente a lo esperado: en los reales, con el sol que hubo; si no, el de un día normal. Las listas van en el orden de `dias`. */
export const RendimientoFlota = z.strictObject({
  /** Días enteros, del más viejo a ayer. */
  dias: z.array(z.iso.date()),
  sistemas: z.array(z.strictObject({
    sistemaId: z.uuid(),
    /** Primer día con lecturas. Antes no faltan: no estaba conectado. Nulo: nunca ha leído. */
    desde: z.iso.date().nullable(),
    /** Lo que produjo. Nulo: no llegó nada. Un día con huecos lleva lo que llegó y `sin_datos`. */
    kwh: z.array(z.number().nullable()),
    /** Estimado. Nulo sin los paneles anotados. */
    esperadoKwh: z.array(z.number().nullable()),
    /** `kwh` entre `esperadoKwh`: 1 es lo normal. Nulo los días sin medir. */
    rinde: z.array(z.number().nullable()),
    sinMedir: z.array(SinMedir.nullable()),
    supuesto: z.array(Supuesto),
  })),
})

export const EstadoFlota = z.enum(['bien', 'aviso', 'falla', 'sin_conexion', 'sin_datos'])
export const SistemaFlota = z.strictObject({
  id,
  nombre: z.string(),
  cliente: z.string().nullable(),
  sector: z.string(),
  provincia: z.string().nullable(),
  latitud: z.number(),
  longitud: z.number(),
  tipo: TipoSistema,
  escena: Escena,
  estado: EstadoFlota,
  situacion: Situacion,
  potenciaKwp: numero,
  salud: numero,
  alertas: z.int(),
  /** El inversor que contesta no es el de la ficha. */
  equipoDistinto: z.boolean(),
  socPct: Dato,
  produccionW: Dato,
  consumoW: Dato,
  hoyKwh: Dato,
  /** Con varios inversores, cuántos se leen ahora. */
  inversores: DeCuantos.optional(),
  /** Marcado a mano como averiado, por qué y desde cuándo. Al cliente no le llega aquí. */
  averiado: z.strictObject({ motivo: z.string(), desde: ts }).nullable().optional(),
  /** Últimos 7 días completos frente a lo esperado: en los reales, con el sol que hubo. */
  rendimiento: Dato,
  /** Lo supuesto en lo esperado de `rendimiento` y de `dia`. */
  supuesto: z.array(Supuesto).optional(),
  /** Potencia solar media de cada una de las últimas 24 horas, la última al final. */
  chispa: z.array(numero),
  ultimaLectura: ts.nullable(),
  /** Al cliente le llega nulo, como `cliente`. */
  tecnico: z.strictObject({ id, nombre: z.string() }).nullable(),
  zonaHoraria: z.string().optional(),
  /** Lo que caben sus baterías. Nulo: sin batería, o la ficha no lo dice. */
  almacenamientoKwh: numero.optional(),
  /** El de la ficha; con varios, el primero, y la potencia de todos. */
  inversor: z.strictObject({ marca: z.string().nullable(), modelo: z.string().nullable(), potenciaKw: numero }).nullable().optional(),
  /** Cuándo toca su mantenimiento, sea cuando sea; en `vencimientos` solo van los que ya están cerca. */
  mantenimiento: dia.nullable().optional(),
  /** La de su instalación, de la última visita cerrada que la tenga. */
  foto: z.string().nullable().optional(),
  /** El mismo de `/sistemas`, con `llegaron`. Nulo: sin Electsun Link. */
  monitoreo: Monitoreo.nullable().optional(),
  /** Hoy por medias horas desde su medianoche, en kW. `esperadoKw` es un día normal de esta época y va entero. */
  dia: z.strictObject({ pvKw: z.array(numero), esperadoKw: z.array(numero) }).optional(),
  /** Solo si está recién instalado. */
  puesta: z.strictObject({ instalado: dia.nullable(), primeraLectura: ts.nullable() }).nullable().optional(),
  /** El contrato de mantenimiento. Nulo: no hay, o quien pide es técnico. */
  contrato: z.strictObject({
    nombre: z.string(), desde: dia.nullable(), vence: dia, cubreMantenimiento: z.boolean(),
    visitas: z.strictObject({ incluidas: z.int(), usadas: z.int() }).nullable(),
    cuota: Cuota.nullable(),
  }).nullable().optional(),
  /** Solo si el contrato tiene cuota. Al técnico no le llega. */
  cobroDelPlan: CobroDelPlan.optional(),
})
const Vence = { sistemaId: id, sistema: z.string(), vence: dia, /** Negativo: ya venció. */ dias: z.int() }
export const Flota = z.strictObject({
  ts,
  resumen: z.strictObject({
    sistemas: z.int(),
    /** Cuántos tienen lectura reciente: la potencia de ahora es solo la de estos. */
    conDatos: z.int(),
    /** De esos, a cuántos les falta algún inversor ahora u hoy: suman solo lo que se supo. */
    incompletos: z.int().min(1).optional(),
    potenciaKwp: Dato,
    produccionW: Dato,
    hoyKwh: Dato,
    mesKwh: Dato,
    /** Los días de este mes, sumando los de todos, a los que les falta algún inversor. */
    diasIncompletos: z.int().min(1).optional(),
    /** Lo que están gastando ahora los que tienen lectura. */
    consumoW: Dato.optional(),
    /** En las baterías ahora, de las que dicen su carga. */
    almacenadoKwh: Dato.optional(),
    capacidadKwh: Dato.optional(),
    /** De esa capacidad, la que tiene la carga leída: el porcentaje de la flota es `almacenadoKwh` entre esta. */
    capacidadLeidaKwh: numero.optional(),
  }),
  /**
   * El día de todos, sumado por medias horas desde la medianoche de cada uno. Lo que aún no ha pasado, o no tiene a nadie
   * que lo diga, es nulo. `conDatos`: cuántos sistemas hay en la suma de cada punto.
   *
   * `esperadoKw` es un día normal de toda la flota, entero. `esperadoConDatosKw`, solo el de los que dieron producción en
   * ese punto: con este se compara `pvKw`, porque de un sistema callado no se sabe si produce menos.
   */
  dia: z.strictObject({
    fecha: dia, intervaloMin: z.int(), pvKw: z.array(numero), consumoKw: z.array(numero), esperadoKw: z.array(numero),
    esperadoConDatosKw: z.array(numero), conDatos: z.array(z.int()),
  }).optional(),
  estados: z.strictObject({ bien: z.int(), aviso: z.int(), falla: z.int(), sin_conexion: z.int(), sin_datos: z.int() }),
  provincias: z.array(z.strictObject({ provincia: z.string().nullable(), sistemas: z.int(), potenciaKwp: numero, hoyKwh: numero })),
  sistemas: z.array(SistemaFlota),
  /** Las abiertas, las más graves primero. */
  /** `leido`: quien lo pide ya lo vio y no ha vuelto a pasar. */
  alertas: z.array(z.strictObject({ sistemaId: id, sistema: z.string(), alerta: Alerta, leido: z.boolean().optional() })),
  /** Visitas abiertas, por fecha. Al cliente, sin contacto ni distancias, y de las que no se han validado, ni salud ni resumen. */
  /** `llevar`: solo al técnico y al administrador, lo mismo que dice la visita. */
  agenda: z.array(VisitaResumen.extend({ llevar: z.array(ItemLlevar).nullable().optional() })),
  /** Solo a la oficina: cuántas casas esperan fecha. La misma cuenta que `porAgendar` de `/agenda`. */
  porAgendar: z.int().min(0).optional(),
  /** Las de hoy que ya se cerraron: la jornada con lo hecho. No están en `agenda`. */
  hechas: z.array(VisitaResumen).optional(),
  vencimientos: z.strictObject({
    garantias: z.array(z.strictObject({ ...Vence, equipoId: id, equipo: z.string(), concepto: z.string() })),
    mantenimientos: z.array(z.strictObject(Vence)),
    contratos: z.array(z.strictObject({ ...Vence, nombre: z.string() })),
    /** Solo a la oficina: los cuadros de tarifas de la luz que se acaban sin otro detrás. */
    tarifas: z.array(z.strictObject({ distribuidora: Distribuidora, hasta: dia })).optional(),
  }),
  /**
   * Enviadas sin respuesta y aceptadas sin cobrar; a la oficina, también los borradores. Al técnico le llegan con `moneda`
   * y `total` nulos.
   */
  cotizaciones: z.array(z.strictObject({
    id, numero: z.string(), sistemaId: id, sistema: z.string(), moneda: z.enum(['DOP', 'USD']).nullable(), total: z.number().nullable(),
    estado: z.enum(['borrador', 'enviada', 'aceptada', 'rechazada', 'vencida']), vence: dia,
  })).nullable(),
  /** Facturas sin cobrar, la más antigua primero; al cliente, las suyas. Al técnico le llega nulo. */
  facturas: z.array(z.strictObject({ id, numero: z.string(), sistemaId: id, sistema: z.string(), moneda: z.enum(['DOP', 'USD']), total: z.number(), emitida: dia })).nullable(),
  /** Solicitudes que nadie ha atendido. */
  solicitudes: z.array(z.strictObject({ sistemaId: id, sistema: z.string(), solicitud: Solicitud })),
  actividad: z.array(z.strictObject({ ts, tipo: z.enum(['alerta', 'visita', 'solicitud']), sistemaId: id, sistema: z.string(), texto: z.string(), /** De un aviso. */ asunto: Asunto.optional() })),
  /** La carga de cada técnico. Solo el administrador. */
  tecnicos: z.array(z.strictObject({ id, nombre: z.string(), sistemas: z.int(), visitas: z.int(), proxima: ts.nullable() })).nullable(),
})

type S<T extends z.ZodType> = z.infer<T>
export type Motivo = S<typeof Motivo>
export type Supuesto = S<typeof Supuesto>
export type Dato = S<typeof Dato>
export type Condicion = S<typeof Condicion>
export type FuenteDeClima = S<typeof FuenteDeClima>
export type HoraClima = S<typeof HoraClima>
export type DiaClima = S<typeof DiaClima>
export type Clima = S<typeof Clima>
export type HoraPronostico = S<typeof HoraPronostico>
export type DiaPronostico = S<typeof DiaPronostico>
export type Pronostico = S<typeof Pronostico>
export type PuntoRendimiento = S<typeof PuntoRendimiento>
export type Rendimiento = S<typeof Rendimiento>
export type Balance = S<typeof Balance>
export type FuenteTarifa = S<typeof FuenteTarifa>
export type Propia = S<typeof Propia>
export type Distribuidora = S<typeof Distribuidora>
export type EstadoCuadro = S<typeof EstadoCuadro>
export type LineaTramo = S<typeof LineaTramo>
export type CuentaMes = S<typeof CuentaMes>
export type FacturaLuz = S<typeof FacturaLuz>
export type RelojCasa = S<typeof RelojCasa>
export type DiaPasado = S<typeof DiaPasado>
export type AjusteMonitoreo = S<typeof AjusteMonitoreo>
export type DiagnosticoMonitoreo = S<typeof DiagnosticoMonitoreo>
export type FichaMonitoreo = S<typeof FichaMonitoreo>
export type EntradaRitmo = S<typeof EntradaRitmo>
export type Dinero = S<typeof Dinero>
export type Ahorro = S<typeof Ahorro>
export type Bateria = S<typeof Bateria>
export type Corte = S<typeof Corte>
export type Calle = S<typeof Calle>
export type DatoCalor = S<typeof DatoCalor>
export type Calor = S<typeof Calor>
export type SerieDisponible = S<typeof SerieDisponible>
export type Serie = S<typeof Serie>
export type Series = S<typeof Series>
export type SerieDetalle = S<typeof SerieDetalle>
export type DetalleSeries = S<typeof DetalleSeries>
export type LecturaEquipo = S<typeof LecturaEquipo>
export type EquipoDetalle = S<typeof EquipoDetalle>
export type SinMedir = S<typeof SinMedir>
export type Huella = S<typeof Huella>
export type EnergiaTotal = S<typeof EnergiaTotal>
export type HitosEmpresa = S<typeof HitosEmpresa>
export type RendimientoFlota = S<typeof RendimientoFlota>
export type EstadoFlota = S<typeof EstadoFlota>
export type SistemaFlota = S<typeof SistemaFlota>
export type Flota = S<typeof Flota>
