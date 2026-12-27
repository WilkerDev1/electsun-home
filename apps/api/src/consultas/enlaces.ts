/** Los Links de un sistema. Lo corriente es uno; con varios inversores, uno por cada uno. */
import { asc, eq } from 'drizzle-orm'
import { links } from '../bd/esquema.ts'
import { ErrorHttp, type Ctx } from '../contexto.ts'

export type Link = typeof links.$inferSelect

/** El primero que se vinculó, delante. */
export const linksDe = (ctx: Ctx, sistemaId: string): Promise<Link[]> =>
  ctx.bd.select().from(links).where(eq(links.sistemaId, sistemaId)).orderBy(asc(links.vinculado), asc(links.linkId))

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
