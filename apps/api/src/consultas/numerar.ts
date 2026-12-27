import { eq, like, sql } from 'drizzle-orm'
import { contadores, cotizaciones, type facturas } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { diaLocal, ZONA } from '../dominio/tiempo.ts'

/** El candado de los números. Se suelta al terminar la transacción. */
export const candadoNumeros = async (ctx: Ctx): Promise<void> => void (await ctx.bd.execute(sql`select pg_advisory_xact_lock(7001)`))

export async function numerar(ctx: Ctx, tabla: typeof cotizaciones | typeof facturas, prefijo: string): Promise<string> {
  // Dentro de una transacción: dos a la vez no pueden tomar el mismo número.
  await candadoNumeros(ctx)
  // Sigue al mayor del año, no a la cuenta: así un hueco no repite un número.
  const serie = `${prefijo}-${diaLocal(ctx.ahora(), ZONA).slice(0, 4)}-`
  const usados = await ctx.bd.select({ n: tabla.numero }).from(tabla).where(like(tabla.numero, `${serie}%`))
  // Una cotización en borrador se puede borrar: su número queda contado aparte para no darlo a otra.
  const [dado] = tabla === cotizaciones ? await ctx.bd.select().from(contadores).where(eq(contadores.serie, serie)) : []
  const n = Math.max(dado?.ultimo ?? 0, ...usados.map((x) => Number(x.n.slice(serie.length)) || 0)) + 1
  if (tabla === cotizaciones) await ctx.bd.insert(contadores).values({ serie, ultimo: n }).onConflictDoUpdate({ target: contadores.serie, set: { ultimo: n } })
  return `${serie}${String(n).padStart(4, '0')}`
}
