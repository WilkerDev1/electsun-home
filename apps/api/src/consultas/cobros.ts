/** Lo que falta por cobrar y lo cobrado mes a mes. Cada moneda va por su lado: no se suman. */
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { cotizaciones, facturas } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { esta } from '../funciones.ts'
import { redondo } from '../dominio/dato.ts'
import { MOTIVO_DESHECHA } from './cotizaciones.ts'
import { diaLocal, diasHasta, sumarMeses, ZONA } from '../dominio/tiempo.ts'
import { sistemasDe, type Quien } from './sistemas.ts'

/** Ningún cobro suyo, ni uno que la oficina anulara a propósito. */
const sinCobroSuyo = sql`not exists (select 1 from ${facturas} where ${facturas.cotizacionId} = ${cotizaciones.id} and (${facturas.anulada} is null or ${facturas.anulada} ->> 'motivo' <> ${MOTIVO_DESHECHA}))`

/** Lo aceptado que se quedó sin su cobro (los cobros estaban apagados): la oficina decide si lo apunta. */
async function porApuntar(ctx: Ctx, sistemas: { id: string; nombre: string }[]): Promise<Api.Cobros['porApuntar']> {
  if (!sistemas.length || !esta(ctx, 'cotizaciones') || !esta(ctx, 'cobros')) return undefined
  const nombres = new Map(sistemas.map((s) => [s.id, s.nombre]))
  const filas = await ctx.bd.select().from(cotizaciones)
    .where(and(eq(cotizaciones.estado, 'aceptada'), inArray(cotizaciones.sistemaId, [...nombres.keys()]), sinCobroSuyo))
    .orderBy(asc(cotizaciones.numero))
  return filas.length
    ? filas.map((x) => ({ cotizacionId: x.id, numero: x.numero, sistemaId: x.sistemaId!, sistema: nombres.get(x.sistemaId!)!, concepto: x.motivo, moneda: x.moneda, total: x.total, cubierto: !!x.cubierto }))
    : undefined
}

export async function cobros(ctx: Ctx, u: Quien, clienteId?: string): Promise<Api.Cobros> {
  const sistemas = await sistemasDe(ctx, u, clienteId), ids = sistemas.map((s) => s.id)
  const faltan = await porApuntar(ctx, sistemas)
  const todas = !ids.length ? [] : await ctx.bd
    .select({ moneda: facturas.moneda, total: facturas.total, estado: facturas.estado, emitida: facturas.emitida, pagada: facturas.pagada })
    .from(facturas).where(and(inArray(facturas.sistemaId, ids), isNull(facturas.anulada)))
  const hoy = diaLocal(ctx.ahora(), ZONA)
  const meses = Array.from({ length: 12 }, (_, i) => sumarMeses(`${hoy.slice(0, 7)}-01`, i - 11).slice(0, 7))
  const suma = (filas: { total: number }[]) => redondo(filas.reduce((a, f) => a + f.total, 0))
  return {
    ...(faltan && { porApuntar: faltan }),
    monedas: (['DOP', 'USD'] as const).flatMap((moneda) => {
      // Lo cubierto por contrato o garantía no es dinero.
      const suyas = todas.filter((f) => f.moneda === moneda && f.estado !== 'cubierta')
      if (!suyas.length) return []
      const primero = suyas.map((f) => f.emitida).sort()[0]!.slice(0, 7)
      const pendientes = suyas.filter((f) => f.estado === 'pendiente')
      const conDias = (desde: number, hasta: number) => suma(pendientes.filter((f) => { const d = diasHasta(hoy, f.emitida); return d >= desde && d <= hasta }))
      return [{
        moneda, porCobrar: suma(pendientes), facturas: pendientes.length,
        tramos: { hasta30: conDias(-Infinity, 30), de31a60: conDias(31, 60), masDe60: conDias(61, Infinity) },
        meses: meses.map((mes) => ({
          mes,
          // Antes del primer cobro anotado no se sabe qué se facturó fuera: no es un cero.
          facturado: mes < primero ? null : suma(suyas.filter((f) => f.emitida.startsWith(mes))),
          cobrado: mes < primero ? null : suma(suyas.filter((f) => f.estado === 'pagada' && f.pagada?.startsWith(mes))),
        })),
      }]
    }),
  }
}
