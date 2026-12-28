/** El perfil del sistema leído una sola vez: equipos con su ficha del catálogo, strings, potencias y garantías. */
import { createHash, randomUUID } from 'node:crypto'
import { and, asc, eq, inArray, isNull, notExists, sql } from 'drizzle-orm'
import { equipo as delCatalogo, type EquipoCatalogo } from '@electsun/catalogo'
import type { Api } from '@electsun/contratos'
import { alertas, equipos, linkCanales, linkInversores, links, sistemas, strings, type GarantiaGuardada, type SistemaGuardado } from '../bd/esquema.ts'
import { ErrorHttp, type Ctx } from '../contexto.ts'
import { abrirAlerta, cerrarAlerta } from '../alertas.ts'
import type { Grupo } from '../dominio/modelo.ts'
import { diaLocal, fechaCorta, inicioDia, sumarDias, sumarMeses } from '../dominio/tiempo.ts'

export type Equipo = typeof equipos.$inferSelect & { ficha: EquipoCatalogo | undefined }

/** Los kW de estos inversores, para saber hasta dónde es creíble lo que miden; nulo: de ninguno se sabe. */
export function kwDe(inversores: { catalogoId: string | null; cantidad: number }[]): number | null {
  const v = inversores.flatMap((e) => { const kw = e.catalogoId && delCatalogo(e.catalogoId)?.powerKW; return kw ? [kw * e.cantidad] : [] })
  return v.length ? v.reduce((a, b) => a + b, 0) : null
}

/** De uno que no está en el catálogo se puede saber el modelo y no la marca. */
export const nombreDe = (e: { marca: string; modelo: string }) => `${e.marca} ${e.modelo}`.trim()

/** Lo que la batería se guarda en un apagón: lo anotado en la ficha o, si nadie lo dijo, lo de siempre, y se dice que es supuesto. */
export const reservaDe = (ctx: Ctx, s: { reservaPct: number | null }) => ({ pct: s.reservaPct ?? ctx.config.socMinimo, supuesta: s.reservaPct === null })

/** Lo que hay instalado hoy en cada uno, tal como está en la base. */
async function instalados(ctx: Ctx, ids: string[]): Promise<Map<string, SistemaGuardado>> {
  const m = new Map(ids.map((id): [string, SistemaGuardado] => [id, { equipos: [], strings: [] }]))
  if (!m.size) return m
  for (const e of await ctx.bd.select().from(equipos).where(and(inArray(equipos.sistemaId, [...m.keys()]), isNull(equipos.retirado))).orderBy(asc(equipos.orden))) m.get(e.sistemaId)!.equipos.push(e)
  for (const x of await ctx.bd.select().from(strings).where(inArray(strings.sistemaId, [...m.keys()])).orderBy(asc(strings.mppt), asc(strings.nombre))) m.get(x.sistemaId)!.strings.push(x)
  return m
}
export const instalado = async (ctx: Ctx, sistemaId: string) => (await instalados(ctx, [sistemaId])).get(sistemaId)!

export const perfilDe = async (ctx: Ctx, sistemaId: string) => armarPerfil(await instalado(ctx, sistemaId))
/** El de muchos a la vez, con las mismas dos consultas que el de uno. */
export const perfilesDe = async (ctx: Ctx, ids: string[]) => new Map([...await instalados(ctx, ids)].map(([id, filas]) => [id, armarPerfil(filas)]))

