/** La instalación de un sistema: leerla, apuntar cambios y las lecturas del medidor. Cómo se rehace está en `dominio/instalacion.ts`. */
import { createHash, randomUUID } from 'node:crypto'
import { and, asc, desc, eq, gte, inArray, isNull, ne, or, sql } from 'drizzle-orm'
import { equipo as delCatalogo } from '@electsun/catalogo'
import type { Api } from '@electsun/contratos'
import { comparar, conPinzaDe, debeMarcar, faltas, type Instalacion, type LecturaMedidor, type Tramo } from '@electsun/instalacion'
import { cambiosInstalacion, campoVisita, dibujos, diarios, equipos, fotos, hechosVisita, lecturasMedidor, links, sistemas, strings, visitas, type CambioGuardado, type GarantiaGuardada } from '../bd/esquema.ts'
import { ErrorHttp, type Ctx } from '../contexto.ts'
import { anotada } from '../dominio/acometida.ts'
import { acometidaDe, dePlantilla, enOrden, losDeshechos, raices, rehacer, servicioDe, sitioDe, type Hecho, type Partida, type Que, type Rehecha } from '../dominio/instalacion.ts'
import { diaLocal, inicioDia, sumarDias, sumarMeses } from '../dominio/tiempo.ts'
import { armarPerfil, filaEquipo, inversoresDe, nombreDe, TIPO_EQUIPO } from './equipos.ts'
import { tecnicaDe } from './ficha.ts'
import { coberturaDe, consolidar, consolidarDia, origenActual } from './historia.ts'
import { DIAS_DE_MARGEN, laLlevo } from './quien-va.ts'
import { puedeVer, type Quien, type Sistema } from './sistemas.ts'

type Fila = typeof cambiosInstalacion.$inferSelect
type DeFicha = Extract<Que, { que: 'equipo' | 'quitar_equipo' | 'string' | 'quitar_string' }>
/** Los que solo apunta el servidor para no repetirse. */
const propios = (c: CambioGuardado): c is Exclude<CambioGuardado, Que> => c.que === 'foto_quitada' || c.que === 'entera'
const hechoDe = (f: Fila): Hecho[] => (propios(f.cambio) ? [] : [{ id: f.id, cuando: f.cuando.getTime(), quien: f.quien, cambio: f.cambio }])
const registro = (ctx: Ctx, sistemaId: string) => ctx.bd.select().from(cambiosInstalacion).where(eq(cambiosInstalacion.sistemaId, sistemaId)).orderBy(asc(cambiosInstalacion.cuando), asc(cambiosInstalacion.id))

export interface Leida extends Rehecha { filas: Fila[]; base: Instalacion; conLink: boolean; inversores: (typeof equipos.$inferSelect)[] }
/** Rehecha con lo de este momento: la ficha, el Link y el registro. */
export async function leerInstalacion(ctx: Ctx, s: Sistema): Promise<Leida> {
  const todos = await ctx.bd.select().from(equipos).where(eq(equipos.sistemaId, s.id)).orderBy(asc(equipos.orden), asc(equipos.id)), R = raices(todos)
  const { equipos: puestos, strings: cadenas } = armarPerfil({
    equipos: todos.filter((e) => !e.retirado), strings: await ctx.bd.select().from(strings).where(eq(strings.sistemaId, s.id)).orderBy(asc(strings.mppt), asc(strings.nombre)),
  })
  const [link] = await ctx.bd.select({ id: links.linkId }).from(links).where(eq(links.sistemaId, s.id)), filas = await registro(ctx, s.id)
  const varios = inversoresDe({ equipos: puestos }).length > 1
  const p: Partida = {
    tipo: s.tipo, conLink: !!link, red: servicioDe(s.red), circuito: s.circuito ?? [], inicioDia: (d) => inicioDia(d, s.zonaHoraria).getTime(),
    equipos: puestos.map((e) => {
      const t = e.ficha ? tecnicaDe(e) : null, tecnica = t?.tipo === 'inversor' ? (({ corrientesPorEntradaA: _, ...x }) => x)(t) : t
      return { id: R.get(e.id)!, catalogoId: e.catalogoId, tipo: e.tipo, modelo: nombreDe(e), cantidad: e.cantidad, tecnica }
    }),
    strings: cadenas.map((x) => ({ id: x.id, mppt: x.mppt, nombre: x.nombre, panelId: R.get(x.panelId) ?? x.panelId, enSerie: x.enSerie, ...(varios && { inversorId: x.inversorId && (R.get(x.inversorId) ?? null) }) })),
  }
  const r = rehacer(p, filas.flatMap(hechoDe)), real = new Map([...R].map(([id, raiz]) => [raiz, id]))
  const inst: Instalacion = {
    ...r.inst, piezas: r.inst.piezas.map((x) => (x.equipo ? { ...x, equipo: real.get(x.equipo) ?? x.equipo } : x)),
    equipos: r.inst.equipos.map((e) => ({ ...e, id: real.get(e.id) ?? e.id })), strings: r.inst.strings.map((x) => ({ ...x, panelId: real.get(x.panelId) ?? x.panelId, ...(x.inversorId && { inversorId: real.get(x.inversorId) ?? x.inversorId }) })),
  }
  const inversores = inversoresDe({ equipos: todos.filter((e) => !e.retirado) })
  return { ...r, inst: conPinzaDe(inst, inversores.find((e) => e.conPinza)?.id), filas, base: dePlantilla(p, r.como), conLink: !!link, inversores }
}

