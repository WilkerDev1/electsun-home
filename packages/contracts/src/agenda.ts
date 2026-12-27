/**
 * La agenda del equipo. Lo que se decide y lo que se calcula lo define `@electsun/agenda`; aquí está escrito como contrato.
 * Las horas de un día son minutos desde su medianoche, en `zona`. Las de verdad y las estimadas las distingue `real`.
 */
import { z } from 'zod'
import { Contacto, ItemLlevar, Llego, Soltada, VisitaResumen } from './api.ts'

const id = z.uuid()
const dia = z.iso.date()
const ts = z.iso.datetime()
/** Milisegundos desde 1970, como los usa el paquete. */
const instante = z.number()
const minuto = z.number()
const MotivoId = z.string().min(1).max(200)

export const TramoDelDia = z.strictObject({ desde: minuto, hasta: minuto })
export const Lugar = z.strictObject({ latitud: z.number().min(-90).max(90), longitud: z.number().min(-180).max(180) })
/** De domingo a sábado. Nulo: ese día no se trabaja. */
export const SemanaDeTrabajo = z.array(z.strictObject({ desde: z.int().min(0).max(1440), hasta: z.int().min(0).max(1440) }).refine((t) => t.desde < t.hasta, 'Empieza antes de acabar.').nullable()).length(7)

export const MotivoDeVisita = z.strictObject({
  id: MotivoId, casa: id, tipo: z.enum(['mantenimiento', 'alerta', 'solicitud', 'cotizacion', 'averia', 'otro']), texto: z.string(),
  desde: instante, grave: z.boolean(), minutos: minuto, techo: z.boolean(), resuelto: z.boolean(),
})

// ── Lo que decidió una persona ─────────────────────────────────────────────
/** Una visita como la guarda la agenda. `orden` es su sitio en el día. */
export const VisitaPuesta = z.strictObject({
  id, casa: id, tecnico: id.nullable(), dia: dia.nullable(), orden: z.number(), dicho: TramoDelDia.nullable(),
  confirmada: z.strictObject({ cuando: instante, quien: z.string() }).nullable(),
  cancelada: z.strictObject({ cuando: instante, porque: z.string().max(500) }).nullable(),
  motivos: z.array(MotivoId).max(50), minutos: z.int().min(15).max(720).nullable(), sigue: id.nullable(),
  acompanan: z.array(id).max(10).optional(), deja: z.array(MotivoId).max(50).optional(),
})
/** `nota`: por qué, si lo dijo. */
export const Ausencia = z.strictObject({ id, tecnico: id, desde: dia, hasta: dia, nota: z.string().max(500).optional() }).refine((x) => x.desde <= x.hasta, 'Empieza antes de acabar.')
export const Descarte = z.strictObject({ id: MotivoId, casa: id, cuando: instante, quien: z.string(), nota: z.string().max(500) })
const cambio = <T extends z.ZodType>(x: T) => z.array(z.strictObject({ antes: x.nullable(), despues: x.nullable() })).max(500)
/** Lo que cambia, con lo que había. Se manda tal como llegó: el servidor comprueba que nadie lo tocara entre medias. */
export const Decision = z.strictObject({
  visitas: cambio(VisitaPuesta), ausencias: cambio(Ausencia), descartes: cambio(Descarte),
  visto: z.record(z.string(), z.string()), deshace: z.literal(true).optional(),
})

export const HechoDeVisita = z.strictObject({ id, visita: id, tecnico: id, que: z.enum(['salgo', 'llegue', 'nadie', 'termine']), cuando: instante, resueltos: z.array(MotivoId).optional(), nota: z.string().optional() })

