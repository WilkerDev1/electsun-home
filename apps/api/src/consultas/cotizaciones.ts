/** Lo común a las dos formas de crear una cotización y a las dos de contestarla. */
import { and, eq, gte } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { cotizaciones, facturas, hallazgos } from '../bd/esquema.ts'
import { ErrorHttp, type Ctx } from '../contexto.ts'
import { numerar } from './numerar.ts'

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
 * numerar toma el cerrojo, así que dos envíos a la vez del mismo no crean dos.
 */
export async function nueva(tx: Ctx, clienteId: string | undefined, suya: (x: Fila) => boolean): Promise<{ numero: string; ya?: undefined } | { ya: Fila }> {
  const numero = await numerar(tx, cotizaciones, 'COT')
  const [ya] = clienteId ? await tx.bd.select().from(cotizaciones).where(eq(cotizaciones.reintento, clienteId)) : []
  if (!ya) return { numero }
  if (!suya(ya)) throw new ErrorHttp(409, 'id_usado', 'Ese identificador ya es de otra cotización.')
  return { ya }
}

/**
 * Lo que contestó el cliente, lo diga él en su app o lo anote la oficina (`anotada`): el efecto es el mismo. Solo la que
 * está esperando respuesta, así que dos respuestas no dejan dos cobros. Sin sistema no hay de qué cobrar todavía.
 */
export async function contestar(ctx: Ctx, id: string, acepta: boolean, hoy: string, anotada: Api.Anotada | null): Promise<Fila> {
  return ctx.bd.transaction(async (tx) => {
    const [x] = await tx.update(cotizaciones).set({ estado: acepta ? 'aceptada' : 'rechazada', anotada })
      .where(and(eq(cotizaciones.id, id), eq(cotizaciones.estado, 'enviada'), gte(cotizaciones.vence, hoy))).returning()
    if (!x) throw new ErrorHttp(409, 'no_pendiente', 'Esta cotización ya no se puede responder.')
    if (acepta && x.sistemaId) await facturar({ ...ctx, bd: tx }, { ...x, sistemaId: x.sistemaId }, hoy)
    // Vuelve a estar por cotizar, salvo que entretanto se resolviera o descartara.
    else if (!acepta && x.hallazgoId) await tx.update(hallazgos).set({ estado: 'abierto' }).where(and(eq(hallazgos.id, x.hallazgoId), eq(hallazgos.estado, 'en_cotizacion')))
    return x
  })
}