/** Una huella de lo que se dibuja: si algo cambió, por aquí o por la ficha, es otra. */
export const versionDe = (r: Pick<Rehecha, 'inst' | 'como'>): string => createHash('sha256').update(JSON.stringify([r.como, r.inst])).digest('hex').slice(0, 16)

/** Si tiene medición neta: lo último que alguien anotó. Nulo: nadie lo ha dicho. */
export async function medicionNetaDe(ctx: Ctx, s: Sistema): Promise<boolean | null> {
  // Sin anotaciones del servicio no hace falta rehacerla entera.
  const [hay] = await ctx.bd.select({ id: cambiosInstalacion.id }).from(cambiosInstalacion)
    .where(and(eq(cambiosInstalacion.sistemaId, s.id), sql`${cambiosInstalacion.cambio}::text like '%medicionNeta%'`)).limit(1)
  return hay ? (await leerInstalacion(ctx, s)).inst.servicio?.medicionNeta ?? null : null
}

// ── El circuito de siempre, con lo que dice la instalación ──

const TRAMOS: readonly Api.TramoCircuito[] = ['bateria', 'calle', 'salida', 'casa', 'generador', 'datos']
/** Lo anotado de cada tramo. Donde hay pieza y cable mandan ellos; `conductores`, que el paquete no tiene, se queda en la ficha. */
export function circuitoDe(s: Sistema, r: Pick<Leida, 'inst' | 'base'>): Api.TramoAnotado[] {
  const clave = (t: Pick<Api.TramoAnotado, 'tramo' | 'stringId'>) => `${t.tramo}|${t.stringId ?? ''}`, suyos = new Set(r.inst.strings.map((x) => x.id))
  const fijos = (s.circuito ?? []).filter((t) => t.stringId === null || suyos.has(t.stringId)), hay = new Map(fijos.map((t) => [clave(t), t]))
  const otros = [...r.inst.strings.map((x) => ({ tramo: 'string' as const, stringId: x.id })), ...TRAMOS.map((tramo) => ({ tramo, stringId: null }))].filter((t) => !hay.has(clave(t)))
  return [...fijos, ...otros].flatMap((t): Api.TramoAnotado[] => {
    const antes = hay.get(clave(t)), sitio = sitioDe(r.base, t), cable = r.inst.cables.find((c) => c.id === sitio?.cable), protege = r.inst.piezas.find((x) => x.id === sitio?.protege)
    if (!cable) return antes ? [antes] : []
    const x = { calibre: cable.calibre ?? null, tipo: cable.tipo ?? null, conductores: antes?.conductores ?? null, proteccionA: sitio!.protege ? protege?.amperios ?? null : antes?.proteccionA ?? null }
    if (Object.values(x).every((v) => v === null)) return []
    const ultimo = [cable.anotado, protege?.anotado].reduce((a, b) => (b && (!a || b.cuando > a.cuando) ? b : a), null)
    const deAntes = antes && (!ultimo || inicioDia(antes.fecha, s.zonaHoraria).getTime() >= ultimo.cuando)
    return [{ tramo: t.tramo, stringId: t.stringId, ...x, ...(deAntes || !ultimo ? { anotadoPor: antes?.anotadoPor ?? null, fecha: antes!.fecha } : { anotadoPor: ultimo.quien || null, fecha: diaLocal(new Date(ultimo.cuando), s.zonaHoraria) }) }]
  })
}

// ── Apuntar cambios ──

const TOPE = 5000
/** Con el sistema tomado: dos a la vez van una detrás de otra. */
export async function tomarSistema(tx: Ctx, id: string): Promise<Sistema> {
  const [s] = await tx.bd.select().from(sistemas).where(eq(sistemas.id, id)).for('update')
  return s!
}
const tocaFicha = (c: Que) => c.que === 'equipo' || c.que === 'quitar_equipo' || c.que === 'string' || c.que === 'quitar_string' || (c.que === 'como' && (c.datos.tipo !== undefined || c.datos.pinzaDe !== undefined)) || (c.que === 'servicio' && c.datos.voltaje !== undefined)

/** Lo que ya se hizo en la ficha por otro camino: queda apuntado para que algo más viejo, que llegue después, no lo deshaga. */
export async function apuntarHecho(tx: Ctx, sistemaId: string, u: Pick<Quien, 'id' | 'nombre'> | null, lista: DeFicha[]): Promise<void> {
  const ahora = tx.ahora()
  if (lista.length) await tx.bd.insert(cambiosInstalacion).values(lista.map((cambio) => ({ id: randomUUID(), sistemaId, cambio, cuando: ahora, recibido: ahora, usuarioId: u?.id ?? null, quien: u?.nombre ?? '', aplicado: true })))
}

