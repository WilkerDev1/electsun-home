/**
 * Sistemas con varios inversores: de quién es cada lectura, y lo de la planta a partir de lo de cada uno (`dominio/planta.ts`).
 * Lo de cada uno va en las tablas `*_inversor`; lo de la planta, en las de siempre. Con un solo inversor aquí no se guarda nada.
 */
import { createHash } from 'node:crypto'
import { lte, and, asc, between, eq, getTableColumns, gte, inArray, isNull, lt, sql } from 'drizzle-orm'
import { SIN_TAMANO_KW, vecesTope, type Api } from '@electsun/contratos'
import { crudo, crudoInversor, cubos, cubosInversor, diarios, diariosInversor, equipos, links, relevos, sistemas, strings, ultimos, ultimosInversor } from '../bd/esquema.ts'
import { nombresDeInversores, repartirAvisos, type Suyo } from '../alertas.ts'
import { lectores } from './enlaces.ts'
import { ErrorHttp, type Ctx } from '../contexto.ts'
import { columnasDe, completo, CUBO_MS, REGLA, resumirDia } from '../dominio/energia.ts'
import { raices } from '../dominio/instalacion.ts'
import { juntar, juntarDia, pvPropio, repartirBaterias, type Baterias, type DeDondePv, type DiaDeUno, type Parte, type Sitio, type VanTramo } from '../dominio/planta.ts'
import { acumular, COLUMNAS, resumirTramo, type Leida } from '../dominio/tramo.ts'
import { kwDe } from './equipos.ts'
import { anotadoDe } from './generador.ts'
import { medidasDe, seEsperan } from './historia.ts'
import { lecturaDesde, conSusVA } from './vivo.ts'

type Sistema = typeof sistemas.$inferSelect
type Link = typeof links.$inferSelect
type Ultimo = typeof ultimosInversor.$inferSelect

/** El inversor que se pide no es de ese sistema. */
export const noEsDeAqui = () => new ErrorHttp(404, 'no_existe', 'Ese inversor no es de este sistema.')

export interface Planta {
  /** Los inversores puestos, con el sitio al que pertenece su historia. */
  inversores: ({ id: string; puesto: string; conPinza: boolean; /** Nulo: no se sabe de qué tamaño es. */ kw: number | null } & Sitio)[]
  /** Los Links del sistema, el primero que se vinculó delante, y de qué sitio es lo que mandan. */
  links: { link: Link; /** Su dirección Modbus, si el Link lee varios; si no, cero. */ canal: number; inversorId: string | null; puesto: string }[]
  /** Lo que se cuenta: los sitios de la ficha y lo de los Links que no se sabe a cuál leen. */
  puestos: string[]
  conBateria: boolean
  /** La casa toma ahora de una planta eléctrica que nadie mide. */
  generadorSuelto: boolean
  /** Hay una pinza dibujada. Solo cuenta si no se sabe qué inversor la lee. */
  pinzaSinDueno: boolean
  /** Algo cuelga entre el medidor y los inversores: lo de la pinza no es lo de la calle. */
  cuelgaAntes: boolean
}

/** Por cuánto crece el tope de lo que pasa por la entrada, que es lo de todos juntos. El que no se sabe de qué tamaño es cuenta con el de siempre. */
export const vecesDelSitio = (p: Planta): number => vecesTope(p.inversores.reduce((a, i) => a + (i.kw ?? SIN_TAMANO_KW), 0))

