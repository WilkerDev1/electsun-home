/** Las entradas de paneles que han dejado de dar corriente. Lo usan la regla que abre el aviso y la ficha que lo prueba. */
import { and, eq, isNotNull, lt, sql } from 'drizzle-orm'
import { diarios, sistemas } from '../bd/esquema.ts'
import { corriente, CORRIENTE_VIVA, daAlgo, muertas, TENSION_VIVA } from '../dominio/entradas.ts'
import type { Ctx } from '../contexto.ts'
import { diaLocal, inicioDia } from '../dominio/tiempo.ts'
import { cubosEntre, origenActual } from './historia.ts'
import { plantaDe } from './planta.ts'

const DIA = 86_400_000

/** Con varios, la entrada 1 de cada uno es otra: en lo de la planta no hay medidas por entrada que mirar. */
const conVariosInversores = async (ctx: Ctx, sistemaId: string) => (await plantaDe(ctx, sistemaId)).inversores.length > 1

/** Sin mezclar: lo emulado no dice nada de lo real. */
export async function delOrigen(ctx: Ctx, sistemaId: string, desde: Date, hasta: Date) {
  const origen = await origenActual(ctx, sistemaId)
  return (await cubosEntre(ctx, sistemaId, desde, hasta)).filter((c) => c.origen === origen)
}

/**
 * Las que llevan al menos media hora de sol sin dar corriente mientras otras sí, y siguen así en lo último que se pudo
 * comparar. Los tramos de noche no dicen nada y se saltan.
 */
export async function stringsCaidos(ctx: Ctx, sistemaId: string, mppts: number[], ahora: Date) {
  if (mppts.length < 2 || await conVariosInversores(ctx, sistemaId)) return null
  const conSol = async (ms: number) => (await delOrigen(ctx, sistemaId, new Date(ahora.getTime() - ms), ahora))
    .filter((c) => mppts.some((m) => (corriente(c.medidas, m) ?? 0) >= 2))
  // Más de un día sin nada que comparar: ya no se sabe cómo está. Y casi siempre no hay ninguna caída: no se mira más atrás.
  const ultimo = (await conSol(DIA)).at(-1)
  if (!ultimo || !muertas(ultimo.medidas, mppts).length) return null
  const semana = await conSol(7 * DIA)
  const caidas: number[] = []
  let desde = ultimo.ts
  for (const m of muertas(ultimo.medidas, mppts)) {
    let n = 0, primero = ultimo.ts
    for (let i = semana.length - 1; i >= 0 && muertas(semana[i]!.medidas, mppts).includes(m); i--) { n++; primero = semana[i]!.ts }
    if (n < 6) continue
    caidas.push(m)
    if (primero < desde) desde = primero
  }
  return caidas.length ? { mppts: caidas, desde, ts: ultimo.ts, medidas: ultimo.medidas as Record<string, number> } : null
}

/**
 * Las entradas con strings anotados de las que no ha llegado nada desde la primera lectura, habiendo dado las demás: ni
 * corriente ni la tensión de unos paneles. Mira todos los días guardados y los tramos recientes. Nulo: ninguna, o aún no
 * se sabe (hace falta un día entero, o media hora de sol, en que otra sí diera).
 */
export async function nuncaVistas(ctx: Ctx, sistemaId: string, mppts: number[], ahora: Date): Promise<{ mppts: number[]; conTension: number[]; desde: Date } | null> {
  if (mppts.length < 2 || await conVariosInversores(ctx, sistemaId)) return null
  const [s] = await ctx.bd.select({ zona: sistemas.zonaHoraria }).from(sistemas).where(eq(sistemas.id, sistemaId))
  const origen = await origenActual(ctx, sistemaId)
  if (!s || !origen) return null
  const maximo = (m: number, que: string) => sql`(${diarios.medidas} -> ${`pv.${m}.${que}`} ->> 2)::float`
  const filas = await ctx.bd.select({
    primero: sql<string | null>`min(${diarios.dia})::text`,
    x: sql<Record<string, { a: number | null; v: number | null; n: number }>>`json_build_object(${sql.join(mppts.map((m) => {
      const otras = sql.join(mppts.filter((o) => o !== m).map((o) => maximo(o, 'corriente')), sql`, `)
      return sql`${String(m)}::text, json_build_object('a', max(${maximo(m, 'corriente')}), 'v', max(${maximo(m, 'tension')}), 'n', count(*) filter (where ${maximo(m, 'corriente')} is not null and greatest(${otras}) >= 2))`
    }), sql`, `)})`,
  }).from(diarios).where(and(eq(diarios.sistemaId, sistemaId), eq(diarios.origen, origen), isNotNull(diarios.medidas), lt(diarios.dia, diaLocal(ahora, s.zona))))
  const { primero, x } = filas[0]!
  const cerca = await delOrigen(ctx, sistemaId, new Date(ahora.getTime() - 3 * DIA), new Date(ahora.getTime() + 1))
  const nunca = mppts.filter((m) => {
    const d = x[m]!
    if ((d.a ?? 0) >= CORRIENTE_VIVA || (d.v ?? 0) >= TENSION_VIVA || cerca.some((c) => daAlgo(c.medidas, m))) return false
    return d.n >= 1 || cerca.filter((c) => corriente(c.medidas, m) !== null && mppts.some((o) => (corriente(c.medidas, o) ?? 0) >= 2)).length >= 6
  })
  if (!nunca.length || nunca.length === mppts.length) return null
  const desde = primero ? inicioDia(primero, s.zona) : cerca[0]!.ts
  return { mppts: nunca, conTension: nunca.filter((m) => x[m]!.v !== null || cerca.some((c) => typeof c.medidas[`pv.${m}.tension`] === 'number')), desde }
}
