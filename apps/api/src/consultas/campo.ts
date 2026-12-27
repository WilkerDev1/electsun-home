/** Lo que se anota en la visita fuera de la hoja: un dato por fila, y gana el que se anotó después. */
import { isDeepStrictEqual } from 'node:util'
import { and, eq, inArray, or } from 'drizzle-orm'
import { z } from 'zod'
import { TOPES_CAMPO } from '@electsun/contratos/campo'
import type { Api } from '@electsun/contratos'
import { campoVisita, fotos, hallazgos } from '../bd/esquema.ts'
import { ErrorHttp, type Ctx } from '../contexto.ts'
import { nombrePieza } from '../dominio/llevar.ts'
import { veFoto } from './para-cliente.ts'
import type { Visita } from './visitas.ts'

type Dato = { clave: string; valor: unknown }
const DEL_CORTE = ['previo', 'abierto', 'cerrado', 'seguro', 'pruebas'] as const
const SECCIONES = ['notas', 'manos', 'marcas', 'piezas', 'propuestas'] as const
/** Lo que sale en su informe, con la firma y lo marcado en las fotos. Las notas, escritas o a mano, y el corte son internos. */
const DEL_CLIENTE = /^(firma$|corte\.apagado$|(marcas|piezas|propuestas)\.)/

/** Lo que manda la app, como filas: `notas.tablero`, `corte.abierto.b1`, `firma`. */
function aplanar({ hecho: _, corte, ...e }: Api.EntradaCampoVisita): Dato[] {
  const de = (prefijo: string, x: Record<string, unknown> | undefined) => Object.entries(x ?? {}).map(([k, valor]) => ({ clave: `${prefijo}.${k}`, valor }))
  const uno = (clave: string, valor: unknown) => (valor === undefined ? [] : [{ clave, valor }])
  return [
    ...uno('paso', e.paso), ...uno('firma', e.firma), ...uno('corte.esperaMin', corte?.esperaMin), ...uno('corte.apagado', corte?.apagado),
    ...DEL_CORTE.flatMap((s) => de(`corte.${s}`, corte?.[s])), ...SECCIONES.flatMap((s) => de(s, e[s])),
  ]
}

/** Las marcas se guardan con el `id` de su foto, aunque el aparato aún la conozca por el suyo. */
async function conSuFoto(ctx: Ctx, visitaId: string, datos: Dato[]): Promise<Dato[]> {
  const pedidas = datos.filter((d) => d.clave.startsWith('marcas.')).map((d) => d.clave.slice(7))
  if (!pedidas.length) return datos
  const ids = pedidas.filter((k) => z.uuid().safeParse(k).success)
  const hay = ids.length ? await ctx.bd.select({ id: fotos.id, clienteId: fotos.clienteId }).from(fotos).where(and(eq(fotos.visitaId, visitaId), or(inArray(fotos.id, ids), inArray(fotos.clienteId, ids)))) : []
  return datos.flatMap((d) => {
    if (!d.clave.startsWith('marcas.')) return [d]
    const k = d.clave.slice(7), foto = hay.find((f) => f.id === k) ?? hay.find((f) => f.clienteId === k)
    if (foto) return [{ ...d, clave: `marcas.${foto.id}` }]
    // Quitar las marcas de una foto que ya no está no es un fallo.
    if (d.valor === null) return []
    throw new ErrorHttp(400, 'campo_desconocido', 'Esa foto no es de esta visita.', [{ campo: d.clave, texto: 'Esa foto no es de esta visita.' }])
  })
}

/**
 * Mezcla lo que llega. Va con la fila de la visita tomada. `bloqueo`: por qué ya no se escribe en ella; aun así, repetir lo
 * que ya se guardó contesta bien, para que una cola no se quede con ello.
 */