/** El perfil de unas filas: las de hoy, o las que una visita guardó al empezar. */
export function armarPerfil(filas: SistemaGuardado) {
  const todos: Equipo[] = filas.equipos.map((e) => ({ ...e, ficha: e.catalogoId ? delCatalogo(e.catalogoId) : undefined }))
  const cadenas = filas.strings.map((s) => {
    const panel = todos.find((e) => e.id === s.panelId)
    return { ...s, wp: (panel?.ficha?.powerW ?? 0) * s.enSerie, imp: panel?.ficha?.imp ?? null, vmp: panel?.ficha?.vmp ?? null, catalogoId: panel?.catalogoId ?? null }
  })
  const suma = (tipo: Equipo['tipo'], f: (c: EquipoCatalogo) => number | undefined) => {
    const v = todos.filter((e) => e.tipo === tipo)
    // Si de uno no se sabe, la suma de los demás no es la del sistema.
    return v.length && v.every((e) => e.ficha && f(e.ficha) !== undefined) ? Math.round(v.reduce((s, e) => s + f(e.ficha!)! * e.cantidad, 0) * 100) / 100 : null
  }
  const wp = suma('panel', (c) => c.powerW)
  return {
    equipos: todos,
    strings: cadenas,
    potenciaKwp: wp === null ? null : Math.round(wp / 10) / 100,
    inversorKw: suma('inversor', (c) => c.powerKW),
    almacenamientoKwh: suma('bateria', (c) => c.capacityKWh),
    conBateria: todos.some((e) => e.tipo === 'bateria'),
  }
}
export type Perfil = ReturnType<typeof armarPerfil>

/**
 * Los grupos de paneles con los que se calcula lo esperado, cada uno con los vatios de su propio panel. `sinVer`: los strings
 * anotados de los que nunca ha llegado nada; hasta que alguien lo confirme no se le reclaman al sistema.
 */
export function gruposDe(p: Perfil, sinVer: string[] = []): Grupo[] {
  if (!p.strings.length) return p.potenciaKwp ? [{ kwp: p.potenciaKwp, azimut: null, inclinacion: null }] : []
  const cuentan = p.strings.filter((x) => !sinVer.includes(x.nombre) && !sinVer.includes(x.id))
  // Si de alguno no se sabe la potencia, la suma de los demás no es la del sistema.
  return cuentan.some((x) => !x.wp) ? [] : cuentan.map((x) => ({ kwp: x.wp / 1000, azimut: x.azimut, inclinacion: x.inclinacion }))
}

const DIAS_AVISO = 90
export function estadoGarantia(vence: string, hoy: string): Api.EquipoInstalado['garantias'][number]['estado'] {
  return vence < hoy ? 'vencida' : vence <= sumarDias(hoy, DIAS_AVISO) ? 'por_vencer' : 'vigente'
}

function fichaApi(c: EquipoCatalogo | undefined): Api.EquipoInstalado['ficha'] {
  if (!c) return []
  const filas: [string, unknown, string][] = [
    ['Potencia', c.type === 'panel' ? c.powerW : c.powerKW, c.type === 'panel' ? 'W' : 'kW'],
    ['Capacidad', c.capacityKWh, 'kWh'],
    ['Tensión', c.voltageV, 'V'],
    ['Eficiencia', c.maxEfficiencyPct ?? c.efficiencyPct, '%'],
    ['MPPT', c.mpptCount, ''],
    ['Rango MPPT', c.voltageMPPT, ''],
    ['Ciclos', c.cycles, ''],
  ]
  return filas.flatMap(([etiqueta, v, u]) => (v === undefined ? [] : [{ etiqueta, valor: `${v} ${u}`.trim() }]))
}

export const enmascarar = (serie: string | null) => (serie === null ? null : `••••${serie.slice(-4)}`)

export function equipoApi(e: Equipo, rol: Api.Rol, hoy: string): Api.EquipoInstalado {
  return {
    id: e.id, catalogoId: e.catalogoId, tipo: e.tipo, marca: e.marca, modelo: e.modelo, cantidad: e.cantidad,
    serie: rol === 'cliente' ? enmascarar(e.serie) : e.serie,
    instalado: e.instalado,
    instaladoPor: e.instaladoPor ?? null,
    garantias: e.garantias.map((g) => ({ ...g, estado: estadoGarantia(g.vence, hoy) })),
    ficha: fichaApi(e.ficha),
    // Puede ser lo que el técnico anotó al cambiarlo: es interno.
    notas: rol === 'cliente' ? null : e.notas,
  }
}

