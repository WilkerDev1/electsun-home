import { z } from 'zod'
import { DISTRIBUIDORAS } from './dinero.ts'
import { CambioInstalacion } from './instalacion.ts'
import { LinkId, Origen, SalidaInternet, Valor, ViaInversor } from './mensajes.ts'

/** Objetos que la API entrega a la app. Fechas en ISO 8601 UTC; días en AAAA-MM-DD de la zona horaria del sistema. */
const id = z.uuid()
const ts = z.iso.datetime()
const dia = z.iso.date()

export const Rol = z.enum(['cliente', 'tecnico', 'administrador'])
export const TipoSistema = z.enum(['inyeccion', 'hibrido', 'aislado'])
/** Qué edificio 3D representa al cliente. Es solo apariencia: no cambia datos ni cálculos. */
export const Escena = z.enum(['casa', 'villa', 'edificio', 'comercio', 'fabrica', 'finca'])
/** Cómo se nombra el sitio según su edificio: a una fábrica no se le dice «tu casa». */
export const LUGAR: Record<z.infer<typeof Escena>, { nombre: string; suyo: string; del: string }> = {
  casa: { nombre: 'Casa', suyo: 'tu casa', del: 'la casa' },
  villa: { nombre: 'Villa', suyo: 'tu villa', del: 'la villa' },
  edificio: { nombre: 'Edificio', suyo: 'tu edificio', del: 'el edificio' },
  comercio: { nombre: 'Negocio', suyo: 'tu negocio', del: 'el negocio' },
  fabrica: { nombre: 'Fábrica', suyo: 'tu fábrica', del: 'la fábrica' },
  finca: { nombre: 'Finca', suyo: 'tu finca', del: 'la finca' },
}
/** A quién llamar y adónde ir. Solo técnicos y administradores; al cliente le llega nulo. */
export const Contacto = z.strictObject({
  nombre: z.string(), telefono: z.string().nullable(), direccion: z.string().nullable(), latitud: z.number().nullable(), longitud: z.number().nullable(),
})
export const Gravedad = z.enum(['info', 'aviso', 'critica'])

/** El correo, vacío solo al mirar como otro: no se suplanta a ninguna cuenta. */
export const Usuario = z.strictObject({ id, nombre: z.string(), correo: z.union([z.email(), z.literal('')]), rol: Rol })
export const Sesion = z.strictObject({ token: z.string(), vence: ts, usuario: Usuario })
/** El enlace para que un cliente ponga su clave. Sirve una vez. */
export const Acceso = z.strictObject({ enlace: z.url(), vence: ts })
/** Antes de poner la clave: si el enlace todavía vale. El nombre, para que se vea de quién es; el correo no se dice. */
export const MirarAcceso = z.strictObject({ codigo: z.string().min(1).max(200) })
export const AccesoVale = z.strictObject({ nombre: z.string() })
export const EntradaAcceso = z.strictObject({ codigo: z.string().min(1).max(200), clave: z.string().min(8).max(200) })
// ── El reloj (Wear OS): entra con un código que su dueño confirma desde el teléfono. Su sesión solo lee ──
/** El nombre con el que sale en la lista: sin saltos ni caracteres de control. */
const nombreDeReloj = z.string().max(200).transform((x) => x.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim()).pipe(z.string().min(1).max(60))
/** Las 6 cifras que enseña el reloj. */
export const CodigoReloj = z.string().regex(/^[0-9]{6}$/)
export const PideReloj = z.strictObject({ nombre: nombreDeReloj })
/** `secreto`: solo lo sabe el reloj, y con él pregunta si ya lo confirmaron. */
export const RelojPedido = z.strictObject({ codigo: CodigoReloj, secreto: z.string(), vence: ts })
export const RecogeReloj = z.strictObject({ secreto: z.string().min(1).max(100) })
export const RelojRecogido = z.discriminatedUnion('estado', [z.strictObject({ estado: z.literal('espera') }), z.strictObject({ estado: z.literal('listo'), sesion: Sesion })])
export const EntradaCodigoReloj = z.strictObject({ codigo: CodigoReloj })
/** Antes de vincular: qué reloj es el de ese código. */
export const RelojPorVincular = z.strictObject({ nombre: z.string() })
/** `visto`: el último uso, con una hora de margen. Nulo: aún no ha pedido nada. */
export const Reloj = z.strictObject({ id, nombre: z.string(), desde: ts, visto: ts.nullable() })

const numero = z.string().regex(/^[0-9]+$/).nullable()
/** A dónde escribir y llamar: solo cifras, con código de país. Nulo si no está configurado. */
export const Soporte = z.strictObject({ whatsapp: numero, telefono: numero, /** Si este servidor admite entrar como un rol de demostración. */ demo: z.boolean().optional(),
  /** Es el servidor de respaldo: desde cuándo atiende y de cuándo es la copia con la que arrancó (nula: no se sabe). Sin él, es el de siempre. */
  respaldo: z.strictObject({ desde: ts, copia: ts.nullable() }).optional() })

/** Lo que guarda una pantalla para esa cuenta (paneles, orden). El servidor no lo mira: solo que sea un objeto de hasta 8 KB. */
export const Preferencia = z.record(z.string(), z.unknown())
/** Letras, números, punto y guiones; empieza por letra. */
export const ClavePreferencia = z.string().regex(/^[a-zA-Z][a-zA-Z0-9._-]{0,59}$/)
export const ErrorApi = z.strictObject({
  codigo: z.string(), mensaje: z.string(),
  /** En una visita incompleta: qué falta y el campo al que saltar. */
  faltan: z.array(z.strictObject({ campo: z.string(), texto: z.string() })).optional(),
  /** Con `ya_tiene`: la visita que la casa ya tiene pendiente. */
  visita: z.strictObject({ id: z.uuid(), tipo: z.enum(['puesta_en_marcha', 'preventiva', 'correctiva']), dia: z.iso.date().nullable(), tecnico: z.string().nullable() }).optional(),
  /** Con `demasiados_intentos` al entrar: segundos hasta que se pueda volver a probar. */
  espera: z.number().int().positive().optional(),
  /** Con `version_vieja` al guardar una vista o una plantilla: lo que hay ahora (`CapaGuardada` o `PlantillaVista`), para no pisarlo. */
  actual: z.looseObject({ version: z.int() }).optional(),
})

// ── Sistema ────────────────────────────────────────────────────────────────
export const Garantia = z.strictObject({
  concepto: z.string(),
  vence: dia,
  /** Lo que el fabricante exige para mantenerla, p. ej. «Mantener conectado a internet». */
  condiciones: z.string().nullable(),
  /** Quién la da, si se anotó. */
  da: z.string().nullable().optional(),
  /** Calculado por el servidor para que todas las pantallas digan lo mismo. */
  estado: z.enum(['vigente', 'por_vencer', 'vencida']),
})

export const EquipoInstalado = z.strictObject({
  id,
  catalogoId: z.string().nullable(),
  tipo: z.enum(['panel', 'inversor', 'bateria', 'monitoreo', 'otro']),
  marca: z.string(),
  modelo: z.string(),
  cantidad: z.int().min(1),
  /** Solo técnicos y administradores; al cliente le llega enmascarado. */
  serie: z.string().nullable(),
  instalado: dia.nullable(),
  /** Quién lo instaló: solo el nombre. Nulo: no se anotó. */
  instaladoPor: z.string().nullable().optional(),
  garantias: z.array(Garantia),
  /** Datos de ficha que interesan: potencia, capacidad, eficiencia… Ya con unidad. */
  ficha: z.array(z.strictObject({ etiqueta: z.string(), valor: z.string() })),
  notas: z.string().nullable(),
})

export const StringPV = z.strictObject({
  id,
  /** La entrada, contada dentro de su inversor. */
  mppt: z.int().min(1),
  /** De qué inversor es. Solo viene si hay varios; nulo: nadie lo ha dicho. */
  inversorId: id.nullable().optional(),
  nombre: z.string(),
  panelId: id,
  enSerie: z.int().min(1),
  /** Hacia dónde mira, en grados desde el norte hacia el este: 90 es el este y 180 el sur. Nulo: sin anotar. */
  azimut: z.number().nullable(),
  /** Grados sobre la horizontal: 0 es tumbado. Nulo: sin anotar. */
  inclinacion: z.number().nullable(),
  /** El panel que lleva. `potenciaW`, de uno solo; nula si no está en el catálogo. */
  panel: z.strictObject({ marca: z.string(), modelo: z.string(), potenciaW: z.number().nullable() }).nullable().optional(),
})

export const Monitoreo = z.strictObject({
  linkId: LinkId,
  /** Qué inversor lee. Solo viene si hay varios; nulo: no se sabe. */
  inversorId: id.nullable().optional(),
  enLinea: z.boolean(),
  origen: Origen,
  metodo: z.enum(['qr', 'usb', 'wifi', 'bluetooth', 'manual']),
  inversorDetectado: z.string().nullable(),
  ultimaLectura: ts.nullable(),
  /** Desde cuándo está así: conectado, o sin conexión. Nulo: no se ha registrado. */
  desde: ts.nullable().optional(),
  /** Sin conexión desde hace nada, o con el servidor recién arrancado: aún puede volver solo, y no hay que mandar a nadie a mirar su wifi. */
  volviendo: z.literal(true).optional(),
  /** Por dónde sale a internet y qué versión tiene. Nulo: no lo ha dicho. */
  salida: SalidaInternet.nullable().optional(),
  version: z.string().nullable().optional(),
  /** Cómo lee el Link al inversor. Nulo: no lo ha dicho. */
  via: ViaInversor.nullable().optional(),
  /** Señal del Wi-Fi en dBm, si el equipo la da y está conectado. */
  senalDbm: z.number().nullable().optional(),
  /** Sin conexión: la última señal que dio y de cuándo es. */
  ultimaSenal: z.strictObject({ dbm: z.number(), ts }).nullable().optional(),
  /** Mensajes que el Link guarda esperando salir. Nulo sin conexión: no se sabe. */
  enCola: z.int().min(0).nullable().optional(),
  /** De los tramos de cinco minutos en que se esperaban datos, en cuántos llegó alguna lectura (0 a 1). */
  llegaron: z.strictObject({ hoy: z.number().min(0).max(1).nullable(), dias30: z.number().min(0).max(1).nullable() }).optional(),
  /** Con más de un Link en el sistema, todos. Lo de arriba es del primero, salvo `enLinea` y `ultimaLectura`, que valen con uno que cumpla. */
  links: z.array(z.strictObject({ linkId: LinkId, /** Con un Link que lee varios en el mismo cable hay una fila por cada uno: `linkId` se repite y esto es su dirección Modbus. */ idModbus: z.int().min(1).max(247).optional(), inversorId: id.nullable(), enLinea: z.boolean(), ultimaLectura: ts.nullable(), inversorDetectado: z.string().nullable() })).optional(),
})

/**
 * Qué está pasando, decidido UNA vez en el servidor. La frase, las alertas, la salud, las cifras y la casa 3D salen de aquí;
 * ninguna pantalla lo deduce por su cuenta, así no pueden contradecirse.
 */