// ── Lo que se calcula ──────────────────────────────────────────────────────
export const Aviso = z.strictObject({ que: z.enum(['tarde', 'no_cabe', 'no_trabaja', 'lluvia', 'sin_motivo', 'sin_cerrar']), visita: id, texto: z.string() })
export const Parada = z.strictObject({
  visita: id, casa: id, estado: z.enum(['por_agendar', 'puesta', 'en_camino', 'en_curso', 'terminada', 'cancelada']),
  llega: minuto, termina: minuto, real: z.strictObject({ llega: z.boolean(), termina: z.boolean() }),
  /** Desde la parada anterior o desde donde sale. Nulo si no se sabe de dónde sale. */
  km: z.number().nullable(), dicho: TramoDelDia.nullable(), tarde: minuto,
  motivos: z.array(MotivoDeVisita), sumados: z.array(MotivoDeVisita), sobran: z.array(MotivoDeVisita), luego: z.array(MotivoDeVisita),
})
export const Jornada = z.strictObject({
  tecnico: id, dia, turno: TramoDelDia.nullable(), paradas: z.array(Parada), km: z.number(), estimado: z.literal(true),
  camino: minuto, trabajo: minuto, avisos: z.array(Aviso),
})
export const FilaPorAgendar = z.strictObject({
  casa: id, visita: id.nullable(), motivos: z.array(MotivoDeVisita), grave: z.boolean(), desde: instante, minutos: minuto,
  /** Si ya se intentó, cómo acabó. `nota`: lo que dijo el técnico. */
  vuelve: z.strictObject({ visita: id, dia, porque: z.enum(['no_se_hizo', 'nadie', 'a_medias', 'cancelada']), nota: z.string().optional() }).nullable(),
})
export const Opcion = z.strictObject({
  razon: z.string(), visita: id.nullable(), llega: minuto.nullable(), decision: Decision,
  consecuencia: z.strictObject({
    mueve: z.array(z.strictObject({ visita: id, confirmada: z.boolean(), cambia: z.array(z.enum(['dia', 'hora', 'tecnico', 'cancelada'])) })),
    corre: z.array(z.strictObject({ visita: id, de: minuto, a: minuto })),
    avisos: z.array(Aviso), km: z.number(), texto: z.string(),
  }),
})

// ── Oficina ────────────────────────────────────────────────────────────────
/** Siete días desde `desde`. Sin decirlo, desde el lunes de esta semana. */
export const ConsultaSemana = z.strictObject({ desde: dia.optional() })
export const TecnicoDeAgenda = z.strictObject({
  id, nombre: z.string(), base: Lugar.nullable(), semana: SemanaDeTrabajo.nullable(),
  /** Falso: ya no es técnico, pero aún tiene visitas. No se le propone nada. */
  trabaja: z.boolean(),
})
export const CasaDeAgenda = z.strictObject({
  id, nombre: z.string(), cliente: z.string(), telefono: z.string().nullable(), sector: z.string(), provincia: z.string().nullable(),
  lugar: Lugar, instalo: id.nullable(),
})
/** Lo decidido de una visita, y cómo va su informe. */
export const VisitaDeAgenda = VisitaPuesta.extend({ tipo: VisitaResumen.shape.tipo, informe: VisitaResumen.shape.estado, soltada: Soltada.nullable().optional(), llego: Llego.nullable().optional() })
export const SemanaDeAgenda = z.strictObject({
  ahora: ts, hoy: dia, zona: z.string(),
  /** El horario de la empresa. */
  semana: SemanaDeTrabajo,
  dias: z.array(z.strictObject({ dia, feriado: z.string().nullable() })),
  tecnicos: z.array(TecnicoDeAgenda),
  jornadas: z.array(Jornada),
  porAgendar: z.array(FilaPorAgendar),
  /** Todo lo que pide una decisión de hoy en adelante, sea o no de esta semana. */
  avisos: z.array(Aviso.extend({ tecnico: id, dia })),
  /** Las que nombran las jornadas y lo que está por agendar. */
  visitas: z.array(VisitaDeAgenda),
  casas: z.array(CasaDeAgenda),
  ausencias: z.array(Ausencia),
  /** Lo que se descartó y sigue abierto donde nació, con su nota. */
  descartes: z.array(Descarte.extend({ texto: z.string() })),
})
export const EntradaPropuestas = z.strictObject({ casa: id })
/** Dónde cabe una visita: un sitio por técnico y día. `llega` es la hora que dirá la agenda si se pone ahí; `acaba`, a la que terminaría ese día. */
export const HuecoLibre = z.strictObject({ tecnico: id, dia, llega: minuto, termina: minuto, km: z.number().nullable() })
export const ConsultaHuecos = z.strictObject({ minutos: z.coerce.number().int().min(15).max(720).optional() })
export const Problema = z.discriminatedUnion('que', [
  z.strictObject({ que: z.literal('aviso'), visita: id }),
  z.strictObject({ que: z.literal('urgencia'), casa: id }),
  z.strictObject({ que: z.literal('no_viene'), ausencia: Ausencia }),
  z.strictObject({ que: z.literal('otro_dia'), visita: id }),
  z.strictObject({ que: z.literal('cancela'), visita: id, porque: z.string().trim().min(1).max(500) }),
])
/** `antesDe`: delante de qué visita cae. Nulo: la última del día. */
export const EntradaPoner = z.strictObject({ casa: id, tecnico: id, dia, antesDe: id.nullable().default(null) })
/** Dónde caería, y cómo queda ese día. */
export const Puesta = z.strictObject({ opcion: Opcion, jornada: Jornada })
export const EntradaDescartar = z.strictObject({ casa: id, motivos: z.array(MotivoId).min(1).max(50), nota: z.string().trim().min(1).max(500) })
/** Lo que no mueve a nadie de sitio. Solo cambia lo que se manda. Cambiar lo que se dijo quita la confirmación. */
export const EntradaDetalleVisita = z.strictObject({
  dicho: z.strictObject({ desde: z.int().min(0).max(1440), hasta: z.int().min(0).max(1440) }).refine((t) => t.desde < t.hasta, 'Empieza antes de acabar.').nullable().optional(),
  confirmada: z.boolean().optional(), minutos: z.int().min(15).max(720).nullable().optional(),
  acompanan: z.array(id).max(10).optional(), deja: z.array(MotivoId).max(50).optional(),
})
/** `deshacer` se manda a la misma ruta para dejarlo como estaba. */
export const Decidida = z.strictObject({ deshacer: Decision })
export const EntradaTecnicoAgenda = z.strictObject({ base: Lugar.nullable().optional(), semana: SemanaDeTrabajo.nullable().optional() })
export const ConsultaTextoTecnico = z.strictObject({ tecnico: id, dia })
export const ConsultaTextoCliente = z.strictObject({ visita: id })
/** Redactado para que lo mande una persona. El enlace abre WhatsApp con el texto puesto; sin teléfono, pregunta a quién. */
export const TextoWhatsapp = z.strictObject({ texto: z.string(), whatsapp: z.string() })

