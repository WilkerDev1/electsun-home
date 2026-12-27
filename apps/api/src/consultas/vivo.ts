/** Lo de ahora: la última lectura y el estado del monitoreo. */
import { and, asc, eq, gte, lt, lte } from 'drizzle-orm'
import { aparenteDe, conAparente } from '@electsun/instalacion'
import { metricaDe, type Api, type Perfil } from '@electsun/contratos'
import { cargarPerfiles } from '@electsun/perfiles'
import { crudo, cubos, links, sistemas, ultimos } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { amperios } from '../dominio/acometida.ts'
import { COLUMNAS } from '../dominio/tramo.ts'
import { SIN_CALLE_V } from '../dominio/situacion.ts'
import { CUBO_MS } from '../dominio/energia.ts'
import { llegadasDesde, valorDe } from './historia.ts'
import { comoEsta } from './conexion.ts'
import { anotadoDe } from './generador.ts'
import { comoUno } from './enlaces.ts'
import { lecturaDePlanta, plantaDe, revisarPlanta } from './planta.ts'

let cargados: Perfil[] | undefined
/** El perfil de registros con el que el Link lee ese equipo. */
export const perfilDeRegistros = (id: string | null | undefined): Perfil | undefined => (cargados ??= cargarPerfiles()).find((p) => p.id === id)

const lentasDe = new WeakMap<Perfil, Set<string>>()
/** Las claves que el perfil no lee en cada vuelta, también las que se calculan a partir de ellas. */
function lentas(perfil: Perfil): Set<string> {
  let s = lentasDe.get(perfil)
  if (!s) {
    s = new Set(perfil.registros.filter((r) => r.ritmo === 'lenta' || r.ritmo === 'unica').map((r) => r.clave))
    for (const d of perfil.derivados) if (d.terminos.some((t) => s!.has(t.clave))) s.add(d.clave)
    lentasDe.set(perfil, s)
  }
  return s
}

/** Lo que se lee cada minuto vale unos minutos aunque no venga en el último mensaje. */
const VIGENCIA_LENTA_MS = 6 * 60_000

export async function lecturaDe(ctx: Ctx, sistemaId: string): Promise<Api.Lectura | null> {
  const [u] = await ctx.bd.select().from(ultimos).where(eq(ultimos.sistemaId, sistemaId))
  if (!u) return null
  const [s] = await ctx.bd.select({ id: sistemas.id, tipo: sistemas.tipo, red: sistemas.red }).from(sistemas).where(eq(sistemas.id, sistemaId)), p = await plantaDe(ctx, sistemaId)
  if (p.inversores.length > 1) {
    // Los que ya estaban así antes de guardarse por separado, o el que se acaba de añadir.
    if (!u.planta) await revisarPlanta(ctx, sistemaId)
    const x = (await lecturaDePlanta(ctx, s!, p))!, t = x.ts.getTime()
    if (!s?.red) return x.lectura
    // Lo que mueven los motores de cada línea lo sabe cada inversor, no la suma.
    const motores = Object.values(x.lectura.porInversor ?? {}).filter((i) => !i.antigua).reduce((a, i) => a + reactiva(i.valores), 0)
    return { ...x.lectura, corrientesCalculadas: corrientesDe(s.red, { ts: x.ts, valores: Object.fromEntries(Object.entries(x.valores).map(([k, v]) => [k, [v, t]])) }, motores, p.cuelgaAntes) }
  }
  const [l] = await ctx.bd.select({ equipo: links.equipo }).from(links).where(eq(links.sistemaId, sistemaId))
  const lectura = lecturaDesde(u, l?.equipo, ctx.ahora())
  lectura.valores = await conSusVA(u, lectura.valores, (desde) => ctx.bd.select({ ts: crudo.ts, valores: crudo.valores }).from(crudo)
    .where(and(eq(crudo.sistemaId, sistemaId), eq(crudo.origen, u.origen), gte(crudo.ts, desde), lte(crudo.ts, u.ts))).orderBy(asc(crudo.ts)))
  return s?.red ? { ...lectura, corrientesCalculadas: corrientesDe(s.red, u, reactiva(lectura.valores), !!(await anotadoDe(ctx, sistemaId))?.cuelgaAntes) } : lectura
}

