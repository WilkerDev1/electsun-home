/**
 * Cuándo estuvo conectado cada Link. Se anota en el servidor, con su reloj, al ver que un Link entra o sale: lo que pasó
 * antes de empezar a anotar no se sabe, y no cuenta ni a favor ni en contra.
 */
import { and, desc, eq, gt, gte, isNull, or } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { cubos, linkCortes, links } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { calculado, falta } from '../dominio/dato.ts'

const DIA = 86_400_000
export const VENTANA_DIAS = 30
/** Menos que esto es un parpadeo al reconectar, no un corte que enseñar. */
const PARPADEO_MS = 60_000
/** Los que se devuelven; el total va aparte. */
const MAX_CORTES = 50
/** Con menos de una hora anotada, un porcentaje no dice nada. */
const MINIMO_MS = 3_600_000

type Link = typeof links.$inferSelect

export async function anotarConexion(ctx: Ctx, l: Pick<Link, 'linkId' | 'sistemaId'>, enLinea: boolean, cuando = ctx.ahora()): Promise<void> {
  if (!l.sistemaId) return
  if (enLinea) {
    await ctx.bd.update(linkCortes).set({ hasta: cuando }).where(and(eq(linkCortes.linkId, l.linkId), isNull(linkCortes.hasta)))
    await ctx.bd.update(links).set({ registradoDesde: cuando }).where(and(eq(links.linkId, l.linkId), isNull(links.registradoDesde)))
  } else {
    // Ya abierto: el corte sigue siendo el mismo.
    await ctx.bd.insert(linkCortes).values({ linkId: l.linkId, sistemaId: l.sistemaId, desde: cuando }).onConflictDoNothing()
  }
}

const suyos = (l: Link, desde?: Date) => and(
  eq(linkCortes.linkId, l.linkId), eq(linkCortes.sistemaId, l.sistemaId!), desde && or(isNull(linkCortes.hasta), gt(linkCortes.hasta, desde)),
)

/** Un Link que pierde al servidor vuelve solo antes de esto. Mientras, su silencio no dice nada de su wifi. */
const VOLVER_MS = 3 * 60_000

type Estar = { desde: Date | null; volviendo: boolean }
/** Desde cuándo está como está, y si aún está a tiempo de volver solo. */
export async function comoEsta(ctx: Ctx, l: Link): Promise<Estar> {
  if (!l.sistemaId) return { desde: null, volviendo: false }
  const [ultimo] = await ctx.bd.select().from(linkCortes).where(suyos(l)).orderBy(desc(linkCortes.desde)).limit(1)
  return estarSegun(ctx, l, ultimo)
}

/** Lo mismo, con su último corte ya leído. */
export function estarSegun(ctx: Pick<Ctx, 'ahora' | 'arranque'>, l: Link, ultimo: { desde: Date; hasta: Date | null } | undefined): Estar {
  if (l.enLinea) return { desde: ultimo?.hasta ?? l.registradoDesde, volviendo: false }
  const corte = ultimo && !ultimo.hasta ? ultimo.desde : null, desde = corte ?? l.visto ?? l.ultimaLectura
  // Sin corte anotado, quien faltó fue el servidor: se cuenta desde que volvió a atender.
  const falta = corte?.getTime() ?? Math.max(desde?.getTime() ?? 0, ctx.arranque.getTime())
  return { desde, volviendo: ctx.ahora().getTime() - falta < VOLVER_MS }
}

/** La disponibilidad y los cortes de los últimos días, contando solo lo que se ha podido ver. */
export async function disponibilidadDe(ctx: Ctx, l: Link): Promise<Pick<Api.FichaMonitoreo, 'disponibilidad' | 'cortes' | 'totalCortes'>> {
  const ahora = ctx.ahora().getTime()
  const registro = l.registradoDesde?.getTime()
  if (!l.sistemaId || registro === undefined) return { disponibilidad: { fraccion: falta('sin_historia'), desde: null, dias: 0 }, cortes: [], totalCortes: 0 }
  // Lo de antes de llegar a este sistema es de otra casa.
  const desde = Math.max(ahora - VENTANA_DIAS * DIA, registro, l.vinculado?.getTime() ?? 0)
  const filas = await ctx.bd.select().from(linkCortes).where(suyos(l, new Date(desde))).orderBy(desc(linkCortes.desde))
  let fuera = 0
  const cortes: Api.Corte[] = []
  // Lo medido durante un corte y llegado después dice que el Link siguió encendido y leyendo: faltó internet.
  const medidos = await ctx.bd.select({ ts: cubos.ts, tarde: cubos.tarde }).from(cubos).where(and(eq(cubos.sistemaId, l.sistemaId), gte(cubos.ts, new Date(desde))))
  const llegoDespues = (de: number, hasta: number) => {
    const dentro = medidos.filter((c) => c.ts.getTime() >= de && c.ts.getTime() < hasta)
    return dentro.some((c) => c.tarde) ? true : dentro.some((c) => c.tarde === null) ? undefined : false
  }
  for (const c of filas) {
    const inicio = Math.max(c.desde.getTime(), desde), fin = Math.min(c.hasta?.getTime() ?? ahora, ahora)
    if (fin <= inicio) continue
    fuera += fin - inicio
    if (!c.hasta || fin - c.desde.getTime() >= PARPADEO_MS) {
      cortes.push({
        desde: c.desde.toISOString(), hasta: c.hasta?.toISOString() ?? null, minutos: Math.round((fin - c.desde.getTime()) / 60_000),
        // Mientras siga fuera no puede haber llegado nada.
        llegoDespues: c.hasta ? llegoDespues(c.desde.getTime(), fin) : undefined,
      })
    }
  }
  // Si el reloj del servidor retrocede, el registro queda por delante de ahora: aún no hay historia, pero la ficha sale.
  const total = Math.max(0, ahora - desde)
  return {
    disponibilidad: {
      fraccion: total < MINIMO_MS ? falta('sin_historia') : calculado(Math.max(0, 1 - fuera / total), 'sin_historia', 4),
      desde: new Date(desde).toISOString(), dias: Math.round((total / DIA) * 10) / 10,
    },
    cortes: cortes.slice(0, MAX_CORTES), totalCortes: cortes.length,
  }
}