export type Rechazado = Api.RespuestaCambios['rechazados'][number]
/** Con el sistema tomado. Uno repetido no se apunta otra vez. `ficha`: si cambió algo de ella. */
export async function apuntar(tx: Ctx, s: Sistema, u: Quien, lista: readonly Api.CambioInstalacion[]): Promise<{ rechazados: Rechazado[]; ficha: boolean }> {
  const ahora = tx.ahora(), rechazados: Rechazado[] = [], ids = lista.map((c) => c.id)
  const ya = new Map((await tx.bd.select({ id: cambiosInstalacion.id, s: cambiosInstalacion.sistemaId }).from(cambiosInstalacion).where(inArray(cambiosInstalacion.id, ids))).map((x) => [x.id, x.s]))
  const nuevos = lista.filter((c) => !ya.has(c.id))
  for (const c of lista) if (ya.has(c.id) && ya.get(c.id) !== s.id) rechazados.push({ id: c.id, codigo: 'ya_existe', mensaje: 'Ese identificador ya es de otro cambio.' })
  if (nuevos.length) {
    const [{ n }] = await tx.bd.select({ n: sql<number>`count(*)::int` }).from(cambiosInstalacion).where(eq(cambiosInstalacion.sistemaId, s.id)) as [{ n: number }]
    if (n + nuevos.length > TOPE) throw new ErrorHttp(409, 'demasiados', `Este sistema ya tiene ${n} cambios anotados.`)
  }
  const deOtro = async (tabla: typeof equipos | typeof strings, id: string) => { const [x] = await tx.bd.select({ s: tabla.sistemaId }).from(tabla).where(eq(tabla.id, id)); return !!x && x.s !== s.id }
  // De los que ya estaban al dar de alta, que no cambian de tipo.
  const tipoDe = async (id: string) => (await tx.bd.select({ tipo: equipos.tipo }).from(equipos).where(and(eq(equipos.id, id), sql`${equipos.orden} < ${DESDE_AQUI}`)))[0]?.tipo
  const hechos = new Set((nuevos.some((c) => c.que === 'deshacer') ? await registro(tx, s.id) : []).filter((f) => f.aplicado).map((f) => f.id))
  const porque = async (c: Api.CambioInstalacion): Promise<[string, string] | null> => {
    if ((c.que === 'equipo' || c.que === 'quitar_equipo') && await deOtro(equipos, c.equipo)) return ['equipo_ajeno', 'Ese equipo no es de este sistema.']
    if ((c.que === 'string' || c.que === 'quitar_string') && await deOtro(strings, c.string)) return ['string_ajeno', 'Ese string no es de este sistema.']
    if (c.que === 'equipo' && c.datos.es && 'catalogoId' in c.datos.es && !delCatalogo(c.datos.es.catalogoId)) return ['equipo_desconocido', `No está en el catálogo: ${c.datos.es.catalogoId}`]
    if (c.que === 'equipo' && (c.datos.cantidad ?? 1) > 1 && (c.datos.es ? queEs(c.datos.es).tipo : await tipoDe(c.equipo)) === 'inversor') return ['uno_por_uno', 'Cada inversor se anota aparte, con su serie.']
    if (c.que === 'deshacer' && hechos.has(c.cambio)) return ['ya_en_la_ficha', 'Ese cambio ya está en la ficha: se corrige con otro.']
    if (c.que === 'pieza' && /^(inversor|bateria|monitoreo|string):/.test(c.pieza) && (c.datos.marca !== undefined || c.datos.modelo !== undefined)) return ['de_la_ficha', 'Su marca y su modelo son los del equipo.']
    return null
  }
  const valen: (typeof cambiosInstalacion.$inferInsert)[] = []
  for (const c of new Map(nuevos.map((x) => [x.id, x])).values()) {
    const mal = await porque(c)
    if (mal) { rechazados.push({ id: c.id, codigo: mal[0], mensaje: mal[1] }); continue }
    const { id, cuando, ...cambio } = c
    valen.push({ id, sistemaId: s.id, cambio: cambio as Que, cuando: new Date(Math.min(Date.parse(cuando), ahora.getTime())), recibido: ahora, usuarioId: u.id, quien: u.nombre, aplicado: tocaFicha(cambio as Que) ? false : null })
  }
  if (valen.length) await tx.bd.insert(cambiosInstalacion).values(valen).onConflictDoNothing()
  return { rechazados, ficha: valen.length > 0 && await ponerEnLaFicha(tx, s) }
}

const llave = (c: Que) => (c.que === 'equipo' || c.que === 'quitar_equipo' ? c.equipo : c.que === 'string' || c.que === 'quitar_string' ? c.string : c.que)
/**
 * Los que cambian la ficha y aún no lo han hecho. Lo que espera a otro se vuelve a mirar cada vez que llega algo. Lleguen en
 * el orden que lleguen, la ficha acaba igual: lo quitado no vuelve por una corrección, sea de antes o de después; de lo que
 * se añadió aquí, el tipo es lo último dicho; y un panel no se quita ni deja de serlo mientras haya un string que lo use.
 */
