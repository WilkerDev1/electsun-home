/** Consolidación diaria, series por periodo y limpieza de lo viejo. */
import { and, asc, between, desc, eq, getTableColumns, gt, gte, inArray, isNull, lt, or, sql, type SQL } from 'drizzle-orm'
import { vecesTope, type Api } from '@electsun/contratos'
import { posicionSol } from '@electsun/sol'
import { alertas, climaHoras, crudo, crudoInversor, cubos, cubosInversor, diarios, equipos, escaneos, relevos, saludes, sistemas, ultimos } from '../bd/esquema.ts'
import { episodiosDe } from '../alertas.ts'
import type { Ctx } from '../contexto.ts'
import { columnasDe, conMezcla, CUBO_MS, DIAS_ANTES, destinoDe, REGLA, rehacer, repartir, repartoDe, resumirDia, sumarTotales, type DiaGuardado } from '../dominio/energia.ts'
import { COLUMNAS } from '../dominio/tramo.ts'
import { ALTURA_DESPIERTO, SIN_CALLE_V, situacion } from '../dominio/situacion.ts'
import { ratosDe, RATOS } from '../dominio/ratos.ts'
import { tarifaDe } from '../dominio/tarifa.ts'
import { diaLocal, inicioDia, rangoDias, sumarDias, sumarMeses, ZONA } from '../dominio/tiempo.ts'
import { kwDe, reservaDe } from './equipos.ts'
import { consolidarPlanta, conVarios } from './planta.ts'

const HORA = 3_600_000
type Lugar = { latitud: number; longitud: number }

async function datosDe(ctx: Ctx, sistemaId: string) {
  const [s] = await ctx.bd.select().from(sistemas).where(eq(sistemas.id, sistemaId))
  const E = await ctx.bd.select({ tipo: equipos.tipo, catalogoId: equipos.catalogoId, cantidad: equipos.cantidad }).from(equipos)
    .where(and(eq(equipos.sistemaId, sistemaId), inArray(equipos.tipo, ['bateria', 'inversor']), isNull(equipos.retirado)))
  return { ...s!, conBateria: E.some((e) => e.tipo === 'bateria'), veces: vecesTope(kwDe(E.filter((e) => e.tipo === 'inversor'))) }
}

export const zonaDe = async (ctx: Ctx, sistemaId: string) =>
  (await ctx.bd.select({ z: sistemas.zonaHoraria }).from(sistemas).where(eq(sistemas.id, sistemaId)))[0]!.z

/** Los husos van de cuarto en cuarto de hora: dentro de uno, el día no cambia. */
const CUARTO = 15 * 60_000
/** Por sistema, los cuartos de hora con cubos nuevos que aún no se han vuelto a sumar. */
const pendientes = new WeakMap<Ctx, Map<string, Set<number>>>()
const pendientesDe = (ctx: Ctx, sistemaId: string) => {
  const todos = pendientes.get(ctx) ?? new Map<string, Set<number>>()
  pendientes.set(ctx, todos)
  const suyos = todos.get(sistemaId) ?? new Set<number>()
  todos.set(sistemaId, suyos)
  return suyos
}

/** Se llama con cada lectura: solo anota. De qué día es se mira al sumar, una vez por sistema. */
export function marcarDia(ctx: Ctx, sistemaId: string, ts: Date): void {
  pendientesDe(ctx, sistemaId).add(Math.floor(ts.getTime() / CUARTO))
}

/** Por sistema, los cuartos de hora de hoy que ya sirvieron para cerrar ayer. */
const cerraron = new WeakMap<Ctx, Map<string, { dia: string; cuartos: Set<number> }>>()

async function consolidarSistema(ctx: Ctx, sistemaId: string, cuartos: Set<number>): Promise<void> {
  const [s] = await ctx.bd.select({ zona: sistemas.zonaHoraria }).from(sistemas).where(eq(sistemas.id, sistemaId))
  // Lo borraron con días por sumar.
  if (!s) return
  const dias = new Set<string>(), inicios = new Map<string, number>(), deAhora = Math.floor(ctx.ahora().getTime() / CUARTO), hoy = diaLocal(ctx.ahora(), s.zona)
  const todos = cerraron.get(ctx) ?? new Map<string, { dia: string; cuartos: Set<number> }>()
  cerraron.set(ctx, todos)
  const antes = todos.get(sistemaId), usados = antes?.dia === hoy ? antes.cuartos : new Set<number>(), nuevos: number[] = []
  for (const q of cuartos) {
    const t = q * CUARTO, dia = diaLocal(new Date(t), s.zona)
    const inicio = inicios.get(dia) ?? inicioDia(dia, s.zona).getTime()
    inicios.set(dia, inicio)
    dias.add(dia)
    // Lo de la mañana termina de cerrar el día anterior: de noche el inversor no contó, pero el medidor sí.
    // Para eso basta la primera lectura de cada contador: una vez por cuarto de hora, salvo lo que llegue tarde.
    if (t - inicio < 14 * HORA && !(q >= deAhora && usados.has(q))) { dias.add(sumarDias(dia, -1)); nuevos.push(q) }
  }
  for (const dia of dias) await consolidarDia(ctx, sistemaId, dia)
  todos.set(sistemaId, { dia: hoy, cuartos: new Set([...usados, ...nuevos]) })
}

