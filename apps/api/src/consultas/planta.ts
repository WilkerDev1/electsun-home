/**
 * Sistemas con varios inversores: de quién es cada lectura, y lo de la planta a partir de lo de cada uno (`dominio/planta.ts`).
 * Lo de cada uno va en las tablas `*_inversor`; lo de la planta, en las de siempre. Con un solo inversor aquí no se guarda nada.
 */
import { createHash } from 'node:crypto'
import { and, asc, eq, gte, inArray, lt, sql } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { crudo, crudoInversor, cubos, cubosInversor, diarios, diariosInversor, equipos, linkInversores, links, relevos, sistemas, strings, ultimos, ultimosInversor } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { columnasDe, completo, CUBO_MS, REGLA, resumirDia } from '../dominio/energia.ts'
import { raices } from '../dominio/instalacion.ts'
import { juntar, juntarDia, pvPropio, type DeDondePv, type DiaDeUno, type Parte, type Sitio, type VanTramo } from '../dominio/planta.ts'
import { acumular, COLUMNAS, resumirTramo, type Leida } from '../dominio/tramo.ts'
import { medidasDe, seEsperan } from './historia.ts'
import { lecturaDesde } from './vivo.ts'

type Sistema = typeof sistemas.$inferSelect
type Link = typeof links.$inferSelect
type Ultimo = typeof ultimosInversor.$inferSelect

export interface Planta {
  /** Los inversores puestos, con el sitio al que pertenece su historia. */
  inversores: ({ id: string; puesto: string; conPinza: boolean } & Sitio)[]
  /** Los Links del sistema, el primero que se vinculó delante, y de qué sitio es lo que mandan. */
  links: { link: Link; inversorId: string | null; puesto: string }[]
  /** Lo que se cuenta: los sitios de la ficha y lo de los Links que no se sabe a cuál leen. */
  puestos: string[]
}

