import { like, sql } from 'drizzle-orm'
import type { cotizaciones, facturas } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { diaLocal, ZONA } from '../dominio/tiempo.ts'

export async function numerar(ctx: Ctx, tabla: typeof cotizaciones | typeof facturas, prefijo: string): Promise<string> {
  // Dentro de una transacción: dos a la vez no pueden tomar el mismo número.
  await ctx.bd.execute(sql`select pg_advisory_xact_lock(7001)`)
  // Sigue al mayor del año, no a la cuenta: así un hueco no repite un número.
  const serie = `${prefijo}-${diaLocal(ctx.ahora(), ZONA).slice(0, 4)}-`
  const usados = await ctx.bd.select({ n: tabla.numero }).from(tabla).where(like(tabla.numero, `${serie}%`))
  return `${serie}${String(Math.max(0, ...usados.map((x) => Number(x.n.slice(serie.length)) || 0)) + 1).padStart(4, '0')}`
}
