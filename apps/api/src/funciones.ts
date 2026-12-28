/**
 * Las funciones en prueba en el servidor (`@electsun/contratos`, `funciones.ts`): cuáles están apagadas, quién las cambió y qué se
 * le quita a una respuesta. Se guarda cada cambio; sin ninguno vale lo de fábrica (`FUNCIONES`, por defecto ninguna encendida).
 */
import fs from 'node:fs'
import { and, asc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm'
import { encendida, EN_PRUEBA, rutaApagada, tareaParada, type Api, type Funcion, type NombreApi } from '@electsun/contratos'
import { cotizaciones, facturas, funcionesCambios, sistemas, visitas } from './bd/esquema.ts'
import { ErrorHttp, type Ctx } from './contexto.ts'
import { diaLocal } from './dominio/tiempo.ts'

export interface EstadoFunciones { apagadas: ReadonlySet<Funcion>; cambios: { funcion: Funcion; encendida: boolean; cuando: Date; quien: string }[] }

/** Lo que vale mientras nadie cambie nada: `todas`, una lista separada por comas, o nada. */
const deFabrica = (ctx: Pick<Ctx, 'config'>, f: Funcion) => ctx.config.funciones.includes('todas') || ctx.config.funciones.includes(f)
const apagadasCon = (ctx: Pick<Ctx, 'config'>, cambios: EstadoFunciones['cambios']): Set<Funcion> =>
  new Set(EN_PRUEBA.map((x) => x.id).filter((id) => !(cambios.findLast((c) => c.funcion === id)?.encendida ?? deFabrica(ctx, id))))
export const sinCambios = (ctx: Pick<Ctx, 'config'>): EstadoFunciones => ({ cambios: [], apagadas: apagadasCon(ctx, []) })

export async function cargarFunciones(ctx: Ctx): Promise<void> {
  const cambios = await ctx.bd.select({ funcion: funcionesCambios.funcion, encendida: funcionesCambios.encendida, cuando: funcionesCambios.cuando, quien: funcionesCambios.quien }).from(funcionesCambios).orderBy(asc(funcionesCambios.id))
  ctx.funciones = { cambios, apagadas: apagadasCon(ctx, cambios) }
}

export const esta = (ctx: Ctx, f: Funcion) => encendida(f, ctx.funciones.apagadas)
export const exigir = (ctx: Ctx, f: Funcion) => { if (!esta(ctx, f)) throw apagada() }
export const apagada = () => new ErrorHttp(409, 'funcion_apagada', 'Esa función está apagada en Ajustes.')

/** Cómo estaba en ese momento. */
export const estabaEncendida = (ctx: Ctx, f: Funcion, cuando: Date) =>
  !EN_PRUEBA.some((x) => x.id === f) || (ctx.funciones.cambios.findLast((c) => c.funcion === f && c.cuando <= cuando)?.encendida ?? deFabrica(ctx, f))
/** ¿Estuvo apagada en algún momento desde entonces? */
export const estuvoApagada = (ctx: Ctx, f: Funcion, desde: Date) => EN_PRUEBA.some((x) => x.id === f) && (
  !estabaEncendida(ctx, f, desde) || !esta(ctx, f) || ctx.funciones.cambios.some((c) => c.funcion === f && !c.encendida && c.cuando > desde))

/** Las que escriben en una función apagada: 409. Las que solo la leen contestan su forma vacía. */
const sinFilas = (q: { pagina?: number; porPagina?: number } | undefined) => ({ filas: [], totalFilas: 0, pagina: q?.pagina ?? 1, porPagina: q?.porPagina ?? 25, opciones: {}, sumas: [] })
export const VACIAS: Partial<Record<NombreApi, (q: { pagina?: number; porPagina?: number } | undefined) => unknown>> = {
  cotizaciones: () => [], facturas: () => [], cobros: () => ({ monedas: [] }),
  coberturaHallazgo: () => ({ cubierto: null, explicacion: '' }),
  listaCotizaciones: sinFilas, listaCotizacionesTodas: sinFilas, listaFacturas: sinFilas,
}
export const contestaApagada = (ctx: Ctx, nombre: NombreApi) => rutaApagada(nombre, ctx.funciones.apagadas)

/**
 * Lo de una función apagada que va metido en otras respuestas (la ficha, la lista de sistemas, el resumen del cliente). Sale con la
 * forma de siempre, vacía: la app de antes la sigue entendiendo. Un solo sitio por donde pasan todas.
 */
export function recorta(ctx: Ctx, x: unknown): unknown {
  const apagadas = ctx.funciones.apagadas
  if (!apagadas.size) return x
  const sin = { cotizaciones: !encendida('cotizaciones', apagadas), cobros: !encendida('cobros', apagadas), planes: !encendida('planes', apagadas) }
  if (!sin.cotizaciones && !sin.cobros && !sin.planes) return x
  const va = (o: unknown): unknown => {
    if (Array.isArray(o)) return o.length && typeof o[0] === 'object' ? o.map(va) : o
    if (!o || typeof o !== 'object') return o
    const r: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(o)) {
      if ((k === 'cobroDelPlan' && (sin.planes || sin.cobros)) || (k === 'porApuntar' && (sin.cobros || sin.cotizaciones))) continue
      // El plan de la casa es un objeto; el `contrato` del servicio es el número de la distribuidora y no es de aquí.
      if (k === 'contrato' && sin.planes && v && typeof v === 'object') r[k] = null
      else if (k === 'contratos' && sin.planes && Array.isArray(v)) r[k] = []
      else if (k === 'planes' && sin.planes && v && typeof v === 'object') r[k] = { vigentes: 0, de: 0 }
      else if ((k === 'facturas' && sin.cobros && Array.isArray(v)) || (k === 'debe' && sin.cobros && Array.isArray(v)) || (k === 'cotizaciones' && sin.cotizaciones && Array.isArray(v))) r[k] = []
      else if (k === 'cobros' && sin.cobros && v) r[k] = { monedas: [] }
      else if (k === 'totales' && v && typeof v === 'object') r[k] = { ...v, ...(sin.cotizaciones && typeof (v as { cotizaciones?: unknown }).cotizaciones === 'number' && { cotizaciones: 0 }), ...(sin.cobros && typeof (v as { facturas?: unknown }).facturas === 'number' && { facturas: 0 }) }
      else if (k === 'cotizacionId' && sin.cotizaciones) r[k] = null
      else if (k === 'estado' && v === 'en_cotizacion' && sin.cotizaciones) r[k] = 'abierto'
      else r[k] = va(v)
    }
    return r
  }
  return va(x)
}