/**
 * Lo que decía el inversor a esa hora: lo leído en ese tramo de cinco minutos hasta entonces o, si ya no se guarda, la media del
 * tramo. Nulo: de esa hora no hay nada.
 */
export async function lecturaDeEntonces(ctx: Ctx, sistemaId: string, cuando: Date): Promise<Api.Lectura | null> {
  const inicio = new Date(Math.floor(cuando.getTime() / CUBO_MS) * CUBO_MS), fin = new Date(inicio.getTime() + CUBO_MS)
  const filas = await ctx.bd.select().from(crudo).where(and(eq(crudo.sistemaId, sistemaId), gte(crudo.ts, inicio), lt(crudo.ts, fin))).orderBy(asc(crudo.ts))
  const hasta = filas.filter((f) => f.ts <= cuando), usa = hasta.length ? hasta : filas.slice(0, 1), ultima = usa.at(-1)
  const suyas = usa.filter((f) => f.origen === ultima?.origen)
  if (ultima) return { ts: ultima.ts.toISOString(), origen: ultima.origen, valores: ponerVA(Object.assign({}, ...suyas.map((f) => f.valores)), suyas), fallidas: ultima.fallidas, antigua: false }
  const [c] = await ctx.bd.select().from(cubos).where(and(eq(cubos.sistemaId, sistemaId), eq(cubos.ts, inicio)))
  if (!c) return null
  const valores = Object.fromEntries([...Object.keys(COLUMNAS), ...Object.keys(c.medidas)].flatMap((k) => { const x = valorDe(c, k); return x === null ? [] : [[k, x]] }))
  return { ts: c.ts.toISOString(), origen: c.origen, valores, fallidas: [], antigua: false }
}

/** Los VA de cada línea y, de cuándo son, lo que les pone el paquete de la instalación. */
const VA = /^crudo\.respaldo\.\d\.potenciaAparente$/, DE_VA = /^crudo\.respaldo\.\d\.(potenciaAparente|aparente\.\w+)$/
type DeVuelta = { ts: Date; valores: Api.Lectura['valores'] }
/**
 * Los VA llegan cada minuto y los vatios cada pocos segundos: juntando lo último de cada uno saldrían unos VA de hace un rato con los
 * vatios de ahora. El paquete dice hasta cuándo valen, con las vueltas tal como llegaron.
 */
function ponerVA(valores: Api.Lectura['valores'], vueltas: DeVuelta[]): Api.Lectura['valores'] {
  const ultima = conAparente(vueltas.map((f) => ({ ts: f.ts.getTime(), valores: f.valores }))).at(-1) ?? {}
  return Object.fromEntries([...Object.entries(valores).filter(([k]) => !DE_VA.test(k)), ...Object.entries(ultima).filter(([k]) => DE_VA.test(k))]) as Api.Lectura['valores']
}
/** Solo donde el equipo da VA se piden las vueltas de atrás: en las demás casas no cuesta nada. */
export async function conSusVA(u: { ts: Date; valores: Record<string, unknown> }, valores: Api.Lectura['valores'], vueltas: (desde: Date) => Promise<DeVuelta[]>): Promise<Api.Lectura['valores']> {
  return Object.keys(u.valores).some((k) => VA.test(k)) ? ponerVA(valores, await vueltas(new Date(u.ts.getTime() - VIGENCIA_LENTA_MS))) : valores
}

