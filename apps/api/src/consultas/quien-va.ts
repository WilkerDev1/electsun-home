/** De quién es cada visita, y dónde queda lo que hizo quien ya no la lleva: lo trabajado sin señal no se pierde ni pisa lo de otro. */
import { randomUUID } from 'node:crypto'
import { and, eq, inArray, sql } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { hechosVisita, solicitudes, visitas } from '../bd/esquema.ts'
import { ErrorHttp, noExiste, type Ctx } from '../contexto.ts'
import { diaLocal, ZONA } from '../dominio/tiempo.ts'
import { enAgenda, vanA } from './agenda.ts'
import { deTipo } from './motivos.ts'
import type { Visita } from './visitas.ts'

type Alguien = { id: string; rol: Api.Rol }

export async function cargarVisita(ctx: Ctx, id: string): Promise<Visita> {
  const [v] = await ctx.bd.select().from(visitas).where(eq(visitas.id, id))
  if (!v) throw noExiste()
  return v
}

/** Lo suyo lo anota quien va, o la oficina. Una que aún no es de nadie, cualquiera que atienda el sistema. */
export function exigirQueVaya(v: Visita, u: Alguien) {
  const van = vanA(v)
  if (u.rol !== 'administrador' && van.length && !van.includes(u.id)) throw new ErrorHttp(403, 'no_es_tu_visita', 'Solo anota en ella quien va a la visita.')
}

/** La lleva, o la llevó. */
export const laLlevo = (v: Pick<Visita, 'tecnicoId' | 'acompanan' | 'tuvieron'>, usuario: string) => vanA(v).includes(usuario) || v.tuvieron.includes(usuario)

/** Lo que tarda como mucho en llegar lo que alguien hizo sin señal. */
export const DIAS_DE_MARGEN = 7
/** Cuándo fue suya por última vez. De una de antes de anotarlo, lo más tarde que pudo ser. */
const dejoDeSerSuya = (ctx: Ctx, v: Visita, usuario: string): number =>
  vanA(v).includes(usuario) ? (v.cancelada ?? (v.estado === 'cerrada' ? v.cerrada : null) ?? ctx.ahora()).getTime()
    : Date.parse(v.dejaron[usuario] ?? '') || (v.enviada ?? v.cerrada ?? v.cancelada ?? ctx.ahora()).getTime()
/** Lo de una visita que ya no es suya entra unos días. Después se queda en su teléfono: una vieja no devuelve la entrada. */
function exigirATiempo(ctx: Ctx, v: Visita, usuario: string): void {
  if (ctx.ahora().getTime() - dejoDeSerSuya(ctx, v, usuario) <= DIAS_DE_MARGEN * 86_400_000) return
  throw new ErrorHttp(403, 'no_es_tu_visita', `Esta visita dejó de ser tuya hace más de ${DIAS_DE_MARGEN} días. Lo que anotaste sigue en tu teléfono.`)
}

/** Fueron varios y este aún no ha dicho que terminó: lo suyo puede estar por llegar. */
export async function faltaEl(ctx: Ctx, v: Visita, usuario: string): Promise<boolean> {
  const van = vanA(v)
  if (van.length < 2 || !van.includes(usuario)) return false
  const [dijo] = await ctx.bd.select({ id: hechosVisita.id }).from(hechosVisita).where(and(eq(hechosVisita.visitaId, v.id), eq(hechosVisita.tecnicoId, usuario), eq(hechosVisita.que, 'termine'))).limit(1)
  return !dijo
}

const suyaAparte = async (ctx: Ctx, id: string, u: Alguien): Promise<Visita | undefined> =>
  u.rol !== 'tecnico' ? undefined : (await ctx.bd.select().from(visitas).where(and(eq(visitas.aparteDe, id), eq(visitas.tecnicoId, u.id))))[0]
const abierta = (v: Visita) => v.estado === 'en_curso' || v.estado === 'pendiente_validacion'

/** La que lee: la suya, mientras no se valide; después, la que pidió. */
export async function dondeLee(ctx: Ctx, id: string, u: Alguien): Promise<Visita> {
  const v = await cargarVisita(ctx, id), suya = await suyaAparte(ctx, id, u)
  return suya && abierta(suya) && !vanA(v).includes(u.id) ? suya : v
}

/**
 * La visita en la que queda lo que manda. Casi siempre, la que dice. Si se canceló o se la quitaron sin dársela a nadie,
 * vuelve a ser suya; si ya es de otro, o la oficina la cerró sin esperar a este de los que iban, se le abre una aparte.
 */
export async function dondeAnota(ctx: Ctx, id: string, u: Alguien): Promise<Visita> {
  const v = await cargarVisita(ctx, id)
  if (u.rol !== 'tecnico') return v
  const van = vanA(v), suya = await suyaAparte(ctx, id, u)
  // Si se la devolvieron, lo que dejó sin enviar se acaba donde estaba.
  const deVuelta = (x: Visita) => { if (x.estado !== 'cancelada') return x; exigirATiempo(ctx, x, u.id); return recuperar(ctx, x.id, u) }
  if (suya && (!van.includes(u.id) || suya.estado === 'en_curso')) return deVuelta(suya)
  if (van.includes(u.id)) {
    if (v.estado !== 'cerrada' || !(await faltaEl(ctx, v, u.id))) return deVuelta(v)
    exigirATiempo(ctx, v, u.id)
    return apartar(ctx, id, u)
  }
  if (!v.tuvieron.includes(u.id)) { exigirQueVaya(v, u); return v }
  exigirATiempo(ctx, v, u.id)
  return van.length ? apartar(ctx, id, u) : recuperar(ctx, id, u)
}

