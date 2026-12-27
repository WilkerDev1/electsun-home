/** La energía de un sistema desde su primera lectura, lo que evitó, y lo mismo de toda la empresa. */
import { and, eq, inArray, sql } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { diarios, ultimos } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { redondo } from '../dominio/dato.ts'
import { sumarTotales } from '../dominio/energia.ts'
import { huella } from '../dominio/huella.ts'
import { diaLocal, inicioDia, sumarDias, sumarMeses, ZONA } from '../dominio/tiempo.ts'
import { consolidar, consolidarDia, diasConMezcla, origenActual } from './historia.ts'
import { sistemasDe, type Quien, type Sistema } from './sistemas.ts'

/** Con más meses que estos, las barras son de años. */
const MESES_JUNTOS = 36
/** Los días de los que sale el ritmo de la empresa, y cuántos leídos hacen falta para saber el de un sistema. */
const DIAS_RITMO = 30, DIAS_BASTAN = 7
/** Con el ritmo de menos sistemas que estos, de los que cuentan, no se dice ninguno. */
const PARTE_BASTA = 0.8

/**
 * Lo producido desde siempre. El contador del inversor sabe lo de antes de que se le leyera; pero si lo cambiaron, empezó
 * de cero, y entonces manda lo que se fue sumando.
 */
const desdeSiempre = (contador: number | null, sumado: number | null): number | null => (contador === null && sumado === null ? null : Math.max(contador ?? 0, sumado ?? 0))

export async function energiaTotal(ctx: Ctx, s: Sistema): Promise<Api.EnergiaTotal> {
  const zona = s.zonaHoraria, hoy = diaLocal(ctx.ahora(), zona)
  await consolidar(ctx, s.id)
  await consolidarDia(ctx, s.id, hoy)
  const origen = await origenActual(ctx, s.id)
  const filas = (await diasConMezcla(ctx, s, null, hoy)).filter((d) => d.origen === origen)
  const [u] = await ctx.bd.select({ valores: ultimos.valores }).from(ultimos).where(eq(ultimos.sistemaId, s.id))
  const cuenta = (k: string) => { const v = Number(u?.valores[`energia.total.${k}`]?.[0] ?? NaN); return Number.isFinite(v) ? redondo(v) : null }
  const contador = { pv: cuenta('pv'), importada: cuenta('importada'), exportada: cuenta('exportada'), cargaBateria: cuenta('cargaBateria'), descargaBateria: cuenta('descargaBateria') }

  const desde = filas.reduce<string | null>((a, f) => (a === null || f.dia < a ? f.dia : a), null), mes = `${hoy.slice(0, 7)}-01`
  const meses: string[] = []
  if (desde) for (let m = `${desde.slice(0, 7)}-01`; m <= mes; m = sumarMeses(m, 1)) meses.push(m)
  const cada = meses.length > MESES_JUNTOS ? 'anio' as const : 'mes' as const, largo = cada === 'anio' ? 4 : 7
  const de = Map.groupBy(filas, (f) => f.dia.slice(0, largo)), claves = [...new Set(meses.map((m) => m.slice(0, largo)))]
  const producido = desdeSiempre(contador.pv, filas.length ? sumarTotales(filas, null).totales.pv : null)
  return {
    desde, origen: filas.length ? origen : null, cada,
    puntos: claves.map((k) => {
      const { totales: t } = sumarTotales(de.get(k) ?? [], null)
      return {
        ts: inicioDia(cada === 'anio' ? `${k}-01-01` : `${k}-01`, zona).toISOString(),
        pv: t.pv, carga: t.carga, cargaCalculada: t.cargaCalculada, importada: t.importada, exportada: t.exportada, cargaBateria: t.cargaBateria, descargaBateria: t.descargaBateria,
        ...(t.van?.pv && { van: { pv: t.van.pv } }), ...(t.diasIncompletos && { diasIncompletos: t.diasIncompletos }),
        ...(t.pvEstimado && { pvEstimado: true }), ...(t.bateriaEstimada && { bateriaEstimada: true }),
      }
    }),
    contador: Object.values(contador).some((v) => v !== null) ? contador : null,
    huella: producido === null ? null : huella(producido),
  }
}

/** Todos los sistemas juntos, en una consulta: pueden ser cientos con años de días. */
export async function hitosEmpresa(ctx: Ctx, u: Quien): Promise<Api.HitosEmpresa> {
  const ids = (await sistemasDe(ctx, u)).map((s) => s.id), hoy = diaLocal(ctx.ahora(), ZONA)
  if (!ids.length) return { desde: null, sistemas: 0, sinDato: 0, huella: null, porDiaKwh: null }
  const reciente = sql`${diarios.dia} >= ${sumarDias(hoy, -DIAS_RITMO)}::date and ${diarios.dia} < ${hoy}::date`
  const kwh = sql`coalesce(${diarios.pv}, (${diarios.van}->'pv'->>'valor')::float8)`
  const filas = await ctx.bd.select({
    id: ultimos.sistemaId, contador: sql<number | null>`max((${ultimos.valores}->'energia.total.pv'->>0)::float8)`,
    sumado: sql<number | null>`sum(${kwh})`, desde: sql<string | null>`min(${diarios.dia})::text`,
    // La media de los días enteros que se leyeron: el que no, no es un día sin sol. `count` y `avg` se saltan los nulos.
    ritmo: sql<number | null>`avg(${diarios.pv}) filter (where ${reciente})`, leidos: sql<number>`(count(${diarios.pv}) filter (where ${reciente}))::int`,
  }).from(ultimos).leftJoin(diarios, and(eq(diarios.sistemaId, ultimos.sistemaId), eq(diarios.origen, ultimos.origen)))
    .where(inArray(ultimos.sistemaId, ids)).groupBy(ultimos.sistemaId)
  const con = filas.map((f) => ({ ...f, kwh: desdeSiempre(f.contador, f.sumado) })).filter((f) => f.kwh !== null)
  const van = con.filter((f) => f.ritmo !== null && f.leidos >= DIAS_BASTAN), ritmo = van.length >= con.length * PARTE_BASTA ? van.reduce((a, f) => a + f.ritmo!, 0) : 0
  return {
    desde: filas.reduce<string | null>((a, f) => (f.desde && (a === null || f.desde < a) ? f.desde : a), null),
    sistemas: con.length, sinDato: ids.length - con.length,
    huella: con.length ? huella(con.reduce((a, f) => a + f.kwh!, 0)) : null,
    porDiaKwh: ritmo > 0 ? redondo(ritmo) : null,
  }
}
