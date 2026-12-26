/** Lo que falta por cobrar y lo cobrado mes a mes. Cada moneda va por su lado: no se suman. */
import { and, inArray, isNull } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { facturas } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { redondo } from '../dominio/dato.ts'
import { diaLocal, diasHasta, sumarMeses, ZONA } from '../dominio/tiempo.ts'
import { sistemasDe, type Quien } from './sistemas.ts'

export async function cobros(ctx: Ctx, u: Quien, clienteId?: string): Promise<Api.Cobros> {
  const ids = (await sistemasDe(ctx, u, clienteId)).map((s) => s.id)
  const todas = !ids.length ? [] : await ctx.bd
    .select({ moneda: facturas.moneda, total: facturas.total, estado: facturas.estado, emitida: facturas.emitida, pagada: facturas.pagada })
    .from(facturas).where(and(inArray(facturas.sistemaId, ids), isNull(facturas.anulada)))
  const hoy = diaLocal(ctx.ahora(), ZONA)
  const meses = Array.from({ length: 12 }, (_, i) => sumarMeses(`${hoy.slice(0, 7)}-01`, i - 11).slice(0, 7))
  const suma = (filas: { total: number }[]) => redondo(filas.reduce((a, f) => a + f.total, 0))
  return {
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