const turnos = new WeakMap<Ctx, Map<string, Promise<void>>>()

/** En fila, casa por casa: quien pide historia no lee a medias lo que otro está sumando, ni espera por las demás. */
function sumarUno(ctx: Ctx, sistemaId: string): Promise<void> {
  const filas = turnos.get(ctx) ?? new Map<string, Promise<void>>()
  turnos.set(ctx, filas)
  const tanda = (filas.get(sistemaId) ?? Promise.resolve()).then(async () => {
    const todos = pendientes.get(ctx), cuartos = todos?.get(sistemaId)
    if (!cuartos) return
    // Se retira antes de sumar: lo que llegue mientras tanto queda para la siguiente.
    todos!.delete(sistemaId)
    try { await consolidarSistema(ctx, sistemaId, cuartos) } catch (e) {
      // Si la base falla, se rehace.
      const suyos = pendientesDe(ctx, sistemaId)
      for (const q of cuartos) suyos.add(q)
      throw e
    }
  })
  const sinFallo = tanda.catch(() => {})
  filas.set(sistemaId, sinFallo)
  void sinFallo.then(() => { if (filas.get(sistemaId) === sinFallo) filas.delete(sistemaId) })
  return tanda
}

/** Suma lo que haya llegado: de una casa, de varias o de todas. `hasta`: solo las que tengan algo de ese día o de antes. */
export async function consolidar(ctx: Ctx, cuales?: string | string[], hasta?: string): Promise<void> {
  if (typeof cuales === 'string') return sumarUno(ctx, cuales)
  const todos = pendientes.get(ctx), corte = hasta && inicioDia(sumarDias(hasta, 1), ZONA).getTime() / CUARTO
  // También las que otro está sumando ahora mismo.
  const faltan = new Set([...(todos?.keys() ?? []), ...(turnos.get(ctx)?.keys() ?? [])]), pide = cuales && new Set(cuales)
  for (const id of faltan) {
    if (pide && !pide.has(id)) continue
    if (corte && ![...(todos?.get(id) ?? [])].some((q) => q < corte)) continue
    await sumarUno(ctx, id)
  }
}

/** De dónde son los datos de ahora. La historia no mezcla: si se pasó de emulado a real, empieza ahí. */
export async function origenActual(ctx: Ctx, sistemaId: string): Promise<Api.Lectura['origen'] | null> {
  const [u] = await ctx.bd.select({ o: ultimos.origen }).from(ultimos).where(eq(ultimos.sistemaId, sistemaId))
  if (u) return u.o
  const [c] = await ctx.bd.select({ o: cubos.origen }).from(cubos).where(eq(cubos.sistemaId, sistemaId)).orderBy(desc(cubos.ts)).limit(1)
  if (c) return c.o
  const [d] = await ctx.bd.select({ o: diarios.origen }).from(diarios).where(eq(diarios.sistemaId, sistemaId)).orderBy(desc(diarios.dia)).limit(1)
  return d?.o ?? null
}

/** Dos horas largas, en tramos de cinco minutos. */
const TRAMOS_LLENA = 24
/**
 * Los días, por sistema, en que la batería pasó dos horas del mediodía llena sin tener adónde mandar lo que sobra: aislado,
 * o sin entregar a la calle. Lo que produjeron esos días lo decidió el consumo, no los paneles.
 */