async function ponerEnLaFicha(tx: Ctx, s: Sistema): Promise<boolean> {
  const todas = await registro(tx, s.id), fuera = losDeshechos(todas.flatMap(hechoDe))
  const orden = (f: Fila) => ({ cuando: f.cuando.getTime(), id: f.id }), deFicha = todas.filter((f) => f.aplicado !== null && !fuera.has(f.id))
  let algo = false
  for (let hubo = true; hubo;) {
    hubo = false
    for (const f of deFicha.filter((x) => x.aplicado === false)) {
      const suyos = deFicha.filter((x) => llave(x.cambio as Que) === llave(f.cambio as Que)), despues = suyos.filter((x) => enOrden(orden(x), orden(f)) > 0)
      const espera = await ponerUno(tx, s, f, suyos, despues, deFicha)
      if (espera !== null) {
        if (espera !== f.espera) await tx.bd.update(cambiosInstalacion).set({ espera }).where(eq(cambiosInstalacion.id, f.id))
        f.espera = espera
        continue
      }
      await tx.bd.update(cambiosInstalacion).set({ aplicado: true, espera: null }).where(eq(cambiosInstalacion.id, f.id))
      f.aplicado = true; hubo = algo = true
    }
  }
  return algo
}

/** Los añadidos aquí van detrás de los del alta, por la hora en que se añadieron y no por la de llegada: de su orden sale cuál es el «Inversor 1». */
const DESDE_AQUI = 1000, ANTES_DE_TODO = Date.UTC(2026, 0, 1)
const ordenDe = (f: Fila) => DESDE_AQUI + Math.max(0, Math.floor((f.cuando.getTime() - ANTES_DE_TODO) / 1000))

/** Junta lo dicho de una cosa en el orden en que se dijo. */
const juntar = <T extends object>(filas: Fila[]): Partial<T> => Object.assign({}, ...filas.flatMap((x) => { const c = x.cambio as Que; return 'datos' in c ? [c.datos] : [] }))

/** Nulo: hecho, o ya no hace falta. Si no, qué lo impide de momento. */
async function ponerUno(tx: Ctx, s: Sistema, f: Fila, suyos: Fila[], despues: Fila[], todas: Fila[]): Promise<string | null> {
  const c = f.cambio as Que
  /** Lo suyo que nadie dijo de otra forma más tarde. */
  const vigente = <T extends object>(datos: T): Partial<T> => { const luego = juntar(despues); return Object.fromEntries(Object.entries(datos).filter(([k, v]) => v !== undefined && !(k in luego))) as Partial<T> }
  const quitado = suyos.some((x) => (x.cambio as Que).que.startsWith('quitar'))
  switch (c.que) {
    case 'como': {
      const { tipo, pinzaDe } = vigente(c.datos)
      if (pinzaDe && await inversorPuesto(tx, s, pinzaDe, todas) === null) return 'Ese inversor no está en el sistema.'
      if (pinzaDe !== undefined) await tx.bd.update(equipos).set({ conPinza: pinzaDe === null ? false : sql`${equipos.id} = ${pinzaDe}::uuid` }).where(eq(equipos.sistemaId, s.id))
      if (tipo) await tx.bd.update(sistemas).set({ tipo }).where(eq(sistemas.id, s.id))
      return null
    }
    case 'servicio': {
      const [x] = await tx.bd.select({ red: sistemas.red, puesta: sistemas.redPuesta }).from(sistemas).where(eq(sistemas.id, s.id)), desde = x!.puesta ?? (x!.red?.fecha ? inicioDia(x!.red.fecha, s.zonaHoraria) : null)
      if (desde && desde > f.cuando) return null
      const { voltaje, fases } = c.datos
      await tx.bd.update(sistemas).set({ redPuesta: f.cuando, red: voltaje && fases ? anotada(acometidaDe({ voltaje, fases }, x!.red), { nombre: f.quien }, diaLocal(f.cuando, s.zonaHoraria), x!.red) : null }).where(eq(sistemas.id, s.id))
      return null
    }
    case 'equipo': {
      const [e] = await tx.bd.select().from(equipos).where(eq(equipos.id, c.equipo))
      if (e && e.sistemaId !== s.id) return 'Ese equipo no es de este sistema.'
      if (e?.retirado) return 'Ese equipo ya no está instalado.'
      if (!e && quitado) return null
      const deAqui = !e || e.orden >= DESDE_AQUI, usado = !!e && deAqui && e.tipo === 'panel' && await conStrings(tx, e.id)
      const { fuera, porque } = queTipoNo(suyos, !deAqui ? e!.tipo : usado ? 'panel' : null)
      if (fuera.has(f.id)) return porque
      despues = despues.filter((x) => !fuera.has(x.id))
      return ponerEquipo(tx, s, c.equipo, e, e ? vigente(c.datos) : juntar<DatosEquipo>(suyos.filter((x) => !fuera.has(x.id))), suyos)
    }
    case 'quitar_equipo': {
      const [e] = await tx.bd.select().from(equipos).where(and(eq(equipos.id, c.equipo), eq(equipos.sistemaId, s.id)))
      if (!e || e.retirado) return null
      if (await conStrings(tx, e.id)) return 'Hay strings con ese panel: antes hay que quitarlos o ponerles otro.'
      const [visto] = await tx.bd.select({ id: visitas.id }).from(visitas).where(and(eq(visitas.sistemaId, s.id), or(
        sql`${visitas.sistemaInicial} -> 'equipos' @> ${JSON.stringify([{ id: e.id }])}::jsonb`, sql`${visitas.cambios} @> ${JSON.stringify([{ equipoId: e.id }])}::jsonb`))).limit(1)
      if (visto || e.reemplazaA) return 'Ya hay una visita con ese equipo: se retira en una visita.'
      await tx.bd.update(cambiosInstalacion).set({ quitado: e }).where(eq(cambiosInstalacion.id, f.id))
      f.quitado = e
      await tx.bd.delete(equipos).where(eq(equipos.id, e.id))
      return null
    }
    case 'string': {
      const [x] = await tx.bd.select().from(strings).where(eq(strings.id, c.string))
      if (x && x.sistemaId !== s.id) return 'Ese string no es de este sistema.'
      if (!x && quitado) return null
      type Datos = Extract<Que, { que: 'string' }>['datos']
      const d: Datos = x ? vigente(c.datos) : juntar<Datos>(suyos), { mppt, nombre, panelId, enSerie } = d
      const entero = !!x || (mppt !== undefined && !!nombre && !!panelId && enSerie !== undefined)
      if (panelId && !(await panelPuesto(tx, s, panelId, entero ? todas : null))) return 'Ese panel no está en el sistema.'
      if (d.inversorId) {
        const puesto = await inversorPuesto(tx, s, d.inversorId, todas)
        if (puesto === null) return 'Ese inversor no está en el sistema.'
        if (!puesto) d.inversorId = null
      }
      if (x) { if (Object.keys(d).length) await tx.bd.update(strings).set(d).where(eq(strings.id, x.id)); return null }
      if (!entero) return 'Falta su entrada, su nombre, su panel o cuántos van en serie.'
      await tx.bd.insert(strings).values({ id: c.string, sistemaId: s.id, ...d, mppt: mppt!, nombre: nombre!, panelId: panelId!, enSerie: enSerie! })
      return null
    }
    case 'quitar_string': await tx.bd.delete(strings).where(and(eq(strings.id, c.string), eq(strings.sistemaId, s.id))); return null
    default: return null
  }
}