// ── Técnico ────────────────────────────────────────────────────────────────
/** Lo que necesita de una de sus visitas y la agenda no calcula. */
export const VisitaDelDia = z.strictObject({
  id, tipo: VisitaResumen.shape.tipo, informe: VisitaResumen.shape.estado, avance: z.number().min(0).max(1),
  sistema: z.string(), sector: z.string(), contacto: Contacto.nullable(),
  /** Quién más va. */
  con: z.array(z.string()), confirmada: z.boolean(), llevar: z.array(ItemLlevar),
})
export const MiAgenda = z.strictObject({
  ahora: ts, hoy: dia,
  /** Hoy y los seis siguientes, los que tengan algo. Hoy va siempre. */
  dias: z.array(Jornada),
  visitas: z.array(VisitaDelDia),
  /** Lo mismo, sin calcular: con `jornada` de `@electsun/agenda` el teléfono rehace el día sin señal. Solo lo suyo. */
  agenda: z.strictObject({
    ahora: instante, zona: z.string(), semana: SemanaDeTrabajo,
    tecnicos: z.array(z.strictObject({ id, nombre: z.string(), base: Lugar.nullable(), semana: SemanaDeTrabajo.nullable() })),
    ausencias: z.array(Ausencia), casas: z.array(z.strictObject({ id, nombre: z.string(), lugar: Lugar, instalo: id.nullable() })),
    motivos: z.array(MotivoDeVisita), visitas: z.array(VisitaPuesta), descartes: z.array(Descarte), hechos: z.array(HechoDeVisita),
    lluvia: z.array(z.strictObject({ casa: id, dia })),
  }),
})
/** Lo que marcó, con la hora de su teléfono. `id` lo pone el teléfono: mandarlo dos veces no cuenta dos veces. */
export const EntradaHecho = z.strictObject({
  id, visita: id, que: HechoDeVisita.shape.que, cuando: ts,
  /** Al terminar: por qué motivos ya no hace falta volver. Lo que no esté aquí vuelve a estar por agendar. */
  resueltos: z.array(MotivoId).max(50).optional(),
  /** Por qué no quedó: «Falta el fusible». La oficina lo lee en la fila que vuelve. */
  nota: z.string().trim().min(1).max(500).optional(),
  /** Solo la oficina, cuando anota lo que él no marcó. Sin decirlo, el de la visita. */
  tecnico: id.optional(),
}).refine((h) => (h.que === 'termine') === (h.resueltos !== undefined), { message: 'Al terminar se dice qué quedó resuelto, y solo entonces.', path: ['resueltos'] })
/** `termine`: lo que dice el técnico al enviarla. Repetirlo con el mismo `id` contesta igual, aunque la visita ya esté cerrada. */
export const EntradaEnviar = z.strictObject({ termine: EntradaHecho.optional() })
/**
 * Hoy no puede seguir, o no vendrá unos días. Lo que tenía y no ha empezado vuelve a estar por agendar. `id` lo pone el teléfono.
 * Repartirlo entre los demás es cosa de la oficina: `remedios` con `no_viene`.
 */