export async function diasLlenos(ctx: Ctx, ids: string[], desde: Date, hasta: Date): Promise<Map<string, Set<string>>> {
  const x = new Map<string, Set<string>>()
  if (!ids.length) return x
  const local = sql`(${cubos.ts} at time zone ${sistemas.zonaHoraria})`, dia = sql<string>`to_char(${local}, 'YYYY-MM-DD')`
  const filas = await ctx.bd.select({ id: cubos.sistemaId, dia }).from(cubos).innerJoin(sistemas, eq(cubos.sistemaId, sistemas.id)).where(and(
    inArray(cubos.sistemaId, ids), gte(cubos.ts, desde), lt(cubos.ts, hasta), gte(cubos.soc, 98),
    // Si aun así la batería ayuda a la casa, falta sol: los paneles no están frenados.
    sql`coalesce(${cubos.bateria}, 0) <= 100`,
    or(eq(sistemas.tipo, 'aislado'), gte(cubos.red, -50)),
    sql`extract(hour from ${local}) between 10 and 15`,
  )).groupBy(cubos.sistemaId, dia).having(sql`count(*) >= ${sql.raw(String(TRAMOS_LLENA))}`)
  // De los días cuyos tramos ya no se guardan queda lo más alto que llegó: si se llenó y no entregó, no se puede descartar.
  const elDia = (t: Date) => sql`(${t.toISOString()}::timestamptz at time zone ${sistemas.zonaHoraria})::date`
  const viejos = await ctx.bd.select({ id: diarios.sistemaId, dia: diarios.dia }).from(diarios).innerJoin(sistemas, eq(diarios.sistemaId, sistemas.id)).where(and(
    inArray(diarios.sistemaId, ids), sql`${diarios.dia} >= ${elDia(desde)}`, sql`${diarios.dia} < ${elDia(hasta)}`,
    sql`(${diarios.medidas} -> 'bateria.soc' ->> 2)::float >= 98`, or(eq(sistemas.tipo, 'aislado'), lt(diarios.exportada, 0.2)),
    sql`${diarios.dia} < coalesce((select (min(c.ts) at time zone ${sistemas.zonaHoraria})::date from ${cubos} c where c.sistema_id = ${diarios.sistemaId}), 'infinity'::date)`,
  ))
  for (const f of [...filas, ...viejos]) x.set(f.id, (x.get(f.id) ?? new Set()).add(f.dia))
  return x
}

export async function cubosEntre(ctx: Ctx, sistemaId: string, desde: Date, hasta: Date) {
  return ctx.bd.select().from(cubos).where(and(eq(cubos.sistemaId, sistemaId), gte(cubos.ts, desde), lt(cubos.ts, hasta))).orderBy(asc(cubos.ts))
}

/** En qué momentos se esperan datos: siempre con batería; sin ella, solo con sol, que de noche el inversor duerme. */
export const seEsperan = (t: number, lugar: Lugar | null) => !lugar || posicionSol(t, lugar.latitud, lugar.longitud).altura > ALTURA_DESPIERTO

function tramos(desde: Date, hasta: Date, lugar: Lugar | null): number {
  let n = 0
  for (let t = desde.getTime(); t < hasta.getTime(); t += CUBO_MS) if (seEsperan(t, lugar)) n++
  return n
}

interface DeDonde { conBateria: boolean; latitud: number; longitud: number; zonaHoraria: string }

/** El periodo que cuenta para un equipo que llegó a ese sistema en `desde`. */
function ventana(s: DeDonde, desde: Date, ahora: Date) {
  const dia = diaLocal(ahora, s.zonaHoraria), medianoche = inicioDia(dia, s.zonaHoraria)
  // El tramo en curso todavía puede llegar.
  const hasta = new Date(Math.floor(ahora.getTime() / CUBO_MS) * CUBO_MS)
  const arranca = new Date(Math.max(medianoche.getTime(), Math.ceil(desde.getTime() / CUBO_MS) * CUBO_MS))
  // Los días enteros que lleva; el de su llegada, a medias, no cuenta.
  const llegada = diaLocal(desde, s.zonaHoraria)
  let primero = sumarDias(dia, -29)
  if (llegada >= primero) primero = desde.getTime() > inicioDia(llegada, s.zonaHoraria).getTime() ? sumarDias(llegada, 1) : llegada
  return { dia, medianoche, hasta, arranca, primero }
}

/**
 * De los tramos de cinco minutos en que se esperaban datos, en cuántos llegó alguna lectura: hoy y en los últimos treinta
 * días. Son los mismos tramos de la cobertura de cada día, así que sin batería la noche no cuenta. `desde`: cuándo llegó el
 * equipo a este sistema; lo de antes no es suyo. Con lo ya leído: `tramosHoy`, los de hoy que trajeron lectura, y `dias`,
 * la cobertura de los anteriores (de sobra: aquí se recorta).
 */
export function contarLlegadas(
  s: DeDonde, desde: Date, ahora: Date, tramosHoy: Date[], dias: { dia: string; cobertura: number }[],
): { hoy: number | null; dias30: number | null } {
  const lugar = s.conBateria ? null : s
  const { dia, medianoche, hasta, arranca, primero } = ventana(s, desde, ahora)
  const esperados = tramos(arranca, hasta, lugar)
  const llegados = !esperados ? 0 : tramosHoy.filter((t) => t >= arranca && t < hasta && seEsperan(t.getTime(), lugar)).length
  // Con menos de un cuarto de hora, un porcentaje no dice nada.
  const hoy = esperados >= 3 ? Math.min(1, llegados / esperados) : null

  let suma = 0, peso = 0
  if (primero < dia) {
    // Un día sin fila es un día del que no llegó nada.
    suma = dias.filter((d) => d.dia >= primero && d.dia < dia).reduce((a, d) => a + d.cobertura, 0)
    peso = rangoDias(primero, sumarDias(dia, -1)).length
  }
  if (hoy !== null) {
    const parte = esperados / Math.max(tramos(medianoche, inicioDia(sumarDias(dia, 1), s.zonaHoraria), lugar), 1)
    suma += hoy * parte
    peso += parte
  }
  const corto = (x: number) => Math.round(Math.min(1, x) * 1000) / 1000
  return { hoy: hoy === null ? null : corto(hoy), dias30: peso ? corto(suma / peso) : null }
}