export const Situacion = z.strictObject({
  /** El titular. Si hay algo urgente, habla de eso y no de lo bien que va el sol. */
  frase: z.string(),
  /** Lo mismo para el técnico y el administrador, sin tutear al cliente: «El sol cubre la casa y carga la batería». */
  fraseCampo: z.string(),
  /** `descanso`: el inversor duerme sin sol. Es lo normal de cada noche, ni aviso ni falta de datos. */
  tono: z.enum(['bien', 'descanso', 'aviso', 'urgente', 'sin_datos']),
  calle: z.enum(['con_luz', 'sin_luz', 'sin_dato', 'no_tiene']),
  /** Si la casa tiene energía. En un apagón sin batería está apagada: ni «0 W» ni luces encendidas. */
  casa: z.enum(['encendida', 'apagada', 'sin_dato']),
  /** Hora de la última lectura, si `calle` y `casa` se deducen de ella: se fue la luz con poca batería y el inversor calló. */
  deducida: ts.optional(),
  /** De dónde sale la energía, de más a menos. */
  fuentes: z.array(z.enum(['sol', 'bateria', 'calle', 'generador'])),
  bateria: z.enum(['cargando', 'en_uso', 'en_reposo', 'sin_dato', 'no_tiene']),
  /** Estimación con el consumo actual y la capacidad utilizable. Nulo si no se puede estimar. */
  autonomiaMin: z.int().min(0).nullable(),
  /** Nadie anotó la reserva de su batería: la autonomía usa la de siempre, y hay que decir que es supuesta. */
  reservaSupuesta: z.boolean().optional(),
  /** 0 despejado, 1 cubierto. Se estima comparando lo producido con cielo claro. Nulo de noche, sin datos o si la producción está limitada. */
  nubosidad: z.number().min(0).max(1).nullable(),
  /** La alerta que manda en el titular. */
  alertaId: id.nullable(),
})

export const SistemaResumen = z.strictObject({
  id,
  nombre: z.string(),
  tipo: TipoSistema,
  escena: Escena,
  sector: z.string(),
  provincia: z.string().nullable().optional(),
  potenciaKwp: z.number().nullable(),
  salud: z.number().nullable(),
  alertasActivas: z.int(),
  situacion: Situacion,
  /** Alguien lo marcó como averiado. Manda sobre el puntaje de salud. */
  averiado: z.strictObject({ motivo: z.string(), desde: ts }).nullable(),
  monitoreo: Monitoreo.nullable(),
  /** Solo para técnicos y administradores. */
  cliente: z.string().nullable(),
  /** Foto de la instalación para la miniatura, de la última visita cerrada que tenga una. */
  foto: z.string().nullable().optional(),
})

export const Moneda = z.enum(['DOP', 'USD'])
/** Cada cuánto se cobra un plan. Es un dato de cada contrato, no una regla del programa. */
export const Cada = z.enum(['mes', 'trimestre', 'semestre', 'anio'])
/** Lo que se cobra por el plan. Con ella el servidor apunta un cobro pendiente por período, que no es una factura fiscal. */
export const Cuota = z.strictObject({
  moneda: Moneda,
  /** Lo que se cobra cada período, con los impuestos que lleve. */
  total: z.number().positive().max(100_000_000),
  cada: Cada,
  /** El primer período que se cobra. Sin él lo pone el servidor, desde el mes en que se anota: lo de antes no se inventa. */
  desde: dia.nullable().optional(),
  /** Si el cobro de cada período se apunta solo. Sin él no se apunta nada solo. Al editar, si no se manda se queda como estaba. */
  automatica: z.boolean().optional(),
  /** Si el cliente puede parar él los cobros automáticos. Nulo o sin él: sin anotar, y no se le ofrece. */
  cancelable: z.boolean().nullable().optional(),
  /** Con `cancelable: false` hace falta uno de los dos: hasta cuándo está comprometido, o por qué. */
  comprometidoHasta: dia.nullable().optional(),
  motivoCompromiso: z.string().trim().max(300).nullable().optional(),
})
/** Un período del plan sin su cobro. */
export const PeriodoSinCobro = z.strictObject({ desde: dia, hasta: dia, concepto: z.string(), moneda: Moneda, total: z.number() })
/** Cómo se está cobrando la cuota. Va fuera de `contrato` porque no se devuelve al guardarlo. */
export const CobroDelPlan = z.strictObject({
  automatico: z.boolean(),
  /** Cuándo se apuntará el siguiente. Nulo: no es automático, o el contrato no llega a otro período. */
  proximo: dia.nullable(),
  cancelable: z.enum(['si', 'no', 'sin_anotar']),
  /** El cliente puede pararlo ahora. */
  puedeParar: z.boolean(),
  /** Quién lo paró desde su cuenta y cuándo, mientras la oficina no lo vuelva a encender. */
  parado: z.strictObject({ cuando: ts, quien: z.string() }).nullable(),
  /** Los períodos que ya empezaron y no tienen cobro, hasta un año atrás. Solo la oficina. */
  sinCobro: z.array(PeriodoSinCobro).optional(),
})

/** Contrato de mantenimiento. */
export const Contrato = z.strictObject({
  nombre: z.string().trim().min(2).max(120), vence: dia, cubreMantenimiento: z.boolean(),
  /** Desde cuándo rige. Sin él, el año que termina en `vence`. */
  desde: dia.nullable().optional(),
  /** Visitas de mantenimiento que entran en el plan. Nulo: no se anotó. */
  visitasIncluidas: z.int().min(0).max(100).nullable().optional(),
  /** Nula: no se cobra por período. Al editar, si no se manda se queda la que había. Al técnico no le llega. */
  cuota: Cuota.nullable().optional(),
})

/** Uno de los inversores de un sistema que tiene varios. */
export const InversorSistema = z.strictObject({
  /** El de `equipos`. */
  id, nombre: z.string(), marca: z.string(), modelo: z.string(),
  potenciaKw: z.number().nullable(),
  /** Lo que suman los paneles de sus strings. */
  potenciaKwp: z.number().nullable(),
  /** Se le oye ahora. Si no, `vatios` va nulo. */
  seLee: z.boolean(),
  /** Nulo: nunca se le ha leído. */
  ultimaLectura: ts.nullable(),
  /** Lo que dan ahora sus paneles, en W: solo lo suyo, aunque declare lo del grupo. */
  vatios: z.number().nullable(),
  /** Nulo si hoy no se le ha leído entero: entonces, en `hoyVan`, lo que se le llegó a leer. */
  hoyKwh: z.number().nullable(), hoyVan: z.number().optional(),
  strings: z.int().min(0),
  /** Cuántos están ahora sin corriente. */
  sinCorriente: z.int().min(0),
  /** Cuántos dan menos que los iguales. Al cliente no le llega. */
  flojos: z.int().min(0).optional(),
  /** Tiene la pinza de la entrada: lo que se sabe de la calle lo dice él. */
  conPinza: z.boolean(),
})
/** `respaldo`: la batería está para los apagones y lo normal es verla llena y quieta. `diario`: se carga y se gasta cada día. */
export const UsoBateria = z.enum(['respaldo', 'diario'])
export const Sistema = SistemaResumen.extend({
  zonaHoraria: z.string(),
  latitud: z.number(),
  longitud: z.number(),
  almacenamientoKwh: z.number().nullable(),
  /** Hasta qué carga baja la batería en un apagón, si alguien lo anotó. Nulo: no se sabe, y lo que se calcule con ella es supuesto. */
  reservaPct: z.number().nullable().optional(),
  /** Para qué está la batería. Falta: nadie lo ha dicho, y no se supone. */
  usoBateria: UsoBateria.optional(),
  potenciaInversorKw: z.number().nullable(),
  equipos: z.array(EquipoInstalado),
  strings: z.array(StringPV),
  /** Solo con dos o más. En el orden de la ficha. */
  inversores: z.array(InversorSistema).min(2).optional(),
  /** `visitas`: las del plan y las preventivas ya hechas en su periodo. Nulo si no se anotaron las incluidas. */
  contrato: Contrato.extend({ visitas: z.strictObject({ incluidas: z.int(), usadas: z.int() }).nullable().optional() }).nullable(),
  /** Solo si el contrato tiene cuota. Al técnico no le llega. */
  cobroDelPlan: CobroDelPlan.optional(),
  contacto: Contacto.nullable(),
  /** RD$ por kWh, para estimar ahorro. Al técnico le llega nulo, como todo importe. */
  tarifaKwh: z.number().nullable(),
  instalado: dia.nullable(),
  /** Quién lo atiende. Solo para técnicos y administradores. */
  tecnico: z.strictObject({ id, nombre: z.string() }).nullable().optional(),
  /** RD$ que costó la instalación, si se anotó. Al técnico le llega nulo. */
  costoInstalacion: z.number().nullable().optional(),
  /** La cuenta del cliente. Con la clave ya puesta, solo el administrador da un enlace nuevo. `enlace` (el último usado) solo lo ve él. */
  cuenta: z.strictObject({
    correo: z.string(), clavePuesta: z.boolean(),
    enlace: z.strictObject({ creadoPor: z.string().nullable(), creado: ts.nullable(), usado: ts }).nullable(),
  }).nullable().optional(),
})
export const Tecnico = z.strictObject({
  id, nombre: z.string(), correo: z.email(),
  /** Cuántos sistemas atiende. */
  sistemas: z.int(),
  telefono: z.string().nullable().optional(),
  /** Las que cubre, si se anotaron. Vacía: no se ha dicho, que no es lo mismo que ninguna. */
  provincias: z.array(z.string()).optional(),
})
/** Solo cambia lo que se manda. */
export const EditarTecnico = z.strictObject({
  telefono: z.string().trim().min(7).max(40).nullable().optional(),
  provincias: z.array(z.string().trim().min(2).max(60)).max(32).optional(),
}).refine((x) => x.telefono !== undefined || x.provincias !== undefined, 'No hay nada que cambiar.')

// ── El equipo de Electsun ──────────────────────────────────────────────────
export const RolEquipo = z.enum(['tecnico', 'administrador'])
/** Una cuenta del equipo: técnico, oficina o administrador. Solo la ven la oficina y los administradores. */
export const CuentaEquipo = z.strictObject({
  id, nombre: z.string(), correo: z.email(), telefono: z.string().nullable(), rol: RolEquipo,
  /** Da y quita accesos. Con rol `administrador`: cierta es un administrador, falsa es de oficina. */
  daAccesos: z.boolean(),
  /** De un técnico: las que cubre. Vacía: no se ha dicho. */
  provincias: z.array(z.string()),
  /** Desde cuándo no puede entrar. Nulo: tiene acceso. */
  sinAccesoDesde: ts.nullable(),
  /** Nulo: aún no ha puesto su clave. */
  clavePuesta: ts.nullable(),
  ultimaEntrada: ts.nullable(),
  /** Cuándo vence el enlace que tiene sin usar. Nulo: no hay ninguno. */
  enlaceVence: ts.nullable(),
  /** Cuántos sistemas atiende. */
  sistemas: z.int(),
})
const nombreDeCuenta = z.string().trim().min(2).max(80)
const correoDeCuenta = z.string().trim().max(200).pipe(z.email())
const telefonoDeCuenta = z.string().trim().min(7).max(40).nullable()
const provinciasDeCuenta = z.array(z.string().trim().min(2).max(60)).max(32)
export const NuevaCuenta = z.strictObject({ nombre: nombreDeCuenta, correo: correoDeCuenta, telefono: telefonoDeCuenta.optional(), rol: RolEquipo,
  /** Solo cuenta con rol `administrador`. Sin decirlo, es de oficina. */
  daAccesos: z.boolean().optional(), provincias: provinciasDeCuenta.optional() })