export const EntradaNoPuedo = z.strictObject({ id, desde: dia, hasta: dia, nota: z.string().trim().min(1).max(500).optional() }).refine((x) => x.desde <= x.hasta, 'Empieza antes de acabar.')
/** Solo esa visita, porque el día se alargó. `dia`: el que veía quien la suelta; si ya es otro, no se suelta. `id` lo pone el teléfono. */
export const EntradaSoltar = z.strictObject({ id, dia, motivo: z.string().trim().min(1).max(500) })

// ── Cliente ────────────────────────────────────────────────────────────────
/** El día y, si se le dijo, el tramo. */
export const DiaDicho = z.strictObject({ dia, dicho: TramoDelDia.nullable() })
export const VisitaDelCliente = z.strictObject({
  id, ...DiaDicho.shape, estado: z.enum(['puesta', 'en_camino', 'en_curso']),
  /** Quién va. */
  tecnico: z.string(), con: z.array(z.string()),
  /** Por qué se va, en palabras. */
  motivos: z.array(z.string()),
  confirmada: z.boolean(),
  /** Minuto del día. Solo cuando ya salió hacia allá: antes sería una estimación que se mueve sola. */
  llega: minuto.nullable(),
})
export const ProximaDelCliente = z.strictObject({
  visita: VisitaDelCliente.nullable(),
  /** El próximo mantenimiento, cuando no hay visita puesta y se sabe cuándo toca. */
  toca: dia.nullable(),
})
/** `de`: lo que estaba viendo. Si ya no es eso, 409 `cambio`. */
export const EntradaOtroDia = z.strictObject({ de: DiaDicho, a: DiaDicho })

type S<T extends z.ZodType> = z.infer<T>
export type TramoDelDia = S<typeof TramoDelDia>
export type Lugar = S<typeof Lugar>
export type SemanaDeTrabajo = S<typeof SemanaDeTrabajo>
export type MotivoDeVisita = S<typeof MotivoDeVisita>
export type VisitaPuesta = S<typeof VisitaPuesta>
export type Ausencia = S<typeof Ausencia>
export type Descarte = S<typeof Descarte>
export type Decision = S<typeof Decision>
export type HechoDeVisita = S<typeof HechoDeVisita>
export type Aviso = S<typeof Aviso>
export type Parada = S<typeof Parada>
export type Jornada = S<typeof Jornada>
export type FilaPorAgendar = S<typeof FilaPorAgendar>
export type Opcion = S<typeof Opcion>
export type ConsultaSemana = S<typeof ConsultaSemana>
export type TecnicoDeAgenda = S<typeof TecnicoDeAgenda>
export type CasaDeAgenda = S<typeof CasaDeAgenda>
export type VisitaDeAgenda = S<typeof VisitaDeAgenda>
export type SemanaDeAgenda = S<typeof SemanaDeAgenda>
export type EntradaPropuestas = S<typeof EntradaPropuestas>
export type Problema = S<typeof Problema>
export type EntradaPoner = S<typeof EntradaPoner>
export type Puesta = S<typeof Puesta>
export type EntradaDescartar = S<typeof EntradaDescartar>
export type EntradaDetalleVisita = S<typeof EntradaDetalleVisita>
export type Decidida = S<typeof Decidida>
export type EntradaTecnicoAgenda = S<typeof EntradaTecnicoAgenda>
export type ConsultaTextoTecnico = S<typeof ConsultaTextoTecnico>
export type ConsultaTextoCliente = S<typeof ConsultaTextoCliente>
export type TextoWhatsapp = S<typeof TextoWhatsapp>
export type VisitaDelDia = S<typeof VisitaDelDia>
export type MiAgenda = S<typeof MiAgenda>
export type EntradaHecho = S<typeof EntradaHecho>
export type EntradaNoPuedo = S<typeof EntradaNoPuedo>
export type EntradaSoltar = S<typeof EntradaSoltar>
export type HuecoLibre = S<typeof HuecoLibre>
export type DiaDicho = S<typeof DiaDicho>
export type VisitaDelCliente = S<typeof VisitaDelCliente>
export type ProximaDelCliente = S<typeof ProximaDelCliente>
export type EntradaOtroDia = S<typeof EntradaOtroDia>