/** Lo mismo, leyendo lo de un sistema. */
export async function llegadasDesde(ctx: Ctx, sistemaId: string, desde: Date | null): Promise<{ hoy: number | null; dias30: number | null }> {
  if (!desde) return { hoy: null, dias30: null }
  const s = await datosDe(ctx, sistemaId)
  const { arranca, hasta, primero, dia } = ventana(s, desde, ctx.ahora())
  const hoy = arranca >= hasta ? [] : await ctx.bd.select({ ts: cubos.ts }).from(cubos)
    .where(and(eq(cubos.sistemaId, sistemaId), gte(cubos.ts, arranca), lt(cubos.ts, hasta)))
  const dias = primero >= dia ? [] : await ctx.bd.select({ dia: diarios.dia, cobertura: diarios.cobertura }).from(diarios)
    .where(and(eq(diarios.sistemaId, sistemaId), gte(diarios.dia, primero), lt(diarios.dia, dia)))
  return contarLlegadas(s, desde, ctx.ahora(), hoy.map((c) => c.ts), dias)
}

const TRAMO_MS = 30 * 60_000
export const DIAS_DE_TRAMOS = 14

/**
 * Lo mismo, por medias horas de los últimos catorce días: llegó, llegó tarde (de la cola del Link) o no llegó. Nulo: no se
 * esperaba nada. Con menos de la mitad de lo esperado, falta; con más de la mitad de lo que hay llegado con atraso, tarde.
 */
export async function llegadasPorTramos(ctx: Ctx, sistemaId: string, desde: Date | null): Promise<Api.FichaMonitoreo['llegadas']> {
  const intervaloMin = TRAMO_MS / 60_000
  if (!desde) return { intervaloMin, dias: [] }
  const s = await datosDe(ctx, sistemaId)
  const lugar = s.conBateria ? null : s
  const hoy = diaLocal(ctx.ahora(), s.zonaHoraria)
  const fechas = rangoDias(sumarDias(hoy, 1 - DIAS_DE_TRAMOS), hoy)
  const hasta = Math.floor(ctx.ahora().getTime() / CUBO_MS) * CUBO_MS
  const arranca = Math.ceil(desde.getTime() / CUBO_MS) * CUBO_MS
  const filas = await ctx.bd.select({ ts: cubos.ts, tarde: cubos.tarde }).from(cubos)
    .where(and(eq(cubos.sistemaId, sistemaId), gte(cubos.ts, inicioDia(fechas[0]!, s.zonaHoraria)), lt(cubos.ts, new Date(hasta))))
  const llegados = new Map(filas.map((c) => [c.ts.getTime(), c.tarde === true]))
  return {
    intervaloMin,
    dias: fechas.map((fecha) => {
      const inicio = inicioDia(fecha, s.zonaHoraria).getTime(), fin = inicioDia(sumarDias(fecha, 1), s.zonaHoraria).getTime()
      const tramos: Api.FichaMonitoreo['llegadas']['dias'][number]['tramos'] = []
      for (let t = inicio; t < fin; t += TRAMO_MS) {
        let esperados = 0, hay = 0, tarde = 0
        for (let c = Math.max(t, arranca); c < Math.min(t + TRAMO_MS, hasta); c += CUBO_MS) {
          if (!seEsperan(c, lugar)) continue
          esperados++
          const atraso = llegados.get(c)
          if (atraso === undefined) continue
          hay++
          if (atraso) tarde++
        }
        tramos.push(!esperados ? null : hay * 2 < esperados ? 'falta' : tarde * 2 > hay ? 'tarde' : 'llego')
      }
      return { fecha, tramos }
    }),
  }
}

