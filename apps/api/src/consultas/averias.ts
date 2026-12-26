/** Lo marcado como averiado: lo de ahora va en el sistema; lo que ya se quitó, con sus dos fechas, en su tabla. */
import { and, eq, gte, inArray, lt } from 'drizzle-orm'
import { averias, sistemas } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { diaLocal, inicioDia, rangoDias } from '../dominio/tiempo.ts'
import type { Sistema } from './sistemas.ts'

const HORA = 3_600_000

/** Si algo que duró de `a` a `b` tapó ese día al menos una hora de sol. */
export function tapaElDia(dia: string, zona: string, a: number, b: number): boolean {
  const sol = inicioDia(dia, zona).getTime() + 7 * HORA
  return Math.min(b, sol + 10 * HORA) - Math.max(a, sol) >= HORA
}

/** La pone o la quita. Al quitarla queda desde cuándo y hasta cuándo estuvo. Dentro de una transacción. */
export async function ponerAveria(tx: Ctx, sistemaId: string, motivo: string | null): Promise<Sistema> {
  const [antes] = await tx.bd.select().from(sistemas).where(eq(sistemas.id, sistemaId)).for('update')
  const ahora = tx.ahora(), habia = antes!.averia
  if (habia && motivo === null) await tx.bd.insert(averias).values({ sistemaId, motivo: habia.motivo, desde: new Date(habia.desde), hasta: ahora })
  // Corregir el motivo no la empieza de nuevo.
  const averia = motivo === null ? null : { motivo, desde: habia?.desde ?? ahora.toISOString() }
  return (await tx.bd.update(sistemas).set({ averia }).where(eq(sistemas.id, sistemaId)).returning())[0]!
}

/** Los días, por sistema, que estuvo averiado. Lo que produjo entonces no dice cómo rinde. */
export async function diasParados(ctx: Ctx, lista: Pick<Sistema, 'id' | 'zonaHoraria' | 'averia'>[], desde: Date, hasta: Date): Promise<Map<string, Set<string>>> {
  const x = new Map<string, Set<string>>()
  if (!lista.length) return x
  const pasadas = await ctx.bd.select().from(averias).where(and(inArray(averias.sistemaId, lista.map((s) => s.id)), gte(averias.hasta, desde), lt(averias.desde, hasta)))
  for (const s of lista) {
    const suyas = pasadas.filter((a) => a.sistemaId === s.id).map((a) => [a.desde.getTime(), a.hasta.getTime()] as const)
    if (s.averia) suyas.push([Date.parse(s.averia.desde), Infinity])
    if (!suyas.length) continue
    const dias = rangoDias(diaLocal(desde, s.zonaHoraria), diaLocal(new Date(hasta.getTime() - 1), s.zonaHoraria))
    x.set(s.id, new Set(dias.filter((d) => suyas.some(([a, b]) => tapaElDia(d, s.zonaHoraria, a, b)))))
  }
  return x
}
