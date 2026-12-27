/** Lo común a las dos formas de crear una cotización y a las dos de contestarla. */
import { and, eq, gte } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { cotizaciones, facturas, hallazgos } from '../bd/esquema.ts'
import { ErrorHttp, type Ctx } from '../contexto.ts'
import { apuntar } from './deshacer.ts'
import { candadoNumeros, numerar } from './numerar.ts'
import type { Quien } from './sistemas.ts'

type Fila = typeof cotizaciones.$inferSelect

export const importesApi = (x: Pick<Fila, 'moneda' | 'lineas' | 'subtotal' | 'impuesto' | 'total'>) =>
  ({ moneda: x.moneda, lineas: x.lineas, subtotal: x.subtotal, impuesto: x.impuesto, total: x.total })

/** Lo aceptado deja su cobro. */
export async function facturar(tx: Ctx, x: Fila & { sistemaId: string }, hoy: string): Promise<void> {
  await tx.bd.insert(facturas).values({
    numero: await numerar(tx, facturas, 'FAC'), sistemaId: x.sistemaId, visitaId: x.visitaId, cotizacionId: x.id,
    ...importesApi(x), estado: x.cubierto ? 'cubierta' : 'pendiente', emitida: hoy, concepto: x.motivo,
  })
}

/**
 * El número de la siguiente, o la que ya se guardó con ese `clienteId`. Dentro de una transacción y antes de cambiar nada:
 * toma el candado de los números, así que dos envíos a la vez del mismo no crean dos.
 */
export async function nueva(tx: Ctx, clienteId: string | undefined, suya: (x: Fila) => boolean): Promise<{ numero: string; ya?: undefined } | { ya: Fila }> {
  // El candado primero y el número después: un repetido no gasta ninguno.
  await candadoNumeros(tx)
  const [ya] = clienteId ? await tx.bd.select().from(cotizaciones).where(eq(cotizaciones.reintento, clienteId)) : []
  if (!ya) return { numero: await numerar(tx, cotizaciones, 'COT') }
  if (!suya(ya)) throw new ErrorHttp(409, 'id_usado', 'Ese identificador ya es de otra cotización.')
  return { ya }
}

/**
 * Lo que contestó el cliente, lo diga él en su app o lo anote la oficina (`anotada`): el efecto es el mismo. Solo la que
 * está esperando respuesta, así que dos respuestas no dejan dos cobros. Sin sistema no hay de qué cobrar todavía.
 * `oficina`: quién la anota; lo suyo queda en el registro, para poder deshacerlo.
 */
export async function contestar(ctx: Ctx, id: string, acepta: boolean, hoy: string, oficina: { u: Quien; via: Api.Anotada['via'] } | null): Promise<Fila> {
  return ctx.bd.transaction(async (tx) => {
    const anotada: Api.Anotada | null = oficina && { quien: oficina.u.nombre, cuando: ctx.ahora().toISOString(), via: oficina.via }
    const [x] = await tx.update(cotizaciones).set({ estado: acepta ? 'aceptada' : 'rechazada', anotada })
      .where(and(eq(cotizaciones.id, id), eq(cotizaciones.estado, 'enviada'), gte(cotizaciones.vence, hoy))).returning()
    if (!x) throw new ErrorHttp(409, 'no_pendiente', 'Esta cotización ya no se puede responder.')
    // Cómo estaba la avería, antes de tocarla: es a lo que vuelve si se deshace.
    if (oficina) {
      const [h] = x.hallazgoId ? await tx.select({ estado: hallazgos.estado }).from(hallazgos).where(eq(hallazgos.id, x.hallazgoId)) : []
      await apuntar({ ...ctx, bd: tx }, oficina.u, 'respuesta', id, { hallazgo: h?.estado ?? null })
    }
    if (acepta && x.sistemaId) await facturar({ ...ctx, bd: tx }, { ...x, sistemaId: x.sistemaId }, hoy)
    // Vuelve a estar por cotizar, salvo que entretanto se resolviera o descartara.
    else if (!acepta && x.hallazgoId) await tx.update(hallazgos).set({ estado: 'abierto' }).where(and(eq(hallazgos.id, x.hallazgoId), eq(hallazgos.estado, 'en_cotizacion')))
    return x
  })
}