/** De un Link sin inversor conocido. Sale de su nombre: al saberse cuál es, se encuentra. */
const sinSaber = (linkId: string, canal: number) => { const h = createHash('md5').update(canal ? `link:${linkId}:${canal}` : `link:${linkId}`).digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20)}` }

export async function plantaDe(ctx: Ctx, sistemaId: string): Promise<Planta> {
  const filas = await ctx.bd.select({ tipo: equipos.tipo, id: equipos.id, reemplazaA: equipos.reemplazaA, retirado: equipos.retirado, orden: equipos.orden, conPinza: equipos.conPinza, catalogoId: equipos.catalogoId, cantidad: equipos.cantidad }).from(equipos)
    .where(and(eq(equipos.sistemaId, sistemaId), inArray(equipos.tipo, ['inversor', 'bateria']))).orderBy(asc(equipos.orden)), todos = filas.filter((e) => e.tipo === 'inversor')
  const R = raices(todos), puestos = todos.filter((e) => !e.retirado)
  const S = puestos.length < 2 ? [] : await ctx.bd.select({ inversorId: strings.inversorId, mppt: strings.mppt }).from(strings).where(eq(strings.sistemaId, sistemaId))
  const anotado = puestos.length < 2 ? null : await anotadoDe(ctx, sistemaId)
  const inversores = puestos.map((e) => {
    const suyas = S.filter((x) => x.inversorId === null || x.inversorId === e.id)
    return { id: e.id, puesto: R.get(e.id) ?? e.id, conPinza: e.conPinza, kw: kwDe([e]), entradas: [...new Set(suyas.map((x) => `pv.${x.mppt}`))], conPaneles: !S.length || suyas.length > 0, ...(anotado?.enBorne.includes(e.id) && { conGenerador: true }) }
  })
  const suyos = (await lectores(ctx, eq(links.sistemaId, sistemaId)))
    .map((x) => { const i = inversores.find((y) => y.id === x.inversorId); return { link: x.link, canal: x.canal, inversorId: i?.id ?? null, puesto: i?.puesto ?? sinSaber(x.link.linkId, x.canal) } })
  return { inversores, conBateria: filas.some((e) => e.tipo === 'bateria' && !e.retirado), generadorSuelto: !!anotado?.suelto, pinzaSinDueno: !!anotado?.pinza, cuelgaAntes: !!anotado?.cuelgaAntes, links: suyos, puestos: [...new Set([...inversores.map((i) => i.puesto), ...suyos.filter((l) => !l.inversorId).map((l) => l.puesto)])] }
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

/** Lo que se mira hacia atrás para saber si dos inversores leen la misma batería. */
const RATO_BATERIA = 6 * 3_600_000
/** De quién es cada batería, según los tramos de antes de `hasta`. Solo se pregunta si hay más de una que mirar. */
async function bateriasDe(ctx: Ctx, sistemaId: string, p: Planta, U: Ultimo[], hasta: Date): Promise<Baterias | undefined> {
  const con = p.inversores.filter((i) => U.some((u) => u.puesto === i.puesto && 'bateria.potencia' in u.valores))
  if (con.length < 2) return undefined
  const filas = await ctx.bd.select({ ts: cubosInversor.ts, puesto: cubosInversor.puesto, origen: cubosInversor.origen, bateria: cubosInversor.bateria, soc: cubosInversor.soc, tension: sql<number | null>`(${cubosInversor.medidas} ->> 'bateria.tension')::float`, corriente: sql<number | null>`(${cubosInversor.medidas} ->> 'bateria.corriente')::float` }).from(cubosInversor)
    .where(and(eq(cubosInversor.sistemaId, sistemaId), inArray(cubosInversor.puesto, con.map((i) => i.puesto)), gte(cubosInversor.ts, new Date(hasta.getTime() - RATO_BATERIA)), lt(cubosInversor.ts, hasta)))
  return repartir(p, filas)
}
/** `filas`: los tramos de cada uno. */
function repartir(p: Planta, filas: { ts: Date; puesto: string; bateria: number | null; soc: number | null; tension: number | null; corriente: number | null }[]): Baterias {
  const deUno = (f: (typeof filas)[number]) => Object.fromEntries(Object.entries({ 'bateria.potencia': f.bateria, 'bateria.soc': f.soc, 'bateria.tension': f.tension, 'bateria.corriente': f.corriente }).filter((x): x is [string, number] => x[1] !== null))
  return repartirBaterias([...Map.groupBy(filas, (f) => f.ts.getTime()).values()].map((L) => p.inversores.map((i) => { const f = L.find((x) => x.puesto === i.puesto); return f ? deUno(f) : null })), p.inversores.length)
}

/** Lo de la planta en `ref`, y de quién. Con todos callados, lo último que se supo. */
function sumarAhora(s: Pick<Sistema, 'tipo'>, p: Planta, U: Ultimo[], ahora: Date, baterias?: Baterias) {
  const T = Math.max(...U.map((u) => u.ts.getTime())), ultimo = U.find((u) => u.ts.getTime() === T)!
  const ref = U.some((u) => fresco(u, ahora.getTime())) ? Math.max(ahora.getTime(), T) : T
  // Una lectura real no se suma con una emulada.
  const leidos = U.filter((u) => fresco(u, ref) && u.origen === ultimo.origen), pinza = conPinza(p)
  const partes = asientos(p, leidos).sitios.map((x): Parte => ({
    valores: x.fila && lecturaDesde(x.fila, p.links.find((l) => l.puesto === x.puesto)?.link.equipo, ahora).valores,
    pinza: x.conPinza, suele: sueleDe(U, x.puesto), entradas: x.entradas, conPaneles: x.conPaneles, conGenerador: x.conGenerador,
  }))
  // El mismo corte para el total y para lo de cada uno. Con todos callados, ninguno es de ahora.
  const hayAlguno = U.some((u) => fresco(u, ahora.getTime())), contados = new Set(hayAlguno ? leidos.map((u) => u.puesto) : [])
  return { contados, ts: new Date(T), origen: ultimo.origen, ritmo: Math.max(...leidos.map((u) => u.ritmo)), ...juntar(partes, { hayPinza: !!pinza, conCalle: s.tipo !== 'aislado', conBateria: p.conBateria, generadorSuelto: p.generadorSuelto, pinzaSinDueno: p.pinzaSinDueno, cuelgaAntes: p.cuelgaAntes, baterias }) }
}

/** Con el tramo de la última lectura dentro. */
const hastaLoUltimo = (U: Ultimo[]) => new Date(Math.max(...U.map((u) => u.ts.getTime())) + 1)

export async function ponerUltimo(ctx: Ctx, s: Pick<Sistema, 'id' | 'tipo'>, p: Planta) {
  const U = await deLaPlanta(ctx, s.id, p)
  if (!U.length) return null
  const x = sumarAhora(s, p, U, ctx.ahora(), await bateriasDe(ctx, s.id, p, U, hastaLoUltimo(U)))
  const fila = {
    sistemaId: s.id, ts: x.ts, origen: x.origen, ritmo: x.ritmo, fallidas: [], valores: Object.fromEntries(Object.entries(x.valores).map(([k, v]) => [k, [v, x.ts.getTime()] as [number, number]])),
    planta: { leidos: x.leidos, de: x.de, ausentes: x.ausentes, pvEstimado: x.pvEstimado, cargaCalculada: x.cargaCalculada, bateriaEstimada: x.bateriaEstimada },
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
  await repartirAvisos(ctx, s.id, p, historiaDe)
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
    await repartirAvisos(tx, sistemaId, p, null)
  })
}

/** Ya se sabe a cuál lee ese Link: lo que mandó hasta ahora es de ese. */
export async function adoptar(ctx: Ctx, sistemaId: string, linkId: string, canal = 0): Promise<void> {
  const viejo = sinSaber(linkId, canal), nuevo = (await plantaDe(ctx, sistemaId)).links.find((l) => l.link.linkId === linkId && l.canal === canal)?.puesto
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
export interface DeQuien { linkId?: string; canal?: number; inversorId?: string }
/** Por dónde entra una lectura: `uno`, por el camino de siempre; nulo, de un Link que ya no lee ningún inversor de aquí. */
export async function caminoDe(ctx: Ctx, sistemaId: string, ts: Date, quien: DeQuien): Promise<{ s: Sistema; p: Planta; puesto: string } | 'uno' | null> {
  const p = await plantaDe(ctx, sistemaId), link = p.links.find((l) => l.link.linkId === quien.linkId && l.canal === (quien.canal ?? 0))
  if (p.inversores.length < 2) {
    // Queda uno y siguen dos Links, o un Link con varios en el cable: solo vale el suyo.
    return link && p.links.length > 1 && link !== (p.links.find((l) => l.inversorId) ?? p.links[0]) ? null : 'uno'
  }
  const s = (await sistemaDe(ctx, sistemaId))!, puesto = p.inversores.find((i) => i.id === quien.inversorId)?.puesto ?? link?.puesto ?? p.inversores[0]!.puesto
  // De la cola del Link, de cuando era el único.
  return s.variosDesde && ts < s.variosDesde && !(await venianDeUno(ctx, sistemaId)) ? 'uno' : { s, p, puesto }
}

/** Guarda la lectura de un inversor y rehace lo de la planta. Nulo: ya estaba. */
export async function guardarDeUno(ctx: Ctx, x: { s: Sistema; p: Planta; puesto: string }, leida: Leida, inicio: Date, tarde: boolean): Promise<{ reciente: boolean; valores: Record<string, number>; manda: boolean; quien: Suyo | null; pinza: boolean; previa: Ultimo | undefined } | null> {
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
  return { quien: nombresDeInversores(p).find((i) => i.puesto === puesto) ?? null, pinza: puesto === pinza, previa: previo, reciente, valores: total!.valores, manda: puesto === (leidos.find((u) => u.puesto === pinza) ?? leidos.sort((a, b) => (a.puesto < b.puesto ? -1 : 1))[0])?.puesto }
}

/** De cuál se pregunta. Nulo: es el único que hay, y lo suyo es lo del sistema. */
export async function puestoDe(ctx: Ctx, sistemaId: string, inversorId: string): Promise<string | null> {
  const p = await plantaDe(ctx, sistemaId), i = p.inversores.find((x) => x.id === inversorId)
  if (!i) throw noEsDeAqui()
  return p.inversores.length > 1 ? i.puesto : null
}

/** Los días de un inversor. Los de antes de separarse, si era el que había, son los del sistema. */
export async function diasDeUno(ctx: Ctx, sistemaId: string, puesto: string, desde: string, hasta: string) {
  const suyos = (await ctx.bd.select().from(diariosInversor).where(and(eq(diariosInversor.sistemaId, sistemaId), eq(diariosInversor.puesto, puesto), between(diariosInversor.dia, desde, hasta))).orderBy(asc(diariosInversor.dia))).map((d) => ({ ...d, carga: null as number | null }))
  const antes = await ctx.bd.select(getTableColumns(diarios)).from(diarios).innerJoin(sistemas, and(eq(sistemas.id, diarios.sistemaId), eq(sistemas.historiaDe, puesto)))
    .where(and(eq(diarios.sistemaId, sistemaId), between(diarios.dia, desde, hasta), isNull(diarios.pvEstimado))).orderBy(asc(diarios.dia))
  return [...antes.filter((d) => !suyos.some((x) => x.dia === d.dia)), ...suyos]
}

/** Los tramos de un inversor, como los del sistema. El que hubo primero sigue con lo de cuando estaba solo. */
export async function tramosDeUno(ctx: Ctx, sistemaId: string, puesto: string, desde: Date, hasta: Date): Promise<(typeof cubos.$inferSelect)[]> {
  const [s] = await ctx.bd.select({ variosDesde: sistemas.variosDesde, historiaDe: sistemas.historiaDe }).from(sistemas).where(eq(sistemas.id, sistemaId))
  const suyos = (await ctx.bd.select().from(cubosInversor).where(and(eq(cubosInversor.sistemaId, sistemaId), eq(cubosInversor.puesto, puesto), gte(cubosInversor.ts, desde), lt(cubosInversor.ts, hasta))).orderBy(asc(cubosInversor.ts)))
    .map(({ puesto: _, pvDe, ...c }) => ({ ...c, van: null, pvEstimado: pvDe === 'sin_comprobar' }))
  if (s?.historiaDe !== puesto || !s.variosDesde || s.variosDesde <= desde) return suyos
  const vistos = new Set(suyos.map((c) => c.ts.getTime()))
  const antes = await ctx.bd.select().from(cubos).where(and(eq(cubos.sistemaId, sistemaId), gte(cubos.ts, desde), lt(cubos.ts, new Date(Math.min(hasta.getTime(), s.variosDesde.getTime()))))).orderBy(asc(cubos.ts))
  return [...antes.filter((c) => !vistos.has(c.ts.getTime())), ...suyos]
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
  const U = await deLaPlanta(ctx, s.id, p), cubo = tramoDeTodos(s, p, U, inicio, todos, tarde, await bateriasDe(ctx, s.id, p, U, new Date(inicio.getTime() + CUBO_MS))), { sistemaId: _, ts: __, ...set } = cubo
  await ctx.bd.insert(cubos).values(cubo).onConflictDoUpdate({ target: [cubos.sistemaId, cubos.ts], set })
}

/** `todos`: los de cada uno en ese tramo; al menos uno. `U`: lo último de cada uno, que dice qué suele dar. */
export function tramoDeTodos(s: Pick<Sistema, 'id' | 'tipo'>, p: Planta, U: Ultimo[], inicio: Date, todos: Omit<typeof cubosInversor.$inferSelect, 'sistemaId'>[], tarde: boolean, baterias?: Baterias) {
  const origen = todos.find((c) => c.origen === 'real')?.origen ?? todos[0]!.origen, filas = todos.filter((c) => c.origen === origen)
  const x = juntar(asientos(p, filas).sitios.map(({ fila: c, ...i }): Parte => ({
    valores: c && { ...c.medidas, ...Object.fromEntries(POR_COLUMNA.flatMap(([k, col]) => (c[col] === null ? [] : [[k, c[col]]]))) },
    ...(c && { pv: { w: c.pv, de: c.pvDe } }), pinza: i.conPinza, suele: sueleDe(U, i.puesto), entradas: i.entradas, conPaneles: i.conPaneles, conGenerador: i.conGenerador,
  })), { hayPinza: !!conPinza(p), conCalle: s.tipo !== 'aislado', conBateria: p.conBateria, generadorSuelto: p.generadorSuelto, pinzaSinDueno: p.pinzaSinDueno, cuelgaAntes: p.cuelgaAntes, baterias })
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
  const x = sumarAhora(s, p, U, ahora, await bateriasDe(ctx, s.id, p, U, hastaLoUltimo(U)))
  return {
    valores: x.valores, ts: x.ts,
    lectura: {
      ts: x.ts.toISOString(), origen: x.origen, valores: x.valores, fallidas: [], antigua: !x.contados.size,
      inversores: { leidos: x.leidos, de: x.de }, ausentes: x.ausentes, ...(x.pvEstimado && { pvEstimado: true }), ...(x.bateriaEstimada && { bateriaEstimada: true }), ...(x.cargaCalculada && { cargaCalculada: true }),
      porInversor: Object.fromEntries(await Promise.all(p.inversores.map(async (i) => {
        const u = U.find((y) => y.puesto === i.puesto)
        if (!u) return [i.id, { ts: null, valores: {}, fallidas: [], antigua: false }] as const
        const l = lecturaDesde(u, p.links.find((y) => y.puesto === i.puesto)?.link.equipo, ahora), suyo = pvPropio(l.valores, i.entradas)
        const valores = await conSusVA(u, l.valores, (desde) => ctx.bd.select({ ts: crudoInversor.ts, valores: crudoInversor.valores }).from(crudoInversor)
          .where(and(eq(crudoInversor.sistemaId, s.id), eq(crudoInversor.puesto, i.puesto), eq(crudoInversor.origen, u.origen), gte(crudoInversor.ts, desde), lte(crudoInversor.ts, u.ts))).orderBy(asc(crudoInversor.ts)))
        return [i.id, { ts: l.ts, valores, fallidas: l.fallidas, antigua: !x.contados.has(i.puesto), ...(suyo.de === 'entradas' && suyo.w !== null && { pvPropio: suyo.w }) }] as const
      }))),
    },
  }
}

// ── El día ──

const HORA = 3_600_000
type CuboDeUno = Pick<typeof cubos.$inferSelect, 'ts' | 'origen' | 'pv' | 'carga' | 'red' | 'bateria' | 'soc' | 'generador' | 'tension' | 'contadores' | 'medidas'> & { pvDe: DeDondePv }

/** ¿Ese día, o cerca, se guardó lo de cada uno? */
export const conVarios = (s: Pick<Sistema, 'variosDesde'>, hasta: Date) => !!s.variosDesde && s.variosDesde < hasta

/** Se leyó a todos y la calle, y aun así no se supo lo que gastaba la casa: la planta eléctrica, o una batería que no se sabe de quién es. */
const sinCasa = (T: CuboDeUno[] | (typeof cubos.$inferSelect)[]) => { const L = T.filter((c) => c.pv !== null && c.red !== null); return L.filter((c) => c.carga === null).length > L.length * 0.1 }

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

  const dias = new Map<string, DiaDeUno>(), sitio = vecesDelSitio(p)
  for (const [puesto, sinOrden] of por) {
    const todos = sinOrden.sort((x, y) => x.ts.getTime() - y.ts.getTime()), hoy = todos.filter(dentro)
    if (!hoy.length) continue
    // El que declara lo del grupo también lo cuenta así: su contador no vale, y se suma lo medido.
    const fiable = !hoy.some((c) => c.pvDe === 'entradas'), limpio = (c: CuboDeUno): CuboDeUno => (fiable ? c : { ...c, contadores: Object.fromEntries(Object.entries(c.contadores).filter(([k]) => !/^energia\.\w+\.pv$/.test(k))) })
    const r = resumirDia(hoy.map(limpio), desde, transcurridos, {
      antes: todos.filter((c) => c.ts < desde).map(limpio), despues: todos.filter((c) => c.ts >= hasta).map(limpio), fin: hasta, veces: { suyo: vecesTope(p.inversores.find((i) => i.puesto === puesto)?.kw), sitio },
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
  // Con todo el día a la vista se sabe mejor que en vivo si dos leen la misma batería.
  const conBat = sitios.filter((i) => i.fila && i.fila.d.cargaBateria !== null).length > 1
  const baterias = conBat ? repartir({ ...p, inversores: sitios }, deUno.filter((c) => dentro(c) && c.origen === origen).map((c) => ({ ...c, tension: c.medidas['bateria.tension'] ?? null, corriente: c.medidas['bateria.corriente'] ?? null }))) : undefined
  const x = juntarDia(sitios.map((i, k) => ({ ...(baterias && { bateriaDe: baterias.de[k]! }), conPaneles: i.conPaneles, conBateria: sueleDe(U, i.puesto)?.has('bateria.potencia') ?? s.conBateria, dia: i.fila?.d ?? null })), [...idos, ...libres.map((l) => l.d)],
    (pinza && dias.get(pinza)) || null, mismos, { conCalle: s.tipo !== 'aislado', cuelgaAntes: p.cuelgaAntes, conBateria: s.conBateria, deTodoElDia: completo(mismos, 'carga', transcurridos), bateriaSinSaber: baterias?.duda, sinCasa: sinCasa(mismos) })
  const fila = {
    sistemaId: s.id, dia, origen, pv: x.pv, carga: x.carga, cargaCalculada: x.carga === null ? null : true, importada: x.importada, exportada: x.exportada,
    cargaBateria: x.cargaBateria, descargaBateria: x.descargaBateria, bateriaDeCalle: null, ...columnasDe(x.origen, x.generador), regla: REGLA,
    cobertura: Math.min(1, x.cobertura), medidas: medidasDe(mismos), van: x.van, pvEstimado: x.pvEstimado, bateriaEstimada: x.bateriaEstimada,
  }
  await ctx.bd.insert(diarios).values(fila).onConflictDoUpdate({ target: [diarios.sistemaId, diarios.dia], set: fila })
  return true
}