type DatosEquipo = Extract<Que, { que: 'equipo' }>['datos']
const conStrings = async (tx: Ctx, panel: string) => (await tx.bd.select({ id: strings.id }).from(strings).where(eq(strings.panelId, panel)).limit(1)).length > 0
const queEs = (es: NonNullable<DatosEquipo['es']>) => ('catalogoId' in es ? { catalogoId: es.catalogoId, tipo: TIPO_EQUIPO[delCatalogo(es.catalogoId)!.type], marca: null, modelo: null } : { catalogoId: null, marca: null, modelo: null, ...es })
const esDe = (x: Fila) => { const c = x.cambio as Que; return c.que === 'equipo' && c.datos.es ? queEs(c.datos.es) : null }

/** De lo que se dijo que es, lo que no puede ser de momento: con `solo`, de otro tipo y sin nada posterior que sí valga. */
function queTipoNo(suyos: Fila[], solo: Api.EquipoInstalado['tipo'] | null): { fuera: Set<string>; porque: string } {
  const dichos = suyos.filter((x) => esDe(x)), manda = solo === null ? dichos.length - 1 : dichos.findLastIndex((x) => esDe(x)!.tipo === solo)
  return {
    fuera: new Set(dichos.slice(manda + 1).map((x) => x.id)),
    porque: solo === 'panel' && dichos[0] && manda >= 0 ? 'Hay strings con ese panel: antes hay que quitarlos o ponerles otro.' : 'Se corrige por uno del mismo tipo. Si no lo es, se quita y se añade otro.',
  }
}

/** El inversor que nombra un string, o la pinza. Falso: se quitó, y nadie más lo nombra. Nulo: aún no ha llegado, o ya se retiró. */
async function inversorPuesto(tx: Ctx, s: Sistema, id: string, todas: Fila[]): Promise<boolean | null> {
  const [i] = await tx.bd.select({ retirado: equipos.retirado }).from(equipos).where(and(eq(equipos.id, id), eq(equipos.sistemaId, s.id)))
  if (i) return i.retirado ? null : true
  return todas.some((x) => (x.cambio as Que).que === 'quitar_equipo' && llave(x.cambio as Que) === id) ? false : null
}

