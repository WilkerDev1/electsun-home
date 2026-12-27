/**
 * Con varios inversores, cada string y cada inversor frente a los que son iguales. Uno flojo no se ve en el total: se ve al lado de
 * los demás, a la misma hora.
 */
import { and, asc, eq, gte, isNotNull } from 'drizzle-orm'
import { cubosInversor, sistemas } from '../bd/esquema.ts'
import { abiertos, abrirDeUno, alertasActivas, cerrarDeUno, nombresDeInversores, sinRepisar } from '../alertas.ts'
import type { Ctx } from '../contexto.ts'
import { entradasDe, INVERSOR_FLOJO, STRING_FLOJO, type Entrada } from '../dominio/entradas.ts'
import { mediana } from '../dominio/dato.ts'
import { perfilDe } from './equipos.ts'
import { origenActual } from './historia.ts'
import { plantaDe } from './planta.ts'

const HORA = 3_600_000
/** Cuándo es flojo. Se abre en un umbral y se cierra en otro, para que no entre y salga. */
export const FLOJO = {
  abre: -0.15, cierra: -0.1,
  /** Lo que se mira hacia atrás, y los tramos de cinco minutos con sol que hacen falta: tres horas. */
  dias: 3, tramos: 36,
  /** Con menos de esta parte de su potencia hay poco sol, y mandan las sombras del horizonte. */
  sol: 0.2,
  /** Con cuántos se compara, al menos: frente a uno solo no se sabe cuál de los dos es. */
  iguales: 2,
}

/** Vatios de una entrada: los que dice o su tensión por su corriente. */
export const vatiosDe = (m: Record<string, number>, mppt: number): number | null => {
  const p = m[`pv.${mppt}.potencia`], v = m[`pv.${mppt}.tension`], a = m[`pv.${mppt}.corriente`]
  return p ?? (v === undefined || a === undefined ? null : v * a)
}

/** Lo que da cada uno por vatio puesto frente a la mediana de los demás de su grupo, solo donde a la vez hay sol y con quién comparar. */
export function frenteAIguales(quienes: { grupo: string; wp: number }[], tramos: (number | null)[][]): { diferencia: number; tramos: number }[] {
  const x = quienes.map(() => ({ dado: 0, debido: 0, n: 0 }))
  for (const w of tramos) {
    for (const [i, q] of quienes.entries()) {
      if (w[i] === null || w[i] === undefined) continue
      const otros = quienes.flatMap((o, j) => (j !== i && o.grupo === q.grupo && typeof w[j] === 'number' ? [w[j]! / o.wp] : []))
      if (otros.length < FLOJO.iguales) continue
      const m = mediana(otros)
      if (m < FLOJO.sol) continue
      x[i]!.dado += w[i]! / q.wp; x[i]!.debido += m; x[i]!.n++
    }
  }
  return x.map((y) => ({ diferencia: y.debido ? Math.round((y.dado / y.debido - 1) * 1000) / 1000 : 0, tramos: y.n }))
}

/** Sin saber hacia dónde miran, uno puede dar menos sin que le pase nada. */
const conRumbo = (s: { azimut: number | null; inclinacion: number | null; wp: number }) => s.azimut !== null && s.inclinacion !== null && s.wp > 0