/** Lo que los motores del respaldo hacen ir y venir por el cable sin gastarlo, de los VA que aún valen. Sin VA, cero: queda «al menos». */
function reactiva(valores: Api.Lectura['valores']): number {
  return [1, 2, 3].reduce((q, n) => {
    const s = aparenteDe(valores, n), w = valores[`crudo.respaldo.${n}.potencia`]
    return s && typeof w === 'number' ? q + Math.sqrt(Math.max(0, s.va ** 2 - w ** 2)) : q
  }, 0)
}

/**
 * Solo con potencia y tensión de la misma lectura: una de hace un rato con otra de ahora no es una medida. A lo de la casa se le
 * suma lo que mueven sus motores. Con algo colgando antes de la pinza, lo de la calle no se sabe.
 */
function corrientesDe(red: Api.Acometida, u: Pick<typeof ultimos.$inferSelect, 'ts' | 'valores'>, motores: number, cuelgaAntes: boolean): NonNullable<Api.Lectura['corrientesCalculadas']> {
  const n = (k: string) => { const x = u.valores[k]; return x && x[1] === u.ts.getTime() && typeof x[0] === 'number' ? x[0] : null }
  const calle = n('red.tension')
  // Sin luz de la calle, lo que alimenta la casa es la salida de respaldo.
  const casa = calle !== null && calle >= SIN_CALLE_V ? calle : n('respaldo.tension')
  const de = (w: number | null, v: number | null) => (w === null || v === null ? null : amperios(red, w, v))
  // Con motores pasa más corriente de la que dicen los vatios: es «al menos».
  const gasta = n('carga.potencia')
  return { calle: cuelgaAntes ? null : de(n('red.potencia'), calle), casa: de(gasta === null ? null : Math.hypot(gasta, motores), casa), inversor: de(n('inversor.potencia'), casa), alMenos: true }
}

/** La lectura que sale de lo último guardado y de lo que dijo ser el equipo. */
export function lecturaDesde(u: Omit<typeof ultimos.$inferSelect, 'planta'> & { planta?: typeof ultimos.$inferSelect['planta'] }, equipo: (typeof links.$inferSelect)['equipo'] | undefined, ahora: Date): Api.Lectura {
  const perfil = perfilDeRegistros(equipo?.perfil)
  const deRitmoLento = perfil ? lentas(perfil) : new Set<string>()
  const valores: Api.Lectura['valores'] = {}
  for (const [k, [v, t]] of Object.entries(u.valores)) {
    const deAhora = t === u.ts.getTime()
    if (deAhora || (deRitmoLento.has(k) && u.ts.getTime() - t <= VIGENCIA_LENTA_MS && !u.fallidas.includes(k))) valores[k] = v
  }
  return {
    ts: u.ts.toISOString(), origen: u.origen, valores, fallidas: u.fallidas,
    antigua: ahora.getTime() - u.ts.getTime() > 3 * Math.max(u.ritmo, 5) * 1000,
    ...(u.planta && { inversores: { leidos: u.planta.leidos, de: u.planta.de }, ausentes: u.planta.ausentes, ...(u.planta.pvEstimado && { pvEstimado: true }), ...(u.planta.bateriaEstimada && { bateriaEstimada: true }), ...(u.planta.cargaCalculada && { cargaCalculada: true }) }),
  }
}

/** El cliente recibe solo las métricas marcadas para él. */
export function lecturaPara(l: Api.Lectura, rol: Api.Rol): Api.Lectura {
  if (rol !== 'cliente') return l
  const ve = (k: string) => k === 'inversor.estado' || metricaDe(k)?.cliente === true
  const suyos = <T,>(x: Record<string, T>) => Object.fromEntries(Object.entries(x).filter(([k]) => ve(k)))
  return {
    ...l, valores: suyos(l.valores), fallidas: l.fallidas.filter(ve), ...(l.ausentes && { ausentes: suyos(l.ausentes) }),
    ...(l.porInversor && { porInversor: Object.fromEntries(Object.entries(l.porInversor).map(([id, x]) => [id, { ...x, valores: suyos(x.valores), fallidas: x.fallidas.filter(ve) }])) }),
  }
}