/** Un string lo necesita: si se quitó o dejó de ser panel, vuelve a estar, y lo que se lo llevó espera. `todas`: nulo, solo mirar. */
async function panelPuesto(tx: Ctx, s: Sistema, id: string, todas: Fila[] | null): Promise<boolean> {
  const [p] = await tx.bd.select().from(equipos).where(and(eq(equipos.id, id), eq(equipos.sistemaId, s.id)))
  if (p && (p.retirado || p.tipo === 'panel')) return !p.retirado
  if (!todas) return false
  const suyos = todas.filter((x) => llave(x.cambio as Que) === id), { fuera } = queTipoNo(suyos, 'panel'), quitar = suyos.filter((x) => (x.cambio as Que).que === 'quitar_equipo')
  const como = quitar.find((x) => x.quitado)?.quitado as typeof equipos.$inferSelect | undefined, dichoPanel = suyos.some((x) => esDe(x)?.tipo === 'panel')
  if (p ? p.orden < DESDE_AQUI || !dichoPanel : como?.tipo !== 'panel' && !dichoPanel) return false
  if (!p && como) await tx.bd.insert(equipos).values(como)
  // Dejó de ser panel con otros datos encima: se rehace con lo dicho del panel. Sus garantías escritas y sus notas se quedan.
  const e = p ? { ...p, serie: null, instalado: null, instaladoPor: null, cantidad: 1 } : como
  const datos = juntar<DatosEquipo>(suyos.filter((x) => !fuera.has(x.id)))
  if (Object.keys(datos).length) await ponerEquipo(tx, s, id, e, datos, suyos)
  const esperan = [...quitar, ...suyos.filter((x) => fuera.has(x.id))].filter((x) => x.aplicado)
  if (esperan.length) await tx.bd.update(cambiosInstalacion).set({ aplicado: false }).where(inArray(cambiosInstalacion.id, esperan.map((x) => x.id)))
  for (const x of esperan) x.aplicado = false
  return true
}

/** Deja el equipo con esos datos; si no estaba, lo añade. */
async function ponerEquipo(tx: Ctx, s: Sistema, id: string, e: typeof equipos.$inferSelect | undefined, d: DatosEquipo, suyos: Fila[]): Promise<string | null> {
  const es = d.es && queEs(d.es)
  if (!e && !es) return 'Falta decir qué equipo es.'
  const instalado = d.instalado === undefined ? e?.instalado ?? null : d.instalado
  // La garantía que puso el catálogo se va con el modelo o la fecha mal puestos; la que alguien escribió se queda.
  const { instalado: antes, catalogoId: era } = e ?? { instalado: null, catalogoId: null }, anios = era ? delCatalogo(era)?.warrantyYears : null
  const automatica = antes && typeof anios === 'number' ? sumarMeses(antes, anios * 12) : null
  const deFicha = (g: GarantiaGuardada) => g.concepto === 'Garantía de producto' && g.condiciones === null && g.vence === automatica
  const escritas = (e?.garantias ?? []).filter((g) => !deFicha(g)), da = e?.garantias.find(deFicha)?.da
  const base = { serie: d.serie === undefined ? e?.serie ?? null : d.serie || null, instalado, instaladoPor: d.instaladoPor === undefined ? e?.instaladoPor ?? null : d.instaladoPor, cantidad: (es?.tipo ?? e!.tipo) === 'inversor' ? 1 : d.cantidad ?? e?.cantidad ?? 1 }
  const catalogoId = es ? es.catalogoId : era
  const orden = e && e.orden < DESDE_AQUI ? e.orden : ordenDe(suyos[0]!)
  const { id: _, ...fila } = catalogoId ? filaEquipo(s.id, { ...base, catalogoId, garantias: escritas }, orden)
    : { id: '', sistemaId: s.id, catalogoId: null, tipo: es?.tipo ?? e!.tipo, marca: es ? es.marca ?? '' : e!.marca, modelo: es ? es.modelo ?? '' : e!.modelo, ...base, orden, garantias: escritas }
  // Quién la da lo escribió alguien: pasa a la que vuelve a salir del catálogo.
  if (da) fila.garantias = fila.garantias.map((g) => (escritas.includes(g) ? g : { ...g, da }))
  if (e) await tx.bd.update(equipos).set(fila).where(eq(equipos.id, e.id))
  else await tx.bd.insert(equipos).values({ id, ...fila })
  return null
}

// ── Quien estuvo y ya no la atiende ──

const HORA = 3_600_000
/**
 * Alrededor de cada cosa suya que prueba que estuvo: marcó que llegó o que terminó, o anotó algo en la visita. Tenerla en la
 * agenda no basta: a quien se la quitaron antes de ir no le toca nada de esa casa.
 */
