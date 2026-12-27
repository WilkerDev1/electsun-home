import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { Api } from '@electsun/contratos'

const Sombra = z.strictObject({ /** Azimut entre el que hay un obstáculo y hasta qué elevación tapa el sol. */ desde: z.number(), hasta: z.number(), elevacion: z.number(), /** Parte de la directa que quita. */ perdida: z.number().min(0).max(1) })

/** Cómo reparte el híbrido la energía, según el manual: lo de siempre (paneles, batería y calle), por horario o con la batería primero. */
export const MODOS = ['auto', 'horario', 'bateria'] as const
export type Modo = (typeof MODOS)[number]

export const ConfigPlanta = z.strictObject({
  nombre: z.string().regex(/^[a-z0-9-]+$/),
  /** Los equipos con que está montada, entre los que admite el sitio. */
  combinacion: z.string().regex(/^[a-z0-9-]+$/).default('base'),
  semilla: z.int(),
  /** Id de perfil, o varios por orden de preferencia: se usa el primero que exista. */
  perfil: z.array(z.string()).min(1),
  modelo: z.string(),
  /** Edificio con el que se dibuja en la consola. */
  escena: Api.Escena.default('casa'),
  serie: z.string(),
  firmware: z.string(),
  instalada: z.iso.date(),
  latitud: z.number(),
  longitud: z.number(),
  /** Entre líneas, a media mañana. En cada barrio es distinta. */
  tensionCalleV: z.number().optional(),
  inversor: z.strictObject({
    catalogoId: z.string(),
    /** Lo que el catálogo no trae. Fuente en `notas`. */
    corrienteMpptA: z.array(z.number()).min(1),
    tensionArranqueV: z.number(),
    consumoPropioW: z.number(),
    /** Lo más que admite el inversor hacia o desde la batería. Sin él, manda la batería. */
    corrienteBateriaA: z.number().optional(),
    comprobacionS: z.number().min(60).max(300),
    /** Se comporta como el equipo real que se midió, y no solo como su ficha: `src/xts.ts`. */
    gemelo: z.literal('weco-xts').optional(),
    notas: z.string(),
  }),
  mppts: z.array(z.strictObject({
    panel: z.string(), enSerie: z.int(), paralelo: z.int(), azimut: z.number(), inclinacion: z.number(), sombras: z.array(Sombra).default([]),
  })).min(1),
  bateria: z.strictObject({
    catalogoId: z.string(), cantidad: z.int(),
    /** SOC al que deja de descargar con red, para guardar respaldo; y sin red. */
    reserva: z.number(), minimo: z.number(),
    /** W tomados de la red si el SOC cae por debajo de la reserva. 0 = nunca. */
    cargaRedW: z.number(),
    /** Parte de la casa que cuelga de la salida de respaldo. */
    respaldada: z.number().min(0).max(1),
    /** Cómo viene puesto. Sin él, `auto`. */
    modo: z.enum(MODOS).optional(),
    /** Solo `horario`: horas locales entre las que carga y entre las que descarga. */
    horario: z.strictObject({ carga: z.tuple([z.number(), z.number()]), descarga: z.tuple([z.number(), z.number()]) }).optional(),
  }).nullable(),
  casa: z.strictObject({ base: z.number(), aires: z.array(z.number()), neveras: z.int(), escala: z.number() }),
  /** Solo inyección: sin sol, el inversor se apaga y deja de contestar. */
  duermeDeNoche: z.boolean().default(true),
  apagonesPorDia: z.number().min(0),
  modbus: z.strictObject({
    /** Nulo = el primero del perfil. */
    id: z.int().nullable().default(null),
    /** Direcciones de más inversores iguales en el mismo cable, cada uno con su serie. Para probar un Link que lee varios. */
    otros: z.array(z.int().min(1).max(247)).max(31).default([]),
    baudios: z.int().nullable().default(null),
    /** Con otra velocidad o paridad en el puerto, el equipo no entiende nada y calla. */
    exigirVelocidad: z.boolean().default(true),
    /** Defectos de un bus real, para probar al lector. Probabilidades de 0 a 1 por trama. */
    imperfecciones: z.strictObject({ ruido: z.number().default(0), perdidas: z.number().default(0), retrasoMs: z.number().default(0), eco: z.boolean().default(false) })
      .default({ ruido: 0, perdidas: 0, retrasoMs: 0, eco: false }),
  }).prefault({}),
  /** Valor fijo de registros de identidad o configuración, por clave del perfil. */
  registros: z.record(z.string(), z.union([z.number(), z.string()])).default({}),
})
export type ConfigPlanta = z.infer<typeof ConfigPlanta>

/** Lo que cambia al poner otros equipos en la misma casa. Sin `mppts`, el mismo techo. */
const Otra = ConfigPlanta.pick({ perfil: true, modelo: true, serie: true, firmware: true, inversor: true, bateria: true, modbus: true, registros: true })
  .extend({ combinacion: z.string().regex(/^[a-z0-9-]+$/), mppts: ConfigPlanta.shape.mppts.optional(), tensionCalleV: ConfigPlanta.shape.tensionCalleV })
const Lugar = ConfigPlanta.extend({ otras: z.array(Otra).default([]) })

export const RUTA_PLANTAS = new URL('../plantas.json', import.meta.url)
/** Cada sitio con todas sus combinaciones de equipos; la primera es la de fábrica. */
export function cargarLugares(ruta: string | URL = process.env.EMULADOR_PLANTAS ?? RUTA_PLANTAS): ConfigPlanta[][] {
  return z.array(Lugar).parse(JSON.parse(readFileSync(ruta, 'utf8'))).map(({ otras, ...base }) => {
    const todas = [base, ...otras.map(({ mppts = base.mppts, ...otra }) => ({ ...base, ...otra, mppts }))]
    if (new Set(todas.map((c) => c.combinacion)).size < todas.length) throw new Error(`${base.nombre}: hay dos combinaciones con el mismo nombre`)
    return todas
  })
}
/** Las plantas tal como vienen de fábrica. */
export const cargarPlantas = (ruta?: string | URL): ConfigPlanta[] => cargarLugares(ruta).map(([c]) => c!)