export const nombreEquipo = (e: { marca: string | null; modelo: string | null } | null | undefined) =>
  [e?.marca, e?.modelo].filter(Boolean).join(' ') || null

/** `conLlegaron`: cuesta recorrer un mes de datos, y en una lista nadie lo mira. */
export async function monitoreoDe(ctx: Ctx, sistemaId: string, conLlegaron = true, linkId?: string): Promise<Api.Monitoreo | null> {
  const p = await plantaDe(ctx, sistemaId), l = comoUno(p.links.map((x) => x.link).filter((x) => !linkId || x.linkId === linkId))
  if (!l) return null
  const [u] = await ctx.bd.select({ origen: ultimos.origen }).from(ultimos).where(eq(ultimos.sistemaId, sistemaId))
  const [s] = await ctx.bd.select({ planta: sistemas.plantaEmulada }).from(sistemas).where(eq(sistemas.id, sistemaId))
  return armarMonitoreo(l, {
    ...enlacesApi(l.linkId, p.links, p.inversores.length, !linkId),
    origen: u?.origen, planta: s?.planta, estar: await comoEsta(ctx, l),
    llegaron: conLlegaron ? await llegadasDesde(ctx, sistemaId, l.vinculado ?? l.registradoDesde) : undefined,
  })
}

/** Cuál lee cada Link, donde hay más de uno. `todos`: también los demás. */
export const enlacesApi = (linkId: string, L: { link: typeof links.$inferSelect; canal: number; inversorId: string | null }[], inversores: number, todos = true): Pick<Parameters<typeof armarMonitoreo>[1], 'inversorId' | 'links'> => ({
  ...(inversores > 1 && { inversorId: L.find((x) => x.link.linkId === linkId)!.inversorId }),
  ...(L.length > 1 && todos && { links: L.map(({ link: x, canal, inversorId }) => ({ linkId: x.linkId, ...(canal && { idModbus: canal }), inversorId, enLinea: x.enLinea, ultimaLectura: x.ultimaLectura?.toISOString() ?? null, inversorDetectado: nombreEquipo(x.equipo) })) }),
})

/** Con lo ya leído: para quien arma muchos a la vez. */
export function armarMonitoreo(l: typeof links.$inferSelect, x: {
  origen: Api.Lectura['origen'] | undefined; planta: string | null | undefined; estar: { desde: Date | null; volviendo: boolean }; llegaron: Api.Monitoreo['llegaron']
  /** Solo con varios inversores. */
  inversorId?: string | null
  /** Solo con varios Links. */
  links?: Api.Monitoreo['links']
}): Api.Monitoreo {
  return {
    linkId: l.linkId, ...(x.inversorId !== undefined && { inversorId: x.inversorId }), enLinea: l.enLinea, metodo: l.metodo ?? 'manual',
    origen: l.equipo?.origen ?? x.origen ?? (x.planta ? 'emulado' : 'real'),
    inversorDetectado: nombreEquipo(l.equipo),
    ultimaLectura: l.ultimaLectura?.toISOString() ?? null,
    desde: x.estar.desde?.toISOString() ?? null, ...(x.estar.volviendo && { volviendo: true as const }),
    salida: l.estado?.red ?? null,
    version: l.estado?.firmware ?? null,
    via: l.estado?.via ?? null,
    // De un equipo que no contesta no se sabe la señal ni lo que guarda.
    senalDbm: l.enLinea ? l.estado?.senal ?? null : null,
    enCola: l.enLinea ? l.estado?.enCola ?? null : null,
    ultimaSenal: !l.enLinea && typeof l.estado?.senal === 'number' && l.visto ? { dbm: l.estado.senal, ts: l.visto.toISOString() } : null,
    llegaron: x.llegaron, ...(x.links && { links: x.links }),
  }
}