/** De un Link sin inversor conocido. Sale de su nombre: al saberse cuál es, se encuentra. */
const sinSaber = (linkId: string) => { const h = createHash('md5').update(`link:${linkId}`).digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20)}` }

export async function plantaDe(ctx: Ctx, sistemaId: string): Promise<Planta> {
  const todos = await ctx.bd.select({ id: equipos.id, reemplazaA: equipos.reemplazaA, retirado: equipos.retirado, orden: equipos.orden, conPinza: equipos.conPinza }).from(equipos)
    .where(and(eq(equipos.sistemaId, sistemaId), eq(equipos.tipo, 'inversor'))).orderBy(asc(equipos.orden))
  const R = raices(todos), puestos = todos.filter((e) => !e.retirado)
  const S = puestos.length < 2 ? [] : await ctx.bd.select({ inversorId: strings.inversorId, mppt: strings.mppt }).from(strings).where(eq(strings.sistemaId, sistemaId))
  const inversores = puestos.map((e) => {
    const suyas = S.filter((x) => x.inversorId === null || x.inversorId === e.id)
    return { id: e.id, puesto: R.get(e.id) ?? e.id, conPinza: e.conPinza, entradas: [...new Set(suyas.map((x) => `pv.${x.mppt}`))], conPaneles: !S.length || suyas.length > 0 }
  })
  const suyos = (await ctx.bd.select({ link: links, inversorId: linkInversores.inversorId }).from(links).leftJoin(linkInversores, eq(linkInversores.linkId, links.linkId))
    .where(eq(links.sistemaId, sistemaId)).orderBy(asc(links.vinculado), asc(links.linkId)))
    .map((x) => { const i = inversores.find((y) => y.id === x.inversorId); return { link: x.link, inversorId: i?.id ?? null, puesto: i?.puesto ?? sinSaber(x.link.linkId) } })
  return { inversores, links: suyos, puestos: [...new Set([...inversores.map((i) => i.puesto), ...suyos.filter((l) => !l.inversorId).map((l) => l.puesto)])] }
}

/** Uno que calla más que esto ya no se está leyendo. */
const fresco = (u: Pick<Ultimo, 'ts' | 'ritmo'>, ref: number) => ref - u.ts.getTime() <= 3 * Math.max(u.ritmo, 5) * 1000

export const deLaPlanta = (ctx: Ctx, sistemaId: string, p: Planta) => ctx.bd.select().from(ultimosInversor).where(and(eq(ultimosInversor.sistemaId, sistemaId), inArray(ultimosInversor.puesto, p.puestos)))
const conPinza = (p: Planta) => p.inversores.find((i) => i.conPinza)?.puesto

/** Uno por inversor de la ficha, con lo suyo de `filas` si está. Lo de un Link que no se sabe a cuál lee ocupa el sitio de uno sin Link que no diga nada. */
function asientos<T extends { puesto: string }>(p: Planta, filas: T[]) {
  const libres = filas.filter((f) => p.puestos.includes(f.puesto) && !p.inversores.some((i) => i.puesto === f.puesto))
  return {
    sitios: p.inversores.map((i) => {
      const fila = filas.find((f) => f.puesto === i.puesto), prestada = fila || p.links.some((l) => l.inversorId === i.id) ? undefined : libres.shift()
      return { ...i, fila: fila ?? prestada ?? null, puesto: (fila ?? prestada)?.puesto ?? i.puesto, ...(prestada && { entradas: [], conPaneles: true }) }
    }),
    libres,
  }
}
const sueleDe = (U: Ultimo[], puesto: string) => { const u = U.find((x) => x.puesto === puesto); return u ? new Set(Object.keys(u.valores)) : null }

/** Lo de la planta en `ref`, y de quién. Con todos callados, lo último que se supo. */
function sumarAhora(s: Pick<Sistema, 'tipo'>, p: Planta, U: Ultimo[], ahora: Date) {
  const T = Math.max(...U.map((u) => u.ts.getTime())), ultimo = U.find((u) => u.ts.getTime() === T)!
  const ref = U.some((u) => fresco(u, ahora.getTime())) ? Math.max(ahora.getTime(), T) : T
  // Una lectura real no se suma con una emulada.
  const leidos = U.filter((u) => fresco(u, ref) && u.origen === ultimo.origen), pinza = conPinza(p)
  const partes = asientos(p, leidos).sitios.map((x): Parte => ({
    valores: x.fila && lecturaDesde(x.fila, p.links.find((l) => l.puesto === x.puesto)?.link.equipo, ahora).valores,
    pinza: x.conPinza, suele: sueleDe(U, x.puesto), entradas: x.entradas, conPaneles: x.conPaneles,
  }))
  return { ts: new Date(T), origen: ultimo.origen, ritmo: Math.max(...leidos.map((u) => u.ritmo)), ...juntar(partes, { hayPinza: !!pinza, conCalle: s.tipo !== 'aislado' }) }
}

export async function ponerUltimo(ctx: Ctx, s: Pick<Sistema, 'id' | 'tipo'>, p: Planta) {
  const U = await deLaPlanta(ctx, s.id, p)
  if (!U.length) return null
  const x = sumarAhora(s, p, U, ctx.ahora())
  const fila = {
    sistemaId: s.id, ts: x.ts, origen: x.origen, ritmo: x.ritmo, fallidas: [], valores: Object.fromEntries(Object.entries(x.valores).map(([k, v]) => [k, [v, x.ts.getTime()] as [number, number]])),
    planta: { leidos: x.leidos, de: x.de, ausentes: x.ausentes, pvEstimado: x.pvEstimado, cargaCalculada: x.cargaCalculada },
  }
  await ctx.bd.insert(ultimos).values(fila).onConflictDoUpdate({ target: ultimos.sistemaId, set: fila })
  return { ...x, U }
}

/** De una en una: dos lecturas a la vez del mismo sistema se pisarían la suma. */
const turno = (ctx: Ctx, sistemaId: string) => ctx.bd.execute(sql`select pg_advisory_xact_lock(hashtext(${`planta:${sistemaId}`}))`)

/** El sistema pasa a tener varios: desde ahora cada uno por su lado. Lo guardado hasta aquí sigue donde está, y se apunta de quién era. */
async function empezarVarios(ctx: Ctx, s: Sistema, p: Planta, desde: Date): Promise<Sistema> {
  const historiaDe = p.links[0]?.puesto ?? p.inversores[0]!.puesto
  const [u] = await ctx.bd.select().from(ultimos).where(eq(ultimos.sistemaId, s.id))
  if (u && !u.planta) {
    const { planta: _, ...lo } = u, fila = { ...lo, puesto: historiaDe }
    await ctx.bd.insert(ultimosInversor).values(fila).onConflictDoUpdate({ target: [ultimosInversor.sistemaId, ultimosInversor.puesto], set: fila, setWhere: lt(ultimosInversor.ts, u.ts) })
  }
  const x = { variosDesde: desde, historiaDe }
  await ctx.bd.update(sistemas).set(x).where(eq(sistemas.id, s.id))
  return { ...s, ...x }
}

const sistemaDe = async (ctx: Ctx, id: string) => (await ctx.bd.select().from(sistemas).where(eq(sistemas.id, id)))[0]
/** ¿Lo guardado como lo de la planta es de cuando había uno solo? */
const venianDeUno = async (ctx: Ctx, sistemaId: string) => { const [u] = await ctx.bd.select({ planta: ultimos.planta }).from(ultimos).where(eq(ultimos.sistemaId, sistemaId)); return !!u && !u.planta }

/** Cambió la ficha, un Link o la pinza: el total de ahora se rehace con lo ya leído. */
export async function revisarPlanta(ctx: Ctx, sistemaId: string): Promise<void> {
  const p = await plantaDe(ctx, sistemaId)
  if (p.inversores.length < 2) {
    if (!p.inversores.length || await venianDeUno(ctx, sistemaId)) return
    // Vuelve a haber uno: lo último de la planta es lo suyo.
    const [suyo] = await ctx.bd.select().from(ultimosInversor).where(and(eq(ultimosInversor.sistemaId, sistemaId), eq(ultimosInversor.puesto, p.inversores[0]!.puesto)))
    if (suyo) { const { puesto: _, sistemaId: __, ...lo } = suyo; await ctx.bd.update(ultimos).set({ ...lo, planta: null }).where(eq(ultimos.sistemaId, sistemaId)) }
    else await ctx.bd.delete(ultimos).where(eq(ultimos.sistemaId, sistemaId))
    return
  }
  await ctx.bd.transaction(async (bd) => {
    const tx = { ...ctx, bd }
    await turno(tx, sistemaId)
    let s = await sistemaDe(tx, sistemaId)
    if (!s) return
    if (!s.variosDesde || await venianDeUno(tx, sistemaId)) s = await empezarVarios(tx, s, p, ctx.ahora())
    await ponerUltimo(tx, s, p)
  })
}

/** Ya se sabe a cuál lee ese Link: lo que mandó hasta ahora es de ese. */
export async function adoptar(ctx: Ctx, sistemaId: string, linkId: string): Promise<void> {
  const viejo = sinSaber(linkId), nuevo = (await plantaDe(ctx, sistemaId)).links.find((l) => l.link.linkId === linkId)?.puesto
  if (!nuevo || nuevo === viejo) return
  for (const [t, clave] of [[crudoInversor, 'ts'], [cubosInversor, 'ts'], [diariosInversor, 'dia'], [ultimosInversor, null]] as const) {
    const k = clave && sql.raw(`and y.${clave} = x.${clave}`)
    await ctx.bd.execute(sql`update ${t} x set puesto = ${nuevo}::uuid where x.sistema_id = ${sistemaId}::uuid and x.puesto = ${viejo}::uuid and not exists (select 1 from ${t} y where y.sistema_id = x.sistema_id and y.puesto = ${nuevo}::uuid ${k ?? sql``})`)
    await ctx.bd.delete(t).where(and(eq(t.sistemaId, sistemaId), eq(t.puesto, viejo)))
  }
  await ctx.bd.update(relevos).set({ puesto: nuevo }).where(and(eq(relevos.sistemaId, sistemaId), eq(relevos.puesto, viejo)))
  await ctx.bd.update(sistemas).set({ historiaDe: nuevo }).where(and(eq(sistemas.id, sistemaId), eq(sistemas.historiaDe, viejo)))
}

/** `linkId`, o el inversor si quien lo manda no es un Link. */
export interface DeQuien { linkId?: string; inversorId?: string }
/** Por dónde entra una lectura: `uno`, por el camino de siempre; nulo, de un Link que ya no lee ningún inversor de aquí. */
export async function caminoDe(ctx: Ctx, sistemaId: string, ts: Date, quien: DeQuien): Promise<{ s: Sistema; p: Planta; puesto: string } | 'uno' | null> {
  const p = await plantaDe(ctx, sistemaId), link = p.links.find((l) => l.link.linkId === quien.linkId)
  if (p.inversores.length < 2) {
    // Queda uno y siguen dos Links: solo vale el suyo.
    return link && p.links.length > 1 && link !== (p.links.find((l) => l.inversorId) ?? p.links[0]) ? null : 'uno'
  }
  const s = (await sistemaDe(ctx, sistemaId))!, puesto = p.inversores.find((i) => i.id === quien.inversorId)?.puesto ?? link?.puesto ?? p.inversores[0]!.puesto
  // De la cola del Link, de cuando era el único.
  return s.variosDesde && ts < s.variosDesde && !(await venianDeUno(ctx, sistemaId)) ? 'uno' : { s, p, puesto }
}

/** Guarda la lectura de un inversor y rehace lo de la planta. Nulo: ya estaba. */
export async function guardarDeUno(ctx: Ctx, x: { s: Sistema; p: Planta; puesto: string }, leida: Leida, inicio: Date, tarde: boolean): Promise<{ reciente: boolean; valores: Record<string, number>; manda: boolean } | null> {
  const { p, puesto } = x, sistemaId = x.s.id
  await turno(ctx, sistemaId)
  const nueva = await ctx.bd.insert(crudoInversor).values({ sistemaId, puesto, ...leida }).onConflictDoNothing().returning({ ts: crudoInversor.ts })
  if (!nueva.length) return null
  // Con el turno ya tomado: otro inversor pudo empezar un momento antes.
  const leido = x.s.variosDesde ? x.s : (await sistemaDe(ctx, sistemaId))!, s = !leido.variosDesde || await venianDeUno(ctx, sistemaId) ? await empezarVarios(ctx, leido, p, leida.ts) : leido
  const [previo] = await ctx.bd.select().from(ultimosInversor).where(and(eq(ultimosInversor.sistemaId, sistemaId), eq(ultimosInversor.puesto, puesto)))
  const { reciente, ...ultimo } = acumular(previo, leida), fila = { sistemaId, puesto, ...ultimo }
  await ctx.bd.insert(ultimosInversor).values(fila).onConflictDoUpdate({ target: [ultimosInversor.sistemaId, ultimosInversor.puesto], set: fila })

  const fin = new Date(inicio.getTime() + CUBO_MS), en = (t: typeof crudoInversor | typeof crudo) => and(eq(t.sistemaId, sistemaId), gte(t.ts, inicio), lt(t.ts, fin))
  const suyas: Pick<Leida, 'ts' | 'origen' | 'valores'>[] = await ctx.bd.select().from(crudoInversor).where(and(en(crudoInversor), eq(crudoInversor.puesto, puesto))).orderBy(asc(crudoInversor.ts))
  // El tramo en que dejó de estar solo empezó en la otra tabla.
  if (puesto === s.historiaDe && s.variosDesde! > inicio) suyas.unshift(...await ctx.bd.select().from(crudo).where(en(crudo)).orderBy(asc(crudo.ts)))
  await ponerTramo(ctx, sistemaId, puesto, inicio, suyas, tarde, p.inversores.find((i) => i.puesto === puesto)?.entradas)
  await sumarTramo(ctx, s, p, inicio, tarde)
  const total = await ponerUltimo(ctx, s, p), pinza = conPinza(p), leidos = total!.U.filter((u) => fresco(u, leida.ts.getTime()))
  // La luz de la calle la dice uno: si cada lectura de los demás la repitiera, una sola medida en cero parecería dos.
  return { reciente, valores: total!.valores, manda: puesto === (leidos.find((u) => u.puesto === pinza) ?? leidos.sort((a, b) => (a.puesto < b.puesto ? -1 : 1))[0])?.puesto }
}

/** El tramo de uno a partir de sus lecturas, en orden. */
export function tramoDeUno(suyas: Pick<Leida, 'origen' | 'valores'>[], entradas: string[] = []) {
  const { origen } = suyas.at(-1)!, propios = suyas.filter((f) => f.origen === origen).map((f) => pvPropio(f.valores, entradas)).filter((x) => x.w !== null)
  // Si alguna deja ver que declara lo del grupo, las que no se pueden comprobar no cuentan.
  const pvDe: DeDondePv = propios.find((x) => x.de === 'entradas')?.de ?? propios.find((x) => x.de === 'sin_comprobar')?.de ?? 'declarado'
  const cuentan = pvDe === 'entradas' ? propios.filter((x) => x.de !== 'sin_comprobar') : propios
  const pv = cuentan.length ? Math.round((cuentan.reduce((a, x) => a + x.w!, 0) / cuentan.length) * 10) / 10 : null
  return { ...resumirTramo(suyas), pv, pvDe }
}

async function ponerTramo(ctx: Ctx, sistemaId: string, puesto: string, inicio: Date, suyas: Pick<Leida, 'origen' | 'valores'>[], tarde: boolean, entradas?: string[]) {
  const cubo = { sistemaId, puesto, ts: inicio, tarde, ...tramoDeUno(suyas, entradas) }
  const { sistemaId: _, puesto: __, ts: ___, ...set } = cubo
  await ctx.bd.insert(cubosInversor).values(cubo).onConflictDoUpdate({ target: [cubosInversor.sistemaId, cubosInversor.puesto, cubosInversor.ts], set: { ...set, tarde: sql`${cubosInversor.tarde} and excluded.tarde` } })
}

const POR_COLUMNA = Object.entries(COLUMNAS) as [keyof typeof COLUMNAS, (typeof COLUMNAS)[keyof typeof COLUMNAS]][]

/** El tramo de la planta a partir de los de cada uno. */
export async function sumarTramo(ctx: Ctx, s: Pick<Sistema, 'id' | 'tipo'>, p: Planta, inicio: Date, tarde: boolean): Promise<void> {
  const todos = await ctx.bd.select().from(cubosInversor).where(and(eq(cubosInversor.sistemaId, s.id), inArray(cubosInversor.puesto, p.puestos), eq(cubosInversor.ts, inicio)))
  if (!todos.length) return
  const cubo = tramoDeTodos(s, p, await deLaPlanta(ctx, s.id, p), inicio, todos, tarde), { sistemaId: _, ts: __, ...set } = cubo
  await ctx.bd.insert(cubos).values(cubo).onConflictDoUpdate({ target: [cubos.sistemaId, cubos.ts], set })
}

/** `todos`: los de cada uno en ese tramo; al menos uno. `U`: lo último de cada uno, que dice qué suele dar. */
export function tramoDeTodos(s: Pick<Sistema, 'id' | 'tipo'>, p: Planta, U: Ultimo[], inicio: Date, todos: Omit<typeof cubosInversor.$inferSelect, 'sistemaId'>[], tarde: boolean) {
  const origen = todos.find((c) => c.origen === 'real')?.origen ?? todos[0]!.origen, filas = todos.filter((c) => c.origen === origen)
  const x = juntar(asientos(p, filas).sitios.map(({ fila: c, ...i }): Parte => ({
    valores: c && { ...c.medidas, ...Object.fromEntries(POR_COLUMNA.flatMap(([k, col]) => (c[col] === null ? [] : [[k, c[col]]]))) },
    ...(c && { pv: { w: c.pv, de: c.pvDe } }), pinza: i.conPinza, suele: sueleDe(U, i.puesto), entradas: i.entradas, conPaneles: i.conPaneles,
  })), { hayPinza: !!conPinza(p), conCalle: s.tipo !== 'aislado' })
  const van: VanTramo = Object.fromEntries((['pv', 'bateria', 'generador'] as const).flatMap((k) => { const y = x.ausentes[`${k}.potencia`]?.van; return y ? [[k, y]] : [] }))
  return {
    sistemaId: s.id, ts: inicio, origen, van: Object.keys(van).length ? van : null, pvEstimado: x.pvEstimado, contadores: {}, tarde: tarde && filas.every((c) => c.tarde),
    ...Object.fromEntries(POR_COLUMNA.map(([k, col]) => [col, x.valores[k] ?? null])) as Record<(typeof COLUMNAS)[keyof typeof COLUMNAS], number | null>,
    medidas: Object.fromEntries(Object.entries(x.valores).filter(([k]) => !(k in COLUMNAS) && !k.startsWith('energia.'))),
  }
}

/** La lectura de la planta con la de cada uno al lado. `u`: lo guardado, que ya es de varios. */
export async function lecturaDePlanta(ctx: Ctx, s: Pick<Sistema, 'id' | 'tipo'>, p: Planta): Promise<{ lectura: Api.Lectura; valores: Record<string, number>; ts: Date } | null> {
  const U = await deLaPlanta(ctx, s.id, p), ahora = ctx.ahora()
  if (!U.length) return null
  const x = sumarAhora(s, p, U, ahora)
  return {
    valores: x.valores, ts: x.ts,
    lectura: {
      ts: x.ts.toISOString(), origen: x.origen, valores: x.valores, fallidas: [], antigua: !U.some((u) => fresco(u, ahora.getTime())),
      inversores: { leidos: x.leidos, de: x.de }, ausentes: x.ausentes, ...(x.pvEstimado && { pvEstimado: true }), ...(x.cargaCalculada && { cargaCalculada: true }),
      porInversor: Object.fromEntries(p.inversores.map((i) => {
        const u = U.find((y) => y.puesto === i.puesto)
        if (!u) return [i.id, { ts: null, valores: {}, fallidas: [], antigua: false }]
        const l = lecturaDesde(u, p.links.find((y) => y.puesto === i.puesto)?.link.equipo, ahora), suyo = pvPropio(l.valores)
        return [i.id, { ts: l.ts, valores: l.valores, fallidas: l.fallidas, antigua: l.antigua, ...(suyo.de === 'entradas' && suyo.w !== null && { pvPropio: suyo.w }) }]
      })),
    },
  }
}

// ── El día ──

const HORA = 3_600_000
type CuboDeUno = Pick<typeof cubos.$inferSelect, 'ts' | 'origen' | 'pv' | 'carga' | 'red' | 'bateria' | 'soc' | 'generador' | 'tension' | 'contadores' | 'medidas'> & { pvDe: DeDondePv }

/** ¿Ese día, o cerca, se guardó lo de cada uno? */
export const conVarios = (s: Pick<Sistema, 'variosDesde'>, hasta: Date) => !!s.variosDesde && s.variosDesde < hasta

/** Los días de cada uno y, sumados, el de la planta. Falso: ese día no hubo nada de cada uno, vale el camino de siempre. */
export async function consolidarPlanta(ctx: Ctx, s: Sistema & { conBateria: boolean }, dia: string, desde: Date, hasta: Date): Promise<boolean> {
  const p = await plantaDe(ctx, s.id), [a, b] = [new Date(desde.getTime() - 36 * HORA), new Date(hasta.getTime() + 36 * HORA)]
  const deUno = await ctx.bd.select().from(cubosInversor).where(and(eq(cubosInversor.sistemaId, s.id), gte(cubosInversor.ts, a), lt(cubosInversor.ts, b))).orderBy(asc(cubosInversor.ts))
  const dentro = (c: { ts: Date }) => c.ts >= desde && c.ts < hasta
  if (!deUno.some(dentro)) return false
  const dePlanta = await ctx.bd.select().from(cubos).where(and(eq(cubos.sistemaId, s.id), gte(cubos.ts, a), lt(cubos.ts, b))).orderBy(asc(cubos.ts)), suyos = dePlanta.filter(dentro), { origen } = suyos.at(-1)!
  // Lo que se guardó habiendo uno solo es de aquel; y si vuelve a haber uno, de ese.
  const solo = p.inversores.length === 1 ? p.inversores[0]!.puesto : null, por = new Map<string, CuboDeUno[]>()
  const meter = (k: string | null, c: CuboDeUno) => { if (k && c.origen === origen) por.set(k, [...(por.get(k) ?? []), c]) }
  for (const c of deUno) meter(c.puesto, c)
  for (const c of dePlanta) if (c.pvEstimado === null) {
    const k = c.ts < s.variosDesde! ? s.historiaDe : solo
    if (k && !por.get(k)?.some((x) => x.ts.getTime() === c.ts.getTime())) meter(k, { ...c, pvDe: 'declarado' })
  }
  const cambios = await ctx.bd.select().from(relevos).where(and(eq(relevos.sistemaId, s.id), gte(relevos.ts, a), lt(relevos.ts, b)))
  const ahora = ctx.ahora().getTime(), fin = Math.min(hasta.getTime(), Math.floor(ahora / CUBO_MS) * CUBO_MS), transcurridos = Math.max(Math.floor((Math.min(hasta.getTime(), ahora) - desde.getTime()) / CUBO_MS), 1)
  const conSol: number[] = [], enElDia: number[] = []
  for (let t = desde.getTime(); t < hasta.getTime(); t += CUBO_MS) if (seEsperan(t, s)) (t < fin ? conSol : enElDia).push(t)

  const dias = new Map<string, DiaDeUno>()
  for (const [puesto, sinOrden] of por) {
    const todos = sinOrden.sort((x, y) => x.ts.getTime() - y.ts.getTime()), hoy = todos.filter(dentro)
    if (!hoy.length) continue
    // El que declara lo del grupo también lo cuenta así: su contador no vale, y se suma lo medido.
    const fiable = !hoy.some((c) => c.pvDe === 'entradas'), limpio = (c: CuboDeUno): CuboDeUno => (fiable ? c : { ...c, contadores: Object.fromEntries(Object.entries(c.contadores).filter(([k]) => !/^energia\.\w+\.pv$/.test(k))) })
    const r = resumirDia(hoy.map(limpio), desde, transcurridos, {
      antes: todos.filter((c) => c.ts < desde).map(limpio), despues: todos.filter((c) => c.ts >= hasta).map(limpio), fin: hasta, inversores: p.inversores.length,
      relevos: cambios.filter((c) => (c.puesto ?? s.historiaDe) === puesto).map((c) => c.ts.getTime()),
    })
    const tiene = new Set(hoy.filter((c) => c.pv !== null).map((c) => c.ts.getTime())), medidos = conSol.filter((t) => tiene.has(t)).length
    // Con contador da igual lo que callara a media mañana, si se le oyó hasta el final.
    const contado = fiable && hoy.at(-1)!.contadores['energia.hoy.pv'] !== undefined && (conSol.at(-1) ?? 0) - hoy.at(-1)!.ts.getTime() <= HORA / 2
    const d: DiaDeUno = {
      pv: r.pv, importada: r.importada, exportada: r.exportada, cargaBateria: r.cargaBateria, descargaBateria: r.descargaBateria, generador: r.generador,
      entero: p.inversores.find((i) => i.puesto === puesto)?.conPaneles === false ? hoy.length >= transcurridos * 0.9 : r.pv !== null && (contado || medidos >= conSol.length * 0.9), pvEstimado: hoy.some((c) => c.pvDe === 'sin_comprobar' && !!c.pv),
      cobertura: Math.min(1, (s.conBateria ? hoy.length : medidos) / Math.max(s.conBateria ? (hasta.getTime() - desde.getTime()) / CUBO_MS : conSol.length + enElDia.length, 1)),
    }
    dias.set(puesto, d)
    const fila = { sistemaId: s.id, puesto, dia, origen, ...d, medidas: medidasDe(hoy) }
    await ctx.bd.insert(diariosInversor).values(fila).onConflictDoUpdate({ target: [diariosInversor.sistemaId, diariosInversor.puesto, diariosInversor.dia], set: fila })
  }
  const pinza = conPinza(p) ?? solo, U = await deLaPlanta(ctx, s.id, p), { sitios, libres } = asientos(p, [...dias].map(([puesto, d]) => ({ puesto, d })))
  const idos = [...dias].filter(([k]) => !p.puestos.includes(k)).map(([, d]) => d), mismos = suyos.filter((c) => c.origen === origen)
  const x = juntarDia(sitios.map((i) => ({ conPaneles: i.conPaneles, conBateria: sueleDe(U, i.puesto)?.has('bateria.potencia') ?? s.conBateria, dia: i.fila?.d ?? null })), [...idos, ...libres.map((l) => l.d)],
    (pinza && dias.get(pinza)) || null, mismos, { conCalle: s.tipo !== 'aislado', conBateria: s.conBateria, deTodoElDia: completo(mismos, 'carga', transcurridos) })
  const fila = {
    sistemaId: s.id, dia, origen, pv: x.pv, carga: x.carga, cargaCalculada: x.carga === null ? null : true, importada: x.importada, exportada: x.exportada,
    cargaBateria: x.cargaBateria, descargaBateria: x.descargaBateria, bateriaDeCalle: null, ...columnasDe(x.origen, x.generador), regla: REGLA,
    cobertura: Math.min(1, x.cobertura), medidas: medidasDe(mismos), van: x.van, pvEstimado: x.pvEstimado,
  }
  await ctx.bd.insert(diarios).values(fila).onConflictDoUpdate({ target: [diarios.sistemaId, diarios.dia], set: fila })
  return true
}