/** Sin cubos no toca el día: puede venir de una importación o ser anterior a la retención. */
export async function consolidarDia(ctx: Ctx, sistemaId: string, dia: string): Promise<void> {
  const s = await datosDe(ctx, sistemaId)
  const desde = inicioDia(dia, s.zonaHoraria), hasta = inicioDia(sumarDias(dia, 1), s.zonaHoraria)
  if (conVarios(s, hasta) && await consolidarPlanta(ctx, s, dia, desde, hasta)) return
  // De los días vecinos solo hacen falta los contadores: las medidas son casi todo lo que pesa un tramo.
  const medidas = sql<Cubo5['medidas']>`case when ${cubos.ts} >= ${desde.toISOString()}::timestamptz and ${cubos.ts} < ${hasta.toISOString()}::timestamptz then ${cubos.medidas} else '{}'::jsonb end`
  const cerca = await ctx.bd.select({ ...getTableColumns(cubos), medidas }).from(cubos)
    .where(and(eq(cubos.sistemaId, sistemaId), gte(cubos.ts, new Date(desde.getTime() - 36 * HORA)), lt(cubos.ts, new Date(hasta.getTime() + 36 * HORA)))).orderBy(asc(cubos.ts))
  const delDia = cerca.filter((c) => c.ts >= desde && c.ts < hasta)
  if (!delDia.length) return
  const { origen } = delDia.at(-1)!
  const mismos = cerca.filter((c) => c.origen === origen)
  const filas = delDia.filter((c) => c.origen === origen)
  const transcurridos = Math.floor((Math.min(hasta.getTime(), ctx.ahora().getTime()) - desde.getTime()) / CUBO_MS)
  const cambios = await ctx.bd.select({ ts: relevos.ts }).from(relevos)
    .where(and(eq(relevos.sistemaId, sistemaId), gte(relevos.ts, new Date(desde.getTime() - 36 * HORA)), lt(relevos.ts, new Date(hasta.getTime() + 36 * HORA))))
  const r = resumirDia(filas, desde, Math.max(transcurridos, 1), {
    antes: mismos.filter((c) => c.ts < desde), despues: mismos.filter((c) => c.ts >= hasta), conBateria: s.conBateria, fin: hasta,
    relevos: cambios.map((c) => c.ts.getTime()), veces: { suyo: s.veces, sitio: s.veces },
  })
  const lugar = s.conBateria ? null : s
  const fila = {
    sistemaId, dia, origen, pv: r.pv, carga: r.carga, cargaCalculada: r.cargaCalculada, importada: r.importada, exportada: r.exportada,
    cargaBateria: r.cargaBateria, descargaBateria: r.descargaBateria, bateriaDeCalle: r.bateriaDeCalle,
    ...columnasDe(r.origen, r.generador), regla: REGLA,
    // Sobre el día entero: así un día que se cortó a media mañana no parece completo.
    cobertura: Math.min(1, filas.filter((c) => seEsperan(c.ts.getTime(), lugar)).length / Math.max(tramos(desde, hasta, lugar), 1)),
    medidas: medidasDe(filas),
  }
  await ctx.bd.insert(diarios).values(fila).onConflictDoUpdate({ target: [diarios.sistemaId, diarios.dia], set: fila })
}

/**
 * Los días guardados con las reglas de antes, de los más nuevos a los más viejos. Mandan sus totales: solo se vuelve a decir
 * de dónde salió lo gastado. Si sus tramos ya se borraron no hay con qué: se quedan con el tope del sol. Devuelve cuántos miró.
 */
export async function rehacerRepartos(ctx: Ctx, cuantos = 150): Promise<number> {
  const viejos = await ctx.bd.select().from(diarios).where(isNull(diarios.regla)).orderBy(desc(diarios.dia)).limit(cuantos)
  for (const d of viejos) {
    const s = await datosDe(ctx, d.sistemaId), desde = inicioDia(d.dia, s.zonaHoraria), hasta = inicioDia(sumarDias(d.dia, 1), s.zonaHoraria)
    const suyos = (await cubosEntre(ctx, d.sistemaId, desde, hasta)).filter((c) => c.origen === d.origen)
    const transcurridos = Math.max(Math.floor((Math.min(hasta.getTime(), ctx.ahora().getTime()) - desde.getTime()) / CUBO_MS), 1)
    const r = suyos.length ? rehacer(d, suyos, transcurridos, s.conBateria) : null
    // Si entre tanto se sumó de nuevo, ya está con las de ahora.
    await ctx.bd.update(diarios).set(r ? { carga: r.carga, ...columnasDe(r.origen, r.generador), regla: REGLA } : { regla: 0 })
      .where(and(eq(diarios.sistemaId, d.sistemaId), eq(diarios.dia, d.dia), isNull(diarios.regla)))
  }
  return viejos.length
}

type Cubo5 = typeof cubos.$inferSelect
type ConMedidas = Pick<Cubo5, 'pv' | 'carga' | 'red' | 'bateria' | 'soc' | 'generador' | 'tension' | 'contadores' | 'medidas'>

/** Lo que un cubo dice de una clave; nulo si no la trae. */
export function valorDe(c: ConMedidas, clave: string): number | null {
  if (clave in COLUMNAS) {
    const v = c[COLUMNAS[clave as keyof typeof COLUMNAS]]
    // En un apagón no hay tensión que medir: el cero es el corte, no una medida de la calle.
    return clave === 'red.tension' && v !== null && v < SIN_CALLE_V ? null : v
  }
  return (clave.startsWith('energia.') ? c.contadores[clave] : c.medidas[clave]) ?? null
}
/** [mínimo, media, máximo] de cada clave en esos cubos: lo que queda del día cuando ya no estén. */
export function medidasDe(filas: ConMedidas[]): Record<string, [number, number, number]> {
  const claves = new Set([...Object.keys(COLUMNAS), ...filas.flatMap((c) => [...Object.keys(c.medidas), ...Object.keys(c.contadores).filter((k) => k.startsWith('energia.total.'))])])
  const r3 = (x: number) => Math.round(x * 1000) / 1000
  return Object.fromEntries([...claves].flatMap((k) => {
    let min = Infinity, max = -Infinity, suma = 0, n = 0
    for (const c of filas) {
      const v = valorDe(c, k)
      if (v === null) continue
      min = Math.min(min, v)
      max = Math.max(max, v)
      suma += v
      n++
    }
    return n ? [[k, [min, r3(suma / n), max] as [number, number, number]]] : []
  }))
}

