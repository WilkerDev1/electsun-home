/** Lo que la oficina puede deshacer mientras esté reciente, con quién lo hizo y quién lo deshizo. */
import { and, desc, eq, inArray, isNull } from 'drizzle-orm'
import { cotizaciones, registro } from '../bd/esquema.ts'
import { ErrorHttp, type Ctx } from '../contexto.ts'
import type { Quien } from './sistemas.ts'

export const PLAZO_MS = 24 * 3_600_000
type Que = (typeof registro.$inferSelect)['que']
const CONTRARIO = { cobro: 'cobro_deshecho', atendida: 'atendida_deshecha', enviada: 'envio_deshecho' } as const satisfies Partial<Record<Que, Que>>

/** Va en la misma transacción que el cambio: o los dos, o ninguno. */
export const apuntar = async (tx: Ctx, u: Quien, que: Que, de: string, antes?: Record<string, unknown>): Promise<void> =>
  void (await tx.bd.insert(registro).values({ que, de, cuando: tx.ahora(), quien: u.nombre, antes: antes ?? null }))

/** Cómo estaba antes de lo último que se le hizo, si todavía se puede deshacer; y deja apuntado quién lo deshace. Con la fila ya tomada. */
export async function deshacer(tx: Ctx, u: Quien, que: keyof typeof CONTRARIO, de: string): Promise<Record<string, unknown>> {
  const [x] = await tx.bd.select().from(registro).where(and(eq(registro.de, de), inArray(registro.que, [que, CONTRARIO[que]]))).orderBy(desc(registro.id)).limit(1)
  // De lo de antes de apuntarlo no se sabe cuándo fue ni cómo estaba.
  if (!x || x.que !== que || tx.ahora().getTime() - x.cuando.getTime() > PLAZO_MS) throw new ErrorHttp(409, 'fuera_de_plazo', 'Ya no se puede deshacer: solo durante las primeras 24 horas.')
  await apuntar(tx, u, CONTRARIO[que], de)
  return x.antes ?? {}
}

/** Si a un cliente le llega una cotización, ya la vio: no se le retira. Las demás cuentas no cuentan. */
export async function anotarVistas(ctx: Ctx, u: Quien, filas: { id: string; estado: string; vista: Date | null }[]): Promise<void> {
  if (u.rol !== 'cliente') return
  const nuevas = filas.filter((f) => f.estado === 'enviada' && !f.vista).map((f) => f.id)
  if (nuevas.length) await ctx.bd.update(cotizaciones).set({ vista: ctx.ahora() }).where(and(inArray(cotizaciones.id, nuevas), eq(cotizaciones.estado, 'enviada'), isNull(cotizaciones.vista)))
}
