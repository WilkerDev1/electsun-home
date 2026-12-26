/** Desde cuándo va el inversor por su cuenta habiendo luz en la calle. */
import { and, desc, eq, gt, lte } from 'drizzle-orm'
import { crudo, links } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { vaPorSuCuenta } from '../dominio/situacion.ts'

/** Más que esto sin verlo ya no es «seguido». Un punto más que el ritmo más lento del Link, que es de cinco minutos. */
const HUECO_MS = 6 * 60_000
const HORA = 3_600_000

/**
 * La primera lectura del tramo seguido que llega hasta `ts`. Nulo: no va suelto, o hace rato que no se puede comprobar.
 * Las que no dicen nada (sin tensión, o comprobando la calle) ni suman ni cortan. Con `basta`, no mira más atrás de lo que
 * hace falta para saber que lleva ese rato.
 */
export async function sueltoDesde(ctx: Ctx, sistemaId: string, ts: Date, basta = Infinity): Promise<Date | null> {
  let desde: Date | null = null, visto = ts.getTime(), origen: string | undefined
  // Primero lo justo para saber si lleva diez minutos; más atrás solo si los lleva, y se mira una vez, al avisar.
  for (let hasta = ts, ancho = 12 * 60_000; ; ancho = 6 * HORA) {
    const inicio = new Date(hasta.getTime() - ancho)
    const filas = await ctx.bd.select({ ts: crudo.ts, origen: crudo.origen, valores: crudo.valores }).from(crudo)
      .where(and(eq(crudo.sistemaId, sistemaId), gt(crudo.ts, inicio), lte(crudo.ts, hasta))).orderBy(desc(crudo.ts))
    for (const f of filas) {
      origen ??= f.origen
      if (f.origen !== origen || visto - f.ts.getTime() > HUECO_MS) return desde
      const va = vaPorSuCuenta(f.valores)
      if (va === false) return desde
      if (!va) continue
      desde = f.ts
      visto = f.ts.getTime()
      if (ts.getTime() - visto >= basta) return desde
    }
    if (visto - inicio.getTime() > HUECO_MS) return desde
    hasta = inicio
  }
}

/** Los que funcionan así por diseño: toman la calle solo cuando les falta batería, y seguir sin ella es lo suyo. */
const POR_SU_CUENTA = new Set(['luxpower-sna'])
export async function esSuModo(ctx: Ctx, sistemaId: string): Promise<boolean> {
  const [l] = await ctx.bd.select({ equipo: links.equipo }).from(links).where(eq(links.sistemaId, sistemaId))
  return POR_SU_CUENTA.has(l?.equipo?.perfil ?? '')
}