/** El del catálogo, o el error de que no está. */
export function exigir(catalogoId: string, tipo?: EquipoCatalogo['type']) {
  const c = delCatalogo(catalogoId)
  if (!c || (tipo && c.type !== tipo)) throw new ErrorHttp(400, 'equipo_desconocido', `No está en el catálogo${tipo ? ' como panel' : ''}: ${catalogoId}`)
  return c
}

export const TIPO_EQUIPO = { panel: 'panel', inverter: 'inversor', battery: 'bateria' } as const

/** La fila de un equipo del catálogo; la garantía sale de la ficha y la fecha de instalación. */
export function filaEquipo(sistemaId: string, x: { catalogoId: string; cantidad: number; serie: string | null; instalado: string | null; instaladoPor?: string | null; garantias?: GarantiaGuardada[] }, orden: number) {
  const c = exigir(x.catalogoId)
  const anios = typeof c.warrantyYears === 'number' ? c.warrantyYears : null
  const propias = x.garantias ?? []
  const deFicha: GarantiaGuardada[] = anios && x.instalado ? [{ concepto: 'Garantía de producto', vence: sumarMeses(x.instalado, anios * 12), condiciones: null }] : []
  // Lo que dice el papel manda sobre el catálogo en el mismo concepto, con o sin tildes y mayúsculas.
  const garantias = [...deFicha.filter((f) => !propias.some((p) => p.concepto.localeCompare(f.concepto, 'es', { sensitivity: 'base' }) === 0)), ...propias]
  return {
    id: randomUUID(), sistemaId, catalogoId: c.id, tipo: TIPO_EQUIPO[c.type], marca: c.brand, modelo: c.modelSeries,
    cantidad: x.cantidad, serie: x.serie, instalado: x.instalado, instaladoPor: x.instaladoPor ?? null, orden,
    garantias,
  }
}