async function ratos(ctx: Ctx, usuario: string, sistemaId: string): Promise<(readonly [number, number])[]> {
  const desde = new Date(ctx.ahora().getTime() - DIAS_DE_MARGEN * 24 * HORA)
  const suyas = (await ctx.bd.select().from(visitas).where(eq(visitas.sistemaId, sistemaId))).filter((v) => laLlevo(v, usuario)), ids = suyas.map((v) => v.id)
  if (!ids.length) return []
  const marcas = await ctx.bd.select({ cuando: hechosVisita.cuando }).from(hechosVisita)
    .where(and(inArray(hechosVisita.visitaId, ids), eq(hechosVisita.tecnicoId, usuario), eq(hechosVisita.dijo, 'tecnico'), inArray(hechosVisita.que, ['llegue', 'termine'])))
  // Mirar un paso no es haber estado.
  const campo = await ctx.bd.select({ cuando: campoVisita.cuando }).from(campoVisita).where(and(inArray(campoVisita.visitaId, ids), eq(campoVisita.usuarioId, usuario), ne(campoVisita.clave, 'paso')))
  const respuestas = suyas.flatMap((v) => Object.values(v.respondidas)).filter((r) => r.quien === usuario).map((r) => Date.parse(r.cuando))
  return [...[...marcas, ...campo].map((x) => x.cuando.getTime()), ...respuestas].filter((c) => c >= desde.getTime()).map((c) => [c - HORA, c + 24 * HORA] as const)
}
/** Estuvo allí esta semana: lo que anotó aquel día sin señal todavía entra. */
export const estuvo = async (ctx: Ctx, u: Pick<Quien, 'id' | 'rol'>, sistemaId: string) => u.rol === 'tecnico' && (await ratos(ctx, u.id, sistemaId)).length > 0
/** Quien la atiende, a cualquier hora. Quien solo estuvo, lo de aquel día. */
export async function cuandoPuede(ctx: Ctx, u: Quien, sistemaId: string): Promise<{ suyo: boolean; vale: (cuando: Date) => boolean }> {
  if (await puedeVer(ctx, u, sistemaId)) return { suyo: true, vale: () => true }
  const R = await ratos(ctx, u.id, sistemaId)
  return { suyo: false, vale: (c) => R.some(([a, b]) => c.getTime() >= a && c.getTime() <= b) }
}

// ── El medidor ──

type Lectura = typeof lecturasMedidor.$inferSelect
export async function medidorDe(ctx: Ctx, s: Sistema, inst: Instalacion, fotosDe: Map<string, string>): Promise<Api.Medidor> {
  const filas = await ctx.bd.select().from(lecturasMedidor).where(eq(lecturasMedidor.sistemaId, s.id)).orderBy(desc(lecturasMedidor.ts), desc(lecturasMedidor.recibido))
  const cambiada = new Map(filas.flatMap((l) => (l.enLugarDe ? [[l.enLugarDe, l.id] as const] : [])))
  const lecturas = filas.map((l): Api.LecturaMedidor => ({ id: l.id, ts: l.ts.toISOString(), kwh: l.kwh, entregado: l.entregado, quien: l.quien || null, foto: fotosDe.get(l.id) ?? null, cambiadaPor: cambiada.get(l.id) ?? null }))
  const valen = filas.filter((l) => !cambiada.has(l.id)).reverse(), primera = valen[0]
  if (!primera) return { lecturas, marca: null, comparaciones: [] }
  const historia = await contadoDesde(ctx, s, primera.ts), hoy = ctx.ahora().getTime(), de = (l: Lectura): LecturaMedidor => ({ ts: l.ts.getTime(), kwh: l.kwh, entregado: l.entregado })
  const { desde: _, huecos, ...m } = debeMarcar(inst, valen.map(de), historia, hoy)
  return {
    lecturas, marca: { desdeId: valen.at(-1)!.id, ...m, huecos: huecos.map((h) => ({ desde: new Date(h.desde).toISOString(), hasta: new Date(h.hasta).toISOString() })) },
    comparaciones: valen.slice(1).map((l, i) => ({ desdeId: valen[i]!.id, hastaId: l.id, ...comparar(inst, de(valen[i]!), de(l), historia) })).reverse(),
  }
}

/** Con menos del día leído, sus kWh no se dan por buenos: la misma vara que el resto. */
const DIA_ENTERO = 0.9
/** Lo que contó el inversor de la calle, día a día. Un día a medias va sin cifra. */
async function contadoDesde(ctx: Ctx, s: Sistema, desde: Date): Promise<Tramo[]> {
  const zona = s.zonaHoraria, hoy = diaLocal(ctx.ahora(), zona)
  await consolidar(ctx, s.id)
  await consolidarDia(ctx, s.id, hoy)
  const origen = await origenActual(ctx, s.id)
  const dias = (await ctx.bd.select().from(diarios).where(and(eq(diarios.sistemaId, s.id), gte(diarios.dia, diaLocal(desde, zona)))).orderBy(asc(diarios.dia))).filter((d) => d.origen === origen)
  const T: Tramo[] = []
  for (const d of dias) {
    const leido = d.dia === hoy ? await coberturaDe(ctx, s, [d], hoy, hoy) : d.cobertura
    T.push({ desde: inicioDia(d.dia, zona).getTime(), hasta: Math.min(inicioDia(sumarDias(d.dia, 1), zona).getTime(), ctx.ahora().getTime()), importada: leido >= DIA_ENTERO ? d.importada : null, exportada: leido >= DIA_ENTERO ? d.exportada : null })
  }
  return T
}

// ── Todo junto ──

export const fotoPiezaApi = (f: typeof fotos.$inferSelect): Api.FotoPieza => ({
  id: f.id, url: `/api/fotos/${f.id}`, pieza: f.pieza!, que: f.que ?? 'otra', rotulo: f.rotulo, tomada: f.tomada.toISOString(), recibida: (f.recibida ?? f.tomada).toISOString(), quien: f.quien, lecturaId: f.lecturaId,
})