export async function mezclarCampo(tx: Ctx, visitaId: string, usuarioId: string, entrada: Api.EntradaCampoVisita, bloqueo: ErrorHttp | null): Promise<{ respuesta: Api.GuardadoCampo; escritas: string[] }> {
  const datos = await conSuFoto(tx, visitaId, aplanar(entrada)), ahora = tx.ahora()
  // Un reloj adelantado no puede dejar un dato por delante de todos los que vengan.
  const cuando = new Date(Math.min(Date.parse(entrada.hecho), ahora.getTime()))
  const hay = new Map((await tx.bd.select().from(campoVisita).where(eq(campoVisita.visitaId, visitaId))).map((f) => [f.clave, f]))
  const guardadas: string[] = [], atrasadas: string[] = [], filas: (typeof campoVisita.$inferInsert)[] = []
  for (const { clave, valor } of datos) {
    const previa = hay.get(clave), igual = isDeepStrictEqual(previa?.valor ?? null, valor)
    if (!igual && previa && previa.cuando > cuando) { atrasadas.push(clave); continue }
    guardadas.push(clave)
    if (igual && (!previa || previa.cuando >= cuando)) continue
    if (!igual && bloqueo) throw bloqueo
    const ocupa = valor === null ? 0 : Buffer.byteLength(JSON.stringify(valor))
    if (ocupa > TOPES_CAMPO.dato) throw new ErrorHttp(413, 'dato_grande', 'Eso ocupa demasiado para guardarlo.', [{ campo: clave, texto: `Ocupa ${Math.ceil(ocupa / 1024)} KB; caben ${TOPES_CAMPO.dato / 1024}.` }])
    if (!bloqueo) filas.push({ visitaId, clave, valor, cuando, usuarioId, ocupa })
  }
  const quedan = new Map([...hay.values(), ...filas].map((f) => [f.clave, f.ocupa]))
  const ocupa = [...quedan.values()].reduce((a, b) => a + b, 0)
  if (filas.some((f) => f.ocupa > (hay.get(f.clave)?.ocupa ?? 0)) && (ocupa > TOPES_CAMPO.visita || quedan.size > TOPES_CAMPO.claves)) {
    throw new ErrorHttp(413, 'visita_llena', 'La visita ya no admite más notas ni dibujos.')
  }
  for (const f of filas) await tx.bd.insert(campoVisita).values(f).onConflictDoUpdate({ target: [campoVisita.visitaId, campoVisita.clave], set: f })
  return { respuesta: { guardadas, atrasadas, ocupa, tope: TOPES_CAMPO.visita }, escritas: filas.map((f) => f.clave) }
}

/** Quita lo que el informe del cliente no lleva: marcas de fotos que no ve y propuestas de lo que se descartó o se quitó. */
async function loSuyo(ctx: Ctx, v: Visita, filas: (typeof campoVisita.$inferSelect)[]) {
  const hs = await ctx.bd.select().from(hallazgos).where(eq(hallazgos.visitaId, v.id))
  const suyas = new Set((await ctx.bd.select().from(fotos).where(eq(fotos.visitaId, v.id))).filter((f) => veFoto(v.plantilla.id, f, hs)).map((f) => f.id))
  const descartados = hs.filter((h) => h.estado === 'descartado'), fuera = new Set([...v.quitados, ...descartados.flatMap((h) => [h.id, h.titulo])])
  return filas.filter((f) => {
    if (f.clave.startsWith('marcas.')) return suyas.has(f.clave.slice(7))
    if (f.clave.startsWith('propuestas.')) return !fuera.has(f.clave.slice(11)) && !fuera.has((f.valor as Api.PropuestaCampo).que)
    return DEL_CLIENTE.test(f.clave)
  })
}

export async function campoDe(ctx: Ctx, v: Visita, rol: Api.Rol): Promise<Api.CampoVisita> {
  const todas = await ctx.bd.select().from(campoVisita).where(eq(campoVisita.visitaId, v.id)).orderBy(campoVisita.clave)
  const puestas = todas.filter((f) => f.valor !== null), filas = rol === 'cliente' ? await loSuyo(ctx, v, puestas) : puestas
  const de = (prefijo: string) => Object.fromEntries(filas.filter((f) => f.clave.startsWith(`${prefijo}.`)).map((f) => [f.clave.slice(prefijo.length + 1), f.valor]))
  const uno = (clave: string) => filas.find((f) => f.clave === clave)?.valor ?? null
  // Cada valor pasó por el contrato al guardarse.
  return {
    // Una visita que volvió a estar por empezar no está en ningún paso.
    paso: v.estado === 'programada' ? null : uno('paso'),
    corte: { ...Object.fromEntries(DEL_CORTE.map((s) => [s, de(`corte.${s}`)])), esperaMin: uno('corte.esperaMin'), apagado: uno('corte.apagado') },
    ...Object.fromEntries(SECCIONES.map((s) => [s, de(s)])),
    firma: uno('firma'),
    ...(rol === 'cliente' && { piezasNombres: Object.fromEntries(Object.keys(de('piezas')).map((k) => [k, v.llevar?.find((x) => x.id === k)?.nombre ?? nombrePieza(k)])) }),
    cuando: rol === 'cliente' ? null : Object.fromEntries(filas.map((f) => [f.clave, f.cuando.toISOString()])),
    ocupa: filas.reduce((a, f) => a + f.ocupa, 0),
    tope: TOPES_CAMPO.visita,
  } as Api.CampoVisita
}
