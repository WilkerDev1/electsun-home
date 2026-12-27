/** Los Links de un sistema. Lo corriente es uno; con varios inversores, uno por cada uno, o uno que los lee por turnos. */
import { and, asc, eq, notInArray, sql, type SQL } from 'drizzle-orm'
import { linkCanales, linkInversores, links } from '../bd/esquema.ts'
import { ErrorHttp, type Ctx } from '../contexto.ts'

export type Link = typeof links.$inferSelect

/** El primero que se vinculó, delante. */
export const linksDe = (ctx: Ctx, sistemaId: string): Promise<Link[]> =>
  ctx.bd.select().from(links).where(eq(links.sistemaId, sistemaId)).orderBy(asc(links.vinculado), asc(links.linkId))

/**
 * Un inversor que se lee: el de un Link o, si el Link lee varios en el mismo cable, cada uno de ellos, con lo que ese contestó
 * y su última lectura. `canal`: su dirección Modbus; cero, el único.
 */
export interface Lector { link: Link; canal: number; inversorId: string | null }
export async function lectores(ctx: Ctx, de: SQL | undefined): Promise<Lector[]> {
  const filas = await ctx.bd.select({ link: links, canal: linkCanales, inversorId: linkInversores.inversorId }).from(links)
    .leftJoin(linkCanales, eq(linkCanales.linkId, links.linkId))
    .leftJoin(linkInversores, and(eq(linkInversores.linkId, links.linkId), eq(linkInversores.canal, sql`coalesce(${linkCanales.canal}, 0)`)))
    .where(de).orderBy(asc(links.vinculado), asc(links.linkId), asc(linkCanales.canal))
  return filas.map(({ link, canal, inversorId }) => ({ link: canal ? { ...link, equipo: canal.equipo, ultimaLectura: canal.ultimaLectura } : link, canal: canal?.canal ?? 0, inversorId }))
}

/** El Link dice qué direcciones lee ahora. Lo que se sabía de las que ya no lee deja de valer; verdadero si algo cambió. */
export async function ponerCanales(ctx: Ctx, l: Link, ids: number[]): Promise<boolean> {
  const antes = (await ctx.bd.select({ canal: linkCanales.canal }).from(linkCanales).where(eq(linkCanales.linkId, l.linkId))).map((x) => x.canal)
  if (ids.length === antes.length && ids.every((x) => antes.includes(x))) return false
  await ctx.bd.transaction(async (tx) => {
    await tx.delete(linkCanales).where(and(eq(linkCanales.linkId, l.linkId), ids.length ? notInArray(linkCanales.canal, ids) : undefined))
    if (ids.length) await tx.insert(linkCanales).values(ids.map((canal) => ({ linkId: l.linkId, canal }))).onConflictDoNothing()
    const puestos = (await tx.select({ canal: linkInversores.canal }).from(linkInversores).where(eq(linkInversores.linkId, l.linkId)).orderBy(asc(linkInversores.canal))).map((x) => x.canal)
    // Lo que se sabía no se pierde al pasar de leer uno a varios, ni al revés.
    const [de, a] = ids.length ? [puestos.includes(0) ? 0 : null, ids.includes(l.equipo?.puerto?.idModbus ?? 0) && !puestos.includes(l.equipo!.puerto!.idModbus) ? l.equipo!.puerto!.idModbus : null] : [puestos[0] ?? null, 0]
    if (de !== null && a !== null && de !== a) await tx.update(linkInversores).set({ canal: a }).where(and(eq(linkInversores.linkId, l.linkId), eq(linkInversores.canal, de)))
    await tx.delete(linkInversores).where(and(eq(linkInversores.linkId, l.linkId), notInArray(linkInversores.canal, ids.length ? ids : [0])))
  })
  return true
}

/** Todos vistos como uno: hay conexión con que uno la tenga, y la última lectura es la de cualquiera. */
export function comoUno(suyos: Link[]): Link | undefined {
  const [primero, ...mas] = suyos
  if (!primero || !mas.length) return primero
  const conectados = suyos.filter((l) => l.enLinea), de = conectados[0] ?? primero
  const ultima = Math.max(...suyos.map((l) => l.ultimaLectura?.getTime() ?? 0))
  return {
    ...de, vinculado: primero.vinculado, enLinea: conectados.length > 0, ultimaLectura: ultima ? new Date(ultima) : null,
    // Duerme el sistema si duermen todos los que contestan.
    estado: de.estado && { ...de.estado, inversorDormido: conectados.length ? conectados.every((l) => l.estado?.inversorDormido) : de.estado.inversorDormido },
  }
}
export const enlaceDe = async (ctx: Ctx, sistemaId: string) => comoUno(await linksDe(ctx, sistemaId))

/** Uno en concreto: el que se diga, o el único. Con varios hay que decirlo. */
export async function linkElegido(ctx: Ctx, sistemaId: string, linkId?: string): Promise<Link | undefined> {
  const suyos = await linksDe(ctx, sistemaId)
  if (linkId) {
    const l = suyos.find((x) => x.linkId === linkId)
    if (!l) throw new ErrorHttp(404, 'no_existe', 'Ese equipo no es de este sistema.')
    return l
  }
  if (suyos.length > 1) throw new ErrorHttp(400, 'cual_link', 'Hay varios equipos de monitoreo: di cuál.')
  return suyos[0]
}
