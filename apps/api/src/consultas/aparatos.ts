/**
 * Los teléfonos a los que se avisa: uno por sesión. La ficha de envío es como una llave: entra, se guarda y no sale en ninguna
 * respuesta ni registro, tampoco en el error de la base, que repite lo que se le mandó. Sin ficha, el teléfono pregunta él.
 */
import { and, desc, eq, gt, inArray, isNull, ne, notInArray, sql } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { aparatos, sesiones, usuarios } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'

/** Por persona: más serían teléfonos que ya no usa. */
const APARATOS = 10

async function sinFichas<T>(hacer: () => Promise<T>): Promise<T> {
  try { return await hacer() } catch (e) {
    throw new Error(`no se pudo guardar el aparato (${(e as { cause?: { code?: string } }).cause?.code ?? 'base'})`)
  }
}

export const apuntarAparato = (ctx: Ctx, usuarioId: string, sesion: string, d: Api.EntradaAparato): Promise<void> => sinFichas(() => ctx.bd.transaction(async (tx) => {
  // La ficha es de quien entró el último.
  if (d.ficha) await tx.delete(aparatos).where(and(eq(aparatos.ficha, d.ficha), ne(aparatos.sesion, sesion)))
  // La misma sesión es el mismo teléfono, que la cambió, la trae ahora o se quedó sin ella.
  const fila = { usuarioId, ficha: d.ficha, plataforma: d.plataforma, puesto: ctx.ahora() }
  await tx.insert(aparatos).values({ sesion, ...fila }).onConflictDoUpdate({ target: aparatos.sesion, set: fila })
  const quedan = tx.select({ s: aparatos.sesion }).from(aparatos).where(eq(aparatos.usuarioId, usuarioId)).orderBy(desc(aparatos.puesto)).limit(APARATOS)
  await tx.delete(aparatos).where(and(eq(aparatos.usuarioId, usuarioId), notInArray(aparatos.sesion, quedan)))
}))

/** Después de cerrar sesiones: el teléfono que entró con una de ellas se olvida. */
export const sinSesion = async (ctx: Ctx): Promise<void> => void (await ctx.bd.delete(aparatos)
  .where(sql`not exists (select 1 from ${sesiones} where ${sesiones.tokenHash} = ${aparatos.sesion})`))

export interface Aparato { ficha: string | null; sesion: string; usuarioId: string; rol: Api.Rol; clienteId: string | null }

/** A los que se avisa ahora, tengan ficha o no: con su sesión viva, sin vencer, y la cuenta con acceso. `de`: solo de uno. */
export const aparatosVivos = (ctx: Ctx, de?: string): Promise<Aparato[]> => ctx.bd
  .select({ ficha: aparatos.ficha, sesion: aparatos.sesion, usuarioId: aparatos.usuarioId, rol: usuarios.rol, clienteId: usuarios.clienteId }).from(aparatos)
  .innerJoin(sesiones, and(eq(sesiones.tokenHash, aparatos.sesion), eq(sesiones.usuarioId, aparatos.usuarioId), gt(sesiones.vence, ctx.ahora())))
  .innerJoin(usuarios, and(eq(usuarios.id, aparatos.usuarioId), isNull(usuarios.sinAcceso)))
  .where(de ? eq(aparatos.usuarioId, de) : undefined)

/** Las que el mensajero dice que ya no existen. */
export const olvidarFichas = (ctx: Ctx, fichas: string[]): Promise<void> => sinFichas(async () => {
  if (fichas.length) await ctx.bd.delete(aparatos).where(inArray(aparatos.ficha, fichas))
})