/**
 * Con los cobros automáticos parados un tiempo, al volver no se cobran de golpe: desde hoy. Lo de en medio queda «sin apuntar».
 * Se anota al encenderlos aquí y también en cada ronda mientras están parados (`cargarCuotas`): pueden volver sin pasar por Ajustes,
 * con `FUNCIONES` o al sacar la función de prueba. Con el candado de `numerar` ya tomado.
 */
export async function desdeHoy(tx: Ctx): Promise<void> {
  const lista = await tx.bd.select({ id: sistemas.id, zona: sistemas.zonaHoraria, contrato: sistemas.contrato }).from(sistemas)
    .where(and(isNotNull(sistemas.contrato), sql`${sistemas.contrato} -> 'cuota' ->> 'automatica' = 'true'`)).for('update')
  for (const s of lista) {
    const c = s.contrato!, hoy = diaLocal(tx.ahora(), s.zona)
    if (((c.cuota as { automaticaDesde?: string }).automaticaDesde ?? '') >= hoy) continue
    await tx.bd.update(sistemas).set({ contrato: { ...c, cuota: { ...c.cuota!, automaticaDesde: hoy } as typeof c.cuota } }).where(eq(sistemas.id, s.id))
  }
}

export async function cambiarFunciones(ctx: Ctx, quien: { id: string; nombre: string }, funciones: Funcion[], on: boolean): Promise<void> {
  await ctx.bd.transaction(async (bd) => {
    const tx = { ...ctx, bd }
    // El mismo candado que al numerar: ningún cobro automático se apunta a la vez.
    await bd.execute(sql`select pg_advisory_xact_lock(7001)`)
    await cargarFunciones(tx)
    const cambian = [...new Set(funciones)].filter((f) => EN_PRUEBA.some((x) => x.id === f) && esta(tx, f) !== on)
    if (cambian.length) await bd.insert(funcionesCambios).values(cambian.map((funcion) => ({ funcion, encendida: on, cuando: ctx.ahora(), quien: quien.nombre, usuarioId: quien.id })))
    const paradas = tareaParada('cuotas', tx.funciones.apagadas)
    await cargarFunciones(tx)
    if (paradas && !tareaParada('cuotas', tx.funciones.apagadas)) await desdeHoy(tx)
  })
  await cargarFunciones(ctx)
  await ctx.vivo.revisar()
}