/** El del cliente, si movió algo; si no, el del técnico. */
export async function dibujoDe(ctx: Ctx, u: Pick<Quien, 'id' | 'rol'>, sistemaId: string): Promise<Api.Dibujo> {
  const cliente = u.rol === 'cliente', filas = await ctx.bd.select().from(dibujos).where(and(eq(dibujos.sistemaId, sistemaId), cliente ? or(isNull(dibujos.usuarioId), eq(dibujos.usuarioId, u.id)) : isNull(dibujos.usuarioId)))
  const de = (forma: Api.FormaDibujo) => { const suyo = filas.find((f) => f.forma === forma && f.usuarioId && f.sitios); return { sitios: (suyo ?? filas.find((f) => f.forma === forma && !f.usuarioId))?.sitios ?? {}, propio: !!suyo } }
  const alta = de('alta'), ancha = de('ancha'), montaje = de('montaje')
  return { alta: alta.sitios, ancha: ancha.sitios, montaje: montaje.sitios, propio: { alta: alta.propio, ancha: ancha.propio, montaje: montaje.propio } }
}

/** Lo que falta en la ficha para que el dibujo esté entero. */
function faltaEnLaFicha(s: Sistema, inst: Instalacion): NonNullable<Api.InstalacionSistema['faltan']>['ficha'] {
  const hay = (tipo: string) => inst.equipos.some((e) => e.tipo === tipo)
  return [
    ...(hay('inversor') ? [] : [{ que: 'inversor' as const, gana: 'Dibujar el sistema y poder conectar el monitoreo' }]),
    ...(hay('panel') ? [] : [{ que: 'paneles' as const, gana: 'Saber cuánto debería producir' }]),
    ...(inst.strings.length ? [] : [{ que: 'strings' as const, gana: 'Seguir cada grupo de paneles por separado' }]),
    ...(hay('bateria') || s.tipo === 'inyeccion' ? [] : [{ que: 'bateria' as const, gana: 'Saber cuánto dura sin red' }]),
  ]
}

const DONDE = (c: Que): string => ('pieza' in c ? (typeof c.pieza === 'string' ? c.pieza : c.pieza.id) : c.que === 'cable' ? c.cable : c.que === 'armar' ? [...c.piezas.map((x) => x.id), ...c.cables.map((x) => x.id), ...c.quita].join(', ') : c.que === 'deshacer' ? c.cambio : llave(c))
/** Los que no se ven: los del dibujo sin su sitio, y los de la ficha que esperan a otro. */
function sueltosDe(r: Leida): Api.CambioSuelto[] {
  const suelto = (h: Hecho, porque: string): Api.CambioSuelto => ({ id: h.id, que: h.cambio.que, donde: DONDE(h.cambio), porque, quien: h.quien, cuando: new Date(h.cuando).toISOString() })
  const esperan = r.filas.filter((f) => f.aplicado === false && !r.deshechos.has(f.id))
  return [...r.sueltos.map(({ hecho, porque }) => suelto(hecho, porque)), ...esperan.flatMap((f) => hechoDe(f).map((h) => suelto(h, f.espera ?? 'Espera a otro cambio.')))]
}

/** De quién es la pinza, solo si hay más de uno que pueda tenerla. Vale lo de la ficha: sigue a quien sustituyó al que la llevaba. */
const pinzaDe = (r: Leida): { pinzaDe?: string | null } => (r.inversores.length > 1 ? { pinzaDe: r.inversores.find((e) => e.conPinza)?.id ?? null } : {})

export async function instalacionDe(ctx: Ctx, u: Quien, s: Sistema): Promise<Api.InstalacionSistema> {
  const cliente = u.rol === 'cliente', r = await leerInstalacion(ctx, s), { inst } = r
  const suyas = (await ctx.bd.select().from(fotos).where(eq(fotos.sistemaId, s.id)).orderBy(desc(fotos.tomada))).filter((f) => !cliente || f.que !== 'placa')
  const medidor = await medidorDe(ctx, s, inst, new Map(suyas.flatMap((f) => (f.lecturaId ? [[f.lecturaId, `/api/fotos/${f.id}`] as const] : []))))
  return {
    version: versionDe(r), deducida: !r.filas.some((f) => !propios(f.cambio) && (f.aplicado === null || (f.cambio.que === 'como' && Object.keys(f.cambio.datos).some((k) => k !== 'tipo')))) && !inst.piezas.some((p) => p.anotado) && !inst.cables.some((c) => c.anotado),
    como: { tipo: s.tipo, ...r.como, ...pinzaDe(r) }, servicio: inst.servicio, servicioAnotado: r.servicioAnotado,
    piezas: inst.piezas, cables: inst.cables as Api.Cable[], equipos: inst.equipos, strings: inst.strings,
    dibujo: await dibujoDe(ctx, u, s.id), fotos: suyas.map(fotoPiezaApi), medidor,
    faltan: cliente ? null : { ficha: faltaEnLaFicha(s, inst), piezas: faltas(inst, { conLectura: medidor.marca !== null }) },
    sueltos: cliente ? null : sueltosDe(r),
  }
}
