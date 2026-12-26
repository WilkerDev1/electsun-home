import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { Api } from '@electsun/contratos'

const Sombra = z.strictObject({ /** Azimut entre el que hay un obstáculo y hasta qué elevación tapa el sol. */ desde: z.number(), hasta: z.number(), elevacion: z.number(), /** Parte de la directa que quita. */ perdida: z.number().min(0).max(1) })

export const ConfigPlanta = z.strictObject({
  nombre: z.string().regex(/^[a-z0-9-]+$/),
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
  inversor: z.strictObject({
    catalogoId: z.string(),
    /** Lo que el catálogo no trae. Fuente en `notas`. */
    corrienteMpptA: z.array(z.number()).min(1),
    tensionArranqueV: z.number(),
    consumoPropioW: z.number(),
    comprobacionS: z.number().min(60).max(300),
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
  }).nullable(),
  casa: z.strictObject({ base: z.number(), aires: z.array(z.number()), neveras: z.int(), escala: z.number() }),
  /** Solo inyección: sin sol, el inversor se apaga y deja de contestar. */
  duermeDeNoche: z.boolean().default(true),
  apagonesPorDia: z.number().min(0),
  modbus: z.strictObject({
    /** Nulo = el primero del perfil. */
    id: z.int().nullable().default(null),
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

export const RUTA_PLANTAS = new URL('../plantas.json', import.meta.url)
export function cargarPlantas(ruta: string | URL = process.env.EMULADOR_PLANTAS ?? RUTA_PLANTAS): ConfigPlanta[] {
  return z.array(ConfigPlanta).parse(JSON.parse(readFileSync(ruta, 'utf8')))
}