export const diasEntre = (ctx: Ctx, sistemaId: string, desde: string, hasta: string) =>
  ctx.bd.select().from(diarios).where(and(eq(diarios.sistemaId, sistemaId), between(diarios.dia, desde, hasta))).orderBy(asc(diarios.dia))

/** Los mismos días, sabiendo cuánto de lo que dio la batería no era del sol: es con lo que se cuenta lo propio y el ahorro. */
export async function diasConMezcla(ctx: Ctx, s: { id: string; tipo: Api.TipoSistema }, desde: string | null, hasta: string) {
  const filas = await diasEntre(ctx, s.id, desde === null ? '0001-01-01' : sumarDias(desde, -DIAS_ANTES), hasta)
  const con = conMezcla(filas, { bateria: true, calle: s.tipo !== 'aislado' })
  return desde === null ? con : con.filter((d) => d.dia >= desde)
}

/** `corridos`: los 7 días, los 30 días o los 12 meses que terminan ese día, en vez de los del calendario. */
export function rango(periodo: Api.Periodo, fecha: string, corridos = false): [string, string] {
  if (periodo === 'dia') return [fecha, fecha]
  if (corridos && periodo !== 'anio') return [sumarDias(fecha, periodo === 'semana' ? -6 : -29), fecha]
  if (periodo === 'semana') {
    const lunes = sumarDias(fecha, -((new Date(`${fecha}T00:00:00Z`).getUTCDay() + 6) % 7))
    return [lunes, sumarDias(lunes, 6)]
  }
  if (periodo === 'mes') {
    const uno = `${fecha.slice(0, 7)}-01`
    return [uno, sumarDias(sumarMeses(uno, 1), -1)]
  }
  if (corridos) return [sumarMeses(`${fecha.slice(0, 7)}-01`, -11), sumarDias(sumarMeses(`${fecha.slice(0, 7)}-01`, 1), -1)]
  return [`${fecha.slice(0, 4)}-01-01`, `${fecha.slice(0, 4)}-12-31`]
}

/** Lo que de la suma va en la historia: lo demás es del ahorro. */
const totalesDe = (...a: Parameters<typeof sumarTotales>) => { const { totales, origenConsumo } = sumarTotales(...a); return { totales, origenConsumo } }
const neto = (a: number | null, b: number | null) => (a === null && b === null ? null : Math.round(((a ?? 0) - (b ?? 0)) * 1000) / 1000)

type Aviso = typeof alertas.$inferSelect
export const avisosEntre = (ctx: Ctx, sistemaId: string, desde: Date, hasta: Date): Promise<Aviso[]> => ctx.bd.select().from(alertas)
  .where(and(eq(alertas.sistemaId, sistemaId), lt(alertas.desde, hasta), or(isNull(alertas.hasta), gt(alertas.hasta, desde))))

/** Minutos sin luz de la calle entre dos momentos. Los apagones de un sistema no se solapan. */
export function sinLuz(avisos: Aviso[], desde: Date, hasta: Date, ahora: Date): number {
  const ms = avisos.filter((a) => a.asunto === 'apagon').flatMap(episodiosDe)
    .reduce((s, e) => s + Math.max(0, Math.min((e.hasta ?? ahora).getTime(), hasta.getTime()) - Math.max(e.desde.getTime(), desde.getTime())), 0)
  return Math.round(ms / 60_000)
}

/** La situación de cada momento del día, con la misma regla que la de ahora. */
async function situacionesDe(ctx: Ctx, sistemaId: string, avisos: Aviso[]) {
  const s = await datosDe(ctx, sistemaId)
  return (c: typeof cubos.$inferSelect): Api.Punto['situacion'] => {
    const medidas = {
      'pv.potencia': c.pv, 'carga.potencia': c.carga, 'red.potencia': c.red, 'bateria.potencia': c.bateria, 'bateria.soc': c.soc,
      'red.tension': c.tension, 'generador.potencia': c.generador,
    }
    const r = situacion({
      tipo: s.tipo, escena: s.escena, zona: s.zonaHoraria, ahora: c.ts, monitoreo: { enLinea: true }, dormido: false, cielo: null,
      bateria: s.conBateria ? { kwh: null, soh: null } : null,
      lectura: { ts: c.ts, antigua: false, valores: Object.fromEntries(Object.entries(medidas).filter((x): x is [string, number] => x[1] !== null)) },
      alertas: avisos.filter((a) => episodiosDe(a).some((e) => e.desde.getTime() < c.ts.getTime() + CUBO_MS && (!e.hasta || e.hasta > c.ts))),
      averiado: !!s.averia && Date.parse(s.averia.desde) <= c.ts.getTime(),
      socBajo: ctx.config.socBajo, socMinimo: ctx.config.socMinimo, reserva: reservaDe(ctx, s),
    })
    return { frase: r.frase, fraseCampo: r.fraseCampo, tono: r.tono, calle: r.calle, casa: r.casa, bateria: r.bateria }
  }
}

