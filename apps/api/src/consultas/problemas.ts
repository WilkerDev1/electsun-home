/** Lo que la gente de Electsun cuenta desde la app cuando algo va mal. */
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { and, count, desc, eq, gt, isNotNull, isNull, sql } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { problemas, sistemas, visitas } from '../bd/esquema.ts'
import { ErrorHttp, noExiste, type Ctx } from '../contexto.ts'
import { guardarFoto } from '../fotos.ts'
import type { Quien } from './sistemas.ts'

/** Los que caben en una hora, por persona. */
export const POR_HORA = 20

const yaEsta = async (ctx: Ctx, u: Quien, id: string) => {
  const [p] = await ctx.bd.select({ de: problemas.usuarioId }).from(problemas).where(eq(problemas.id, id))
  if (p && p.de !== u.id) throw new ErrorHttp(409, 'ya_existe', 'Ya hay uno con ese identificador.')
  return !!p
}

export async function contarProblema(ctx: Ctx, u: Quien, n: Api.NuevoProblema, foto: Buffer | undefined): Promise<{ id: string }> {
  const { clienteId: id, cuando, ...x } = n
  // El repetido no gasta cupo: su respuesta se perdió y el aparato tiene que poder darlo por enviado.
  if (await yaEsta(ctx, u, id)) return { id }
  const ahora = ctx.ahora()
  const [{ van } = { van: 0 }] = await ctx.bd.select({ van: count() }).from(problemas).where(and(eq(problemas.usuarioId, u.id), gt(problemas.recibido, new Date(ahora.getTime() - 3_600_000))))
  if (van >= POR_HORA) throw new ErrorHttp(429, 'demasiados_problemas', 'Ya van muchos en una hora. Este sale más tarde.')
  const guardada = foto ? await guardarFoto(ctx.config.datos, foto, 'problemas') : null
  const [puesto] = await ctx.bd.insert(problemas).values({
    id, usuarioId: u.id, quien: u.nombre, rol: u.rol as Api.ProblemaContado['rol'], ...x,
    cuando: new Date(Math.min(ahora.getTime(), Date.parse(cuando))), recibido: ahora, ...guardada,
  }).onConflictDoNothing().returning({ id: problemas.id })
  // Dos a la vez: gana el primero y la foto de sobra se borra.
  if (!puesto) {
    if (guardada) await rm(join(ctx.config.datos, 'problemas', guardada.archivo), { force: true })
    await yaEsta(ctx, u, id)
  }
  return { id }
}

/** Con el sistema que se miraba, o el de la visita. */
const filas = (ctx: Ctx) => ctx.bd.select({ p: problemas, sistema: sistemas.nombre }).from(problemas)
  .leftJoin(visitas, eq(visitas.id, problemas.visitaId))
  .leftJoin(sistemas, eq(sistemas.id, sql`coalesce(${problemas.sistemaId}, ${visitas.sistemaId})`))

const problemaApi = ({ p, sistema }: { p: typeof problemas.$inferSelect; sistema: string | null }): Api.ProblemaContado => ({
  id: p.id, quien: p.quien, rol: p.rol, texto: p.texto, pantalla: p.pantalla, sistemaId: p.sistemaId, sistema, visitaId: p.visitaId,
  cuando: p.cuando.toISOString(), aparato: p.aparato, errores: p.errores, foto: p.archivo ? `/api/problemas/${p.id}/foto` : null,
  arreglado: p.arreglado ? { cuando: p.arreglado.toISOString(), quien: p.arregladoPor ?? '' } : null,
})

export async function listaProblemas(ctx: Ctx, q: { estado: 'abiertos' | 'arreglados'; pagina: number; porPagina: number }): Promise<Api.PaginaProblemas> {
  const de = q.estado === 'abiertos' ? isNull(problemas.arreglado) : isNotNull(problemas.arreglado)
  const cuantos = async (donde: typeof de) => (await ctx.bd.select({ n: count() }).from(problemas).where(donde))[0]!.n
  const [L, totalFilas, quedan] = await Promise.all([
    filas(ctx).where(de).orderBy(desc(problemas.cuando), desc(problemas.recibido), desc(problemas.id)).limit(q.porPagina).offset((q.pagina - 1) * q.porPagina),
    cuantos(de), cuantos(isNull(problemas.arreglado)),
  ])
  return { filas: L.map(problemaApi), totalFilas, pagina: q.pagina, porPagina: q.porPagina, quedan }
}

/** Marcado dos veces, se queda con quien lo marcó primero. */
export async function marcarProblema(ctx: Ctx, u: Quien, id: string, arreglado: boolean): Promise<Api.ProblemaContado> {
  await ctx.bd.update(problemas).set(arreglado ? { arreglado: ctx.ahora(), arregladoPor: u.nombre } : { arreglado: null, arregladoPor: null })
    .where(and(eq(problemas.id, id), arreglado ? isNull(problemas.arreglado) : isNotNull(problemas.arreglado)))
  const [f] = await filas(ctx).where(eq(problemas.id, id))
  if (!f) throw noExiste()
  return problemaApi(f)
}