/** Si puede mandar algo de ella sin que la casa sea suya: la lleva, o la llevó hace poco. Con error, si hace demasiado. */
export async function puedeMandar(ctx: Ctx, v: Visita, u: Alguien): Promise<boolean> {
  if (u.rol !== 'tecnico' || !laLlevo(v, u.id)) return false
  if (!(vanA(v).includes(u.id) && v.estado !== 'cancelada') && !(await suyaAparte(ctx, v.id, u))) exigirATiempo(ctx, v, u.id)
  return true
}

/** La que volvió a abrirse con lo que él mandó, sin que la oficina se la diera: la lee mientras no se valide. De la casa, nada. */
export const soloEscribe = (v: Visita, usuario: string) => !!v.llego && !v.llego.dada && abierta(v) && vanA(v).includes(usuario)

const llegoDe = (ctx: Ctx, v: Visita, u: Alguien) => ({ porque: v.estado === 'cancelada' ? 'cancelada' as const : 'reasignada' as const, motivo: vanA(v).includes(u.id) && v.estado === 'cerrada' ? 'Se cerró antes de que llegara lo suyo' : v.motivoCancelada, fecha: ctx.ahora().toISOString() })
/** El día en que estuvo, según lo que marcó; sin marcas, hoy. */
const diaDe = (ctx: Ctx, marcas: { cuando: Date }[]) => diaLocal(new Date(Math.min(ctx.ahora().getTime(), ...marcas.map((m) => m.cuando.getTime()))), ZONA)
const susMarcas = (tx: Ctx, id: string, u: Alguien) => tx.bd.select({ cuando: hechosVisita.cuando }).from(hechosVisita).where(and(eq(hechosVisita.visitaId, id), eq(hechosVisita.tecnicoId, u.id), inArray(hechosVisita.que, ['llegue', 'termine'])))

async function recuperar(ctx: Ctx, id: string, u: Alguien): Promise<Visita> {
  const r = await enAgenda(ctx, async (tx) => {
    const v = await cargarVisita(tx, id), van = vanA(v)
    // Lo ya enviado no espera nada más. Y pudo cambiar mientras se esperaba el turno.
    if (v.enviada || v.estado === 'cerrada' || (v.estado !== 'cancelada' && van.length)) return v
    const [x] = await tx.bd.update(visitas).set({
      estado: 'en_curso', cancelada: null, motivoCancelada: null, tecnicoId: v.tecnicoId ?? u.id, dia: v.dia ?? diaDe(tx, await susMarcas(tx, id, u)),
      tuvieron: v.tuvieron.filter((t) => t !== u.id), llego: llegoDe(tx, v, u),
    }).where(eq(visitas.id, id)).returning()
    // Lo que la pidió vuelve a estar en marcha, salvo lo que ya tomó otra visita.
    const pedidas = deTipo(v.motivos.filter((m) => !v.deja?.includes(m)), 'solicitud')
    if (pedidas.length) await tx.bd.update(solicitudes).set({ estado: 'en_proceso', visitaId: id }).where(and(inArray(solicitudes.id, pedidas), eq(solicitudes.estado, 'enviada')))
    return x!
  })
  await ctx.vivo.revisar()
  return r
}

async function apartar(ctx: Ctx, id: string, u: Alguien): Promise<Visita> {
  const r = await enAgenda(ctx, async (tx) => {
    const v = await cargarVisita(tx, id), ya = await suyaAparte(tx, id, u)
    if (ya) return ya
    const marcas = await susMarcas(tx, id, u)
    const [x] = await tx.bd.insert(visitas).values({
      id: randomUUID(), aparteDe: v.id, tecnicoId: u.id, estado: 'en_curso', dia: diaDe(tx, marcas), llego: llegoDe(tx, v, u),
      sistemaId: v.sistemaId, tipo: v.tipo, plantilla: v.plantilla, orden: v.orden, motivo: v.motivo, motivos: v.motivos, deja: v.deja,
      alertaId: v.alertaId, solicitudId: v.solicitudId, hallazgoId: v.hallazgoId, duracionMin: v.duracionMin, llevar: v.llevar,
    }).returning()
    // Lo que marcó es de su viaje: en la del otro diría que ya fue o que ya terminó.
    await tx.bd.update(hechosVisita).set({ visitaId: x!.id }).where(and(eq(hechosVisita.visitaId, id), eq(hechosVisita.tecnicoId, u.id)))
    return x!
  })
  await ctx.vivo.revisar()
  return r
}

/** Las demás del mismo viaje. */
export async function lasDelViaje(ctx: Ctx, v: Visita) {
  const de = v.aparteDe ?? v.id
  return ctx.bd.select({ id: visitas.id, tecnicoId: visitas.tecnicoId, estado: visitas.estado }).from(visitas)
    .where(and(sql`(${visitas.aparteDe} = ${de} or ${visitas.id} = ${de})`, sql`${visitas.id} <> ${v.id}`))
}
