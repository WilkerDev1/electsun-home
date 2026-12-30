/** Lo que la oficina puede deshacer mientras esté reciente, con quién lo hizo y quién lo deshizo. */
import { and, desc, eq, inArray, isNull } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { cotizaciones, registro } from '../bd/esquema.ts'
import { ErrorHttp, type Ctx } from '../contexto.ts'
import type { Quien } from './sistemas.ts'

const PLAZO_MS = 24 * 3_600_000
type Que = (typeof registro.$inferSelect)['que']
const CONTRARIO = { cobro: 'cobro_deshecho', atendida: 'atendida_deshecha', enviada: 'envio_deshecho', respuesta: 'respuesta_deshecha' } as const satisfies Partial<Record<Que, Que>>

const hastaDe = (cuando: Date) => new Date(cuando.getTime() + PLAZO_MS).toISOString()

/** Va en la misma transacción que el cambio: o los dos, o ninguno. Devuelve hasta cuándo se puede deshacer. */
export async function apuntar(tx: Ctx, u: Quien, que: Que, de: string, antes?: Record<string, unknown>): Promise<string> {
  const cuando = tx.ahora()
  await tx.bd.insert(registro).values({ que, de, cuando, quien: u.nombre, antes: antes ?? null })
  return hastaDe(cuando)
}

/** De cada uno, lo último que se le apuntó: el hacerlo o el deshacerlo. */
export async function ultimoApunte(tx: Ctx, que: keyof typeof CONTRARIO, de: string[]): Promise<Map<string, typeof registro.$inferSelect>> {
  if (!de.length) return new Map()
  const filas = await tx.bd.selectDistinctOn([registro.de]).from(registro).where(and(inArray(registro.de, de), inArray(registro.que, [que, CONTRARIO[que]]))).orderBy(registro.de, desc(registro.id))
  return new Map(filas.map((x) => [x.de, x]))
}

/** ¿Lo último fue hacerlo, y está a tiempo? De lo de antes de apuntarlo no se sabe cuándo fue ni cómo estaba. */
export const enPlazo = (x: typeof registro.$inferSelect | undefined, que: keyof typeof CONTRARIO, ahora: Date): x is typeof registro.$inferSelect =>
  !!x && x.que === que && ahora.getTime() - x.cuando.getTime() <= PLAZO_MS
/** De lo que aún se puede deshacer, hasta cuándo. `vale`: lo que además tiene que cumplir lo apuntado. */
export async function plazosDe(tx: Ctx, que: keyof typeof CONTRARIO, de: string[], vale: (id: string, antes: Record<string, unknown>) => boolean = () => true): Promise<Map<string, string>> {
  const ahora = tx.ahora()
  return new Map([...await ultimoApunte(tx, que, de)].flatMap(([id, x]) => (enPlazo(x, que, ahora) && vale(id, x.antes ?? {}) ? [[id, hastaDe(x.cuando)] as const] : [])))
}
export const FUERA_DE_PLAZO = 'Ya no se puede deshacer: solo durante las primeras 24 horas.'

/**
 * Cómo estaba antes de lo último que se le hizo, si todavía se puede deshacer; y deja apuntado quién lo deshace. Con la fila ya tomada.
 * `hasta`: el plazo de lo que se quiere deshacer, para no llevarse lo que otro hizo después.
 */
export async function deshacer(tx: Ctx, u: Quien, que: keyof typeof CONTRARIO, de: string, { nota, hasta }: { nota?: Record<string, unknown>; hasta?: string } = {}): Promise<Record<string, unknown>> {
  const x = (await ultimoApunte(tx, que, [de])).get(de)
  if (!enPlazo(x, que, tx.ahora())) throw new ErrorHttp(409, 'fuera_de_plazo', FUERA_DE_PLAZO)
  if (hasta && Date.parse(hasta) !== x.cuando.getTime() + PLAZO_MS) throw new ErrorHttp(409, 'ya_cambio', 'Alguien lo cambió mientras tanto.')
  await apuntar(tx, u, CONTRARIO[que], de, nota)
  return x.antes ?? {}
}

/** Lo que se le ha entregado a un cliente en su app. Que lo haya abierto lo dice ella, aparte. Las demás cuentas no cuentan. */
export async function anotarEntregas(ctx: Ctx, u: Quien, filas: Pick<typeof cotizaciones.$inferSelect, 'id' | 'estado' | 'entregada'>[]): Promise<void> {
  // Que lo mire otro no es que se le haya entregado, ni que lo pida su reloj, que no las enseña.
  if (u.rol !== 'cliente' || u.solo || u.reloj) return
  const nuevas = filas.filter((f) => f.estado === 'enviada' && !f.entregada).map((f) => f.id)
  if (nuevas.length) await ctx.bd.update(cotizaciones).set({ entregada: ctx.ahora() }).where(and(inArray(cotizaciones.id, nuevas), eq(cotizaciones.estado, 'enviada'), isNull(cotizaciones.entregada)))
}

/** Lo de una cotización que solo se le dice a la oficina. */
export const deOficina = (c: typeof cotizaciones.$inferSelect) => ({ seguimiento: seguimientoDe(c), ...(c.anotada && { anotada: c.anotada }) })

/** Para la oficina. De las enviadas antes de anotarlo solo se dice algo cuando consta. */
function seguimientoDe(c: Pick<typeof cotizaciones.$inferSelect, 'estado' | 'seguida' | 'entregada' | 'vista'>): Api.Seguimiento | null {
  if (c.estado === 'borrador' || !(c.seguida || c.entregada || c.vista)) return null
  return { entregada: c.entregada?.toISOString() ?? null, vista: c.vista?.toISOString() ?? null }
}