export async function compararIguales(ctx: Ctx, sistemaId: string): Promise<void> {
  const p = await plantaDe(ctx, sistemaId)
  if (p.inversores.length < 2) return
  const perfil = await perfilDe(ctx, sistemaId), quien = new Map(nombresDeInversores(p).map((i) => [i.inversorId, i])), activas = await alertasActivas(ctx, sistemaId)
  // El que está caído tiene su aviso: aquí ni se juzga ni sirve de medida.
  const caidos = new Set(activas.filter((a) => a.codigo !== STRING_FLOJO).flatMap((a) => abiertos(a)?.flatMap((x) => x.strings.map((s) => s.id)) ?? []))
  const E = entradasDe(perfil).filter((e) => e.inversorId && !e.ids.some((id) => caidos.has(id)) && perfil.strings.filter((s) => e.ids.includes(s.id)).every(conRumbo))
  const ahora = ctx.ahora(), origen = await origenActual(ctx, sistemaId), desde = new Date(ahora.getTime() - FLOJO.dias * 24 * HORA)
  if (!origen) return
  const filas = await ctx.bd.select({ ts: cubosInversor.ts, puesto: cubosInversor.puesto, pv: cubosInversor.pv, medidas: cubosInversor.medidas }).from(cubosInversor)
    .where(and(eq(cubosInversor.sistemaId, sistemaId), eq(cubosInversor.origen, origen), gte(cubosInversor.ts, desde))).orderBy(asc(cubosInversor.ts))
  const T = [...Map.groupBy(filas, (f) => f.ts.getTime()).values()].map((L) => new Map(L.map((f) => [f.puesto, f])))
  const deEntrada = (t: (typeof T)[number], e: Entrada) => { const f = t.get(quien.get(e.inversorId!)!.puesto); return f ? vatiosDe(f.medidas, e.mppt) : null }

  const porEntrada = frenteAIguales(E, T.map((t) => E.map((e) => deEntrada(t, e))))
  // De los que no dan sus entradas por separado se compara lo del inversor entero, si todos sus strings miran a donde los del otro.
  const I = [...quien.values()].flatMap((q) => {
    const S = perfil.strings.filter((s) => s.inversorId === q.inversorId)
    if (!S.length || !S.every(conRumbo) || S.some((s) => caidos.has(s.id))) return []
    return [{ ...q, wp: S.reduce((a, s) => a + s.wp, 0), grupo: [...new Set(S.map((s) => `${s.azimut}/${s.inclinacion}`))].sort().join('+') }]
  })
  const enteros = frenteAIguales(I, T.map((t) => I.map((i) => t.get(i.puesto)?.pv ?? null)))

  const abierto = (codigo: string, id: string) => abiertos(activas.find((a) => a.codigo === codigo) ?? { afectados: null })?.find((x) => x.inversorId === id)
  const primero = filas[0]?.ts ?? ahora
  for (const q of quien.values()) {
    const suyas = E.flatMap((e, k) => (e.inversorId === q.inversorId && porEntrada[k]!.tramos >= FLOJO.tramos ? [{ e, ...porEntrada[k]! }] : []))
    const k = I.findIndex((i) => i.inversorId === q.inversorId), entero = k >= 0 && enteros[k]!.tramos >= FLOJO.tramos ? enteros[k]! : null
    if (!suyas.length && !entero) continue
    const antes = { string: abierto(STRING_FLOJO, q.inversorId), inversor: abierto(INVERSOR_FLOJO, q.inversorId) }
    const flojas = suyas.filter((x) => x.diferencia <= (antes.inversor || x.e.ids.some((id) => antes.string?.strings.some((s) => s.id === id)) ? FLOJO.cierra : FLOJO.abre))
    // Si es medio inversor o más, no son sus strings: es él, o algo que comparten.
    const deEl = suyas.length > 1 ? flojas.length * 2 >= suyas.length : !!entero && entero.diferencia <= (antes.inversor ? FLOJO.cierra : FLOJO.abre)
    const abrir = async (codigo: string, x: { diferencia: number; tramos: number }, S: { id: string; nombre: string }[] = []) => abrirDeUno(ctx, sistemaId, { ...q, strings: S, diferencia: x.diferencia }, {
      codigo, clase: 'equipo', gravedad: 'aviso', asunto: 'aviso_equipo', accion: 'ninguna', tecnico: `${Math.round(x.diferencia * 100)} % en ${x.tramos} tramos con sol de los últimos ${FLOJO.dias} días`,
    }, await sinRepisar(ctx, sistemaId, codigo, primero, ahora))
    const peor = <X extends { diferencia: number }>(L: X[]) => L.reduce((a, b) => (b.diferencia < a.diferencia ? b : a))
    if (deEl) await abrir(INVERSOR_FLOJO, entero ?? peor(flojas))
    else if (antes.inversor) await cerrarDeUno(ctx, sistemaId, q.inversorId, INVERSOR_FLOJO, ahora)
    if (!deEl && flojas.length) await abrir(STRING_FLOJO, peor(flojas), flojas.flatMap(({ e }) => perfil.strings.filter((s) => e.ids.includes(s.id)).map(({ id, nombre }) => ({ id, nombre }))))
    else if (antes.string) await cerrarDeUno(ctx, sistemaId, q.inversorId, STRING_FLOJO, ahora)
  }
}

/** Una vez por hora basta: lo que se busca se ve en días. */
const vistos = new WeakMap<Ctx, Map<string, number>>()
export async function compararATiempo(ctx: Ctx): Promise<void> {
  const cuando = vistos.get(ctx) ?? new Map<string, number>(), ahora = ctx.ahora().getTime()
  vistos.set(ctx, cuando)
  for (const { id } of await ctx.bd.select({ id: sistemas.id }).from(sistemas).where(isNotNull(sistemas.variosDesde))) {
    if (Math.abs(ahora - (cuando.get(id) ?? -Infinity)) < HORA) continue
    cuando.set(id, ahora)
    await compararIguales(ctx, id)
  }
}