const cuantos = (n: number, uno: string, varios: string) => (n ? [`${n} ${n === 1 ? uno : varios}`] : [])
/** Lo que hay dentro de cada una, con sus números, para decirlo antes de apagarla. */
async function cuentas(ctx: Ctx): Promise<Record<Funcion, string[]>> {
  const hoy = diaLocal(ctx.ahora(), 'America/Santo_Domingo'), n = sql<number>`count(*)::int`
  const cots = await ctx.bd.select({ estado: cotizaciones.estado, vence: cotizaciones.vence, n }).from(cotizaciones).groupBy(cotizaciones.estado, cotizaciones.vence)
  const de = (f: (c: (typeof cots)[number]) => boolean) => cots.filter(f).reduce((a, c) => a + c.n, 0)
  const [pend] = await ctx.bd.select({ n }).from(facturas).where(and(eq(facturas.estado, 'pendiente'), isNull(facturas.anulada)))
  const planes = await ctx.bd.select({ contrato: sistemas.contrato }).from(sistemas).where(isNotNull(sistemas.contrato))
  const vigentes = planes.filter((s) => s.contrato!.vence >= hoy)
  const medias = await ctx.bd.select({ n }).from(visitas).where(and(inArray(visitas.estado, ['en_curso', 'pendiente_validacion']), sql`${visitas.respuestas} <> '{}'::jsonb`))
  return {
    cotizaciones: [...cuantos(de((c) => c.estado === 'enviada' && c.vence >= hoy), 'cotización esperando respuesta', 'cotizaciones esperando respuesta'), ...cuantos(de((c) => c.estado === 'borrador'), 'borrador', 'borradores')],
    cobros: cuantos(pend!.n, 'cobro pendiente', 'cobros pendientes'),
    planes: [...cuantos(vigentes.length, 'plan vigente', 'planes vigentes'), ...cuantos(vigentes.filter((s) => s.contrato!.cuota?.automatica).length, 'con cobro automático', 'con cobro automático')],
    hoja: cuantos(medias[0]!.n, 'visita con el formulario a medias', 'visitas con el formulario a medias'),
  }
}

/** Las preguntas pendientes de cada función, de `docs/preguntas-jefe.md`: la última columna dice de cuál es cada una. Son de la casa: solo salen por aquí. */
export const preguntasDe = (tabla: string, funcion: string): string[] => tabla.split('\n').flatMap((l) => {
  const c = l.split('|').map((x) => x.trim())
  return /^\d+$/.test(c[1] ?? '') && (c[4] ?? '').split(',').map((x) => x.trim()).includes(funcion) ? [c[2]!] : []
})
const tablaDePreguntas = (() => { let v: string | null = null; return () => { try { v ??= fs.readFileSync(new URL('../../../docs/preguntas-jefe.md', import.meta.url), 'utf8') } catch { v = '' /* sin los documentos al lado: no se dicen */ } return v } })()

export async function ajustes(ctx: Ctx): Promise<Api.AjustesFunciones> {
  const c = await cuentas(ctx)
  return {
    funciones: EN_PRUEBA.map((f) => {
      const ultimo = ctx.funciones.cambios.findLast((x) => x.funcion === f.id)
      return { id: f.id, grupo: f.grupo, nombre: f.nombre, encendida: esta(ctx, f.id), cambio: ultimo ? { quien: ultimo.quien, cuando: ultimo.cuando.toISOString() } : null, cuenta: c[f.id], preguntas: preguntasDe(tablaDePreguntas(), f.id) }
    }),
  }
}