/** El de cada uno de los demás de una línea de varios: sale del primero, y repetirlo da el mismo. La migración 0024 hace la misma cuenta. */
export function gemelo(id: string, n: number): string {
  const h = createHash('md5').update(`${id}:${n}`).digest('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20)}`
}

/** Cada inversor es un equipo con su identidad, también si se compraron cinco iguales. La serie que se anotó es la del primero. */
export const unoPorUno = <T extends { id: string; tipo: string; cantidad: number; serie?: string | null }>(filas: T[]): T[] =>
  filas.flatMap((f) => (f.tipo !== 'inversor' || f.cantidad < 2 ? [f] : Array.from({ length: f.cantidad }, (_, k) => ({ ...f, cantidad: 1, ...(k && { id: gemelo(f.id, k + 1), serie: null }) }))))

export const inversoresDe = <T extends { tipo: string }>(p: { equipos: T[] }): T[] => p.equipos.filter((e) => e.tipo === 'inversor')

/** El inversor que lee ese Link, o el del sistema si solo hay uno. Nulo: hay varios y no se sabe cuál. */
export async function inversorLeido(ctx: Ctx, sistemaId: string, p: { equipos: { id: string; tipo: string; retirado: Date | null }[] }, linkId?: string, canal?: number): Promise<string | null> {
  const hay = inversoresDe(p).filter((e) => !e.retirado)
  if (hay.length < 2) return hay[0]?.id ?? null
  const leen = await ctx.bd.select({ id: linkInversores.inversorId }).from(links).leftJoin(linkInversores, eq(links.linkId, linkInversores.linkId)).where(and(eq(links.sistemaId, sistemaId), linkId ? eq(links.linkId, linkId) : undefined, canal ? eq(linkInversores.canal, canal) : undefined))
  return leen.length === 1 ? hay.find((e) => e.id === leen[0]!.id)?.id ?? null : null
}

/** Mientras hay uno solo, su Link lee ese. Se apunta entonces, para saberlo el día que haya otro. */
export async function fijarInversorDelLink(ctx: Ctx, sistemaId: string): Promise<void> {
  const [solo, otro] = await ctx.bd.select({ id: equipos.id }).from(equipos).where(and(eq(equipos.sistemaId, sistemaId), eq(equipos.tipo, 'inversor'), isNull(equipos.retirado))).limit(2)
  if (!solo || otro) return
  await ctx.bd.insert(linkInversores).select(ctx.bd.select({ linkId: links.linkId, canal: sql<number>`0`.as('canal'), inversorId: sql<string>`${solo.id}::uuid`.as('inversor_id'), visto: sql<null>`null::jsonb`.as('visto') }).from(links)
    .where(and(eq(links.sistemaId, sistemaId), notExists(ctx.bd.select({ x: sql`1` }).from(linkInversores).where(eq(linkInversores.linkId, links.linkId))),
      // De un Link con varios en el cable no se sabe cuál es este.
      notExists(ctx.bd.select({ x: sql`1` }).from(linkCanales).where(eq(linkCanales.linkId, links.linkId)))))).onConflictDoNothing()
}

/** Avisa antes de que venzan garantías y contrato. Es informativo: no toca la salud. */
export async function revisarVencimientos(ctx: Ctx, sistemaId?: string): Promise<void> {
  const todos = await ctx.bd.select().from(sistemas).where(sistemaId ? eq(sistemas.id, sistemaId) : undefined)
  for (const s of todos) {
    const hoy = diaLocal(ctx.ahora(), s.zonaHoraria)
    const lista = await ctx.bd.select().from(equipos).where(eq(equipos.sistemaId, s.id))
    const cosas = lista.flatMap((e) => e.garantias.map((g, i) => ({
      codigo: `garantia.${e.id}.${i}`, vence: g.vence, asunto: 'garantia' as Api.Asunto, titulo: `Garantía por vencer: ${nombreDe(e)}`,
      detalle: `${g.concepto} vence el ${fechaCorta(g.vence)} ${g.vence.slice(0, 4)}.`,
      // La de un equipo retirado ya no importa: se cierra.
      vigente: !e.retirado,
    })))
    if (s.contrato) cosas.push({ codigo: 'contrato', vence: s.contrato.vence, asunto: 'contrato', titulo: 'Tu contrato está por vencer', detalle: `${s.contrato.nombre} vence el ${fechaCorta(s.contrato.vence)} ${s.contrato.vence.slice(0, 4)}.`, vigente: true })
    // Un contrato que se quitó, o una garantía borrada al corregir, ya no avisa.
    const abiertas = await ctx.bd.select({ codigo: alertas.codigo }).from(alertas)
      .where(and(eq(alertas.sistemaId, s.id), eq(alertas.clase, 'garantia'), isNull(alertas.hasta)))
    for (const a of abiertas) if (!cosas.some((c) => c.codigo === a.codigo)) await cerrarAlerta(ctx, s.id, a.codigo, ctx.ahora())
    for (const c of cosas) {
      if (c.vigente && estadoGarantia(c.vence, hoy) === 'por_vencer') {
        await abrirAlerta(ctx, s.id, {
          codigo: c.codigo, clase: 'garantia', gravedad: 'info', asunto: c.asunto, titulo: c.titulo, detalle: c.detalle, accion: 'contactar', tecnico: null,
        }, inicioDia(sumarDias(c.vence, -DIAS_AVISO), s.zonaHoraria))
        // La abierta se queda con lo que dice ahora: la fecha o el nombre se pudieron corregir.
        await ctx.bd.update(alertas).set({ titulo: c.titulo, detalle: c.detalle })
          .where(and(eq(alertas.sistemaId, s.id), eq(alertas.codigo, c.codigo), isNull(alertas.hasta)))
      } else await cerrarAlerta(ctx, s.id, c.codigo, c.vigente ? inicioDia(c.vence, s.zonaHoraria) : ctx.ahora())
    }
  }
}