/** Porción del periodo con datos, contando de hoy solo lo que ya pasó. */
export async function coberturaDe(ctx: Ctx, s: { id: string; zonaHoraria: string }, filas: DiaGuardado[], primero: string, ultimo: string): Promise<number> {
  const zona = s.zonaHoraria, hoy = diaLocal(ctx.ahora(), zona)
  const transcurridos = rangoDias(primero, ultimo < hoy ? ultimo : hoy).length
  const datos = await datosDe(ctx, s.id)
  const lugar = datos.conBateria ? null : datos
  const parteDeHoy = tramos(inicioDia(hoy, zona), ctx.ahora(), lugar) / Math.max(tramos(inicioDia(hoy, zona), inicioDia(sumarDias(hoy, 1), zona), lugar), 1)
  const suma = filas.reduce((a, f) => a + (f.dia === hoy ? Math.min(1, parteDeHoy > 0 ? f.cobertura / parteDeHoy : 0) : f.cobertura), 0)
  return transcurridos ? Math.round(Math.min(1, suma / transcurridos) * 1000) / 1000 : 0
}

export async function historia(
  ctx: Ctx, s: typeof sistemas.$inferSelect, rol: Api.Rol, periodo: Api.Periodo, fecha?: string, corridos?: boolean,
): Promise<Api.Historia> {
  const zona = s.zonaHoraria
  const hoy = diaLocal(ctx.ahora(), zona)
  const [primero, ultimo] = rango(periodo, fecha ?? hoy, corridos)
  await consolidar(ctx, s.id)
  // Lo de hoy cambia con la hora.
  if (primero <= hoy && hoy <= ultimo) await consolidarDia(ctx, s.id, hoy)
  const origen = await origenActual(ctx, s.id)
  const filas: DiaGuardado[] = (await diasConMezcla(ctx, s, primero, ultimo)).filter((d) => d.origen === origen)
  const desde = inicioDia(primero, zona), hasta = inicioDia(sumarDias(ultimo, 1), zona)
  const cobertura = await coberturaDe(ctx, s, filas, primero, ultimo)

  const hay = { bateria: (await datosDe(ctx, s.id)).conBateria, calle: s.tipo !== 'aislado' }
  const avisos = await avisosEntre(ctx, s.id, desde, hasta)
  let puntos: Api.Punto[]
  if (periodo === 'dia') {
    const porTs = new Map((await cubosEntre(ctx, s.id, desde, hasta)).filter((c) => c.origen === origen).map((c) => [c.ts.getTime(), c]))
    const situar = await situacionesDe(ctx, s.id, avisos)
    puntos = []
    for (let t = desde.getTime(); t < hasta.getTime(); t += CUBO_MS) {
      const c = porTs.get(t)
      puntos.push({
        ts: new Date(t).toISOString(), pv: c?.pv ?? null, carga: c?.carga ?? null, red: c?.red ?? null, bateria: c?.bateria ?? null, soc: c?.soc ?? null,
        origen: c ? repartir(c) : null, sinLuzMin: c ? sinLuz(avisos, c.ts, new Date(t + CUBO_MS), ctx.ahora()) : null,
        ...(c?.van && { van: { ...(c.van.pv && { pv: c.van.pv }), ...(c.van.bateria && { bateria: c.van.bateria }) } }),
        situacion: c ? situar(c) : null,
      })
    }
  } else {
    const claves = periodo === 'anio' ? Array.from({ length: 12 }, (_, i) => sumarMeses(primero, i)) : rangoDias(primero, ultimo)
    puntos = claves.map((d) => {
      const suyas = filas.filter((f) => (periodo === 'anio' ? f.dia.startsWith(d.slice(0, 7)) : f.dia === d))
      const { totales: t, origenConsumo } = sumarTotales(suyas, null)
      const inicio = inicioDia(d, zona), fin = inicioDia(periodo === 'anio' ? sumarMeses(d, 1) : sumarDias(d, 1), zona)
      return {
        ts: inicio.toISOString(), pv: t.pv, carga: t.carga, cargaCalculada: t.cargaCalculada,
        red: neto(t.importada, t.exportada), bateria: neto(t.descargaBateria, t.cargaBateria), soc: null,
        importada: t.importada, exportada: t.exportada, cargaBateria: t.cargaBateria, descargaBateria: t.descargaBateria,
        ...(t.van?.pv && { van: { pv: t.van.pv } }), ...(t.diasIncompletos && { diasIncompletos: t.diasIncompletos }), ...(t.pvEstimado && { pvEstimado: true }), ...(t.bateriaEstimada && { bateriaEstimada: true }),
        origen: origenConsumo, sinLuzMin: suyas.length ? sinLuz(avisos, inicio, fin, ctx.ahora()) : null,
      }
    })
  }
  return {
    periodo, desde: desde.toISOString(), hasta: hasta.toISOString(), origen: filas.length || puntos.some((p) => p.pv !== null || p.carga !== null) ? origen : null,
    unidad: periodo === 'dia' ? 'W' : 'kWh', puntos,
    // El técnico no recibe importes: tampoco el ahorro.
    ...totalesDe(filas, rol === 'tecnico' ? null : tarifaDe(s)),
    destinoSolar: destinoDe(filas, hay), repartoEnergia: repartoDe(filas, hay), cobertura,
  }
}