/** Solo cambia lo que se manda. */
export const EditarCuenta = z.strictObject({ nombre: nombreDeCuenta.optional(), correo: correoDeCuenta.optional(), telefono: telefonoDeCuenta.optional(), rol: RolEquipo.optional(), daAccesos: z.boolean().optional(), provincias: provinciasDeCuenta.optional() })
  .refine((x) => Object.values(x).some((v) => v !== undefined), 'No hay nada que cambiar.')
/** Lo suyo que cambiaría al quitarle el acceso. */
export const PendienteDeCuenta = z.strictObject({
  /** Visitas sin empezar que pasarían a «por agendar». */
  porSoltar: z.int(),
  /** De esas, las que el cliente ya había confirmado. */
  confirmadas: z.int(),
  /** Empezadas o sin enviar: no se tocan. */
  enCurso: z.int(),
  /** Sistemas que se quedarían sin técnico. */
  sistemas: z.int(),
})
/** `soltadas` y `enCurso`: lo que pasó con sus visitas. */
export const CambioDeCuenta = z.strictObject({ cuenta: CuentaEquipo, soltadas: z.int(), enCurso: z.int() })

// ── Problemas de la app ────────────────────────────────────────────────────
/** Algo que falló antes de contarlo. Nunca lleva lo que se envió ni lo que se recibió. */
export const ErrorVisto = z.strictObject({
  tipo: z.enum(['programa', 'peticion']),
  cuando: ts,
  /** `programa`: qué dijo, ya recortado. `peticion`: método y ruta, sin identificadores ni consulta. */
  que: z.string().min(1).max(200),
  /** De una petición: lo que contestó el servidor. 0: no llegó. */
  codigo: z.int().min(0).max(599).nullable(),
  /** Cuántas veces pasó lo mismo. */
  veces: z.int().min(1).max(999),
})
export const AparatoDeProblema = z.strictObject({
  agente: z.string().max(300), ancho: z.int().min(0).max(20000), alto: z.int().min(0).max(20000),
  tema: z.enum(['dia', 'noche']), conSenal: z.boolean(), version: z.string().max(40),
})
/** La dirección de la pantalla, sin nada de lo que va detrás de `?` ni de `#`: ahí viajan códigos y claves. */
const pantalla = z.string().max(200).regex(/^\/[^?#]*$/)
/** Va en el campo `datos` de un multipart; la foto, si la hay, en `archivo`. */
export const NuevoProblema = z.strictObject({
  /** Lo pone el aparato: repetir el envío no lo apunta dos veces. */
  clienteId: id,
  texto: z.string().trim().min(1).max(2000),
  pantalla,
  sistemaId: id.nullable(),
  visitaId: id.nullable(),
  /** Cuándo se contó, según el aparato: sin señal llega mucho después. */
  cuando: ts,
  aparato: AparatoDeProblema,
  errores: z.array(ErrorVisto).max(20),
})
/** Lo que leen la oficina y los administradores. */
export const ProblemaContado = z.strictObject({
  id, quien: z.string(), rol: z.enum(['tecnico', 'administrador']), texto: z.string(), pantalla: z.string(),
  sistemaId: id.nullable(),
  /** El nombre del sistema que se miraba, si era de uno. */
  sistema: z.string().nullable(),
  visitaId: id.nullable(),
  cuando: ts,
  aparato: AparatoDeProblema,
  errores: z.array(ErrorVisto),
  foto: z.string().nullable(),
  arreglado: z.strictObject({ cuando: ts, quien: z.string() }).nullable(),
})
export const ConsultaProblemas = z.strictObject({ estado: z.enum(['abiertos', 'arreglados']).default('abiertos'), pagina: z.coerce.number().int().min(1).default(1), porPagina: z.coerce.number().int().min(1).max(100).default(50) })
/** De lo último a lo más viejo. `quedan`: los que faltan por arreglar, se mire la lista que se mire. */
export const PaginaProblemas = z.strictObject({ filas: z.array(ProblemaContado), totalFilas: z.int(), pagina: z.int(), porPagina: z.int(), quedan: z.int() })

// ── Documentos ─────────────────────────────────────────────────────────────
export const TipoDocumento = z.enum(['plano', 'manual', 'garantia', 'contrato', 'permiso', 'factura', 'otro'])
/**
 * `todos`: el cliente, su técnico y la oficina. `equipo`: el técnico y la oficina. `con_importes`: el cliente y la oficina,
 * que al técnico no le llegan precios. `oficina`: solo ella.
 */
export const QuienVe = z.enum(['todos', 'equipo', 'con_importes', 'oficina'])
export const Documento = z.strictObject({
  id, nombre: z.string(), tipo: TipoDocumento, ve: QuienVe,
  formato: z.enum(['pdf', 'imagen']), bytes: z.int().min(1),
  subido: ts,
  /** Nulo: ya no tiene cuenta. */
  subidoPor: z.string().nullable(),
  /** Si quien pregunta puede cambiarlo o quitarlo. */
  editable: z.boolean(),
  /** `/api/documentos/:id`. Baja con su nombre; con `?ver=1`, se abre en el navegador. */
  url: z.string(),
})
export const EditarDocumento = z.strictObject({ nombre: z.string().trim().min(1).max(120).optional(), tipo: TipoDocumento.optional(), ve: QuienVe.optional() })
  .refine((x) => Object.values(x).some((v) => v !== undefined), 'No hay nada que cambiar.')

/** Con varios inversores, cuántos se leen ahora con todas sus entradas de panel. Sin él, hay uno solo. */
export const DeCuantos = z.strictObject({ leidos: z.int().min(0), de: z.int().min(2) })
/** Lo que suman los que sí se saben, cuando falta alguno. No es el total, y por eso no va en su sitio, que queda nulo. */
export const Van = z.strictObject({ valor: z.number(), leidos: z.int().min(0), de: z.int().min(1) })
/**
 * Por qué falta un total con varios inversores: nadie anotó la pinza de la entrada (`falta_pinza`) o de quién es, falta lo de
 * alguno, quien tiene la pinza no trajo el dato, cada batería dice una carga distinta, el contador de uno lleva también lo de los
 * demás, no se sabe si los inversores comparten la batería (`bateria_compartida`), o la casa toma de la planta eléctrica y nadie mide lo que
 * da (`planta_electrica`), o algo cuelga antes de la pinza y lo que ella ve no es lo de la calle (`cuelga_antes`).
 */
export const FaltaTotal = z.enum(['falta_pinza', 'falta_pinza_de', 'faltan_inversores', 'falta_lectura', 'distintas', 'del_grupo', 'bateria_compartida', 'planta_electrica', 'cuelga_antes'])

// ── Datos en vivo e historia ───────────────────────────────────────────────
export const Lectura = z.strictObject({
  ts,
  origen: Origen,
  valores: z.record(z.string(), Valor),
  fallidas: z.array(z.string()),
  /** Pasó más tiempo del esperado desde la última lectura: la app la muestra como antigua. */
  antigua: z.boolean(),
  /**
   * Amperios por conductor, calculados con la potencia y la tensión de esta misma lectura, suponiendo fases parejas y factor
   * de potencia 1. Solo con la red anotada; nulo: falta uno de los dos datos o la tensión no es la de esa red.
   * `alMenos`: con motores pasa más corriente de la que dicen los vatios, así que cada cifra es lo mínimo.
   */
  corrientesCalculadas: z.strictObject({ calle: z.number().nullable(), casa: z.number().nullable(), inversor: z.number().nullable(), alMenos: z.literal(true).optional() }).optional(),
  // Lo que sigue solo viene con dos inversores o más. Entonces `valores` es lo de la planta: suma paneles y baterías, la calle es
  // la de quien tiene la pinza, y la casa, lo que
  // sacan los inversores más la calle.
  inversores: DeCuantos.optional(),
  /** Claves de la planta que no se pueden dar y por eso no están en `valores`, con su porqué. */
  ausentes: z.record(z.string(), z.strictObject({ porque: FaltaTotal, van: Van.optional() })).optional(),
  /** Alguno no da su salida: la casa se calculó con paneles, batería y calle, y lleva dentro lo que se pierde en los inversores. */
  cargaCalculada: z.boolean().optional(),
  /** Algún inversor no da sus entradas por separado: no se pudo comprobar que no esté contando también lo de otro. */
  pvEstimado: z.boolean().optional(),
  /** Dos inversores o más repiten la tensión, el % y la corriente de la batería: se toma por la misma y se cuenta una vez. */
  bateriaEstimada: z.boolean().optional(),
  /** Por `equipos.id`, todos los inversores de la ficha. El que nunca se ha leído, con `ts` nulo y `valores` vacío. */
  porInversor: z.record(id, z.strictObject({
    ts: ts.nullable(), valores: z.record(z.string(), Valor), fallidas: z.array(z.string()), antigua: z.boolean(),
    /** Declara más de lo que suman sus entradas, o sea lo de varios: en la planta entra solo esto, en W. */
    pvPropio: z.number().optional(),
  })).optional(),
})

/** De qué trata una alerta. La app decide icono y comportamiento con esto, nunca con el texto ni con `codigo`. */
export const Asunto = z.enum([
  // `suelto_de_calle`: hay luz en la calle, pero el inversor lleva un rato sin tomarla y la casa va con lo suyo.
  'apagon', 'voltaje_calle', 'suelto_de_calle', 'sin_conexion', 'bateria_baja', 'bateria_caliente', 'bateria_sin_lectura', 'inversor_caliente',
  'falla_equipo', 'aviso_equipo', 'garantia', 'contrato',
])
/** Lo que llega por SSE en `/sistemas/:id/vivo`: `event: lectura | situacion | alerta | monitoreo`. */
export const Alerta = z.strictObject({
  id,
  codigo: z.string(),
  asunto: Asunto,
  gravedad: Gravedad,
  /** Lenguaje claro para el cliente. */
  titulo: z.string(),
  detalle: z.string(),
  /** Qué hacer. Nulo si no hay nada que hacer. */
  accion: z.enum(['ninguna', 'contactar', 'revisar_breaker', 'esperar']).default('ninguna'),
  /** Solo técnicos: código y texto del fabricante. */
  tecnico: z.string().nullable(),
  desde: ts,
  hasta: ts.nullable(),
  /** Con varios inversores, a cuáles les pasa o les ha pasado: la misma causa a la vez es un solo aviso. Sin él, es del sistema entero. */
  afectados: z.array(z.strictObject({
    inversorId: id, nombre: z.string(),
    /** Los suyos a los que les pasa. Vacío: es de todo el inversor. */
    strings: z.array(z.strictObject({ id, nombre: z.string() })),
    desde: ts, hasta: ts.nullable(),
    /** Lo que da frente a los iguales: -0.2 es un 20 % menos. */
    diferencia: z.number().optional(),
  })).optional(),
  /** Inestabilidad en la red: de `desde` a `hasta`, cuántos saltos de tensión hubo, el mayor y si después el inversor se soltó (`sinLuz`: porque se fue la luz). Al cliente no le llega. */
  golpe: z.strictObject({ saltos: z.int().min(1), mayorV: z.number(), soltado: z.strictObject({ ts, sinLuz: z.boolean() }).optional() }).optional(),
  /** Quien pregunta la quitó de sus vistas previas. Deja de estarlo si se repite o empeora. */
  oculta: z.literal(true).optional(),
})

/** De qué va un aviso: lo que cada uno elige recibir o no (`docs/avisos.md`). */
export const TemaAviso = z.enum(['fallas', 'apagones', 'bateria', 'conexion', 'otros', 'visitas', 'cotizaciones', 'solicitudes'])
/** `calla`: llega sin ruido. */
export const ModoAviso = z.enum(['suena', 'calla', 'no'])
export const NivelAviso = z.enum(['todo', 'importante', 'grave', 'nada'])
/** El canal de Android: por cómo suena, no por de qué va. */
export const CanalAviso = z.enum(['mio', 'grave', 'aviso', 'trabajo', 'silencio'])
export const QueAviso = z.enum([
  'falla', 'apagon', 'luz', 'apagon_general', 'visita_puesta', 'visita_asignada', 'visita_cambiada', 'visita_quitada', 'manana',
  'cotizacion', 'respuesta', 'solicitud',
  // `suelto`: hay luz y el inversor no la toma. `conexion`: sin datos. `aviso`: lo que no es grave. `prueba`: la que pide uno mismo.
  'suelto', 'bateria', 'conexion', 'aviso', 'prueba',
])
/** Un aviso al teléfono, ya escrito para quien lo pide. A Google no le llega nada de esto: solo un número. */
export const AvisoNuevo = z.strictObject({
  /** El mismo aviso lleva siempre el mismo: la app lo sustituye en vez de repetirlo. */
  numero: z.int(),
  que: QueAviso,
  tema: TemaAviso,
  canal: CanalAviso,
  gravedad: Gravedad,
  titulo: z.string(),
  texto: z.string(),
  hora: ts,
  destino: z.strictObject({ pantalla: z.enum(['sistema', 'visita', 'cotizacion', 'solicitud', 'agenda', 'alertas', 'alerta']), sistemaId: id.nullable(), id: id.nullable() }),
})
/** Los que siguen sin ver. El que la app tenga puesto y no venga aquí, se quita. */
export const AvisosNuevos = z.strictObject({ avisos: z.array(AvisoNuevo) })
export const Plataforma = z.enum(['android', 'ios'])
/** El teléfono en el que se acaba de entrar, con la ficha que le dio el mensajero; nula si no hay mensajero y pregunta él. No se devuelve nunca. */
export const EntradaAparato = z.strictObject({ ficha: z.string().min(16).max(4096).regex(/^[\x21-\x7e]+$/).nullable(), plataforma: Plataforma })
/** El nivel y, encima, los temas que se apartan de él. `noche`: también suena de noche lo que no es grave. */
export const ReglaAvisos = z.strictObject({ nivel: NivelAviso, cambios: z.partialRecord(TemaAviso, ModoAviso), noche: z.boolean() })
/** Una lista a mano, o un filtro que recoge solo los sistemas nuevos. En el filtro cuenta todo lo que se diga a la vez. */
export const CriterioGrupo = z.discriminatedUnion('de', [
  z.strictObject({ de: z.literal('lista'), sistemas: z.array(id).min(1).max(1000) }),
  z.strictObject({ de: z.literal('filtro'), tipo: TipoSistema.optional(), provincia: z.string().min(1).max(60).optional(), tecnicoId: id.optional() }),
])
export const EntradaGrupoAvisos = z.strictObject({ nombre: z.string().trim().min(1).max(40), criterio: CriterioGrupo, regla: ReglaAvisos, seguro: z.boolean().optional() })
/** `cuantos`: los sistemas que recoge ahora. La lista trae solo los que aún ve, y puede haberse quedado vacía. */
export const GrupoAvisos = EntradaGrupoAvisos.omit({ seguro: true }).extend({
  id, cuantos: z.int(),
  criterio: z.discriminatedUnion('de', [z.strictObject({ de: z.literal('lista'), sistemas: z.array(id) }), CriterioGrupo.options[1]]),
})
/** De noche, en minutos desde las 12 am; puede cruzarla. */
export const NocheAvisos = z.strictObject({ desde: z.int().min(0).max(1439), hasta: z.int().min(0).max(1439) })
/** Todo lo que ha elegido uno. Manda la del sistema; luego los míos, los grupos y la general. */
export const AjustesAvisos = z.strictObject({
  /** Los de su papel, sin los de funciones apagadas. `grave`: callarlo es dejar de enterarse de una falla. */
  temas: z.array(z.strictObject({ tema: TemaAviso, grave: z.boolean() })),
  /** Qué hace cada nivel, para enseñarlo sin repetir la tabla en la app. */
  niveles: z.record(NivelAviso, z.partialRecord(TemaAviso, ModoAviso)),
  general: ReglaAvisos,
  mios: z.strictObject({ sistemas: z.array(z.strictObject({ id, nombre: z.string() })), regla: ReglaAvisos }),
  grupos: z.array(GrupoAvisos),
  sistemas: z.array(z.strictObject({ sistemaId: id, nombre: z.string(), regla: ReglaAvisos })),
  /** Nula: de noche suena igual que de día. */
  noche: NocheAvisos.nullable(),
  /** Hasta cuándo no suena nada que no sea grave. */
  pausa: ts.nullable(),
  /** Los teléfonos que tiene puestos, y si a alguno se le puede despertar o solo pregunta él. */
  aparatos: z.strictObject({ n: z.int(), despierta: z.boolean() }),
})
/** `seguro`: callar las fallas pide decirlo dos veces. */
export const EntradaReglaAvisos = z.strictObject({ regla: ReglaAvisos, seguro: z.boolean().optional() })
/** Lo de cada uno que no es de ningún sistema. Lo que no viene se queda como está. */
export const EntradaAvisosGeneral = z.strictObject({ general: ReglaAvisos.optional(), mios: ReglaAvisos.optional(), noche: NocheAvisos.nullable().optional(), pausa: ts.nullable().optional(), seguro: z.boolean().optional() })
/** Lo que vale en un sistema y de dónde sale. */
export const AvisosDeSistema = z.strictObject({
  mio: z.boolean(), propia: ReglaAvisos.nullable(),
  de: z.enum(['sistema', 'mios', 'grupo', 'general']),
  grupos: z.array(z.strictObject({ id, nombre: z.string() })),
  modos: z.partialRecord(TemaAviso, ModoAviso), noche: z.boolean(),
})

export const Periodo = z.enum(['dia', 'semana', 'mes', 'anio'])
/**
 * Las partes suman lo consumido. Los paneles nunca pasan de lo que dieron. `generador`: la planta eléctrica, si el equipo la
 * mide. `sinOrigen`: lo que ninguna medida explica; no se le apunta a nadie. Las dos solo vienen si hay algo.
 */
export const OrigenConsumo = z.strictObject({ solar: z.number(), bateria: z.number(), red: z.number(), generador: z.number().optional(), sinOrigen: z.number().optional() })
export const Punto = z.strictObject({
  ts,
  /** Nulo = sin datos. Se dibuja como hueco. `dia`: W medios. El resto: kWh. */
  pv: z.number().nullable(),
  carga: z.number().nullable(),
  /** Neto: positivo = más comprado que entregado. */
  red: z.number().nullable(),
  /** Neto: positivo = más descargado que cargado. */
  bateria: z.number().nullable(),
  /** Menos en `dia`: lo mismo sin restar, en kWh. Nulo = sin datos. */
  importada: z.number().nullable().optional(),
  exportada: z.number().nullable().optional(),
  cargaBateria: z.number().nullable().optional(),
  descargaBateria: z.number().nullable().optional(),
  soc: z.number().nullable(),
  /** Con varios inversores y alguno sin saberse: `pv` o `bateria` van nulos, y aquí lo que suman los demás, en su misma unidad. */
  van: z.strictObject({ pv: Van.optional(), bateria: Van.optional() }).optional(),
  /** En un mes del año, los días a los que les falta algún inversor: suman solo lo que se supo. */
  diasIncompletos: z.int().min(1).optional(),
  /** Menos en `dia`: `carga` no la contó el equipo, sale de los demás totales. Nulo: no hay `carga`. */
  cargaCalculada: z.boolean().nullable().optional(),
  /** Menos en `dia`, lo mismo que en `totales`: `pv` puede llevar contado lo de otro inversor, y la batería se tomó por una sola. */
  pvEstimado: z.boolean().optional(),
  bateriaEstimada: z.boolean().optional(),
  /** De dónde salió `carga`, en su misma unidad. Nulo = no se sabe. */
  origen: OrigenConsumo.nullable(),
  /** Minutos sin luz de la calle dentro del punto. Nulo = sin datos. */
  sinLuzMin: z.number().int().nullable(),
  /** Solo en `dia`: la situación de ese momento, para recorrer el día sin deducir nada. */
  situacion: Situacion.pick({ frase: true, fraseCampo: true, tono: true, calle: true, casa: true, bateria: true }).nullable().optional(),
})
export const Historia = z.strictObject({
  periodo: Periodo,
  desde: ts,
  hasta: ts,
  /** Nunca se mezclan: si el sistema cambió de emulado a real, la historia empieza ahí. */
  origen: Origen.nullable(),
  unidad: z.enum(['W', 'kWh']),
  puntos: z.array(Punto),
  totales: z.strictObject({
    pv: z.number().nullable(), carga: z.number().nullable(), importada: z.number().nullable(), exportada: z.number().nullable(),
    cargaBateria: z.number().nullable(), descargaBateria: z.number().nullable(),
    /** `carga` no la contó el equipo, sale de los demás totales: restarla de ellos no da las pérdidas, da cero. */
    cargaCalculada: z.boolean().nullable().optional(),
    /** Porción del consumo que cubrieron los paneles y la batería, 0 a 1. Nula, con su `motivo`, si no se sabe de dónde salió más de un 5 %. */
    autonomia: z.number().nullable(),
    ahorroEstimado: z.number().nullable(),
    /** Por qué faltan `autonomia` y `ahorroEstimado` habiendo datos. */
    motivo: z.literal('sin_origen').optional(),
    /** Un solo día al que le falta algún inversor: ese total va nulo, y aquí lo que suman los demás. */
    van: z.strictObject({ pv: Van.optional(), cargaBateria: Van.optional(), descargaBateria: Van.optional(), generador: Van.optional() }).optional(),
    /** En varios días, a cuántos les falta algún inversor: suman solo lo que se supo. */
    diasIncompletos: z.int().min(1).optional(),
    /** Algún inversor no da sus entradas por separado: puede estar contando lo de otro. */
    pvEstimado: z.boolean().optional(),
    /** Varios inversores leen la misma batería: se contó una vez. */
    bateriaEstimada: z.boolean().optional(),
  }),
  /** De dónde salió lo consumido, en kWh. Se calcula UNA vez aquí; ninguna pantalla lo recalcula. */
  origenConsumo: OrigenConsumo.nullable(),
  /**
   * Adónde fue lo producido, en kWh. `resto`: lo que se perdió al convertirlo o no cuadra entre medidas. Solo cuenta los
   * días con todo medido; nulo si no hay ninguno.
   */
  destinoSolar: z.strictObject({ casa: z.number(), bateria: z.number(), calle: z.number(), resto: z.number() }).nullable().optional(),
  /**
   * De dónde vino y adónde fue toda la energía, en kWh. Cada origen suma lo que dio (`sol` = `pv`, `calle` = `importada`,
   * `bateria` = `descargaBateria`) y cada destino, con su `sinOrigen`, lo que recibió (`casa` = `carga`, `bateria` =
   * `cargaBateria`, `calle` = `exportada`). `resto`: entró y no aparece, por pérdidas o porque las medidas no cuadran.
   * `sinOrigen`: salió más de lo que entró. `diasFuera`: días con datos a los que les falta alguno de esos; con 0, las sumas
   * son las de `totales`. Nulo si no hay ningún día con todo.
   */
  repartoEnergia: z.strictObject({
    sol: z.strictObject({ casa: z.number(), bateria: z.number(), calle: z.number(), resto: z.number() }),
    calle: z.strictObject({ casa: z.number(), bateria: z.number(), resto: z.number() }),
    bateria: z.strictObject({ casa: z.number(), calle: z.number(), resto: z.number() }),
    /** La planta eléctrica. Solo viene si el equipo la mide; si no, lo que diera cae en `sinOrigen`. */
    generador: z.strictObject({ casa: z.number(), bateria: z.number(), resto: z.number() }).optional(),
    sinOrigen: z.strictObject({ casa: z.number(), bateria: z.number(), calle: z.number() }),
    diasFuera: z.int().min(0),
  }).nullable().optional(),
  /** Porción del periodo con datos, 0 a 1. Por debajo de 0.9 la app lo avisa. */
  cobertura: z.number().min(0).max(1),
})

// ── Salud ──────────────────────────────────────────────────────────────────
export const Salud = z.strictObject({
  /** Nulo si los componentes con dato pesan menos del 60 % de los que aplican. */
  puntaje: z.number().min(0).max(100).nullable(),
  estado: z.enum(['bien', 'atencion', 'revisar', 'averiado', 'desconocida']),
  resumen: z.string(),
  /** Solo los que aplican: un sistema sin batería no tiene ese componente. Pesos: producción 40, equipos 25, batería 15, mantenimiento 20. */
  componentes: z.array(z.strictObject({
    clave: z.enum(['produccion', 'equipos', 'bateria', 'mantenimiento']),
    etiqueta: z.string(),
    peso: z.number(),
    /** Nulo = sin datos para calcularlo. */
    puntaje: z.number().nullable(),
    explicacion: z.string(),
  })),
  calculada: ts,
  /** Lo que midió el técnico en la última visita (corriente por string y pico). Va aparte: no se mezcla con el índice. */
  ultimaVisita: z.strictObject({
    visitaId: id, fecha: dia, puntaje: z.number().nullable(), parcial: z.boolean(), concluyente: z.boolean(),
    /** Lo que en esa visita no se pudo revisar ni medir: ni bien ni mal. */
    sinRevisar: z.array(z.string()).optional(),
  }).nullable(),
  historial: z.array(z.strictObject({ fecha: dia, puntaje: z.number() })),
})

// ── Mantenimiento ──────────────────────────────────────────────────────────
/** Los pasos son DATOS: cuando llegue la hoja real de requisitos se publica otra versión de la plantilla, sin tocar pantallas. */
const TipoHallazgo = z.enum(['averia', 'suciedad', 'sombra', 'aves', 'danio_fisico', 'monitoreo', 'inversor', 'bateria', 'mejora', 'expansion', 'otro'])
const Severidad = z.enum(['baja', 'media', 'alta'])
export const Campo = z.strictObject({
  id: z.string(),
  etiqueta: z.string(),
  ayuda: z.string().optional(),
  tipo: z.enum(['si_no', 'numero', 'opcion', 'texto', 'foto', 'medicion_inversor']),
  /** El campo se repite por cada string o batería del sistema. La respuesta se guarda como `campoId#idDelEquipo`. */
  repetirPor: z.enum(['string', 'bateria']).optional(),
  unidad: z.string().optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  opciones: z.array(z.strictObject({ valor: z.string(), etiqueta: z.string() })).optional(),
  /** Fotos mínimas en los campos de tipo `foto`. */
  minimo: z.int().optional(),
  /** Clave de métrica que lo rellena si hay monitoreo. En lo que se repite por string, `*` es su MPPT; si comparten MPPT, el inversor los mide juntos y la corriente no se rellena. */
  metrica: z.string().optional(),
  obligatorio: z.boolean().default(false),
  /** Qué exige una respuesta mala o fuera de rango. */
  siFalla: z.array(z.enum(['hallazgo', 'foto', 'nota'])).default([]),
  /** Cómo nace el hallazgo que pide este campo. Por defecto, avería de gravedad media. */
  /** Qué se anota si la respuesta es mala. `titulo` dice lo que pasa («Cables en mal estado»), no la pregunta. */
  hallazgo: z.strictObject({ titulo: z.string().min(1).optional(), tipo: TipoHallazgo, severidad: Severidad }).optional(),
  /** El valor que cuenta como malo en `si_no` y `opcion`. */
  fallaCon: z.array(z.string()).optional(),
  /** Solo aparece si otro campo tiene uno de estos valores. */
  siCampo: z.strictObject({ campo: z.string(), valores: z.array(z.string()) }).optional(),
  /** Hay casos en que no se puede mirar (sin cortar la corriente, sin subir al techo): admite `{ noMedido: motivo }`, como los números. */
  noRevisado: z.boolean().optional(),
  /** Si al cliente le llega el campo, su respuesta y sus fotos. Sin decirlo, no. */
  cliente: z.boolean().optional(),
})
export const Paso = z.strictObject({
  id: z.string(),
  titulo: z.string(),
  ayuda: z.string().optional(),
  aplicaA: z.array(TipoSistema).min(1),
  campos: z.array(Campo),
})
export const Plantilla = z.strictObject({ id: z.string(), version: z.int(), titulo: z.string(), pasos: z.array(Paso) })

export const Foto = z.strictObject({
  id, url: z.string(), tipo: z.enum(['antes', 'despues', 'danio', 'otro']), rotulo: z.string(), sha256: z.string(),
  /** Cuándo se hizo, según el aparato. */
  tomada: ts,
  /** Cuándo llegó. Nulo en las de antes de anotarlo. */
  recibida: ts.nullable().optional(),
  /** A qué pertenece: la clave del campo (`antes_paneles`, `foto_bateria#<equipo>`) o `hallazgo:<id>`. */
  campo: z.string().nullable(),
})
const Queda = z.enum(['aqui', 'pendiente'])
export const Hallazgo = z.strictObject({
  id,
  tipo: TipoHallazgo,
  severidad: Severidad,
  titulo: z.string(),
  descripcion: z.string(),
  estado: z.enum(['abierto', 'en_cotizacion', 'resuelto', 'descartado']),
  fotos: z.array(Foto),
  /** De qué equipo se habla: con él se mira su garantía. */
  equipoId: id.nullable().optional(),
  /** Por qué se descartó. Al cliente no le llega. */
  motivoDescarte: z.string().nullable().optional(),
  /** `aqui`: quedó arreglado en esa visita, y al cerrarla se da por resuelto. Nulo: no se dijo. */
  queda: Queda.nullable().optional(),
  /** La pregunta de la hoja de la que salió. Nulo: lo anotó alguien por su cuenta. */
  campo: z.string().nullable().optional(),
})
/** Lo que no se pudo medir o revisar se responde con el motivo; nunca con un valor inventado. No cuenta como bien ni como mal. */
export const Respuesta = z.union([z.string(), z.number(), z.boolean(), z.strictObject({ noMedido: z.string().min(1) }), z.null()])
/** Las garantías que trae el papel de un equipo. Se suman a las del catálogo; si coinciden en concepto, mandan estas. */
const Garantias = z.array(z.strictObject({
  concepto: z.string().trim().min(2).max(80), vence: dia, condiciones: z.string().trim().max(300).nullable().default(null),
  /** Quién la da: el fabricante, el distribuidor, Electsun. */
  da: z.string().trim().min(2).max(80).nullable().optional(),
})).max(6)
/** Lo que el técnico cambió en la instalación. Se aplica al perfil del sistema al cerrar la visita. */
export const EntradaCambioEquipo = z.strictObject({
  accion: z.enum(['agregado', 'reemplazado', 'retirado']),
  /** El que sale. Obligatorio en `reemplazado` y `retirado`. */
  equipoId: id.nullable(),
  /** El que entra. En `agregado` y `reemplazado` hace falta este o `modelo`. */
  catalogoId: z.string().nullable(),
  /** El que entra, si no está en el catálogo: lo que dice su placa. De él no se sabe la potencia ni nada que no se lea ahí. */
  modelo: z.string().trim().min(2).max(120).nullable().optional(),
  marca: z.string().trim().min(2).max(80).nullable().optional(),
  /** Qué es. Solo hace falta al agregar uno que no está en el catálogo; el que reemplaza es de lo mismo que el que sale. */
  tipo: z.enum(['panel', 'inversor', 'bateria', 'otro']).optional(),
  cantidad: z.int().min(1).max(500).default(1),
  serie: z.string().max(60).nullable().default(null),
  nota: z.string().max(500).nullable().default(null),
  /** Del equipo que entra. */
  garantias: Garantias.optional(),
})
export const CambioEquipo = EntradaCambioEquipo.extend({
  descripcion: z.string(),
  /** Con él se quita este cambio sin tocar los demás. */
  id: id.optional(),
})
/** Un cambio más. `clienteId` pasa a ser su identificador: un reintento no lo repite. */
export const EntradaCambio = EntradaCambioEquipo.extend({ clienteId: id.optional() })
export const EstadoVisita = z.enum(['programada', 'en_curso', 'pendiente_validacion', 'cerrada', 'cancelada'])

export const Soltada = z.strictObject({ quien: z.string(), motivo: z.string(), dia, fecha: ts })
/** Llegó trabajo de quien ya no la llevaba, o después de cancelarla. `visitaId`: la de la que salió, si se guardó aparte. */
export const Llego = z.strictObject({ porque: z.enum(['cancelada', 'reasignada']), motivo: z.string().nullable(), fecha: ts, visitaId: id.nullable() })
const MotivoDicho = z.strictObject({ id: z.string(), texto: z.string() })
export const VisitaResumen = z.strictObject({
  id,
  sistemaId: id,
  sistema: z.string(),
  sector: z.string(),
  tipo: z.enum(['puesta_en_marcha', 'preventiva', 'correctiva']),
  estado: EstadoVisita,
  /**
   * La hora a la que se llegaría, o a la que se llegó. Se calcula: cambia sola si el día se corre. Para decir cuándo es,
   * `dia` y `dicho`. De una sin día, cuándo empezó a hacer falta.
   */
  programada: ts,
  /** El día decidido. Nulo: está por agendar. */
  dia: dia.nullable().optional(),
  /** Lo que se le dijo al cliente además del día, en minutos de ese día. */
  dicho: z.strictObject({ desde: z.number(), hasta: z.number() }).nullable().optional(),
  /** El cliente dijo que sí a ese día y a eso que se le dijo. */
  confirmada: z.boolean().optional(),
  cerrada: ts.nullable(),
  tecnico: z.string().nullable(),
  resumen: z.string().nullable(),
  salud: z.number().nullable(),
  portada: z.string().nullable(),
  contacto: Contacto.nullable(),
  /** Por qué se abrió y de dónde nació. */
  motivo: z.string().nullable(),
  alertaId: id.nullable(),
  solicitudId: id.nullable(),
  hallazgoId: id.nullable(),
  /** 0 a 1, para retomar un borrador. */
  avance: z.number().min(0).max(1),
  /** Solo técnicos y administradores. */
  tecnicoId: id.nullable().optional(),
  /** Pasó su hora sin empezar: no se anuncia la fecha, sino «por confirmar». */
  porConfirmar: z.boolean().optional(),
  /** Si se canceló: cuándo y por qué. Al cliente no le llegan las canceladas. */
  cancelada: z.strictObject({ motivo: z.string(), fecha: ts }).nullable().optional(),
  /** Sin día porque quien la llevaba la soltó: quién, por qué y qué día la tenía. Al cliente no le llega. */
  soltada: Soltada.nullable().optional(),
  /** Al cliente no le llega. */
  llego: Llego.nullable().optional(),
  /** Lo que se prevé que dure. Sin decirlo, el de su tipo. */
  duracionMin: z.int().optional(),
  /** Solo en la agenda: desde la parada anterior del mismo técnico ese día. En línea recta con un factor, no es una ruta. */
  tramo: z.strictObject({ desdeVisitaId: id, km: z.number().min(0), estimado: z.literal(true) }).nullable().optional(),
})
export const TipoCosa = z.enum(['pieza', 'herramienta'])
export const ItemLlevar = z.strictObject({
  /** Fijo en las propuestas (`multimetro`, `mc4`…); el de quien lo añade, un uuid. */
  id: z.string().max(80),
  tipo: TipoCosa,
  nombre: z.string().max(120),
  cantidad: z.int().min(1).max(999),
  listo: z.boolean(),
  /** De dónde salió: el tipo de visita, lo que la motivó, el equipo instalado o alguien. */
  por: z.enum(['visita', 'aviso', 'equipo', 'mano']),
})
const LoDicho = { quien: z.string().nullable(), cuando: ts, resueltos: z.array(MotivoDicho), pendientes: z.array(MotivoDicho), nota: z.string().nullable() }
export const Visita = VisitaResumen.extend({
  plantilla: Plantilla,
  respuestas: z.record(z.string(), Respuesta),
  fotos: z.array(Foto),
  hallazgos: z.array(Hallazgo),
  lecturaInversor: Lectura.nullable(),
  /** Las que la vigente dejó atrás al volver a leer, de la más vieja a la más nueva. */
  lecturasAnteriores: z.array(Lectura).optional(),
  /** Las respuestas que puso el inversor y nadie ha tocado. Nulo: no se sabe (visita de antes, o no se leyó). Al cliente no le llega. */
  delInversor: z.array(z.string()).nullable().optional(),
  /** Qué llevar. Es de campo: al cliente le llega nulo, y también de una cerrada sin lista. */
  llevar: z.array(ItemLlevar).nullable().optional(),
  cambios: z.array(CambioEquipo),
  proxima: dia.nullable(),
  /** Lo que se publicará si el administrador no lo cambia. Solo mientras la visita no esté cerrada; al cliente nunca. */
  propuesta: z.strictObject({ resumen: z.string().nullable(), salud: z.number().nullable() }).nullable(),
  /**
   * Cómo era el sistema al empezar la visita. Las respuestas y las fotos hablan de estos equipos y strings, no de los de hoy.
   * Nulo en las visitas sin empezar y en las anteriores a esto.
   */
  sistemaInicial: z.strictObject({ equipos: z.array(EquipoInstalado), strings: z.array(StringPV) }).nullable().optional(),
  /** Lo que las visitas anteriores dejaron sin revisar o sin medir y nadie ha mirado desde entonces. Nulo en las cerradas y para el cliente. */
  porRevisar: z.array(z.strictObject({ clave: z.string(), campo: z.string(), paso: z.string(), motivo: z.string(), fecha: dia, visitaId: id })).nullable().optional(),
  /** Las otras del mismo viaje, cada una con lo que hizo su técnico. Al cliente no le llega. */
  aparte: z.array(z.strictObject({ id, tecnico: z.string().nullable(), estado: EstadoVisita })).optional(),
  /** Solo con `llego`: lo obligatorio que quedó sin contestar al enviarla. */
  faltan: z.array(z.string()).optional(),
  /** Qué quedó resuelto y qué no, desde que se envía. Nulo: no consta. Al cliente no le llega. */
  cierre: z.strictObject({
    /** Falso: nadie lo dijo, y se supone que quedó todo aquello por lo que se iba. */
    dicho: z.boolean(), ...LoDicho,
    /** Si fueron varios y no terminaron a la vez: lo que dijo cada uno de los demás. Arriba, el último en irse. */
    otros: z.array(z.strictObject(LoDicho)).optional(),
  }).nullable().optional(),
})

/** Precios: solo cliente dueño y administrador. A un técnico la API le responde 403. */
export const Linea = z.strictObject({ concepto: z.string(), cantidad: z.number(), precio: z.number() })
const importes = { moneda: z.enum(['DOP', 'USD']), lineas: z.array(Linea), subtotal: z.number(), impuesto: z.number(), total: z.number() }
/** Qué se sabe de una cotización enviada. Que le llegara no dice que la abriera. */
export const Seguimiento = z.strictObject({
  /** La primera vez que salió en una pantalla de la app del cliente. Nulo: todavía no. */
  entregada: ts.nullable(),
  /** La primera vez que la abrió. Nulo: no la ha abierto. */
  vista: ts.nullable(),
})
/** Lo que contestó el cliente y anotó la oficina. Lo que él contesta en su app no la lleva. */
export const Anotada = z.strictObject({
  quien: z.string(), cuando: ts,
  /** Por dónde lo dijo. Nulo: no se anotó. */
  via: z.enum(['whatsapp', 'telefono', 'persona']).nullable(),
})
export const Cotizacion = z.strictObject({
  id, numero: z.string(), sistemaId: id, visitaId: id.nullable(), ...importes,
  motivo: z.string(), estado: z.enum(['borrador', 'enviada', 'aceptada', 'rechazada', 'vencida']), vence: dia,
  /** Siempre rotulado como estimación. */
  retornoAnios: z.number().nullable(),
  hallazgoId: id.nullable(),
  /** Quién paga. Si no es nulo, `total` es 0. */
  cubierto: z.enum(['contrato', 'garantia']).nullable(),
  /** Cuándo se le envió al cliente. Nulo: es de antes de anotarlo. */
  enviada: ts.nullable().optional(),
  /** La visita que quedó en la agenda al aceptarla. */
  visita: z.strictObject({ id, programada: ts, porConfirmar: z.boolean() }).nullable().optional(),
  /** Lo que ocupa el trabajo, para agendarlo. Nulo: no se anotó. */
  duracionMin: z.int().nullable().optional(),
  /** Solo a la oficina. Nulo: sin enviar, o se envió antes de anotarlo y no se sabe. */
  seguimiento: Seguimiento.nullable().optional(),
  /** Solo si se escribió una. */
  nota: z.string().optional(),
  /** Solo a la oficina, y solo en las que ella contestó por el cliente. */
  anotada: Anotada.optional(),
  /** Solo a la oficina, y solo en un borrador: ya se llegó a enviar, así que no se borra (409 `ya_salio`). */
  salio: z.boolean().optional(),
  /**
   * Solo a la oficina, y solo en las que llevan `anotada`. Nulo: la respuesta todavía se puede deshacer. Si no, el código
   * del 409 de `DELETE /cotizaciones/:id/dicho`. Es el de cuando se preguntó: el plazo de 24 h sigue corriendo.
   */
  noSeDeshace: z.enum(['ya_hecha', 'con_visita', 'ya_cotizado', 'ya_cobrado', 'fuera_de_plazo']).nullable().optional(),
})
export const Factura = z.strictObject({
  id, numero: z.string(), sistemaId: id, visitaId: id.nullable(), ...importes,
  estado: z.enum(['pagada', 'pendiente', 'cubierta']), emitida: dia,
  cotizacionId: id.nullable(),
  /** Cuándo y cómo se cobró. */
  pagada: dia.nullable().optional(),
  formaPago: z.enum(['efectivo', 'transferencia', 'tarjeta', 'cheque', 'otro']).nullable().optional(),
  /** Lo que se cobra, en una línea: «Plan Cuidado, enero 2027» o el motivo de la cotización. */
  concepto: z.string().optional(),
  /** Solo en los cobros del plan. */
  periodo: z.strictObject({ desde: dia, hasta: dia }).nullable().optional(),
  /** El número de comprobante fiscal que alguien anotó: la app no lo emite. */
  comprobante: z.string().nullable().optional(),
  /** Cuándo se apuntó un cobro del plan: `emitida` es el primer día de su período. Ausente en los demás y en los de antes de anotarlo. */
  apuntada: ts.optional(),
  /** Solo de un cobro reciente, para la oficina: hasta cuándo se puede deshacer. */
  deshacerHasta: ts.optional(),
  /** Se quitó: no se cobra ni suma, y solo se ve pidiéndola. */
  anulada: z.strictObject({ ts, motivo: z.string() }).nullable().optional(),
})

// ── Servicios ──────────────────────────────────────────────────────────────
export const TipoSolicitud = z.enum(['problema', 'revision', 'mantenimiento', 'expansion', 'garantia', 'otro'])
export const Solicitud = z.strictObject({
  id, tipo: TipoSolicitud, detalle: z.string(), creada: ts, estado: z.enum(['enviada', 'en_proceso', 'cerrada']),
  /** La alerta que estaba activa y el equipo del que se habla. */
  alertaId: id.nullable(), equipoId: id.nullable(),
  /** La visita con la que se resuelve. */
  visitaId: id.nullable().optional(),
  /** Lo que se anotó al darla por atendida sin visita. Al cliente no le llega. */
  nota: z.string().nullable().optional(),
  /** Solo al darla por atendida, y solo a quien la cerró: hasta cuándo se puede volver a abrir. Ausente: ya la había cerrado otro. */
  deshacerHasta: ts.optional(),
})
export const SolicitudCreada = z.strictObject({ solicitud: Solicitud, /** Nulo si no hay número configurado. */ whatsapp: z.url().nullable() })

// ── Escaneo profundo del técnico ───────────────────────────────────────────
export const Escaneo = z.strictObject({
  id, sistemaId: id, estado: z.enum(['pendiente', 'listo', 'error']), pedido: ts, duracionMs: z.int().nullable(),
  /** Con varios inversores, el que contestó. Nulo: no se sabe cuál. */
  inversorId: id.nullable().optional(),
  /** La dirección Modbus a la que se preguntó. Nulo: no se sabe. Sin el campo: un escaneo de antes de anotarlo. */
  idModbus: z.int().min(1).max(247).nullable().optional(),
  error: z.string().nullable(),
  secciones: z.array(z.strictObject({
    titulo: z.string(),
    filas: z.array(z.strictObject({ clave: z.string(), etiqueta: z.string(), valor: z.string().nullable(), nivel: z.enum(['normal', 'aviso', 'critica']),
      /** Lo que decía en `comparado`, escrito igual que `valor`. Nulo: entonces no se leyó. Sin él, no hay con qué comparar. */
      antes: z.string().nullable().optional(),
      /** Lo que aguanta según la ficha del equipo, o el umbral con el que se avisa. */
      limite: z.strictObject({ min: z.number().nullable(), max: z.number().nullable(), de: z.enum(['ficha', 'seguridad']) }).nullable().optional() })),
  })),
  /** El escaneo bueno anterior del mismo inversor. Nulo: es el primero. */
  comparado: z.strictObject({ id, pedido: ts }).nullable().optional(),
  /** Lo que se deduce del escaneo: equipo, batería, strings activos… para completar el perfil. */
  deducido: z.array(z.strictObject({
    campo: z.string(), valor: z.string(), coincide: z.boolean().nullable(),
    /** Lo que hay anotado de eso mismo. Nulo: nada. */
    ficha: z.string().nullable().optional(),
    /** Si el técnico puede confirmarlo para que pase al perfil. */
    aplicable: z.boolean(),
  })),
})

// ── Entradas ───────────────────────────────────────────────────────────────
export const EntradaSesion = z.strictObject({ correo: z.email(), clave: z.string().min(1) })
export const EntradaSolicitud = z.strictObject({
  tipo: TipoSolicitud, detalle: z.string().max(1000).default(''),
  /** Si no se mandan, el servidor elige la alerta activa más grave y el equipo relacionado. */
  alertaId: id.optional(), equipoId: id.optional(),
})
export const EntradaVisita = z.strictObject({
  tipo: z.enum(['puesta_en_marcha', 'preventiva', 'correctiva']), programada: ts,
  motivo: z.string().max(500).optional(),
  alertaId: id.optional(), solicitudId: id.optional(), hallazgoId: id.optional(),
  /** Quién irá. Solo lo elige el administrador; sin él, el técnico del sistema. */
  tecnicoId: id.optional(),
  duracionMin: z.int().min(15).max(720).optional(),
  /** Lo pone la app y pasa a ser el identificador de la visita: si reintenta sin saber si llegó, recibe la ya creada. */
  clienteId: id.optional(),
  /** Si la casa ya tiene una pendiente, 409 `ya_tiene` en vez de crear otra. Para tener las dos, se manda sin esto. */
  soloSiNoTiene: z.boolean().optional(),
})
/** Duración y qué llevar. Todo se mezcla y repetirlo no cambia nada: se puede mandar cuando vuelva la señal. */
export const EntradaPreparacion = z.strictObject({
  duracionMin: z.int().min(15).max(720).optional(),
  /** Por identificador: solo lo que cambia. */
  llevar: z.record(z.string().max(80), z.strictObject({ listo: z.boolean().optional(), cantidad: z.int().min(1).max(999).optional(), quitar: z.literal(true).optional() })).optional(),
  nuevos: z.array(z.strictObject({ id: z.uuid(), tipo: TipoCosa, nombre: z.string().trim().min(2).max(120), cantidad: z.int().min(1).max(999).default(1), listo: z.boolean().default(false) })).max(50).optional(),
})
/** Cambiar fecha o técnico (esto, solo el administrador) de una visita sin trabajo hecho. */
export const EntradaMoverVisita = z.strictObject({
  programada: ts.optional(), tecnicoId: id.nullable().optional(),
  /** Cómo se veía al decidir el cambio. Si ya no está así, 409 y no se toca. Lo que no venga no se comprueba. */
  era: z.strictObject({ dia: z.iso.date().nullable().optional(), tecnicoId: id.nullable().optional(), dicho: z.strictObject({ desde: z.int().min(0).max(1440), hasta: z.int().min(0).max(1440) }).nullable().optional(), confirmada: z.boolean().optional() }).optional(),
})
export const LineasCotizacion = z.array(z.strictObject({ concepto: z.string().min(1), cantidad: z.number().positive(), precio: z.number().min(0) })).min(1)
/** Unas líneas que van con la cotización. Las lee el cliente. */
export const NotaCotizacion = z.string().trim().max(500)
export const EntradaCotizacion = z.strictObject({
  /** Lo que ocupa el trabajo. */
  duracionMin: z.int().min(15).max(720).optional(),
  moneda: z.enum(['DOP', 'USD']).default('DOP'),
  lineas: LineasCotizacion,
  nota: NotaCotizacion.optional(),
  /** Si no se dice, dentro de 30 días. */
  vence: dia.optional(),
  /** Se guarda sin enviarla: al cliente no le llega hasta `/enviar`. */
  borrador: z.boolean().default(false),
  /** Lo pone la app: repetir el envío devuelve la ya guardada en vez de hacer otra. */
  clienteId: id.optional(),
})
/** Se consulta antes de poner precio. */
export const Cobertura = z.strictObject({
  cubierto: z.enum(['contrato', 'garantia']).nullable(), explicacion: z.string(),
  /** No se puede saber si hay garantía hasta decir de qué equipo se trata. No es lo mismo que «no cubierto». */
  faltaEquipo: z.boolean().optional(),
})
export const EntradaEnlaceMapa = z.strictObject({ enlace: z.string().trim().min(1).max(2000) })
export const Coordenadas = z.strictObject({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) })
/** Qué inversor es cada dirección de un Link que lee varios en el mismo cable. */
export const Canales = z.array(z.strictObject({ idModbus: z.int().min(1).max(247), inversorId: id })).min(1).max(32)
export const EntradaCanales = z.strictObject({ canales: Canales })
export const EntradaVinculo = z.strictObject({
  /** Qué inversor va a leer, si hay varios. Sin él: el que tenga su serie, o el único. */
  inversorId: id.optional(),
  /** Con un Link que lee varios en el mismo cable: cuál es cada uno. Sustituye lo dicho antes. Sin él, por la serie. */
  canales: Canales.optional(),
  linkId: LinkId,
  codigo: z.string().regex(/^[0-9]{6}$/),
  metodo: z.enum(['qr', 'usb', 'wifi', 'bluetooth', 'manual']),
})
export const LinkCercano = z.strictObject({ linkId: LinkId, metodo: z.enum(['usb', 'wifi', 'bluetooth']), senal: z.number().nullable(), inversor: z.string().nullable(), simulado: z.boolean() })

export const EntradaEquipo = z.strictObject({
  /** Lo pone el aparato: así ya se puede anotar de él sin señal. */
  id: id.optional(),
  catalogoId: z.string(), cantidad: z.int().min(1).max(500), serie: z.string().max(60).nullable().default(null), instalado: dia.nullable().default(null),
  instaladoPor: z.string().trim().min(2).max(120).nullable().optional(),
  garantias: Garantias.default([]),
})
const voltios = (min: number, max: number) => z.number().int().min(min).max(max).nullable()
/** Cómo llega la luz de la calle a la casa, en valores nominales. */
const SERVICIO = {
  /** Voltios entre fases (240, 208, 480). Nulo: solo hay una fase y el neutro. */
  tensionFasesV: voltios(100, 600),
  /** Voltios de una fase al neutro (120, 277). Nulo: no hay neutro. */
  tensionNeutroV: voltios(90, 350),
  fases: z.union([z.literal(1), z.literal(3)]),
}
const Frecuencia = z.union([z.literal(50), z.literal(60)])
/** El servicio de la calle. Es un trozo de «cómo está conectada la casa» (`docs/instalacion.md`). */
export const Acometida = z.strictObject({
  ...SERVICIO,
  frecuenciaHz: Frecuencia,
  /** `anotada`: la puso alguien que la vio. `propuesta`: deducida de lo medido estos días, para confirmarla; nunca sirve de valor esperado. */
  origen: z.enum(['anotada', 'propuesta']),
  anotadaPor: z.string().nullable(),
  fecha: dia.nullable(),
  /** Solo en una propuesta: qué otra cosa podría ser, y cómo salir de dudas. */
  duda: z.string().optional(),
})
export const EntradaAcometida = z.strictObject({ ...SERVICIO, frecuenciaHz: Frecuencia.default(60) })
  .refine((x) => x.tensionFasesV !== null || x.tensionNeutroV !== null, 'Hace falta al menos una de las dos tensiones.')
export type Acometida = z.infer<typeof Acometida>
export type EntradaAcometida = z.infer<typeof EntradaAcometida>
export const EntradaString = z.strictObject({
  id: id.optional(),
  /** El `id` de su inversor en `equipos`. Con uno solo no hace falta. */
  inversorId: id.optional(),
  mppt: z.int().min(1).max(12), nombre: z.string().max(40), panelCatalogoId: z.string(), enSerie: z.int().min(1).max(30),
  azimut: z.number().min(0).max(360).nullable().default(null), inclinacion: z.number().min(0).max(90).nullable().default(null),
})
/** Hasta qué carga baja la batería en un apagón: lo que se guarda. La anota quien la programó o la vio; no se lee del inversor. */
const ReservaPct = z.number().min(0).max(95)
/** Con lo que se sepa: el cliente, dónde está y de qué tipo es. Lo demás va en `cambios`, ahora o después. */
export const EntradaSistema = z.strictObject({
  /** Lo pone el aparato: si repite el alta sin saber si llegó, se le devuelve el que ya hay. */
  id: id.optional(),
  cliente: z.strictObject({ nombre: z.string().min(2), correo: z.email().nullable(), telefono: z.string().nullable() }),
  /** El sistema es de este cliente, que ya existe: entonces de `cliente` no se usa nada. Solo el administrador. */
  clienteId: id.optional(),
  nombre: z.string().min(2),
  tipo: TipoSistema,
  escena: Escena.default('casa'),
  sector: z.string(),
  latitud: z.number().min(-90).max(90),
  longitud: z.number().min(-180).max(180),
  instalado: dia.nullable().default(null),
  /** Los que se sepan del catálogo; puede ir vacía. Cada inversor queda aparte: una línea de cinco se guarda como cinco. */
  equipos: z.array(EntradaEquipo).max(100),
  strings: z.array(EntradaString).max(400).default([]),
  /** Para llegar y para la visita: calle, número y referencia. */
  direccion: z.string().trim().max(300).nullable().default(null),
  contrato: Contrato.nullable().default(null),
  red: EntradaAcometida.nullable().optional(),
  /** Quién lo atenderá. Solo lo elige el administrador; a quien crea como técnico le queda asignado. */
  tecnicoId: id.optional(),
  provincia: z.string().trim().max(60).nullable().optional(),
  reservaPct: ReservaPct.nullable().optional(),
  usoBateria: UsoBateria.nullable().optional(),
  /** Lo ya anotado de la instalación, también equipos que no están en el catálogo. */
  cambios: z.array(CambioInstalacion).max(300).optional(),
})
/** Aviso de compatibilidad al armar el perfil. Nunca bloquea. */
export const AvisoCompatibilidad = z.strictObject({ codigo: z.string(), texto: z.string(), gravedad: Gravedad })

/** `hecho`: cuándo se contestó, con el reloj del aparato. Donde ya hay algo más nuevo, se queda lo nuevo. Sin él, ahora. */
export const EntradaRespuestas = z.strictObject({ respuestas: z.record(z.string(), Respuesta), hecho: ts.optional() })
/** `cuando`: a qué hora se empezó. Sin él, ahora. */
export const EntradaEmpezar = z.strictObject({ cuando: ts.optional() })
/**
 * `clienteId` lo pone la app: si reintenta sin saber si llegó, el servidor devuelve lo ya guardado y no lo repite. Pasa a ser
 * su `id`: sin señal ya se puede corregir, quitar o ponerle fotos.
 */
export const EntradaHallazgo = Hallazgo.pick({ tipo: true, severidad: true, titulo: true, descripcion: true })
  .extend({ clienteId: id.optional(), equipoId: id.optional(), queda: Queda.optional() })

// ── Correcciones ───────────────────────────────────────────────────────────
/** Solo cambia lo que se manda. `strings` es la lista entera: los que lleven `id` se conservan, los que falten se quitan. */
/** De dónde salió la tarifa. Quién la puso y cuándo lo anota el servidor. */
const NotaTarifa = z.string().trim().min(3).max(160)
/** La tarifa y lo que costó, que puede poner el propio cliente. `null` lo borra: sin él no se estima nada. */
export const EntradaDinero = z.strictObject({
  tarifaKwh: z.number().positive().max(1000).nullable().optional(),
  costoInstalacion: z.number().positive().max(1_000_000_000).nullable().optional(),
  /** «Factura de noviembre». Va con la tarifa; mandar otra vez la misma sin nota conserva la que tenía. */
  notaTarifa: NotaTarifa.optional(),
  /** Quién le cobra y con qué tarifa: el ahorro sale de sus tramos. `null` vuelve al precio escrito, que se conserva. Escribir un precio también la quita. */
  factura: z.strictObject({ distribuidora: z.enum(DISTRIBUIDORAS), codigo: z.string().trim().min(1).max(20) }).nullable().optional(),
  /** Es la misma de la instalación (`servicio.medicionNeta`). `null`: no se sabe. */
  medicionNeta: z.boolean().nullable().optional(),
}).refine((x) => Object.values(x).some((v) => v !== undefined), 'No hay nada que cambiar.')
  .refine((x) => !(x.factura && x.tarifaKwh != null), 'O los tramos o un precio, no los dos.')
  .refine((x) => x.notaTarifa === undefined || typeof x.tarifaKwh === 'number', 'La nota va con su tarifa.')
export const EditarSistema = z.strictObject({
  nombre: z.string().trim().min(2).max(120).optional(),
  sector: z.string().trim().max(120).optional(),
  direccion: z.string().trim().max(300).nullable().optional(),
  latitud: z.number().min(-90).max(90).optional(),
  longitud: z.number().min(-180).max(180).optional(),
  escena: Escena.optional(),
  provincia: z.string().trim().max(60).nullable().optional(),
  /** RD$ por kWh. Solo el administrador. */
  tarifaKwh: z.number().positive().max(200).nullable().optional(),
  /** RD$ que costó la instalación. Solo el administrador. */
  costoInstalacion: z.number().positive().max(1_000_000_000).nullable().optional(),
  red: EntradaAcometida.nullable().optional(),
  reservaPct: ReservaPct.nullable().optional(),
  /** `null`: se borra y vuelve a no saberse. */
  usoBateria: UsoBateria.nullable().optional(),
  /** El correo lo cambia el administrador; el técnico, solo si no tenía. */
  cliente: z.strictObject({
    nombre: z.string().trim().min(2).max(120).optional(), telefono: z.string().trim().max(40).nullable().optional(), correo: z.email().optional(),
  }).optional(),
  /** El administrador confirma que un correo de otro cliente es el mismo cliente: el sistema pasa a él. */
  unir: z.boolean().optional(),
})
export const EditarEquipo = z.strictObject({
  /** La lista entera de ese equipo. */
  garantias: Garantias.optional(),
  serie: z.string().trim().max(60).nullable().optional(),
  instalado: dia.nullable().optional(),
  instaladoPor: z.string().trim().min(2).max(120).nullable().optional(),
  notas: z.string().trim().max(500).nullable().optional(),
})
export const EditarContrato = z.strictObject({
  contrato: Contrato.nullable(),
  /** Hace falta para volver a encender los cobros que paró el cliente: un contrato leído antes no los enciende sin querer. */
  reactivar: z.boolean().optional(),
})
export const ApuntarCuota = z.strictObject({ /** El primer día del período, como lo da `sinCobro`. */ desde: dia })
/** Lo que dice el hallazgo lo corrige quien lleva la visita hasta enviarla, y la oficina hasta cerrarla. */
export const EditarHallazgo = z.strictObject({
  tipo: TipoHallazgo.optional(), severidad: Severidad.optional(),
  titulo: z.string().trim().min(1).max(200).optional(), descripcion: z.string().max(2000).optional(),
  queda: Queda.nullable().optional(),
  equipoId: id.nullable().optional(),
  descartar: z.strictObject({ motivo: z.string().trim().min(3).max(500) }).optional(),
})
export const EntradaCancelar = z.strictObject({ motivo: z.string().trim().min(3).max(500) })
export const EntradaPago = z.strictObject({ fecha: dia, forma: z.enum(['efectivo', 'transferencia', 'tarjeta', 'cheque', 'otro']) })
export const EntradaAtender = z.strictObject({ nota: z.string().trim().max(500).optional() })
/** `null` lo borra. */
export const EntradaComprobante = z.strictObject({ comprobante: z.string().trim().min(1).max(40).nullable() })

// ── Emulador (solo en la demo) ─────────────────────────────────────────────
export const EstadoEmulador = z.strictObject({
  activo: z.boolean(),
  marca: z.string(),
  /** Segundos simulados por segundo real. */
  velocidad: z.number(),
  pausado: z.boolean(),
  horaSimulada: ts,
  nubes: z.number().min(0).max(1),
  redPresente: z.boolean(),
  fallas: z.array(z.string()),
  /** Los equipos puestos y los que admite el sitio. */
  combinacion: z.string().optional(),
  combinaciones: z.array(z.string()).optional(),
  /** Mientras se ponen otros equipos. */
  cambiandoA: z.string().nullable().optional(),
})
export const EntradaEmulador = z.strictObject({
  /** Fuera de 1 la planta deja la hora real; para volver a ella, `hora: null`. */
  velocidad: z.number().min(1).max(3600).optional(),
  pausado: z.boolean().optional(),
  /** Salta a ese momento. Nulo: vuelve a la hora real, a velocidad 1 y sin pausa. */
  hora: ts.nullable().optional(),
  nubes: z.number().min(0).max(1).optional(),
  redPresente: z.boolean().optional(),
  fallas: z.array(z.enum(['string_caido', 'aislamiento', 'sobretemperatura', 'bms_sin_comunicacion', 'panel_sucio'])).optional(),
  /** Pone otros equipos en el mismo sitio. Cada combinación conserva su estado y sus totales. */
  combinacion: z.string().max(40).optional(),
  /** `baudios` e `id` se cambian en el inversor; lo demás le pasa al cable. Probabilidades de 0 a 1 por trama. */
  cable: z.strictObject({
    baudios: z.int().optional(), id: z.int().min(1).max(247).optional(),
    ruido: z.number().min(0).max(1).optional(), perdidas: z.number().min(0).max(1).optional(),
    /** Desconectado del inversor: nadie contesta. */
    suelto: z.boolean().optional(),
  }).optional(),
})

type S<T extends z.ZodType> = z.infer<T>
export type ItemLlevar = S<typeof ItemLlevar>
export type EntradaPreparacion = S<typeof EntradaPreparacion>
export type Rol = S<typeof Rol>
export type TipoSistema = S<typeof TipoSistema>
export type Escena = S<typeof Escena>
export type Usuario = S<typeof Usuario>
export type Sesion = S<typeof Sesion>
export type RelojPedido = S<typeof RelojPedido>
export type RelojRecogido = S<typeof RelojRecogido>
export type RelojPorVincular = S<typeof RelojPorVincular>
export type Reloj = S<typeof Reloj>
export type Soporte = S<typeof Soporte>
export type AccesoVale = S<typeof AccesoVale>
export type Preferencia = S<typeof Preferencia>
export type Acceso = S<typeof Acceso>
export type Tecnico = S<typeof Tecnico>
export type RolEquipo = S<typeof RolEquipo>
export type CuentaEquipo = S<typeof CuentaEquipo>
export type NuevaCuenta = S<typeof NuevaCuenta>
export type EditarCuenta = S<typeof EditarCuenta>
export type PendienteDeCuenta = S<typeof PendienteDeCuenta>
export type CambioDeCuenta = S<typeof CambioDeCuenta>
export type ErrorVisto = S<typeof ErrorVisto>
export type AparatoDeProblema = S<typeof AparatoDeProblema>
export type NuevoProblema = S<typeof NuevoProblema>
export type ProblemaContado = S<typeof ProblemaContado>
export type PaginaProblemas = S<typeof PaginaProblemas>
export type EquipoInstalado = S<typeof EquipoInstalado>
export type StringPV = S<typeof StringPV>
export type Monitoreo = S<typeof Monitoreo>
export type Situacion = S<typeof Situacion>
export type SistemaResumen = S<typeof SistemaResumen>
export type InversorSistema = S<typeof InversorSistema>
export type Sistema = S<typeof Sistema>
export type Lectura = S<typeof Lectura>
export type Asunto = S<typeof Asunto>
export type CanalAviso = S<typeof CanalAviso>
export type TemaAviso = S<typeof TemaAviso>
export type ModoAviso = S<typeof ModoAviso>
export type NivelAviso = S<typeof NivelAviso>
export type ReglaAvisos = S<typeof ReglaAvisos>
export type CriterioGrupo = S<typeof CriterioGrupo>
export type GrupoAvisos = S<typeof GrupoAvisos>
export type EntradaGrupoAvisos = S<typeof EntradaGrupoAvisos>
export type NocheAvisos = S<typeof NocheAvisos>
export type EntradaReglaAvisos = S<typeof EntradaReglaAvisos>
export type EntradaAvisosGeneral = S<typeof EntradaAvisosGeneral>
export type AvisosDeSistema = S<typeof AvisosDeSistema>
export type QueAviso = S<typeof QueAviso>
export type AvisoNuevo = S<typeof AvisoNuevo>
export type AvisosNuevos = S<typeof AvisosNuevos>
export type Plataforma = S<typeof Plataforma>
export type EntradaAparato = S<typeof EntradaAparato>
export type AjustesAvisos = S<typeof AjustesAvisos>
export type Alerta = S<typeof Alerta>
export type Periodo = S<typeof Periodo>
export type Van = S<typeof Van>
export type Punto = S<typeof Punto>
export type Historia = S<typeof Historia>
export type Salud = S<typeof Salud>
export type Campo = S<typeof Campo>
export type Paso = S<typeof Paso>
export type Plantilla = S<typeof Plantilla>
export type Foto = S<typeof Foto>
export type Hallazgo = S<typeof Hallazgo>
export type Respuesta = S<typeof Respuesta>
export type VisitaResumen = S<typeof VisitaResumen>
export type EntradaMoverVisita = S<typeof EntradaMoverVisita>
export type Coordenadas = S<typeof Coordenadas>
export type ErrorApi = S<typeof ErrorApi>
export type Visita = S<typeof Visita>
export type CambioEquipo = S<typeof CambioEquipo>
export type EntradaCambioEquipo = S<typeof EntradaCambioEquipo>
export type Cuota = S<typeof Cuota>
export type PeriodoSinCobro = S<typeof PeriodoSinCobro>
export type CobroDelPlan = S<typeof CobroDelPlan>
export type Contrato = S<typeof Contrato>
export type Seguimiento = S<typeof Seguimiento>
export type Cotizacion = S<typeof Cotizacion>
export type Anotada = S<typeof Anotada>
export type Factura = S<typeof Factura>
export type Solicitud = S<typeof Solicitud>
export type Escaneo = S<typeof Escaneo>
export type LinkCercano = S<typeof LinkCercano>
export type EntradaSistema = S<typeof EntradaSistema>
export type EditarSistema = S<typeof EditarSistema>
export type UsoBateria = S<typeof UsoBateria>
export type EntradaDinero = S<typeof EntradaDinero>
export type EditarTecnico = S<typeof EditarTecnico>
export type TipoDocumento = S<typeof TipoDocumento>
export type QuienVe = S<typeof QuienVe>
export type Documento = S<typeof Documento>
export type EditarDocumento = S<typeof EditarDocumento>
export type AvisoCompatibilidad = S<typeof AvisoCompatibilidad>
export type Cobertura = S<typeof Cobertura>
export type EstadoEmulador = S<typeof EstadoEmulador>