/** La condición de no estar alrededor de una alerta: esas lecturas se quedan (`dominio/ratos.ts`). */
async function fueraDeRatos(ctx: Ctx, sistemaId: string, varios: boolean): Promise<(ts: typeof crudo.ts | typeof crudoInversor.ts) => SQL | undefined> {
  const ahora = ctx.ahora().getTime(), limite = ahora - ctx.config.retencionCrudoDias * 86_400_000
  const suyas = await ctx.bd.select({ gravedad: alertas.gravedad, asunto: alertas.asunto, desde: alertas.desde, hasta: alertas.hasta, episodios: alertas.episodios }).from(alertas)
    .where(and(eq(alertas.sistemaId, sistemaId), gte(alertas.desde, new Date(ahora - ctx.config.retencionCubosDias * 86_400_000))))
  if (!suyas.length) return () => undefined
  const cuantos = varios ? (await ctx.bd.select({ n: sql<number>`count(*)` }).from(equipos).where(and(eq(equipos.sistemaId, sistemaId), eq(equipos.tipo, 'inversor'), isNull(equipos.retirado))))[0]!.n : 1
  // Los de estos días aún no se borran, y no gastan del tope.
  const R = ratosDe(suyas.filter((a) => a.desde.getTime() - RATOS.margenMs < limite), ahora, Number(cuantos))
  if (!R.length) return () => undefined
  const texto = `{${R.map(([a, b]) => `[${new Date(a).toISOString()},${new Date(b).toISOString()}]`).join(',')}}`
  return (ts) => sql`not (${ts} <@ ${texto}::tstzmultirange)`
}

export async function purgar(ctx: Ctx): Promise<void> {
  await consolidar(ctx)
  const antes = (dias: number) => new Date(ctx.ahora().getTime() - dias * 86_400_000)
  // Casa por casa: la clave de las dos tablas empieza por ella, y sin decirla se recorren enteras.
  for (const { id, varios } of await ctx.bd.select({ id: sistemas.id, varios: sistemas.variosDesde }).from(sistemas)) {
    const fuera = await fueraDeRatos(ctx, id, !!varios)
    await ctx.bd.delete(crudo).where(and(eq(crudo.sistemaId, id), lt(crudo.ts, antes(ctx.config.retencionCrudoDias)), fuera(crudo.ts)))
    await ctx.bd.delete(cubos).where(and(eq(cubos.sistemaId, id), lt(cubos.ts, antes(ctx.config.retencionCubosDias))))
    if (varios) {
      await ctx.bd.delete(crudoInversor).where(and(eq(crudoInversor.sistemaId, id), lt(crudoInversor.ts, antes(ctx.config.retencionCrudoDias)), fuera(crudoInversor.ts)))
      await ctx.bd.delete(cubosInversor).where(and(eq(cubosInversor.sistemaId, id), lt(cubosInversor.ts, antes(ctx.config.retencionCubosDias))))
      await ctx.bd.update(cubosInversor).set({ medidas: {} }).where(and(eq(cubosInversor.sistemaId, id), lt(cubosInversor.ts, antes(ctx.config.retencionDetalleDias)), sql`${cubosInversor.medidas} <> '{}'::jsonb`))
    }
    await ctx.bd.update(cubos).set({ medidas: {} }).where(and(eq(cubos.sistemaId, id), lt(cubos.ts, antes(ctx.config.retencionDetalleDias)), sql`${cubos.medidas} <> '{}'::jsonb`))
  }
  await ctx.bd.delete(climaHoras).where(lt(climaHoras.ts, antes(ctx.config.retencionCubosDias)))
  await ctx.bd.delete(escaneos).where(sql`${escaneos.resultado}->>'pedido' < ${antes(90).toISOString()}`)
  await ctx.bd.delete(saludes).where(lt(saludes.dia, antes(ctx.config.retencionCubosDias).toISOString().slice(0, 10)))
}
