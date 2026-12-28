/** Lo común a las dos formas de crear una cotización y a las dos de contestarla. */
import { and, eq, gte, inArray, isNull, ne, or, sql } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { cotizaciones, facturas, hallazgos, hechosVisita, registro, visitas } from '../bd/esquema.ts'
import { ErrorHttp, type Ctx } from '../contexto.ts'
import { cargarFunciones, esta } from '../funciones.ts'
import { cargar, conHora, puestasDe, terminoDe, type ConHora } from './agenda.ts'
import { apuntar, deOficina, enPlazo, FUERA_DE_PLAZO, ultimoApunte } from './deshacer.ts'
import { candadoNumeros, numerar } from './numerar.ts'
import type { Quien } from './sistemas.ts'

type Fila = typeof cotizaciones.$inferSelect

export const importesApi = (x: Pick<Fila, 'moneda' | 'lineas' | 'subtotal' | 'impuesto' | 'total'>) =>
  ({ moneda: x.moneda, lineas: x.lineas, subtotal: x.subtotal, impuesto: x.impuesto, total: x.total })

/**
 * La visita con la que se hace cada una de lo aceptado: la que está puesta y va por ella, también si se sumó después; si no,
 * la que la hizo; si no, la última que se guardó por ella. Una que terminó sin hacerlo no cuenta: vuelve a faltar el día.
 * Todas a la vez: la agenda se lee una sola.
 */
export async function visitasDeCotizaciones(ctx: Ctx, filas: Pick<Fila, 'id' | 'sistemaId' | 'hallazgoId' | 'estado'>[]): Promise<Map<string, ConHora<typeof visitas.$inferSelect>>> {
  const aceptadas = filas.filter((x): x is typeof x & { sistemaId: string } => x.estado === 'aceptada' && !!x.sistemaId && !!x.hallazgoId)
  if (!aceptadas.length) return new Map()
  const { agenda } = await cargar(ctx)
  const puestas = new Map<string, string>()
  for (const [visita, p] of puestasDe(agenda)) {
    if (p.parada.estado !== 'terminada') for (const m of p.parada.motivos) puestas.set(m.id, visita)
  }
  const suyas = await ctx.bd.select().from(visitas)
    .where(and(inArray(visitas.sistemaId, [...new Set(aceptadas.map((x) => x.sistemaId))]), ne(visitas.estado, 'cancelada')))
  const marcas = suyas.length ? await ctx.bd.select().from(hechosVisita).where(and(inArray(hechosVisita.visitaId, suyas.map((v) => v.id)), eq(hechosVisita.que, 'termine'))) : []
  const resueltos = new Map([...Map.groupBy(marcas, (h) => h.visitaId)].map(([id, L]) => [id, new Set(terminoDe(L)?.resueltos)]))
  const conSuHora = (await conHora(ctx, suyas, agenda)).sort((a, b) => a.programada.getTime() - b.programada.getTime())
  return new Map(aceptadas.flatMap((x) => {
    const motivo = `cotizacion:${x.id}`, puesta = puestas.get(motivo)
    const v = conSuHora.find((o) => o.id === puesta)
      ?? conSuHora.findLast((o) => resueltos.get(o.id)?.has(motivo) || resueltos.get(o.id)?.has(`hallazgo:${x.hallazgoId}`))
      ?? conSuHora.findLast((o) => (o.hallazgoId === x.hallazgoId || o.motivos.includes(motivo)) && !resueltos.has(o.id) && !o.deja?.includes(motivo))
    return v ? [[x.id, v] as const] : []
  }))
}

/** El cobro que se anula al deshacer la respuesta: no cuenta como apuntado. */
export const MOTIVO_DESHECHA = 'Se deshizo la respuesta a la cotización'

/** Lo aceptado deja su cobro. */
export async function facturar(tx: Ctx, x: Fila & { sistemaId: string }, hoy: string): Promise<void> {
  await tx.bd.insert(facturas).values({
    numero: await numerar(tx, facturas, 'FAC'), sistemaId: x.sistemaId, visitaId: x.visitaId, cotizacionId: x.id,
    ...importesApi(x), estado: x.cubierto ? 'cubierta' : 'pendiente', emitida: hoy, concepto: x.motivo,
  })
}

/**
 * El número de la siguiente, o la que ya se guardó con ese `clienteId`. Dentro de una transacción y antes de cambiar nada:
 * toma el candado de los números, así que dos envíos a la vez del mismo no crean dos.
 */
export async function nueva(tx: Ctx, clienteId: string | undefined, suya: (x: Fila) => boolean): Promise<{ numero: string; ya?: undefined } | { ya: Fila }> {
  // El candado primero y el número después: un repetido no gasta ninguno.
  await candadoNumeros(tx)
  const [ya] = clienteId ? await tx.bd.select().from(cotizaciones).where(eq(cotizaciones.reintento, clienteId)) : []
  if (!ya) return { numero: await numerar(tx, cotizaciones, 'COT') }
  if (!suya(ya)) throw new ErrorHttp(409, 'id_usado', 'Ese identificador ya es de otra cotización.')
  return { ya }
}

/**
 * Lo que contestó el cliente, lo diga él en su app o lo anote la oficina (`anotada`): el efecto es el mismo. Solo la que
 * está esperando respuesta, así que dos respuestas no dejan dos cobros. Sin sistema no hay de qué cobrar todavía.
 * `oficina`: quién la anota; lo suyo queda en el registro, para poder deshacerlo.
 */
export async function contestar(ctx: Ctx, id: string, acepta: boolean, hoy: string, oficina: { u: Quien; via: Api.Anotada['via'] } | null): Promise<Fila> {
  return ctx.bd.transaction(async (tx) => {
    const enTx = { ...ctx, bd: tx }
    // Con el candado se mira cómo están los cobros ahora mismo, no como estaban al llegar: otro proceso los pudo cambiar.
    await candadoNumeros(enTx)
    await cargarFunciones(enTx)
    const anotada: Api.Anotada | null = oficina && { quien: oficina.u.nombre, cuando: ctx.ahora().toISOString(), via: oficina.via }
    const [x] = await tx.update(cotizaciones).set({ estado: acepta ? 'aceptada' : 'rechazada', anotada })
      .where(and(eq(cotizaciones.id, id), eq(cotizaciones.estado, 'enviada'), gte(cotizaciones.vence, hoy))).returning()
    if (!x) throw new ErrorHttp(409, 'no_pendiente', 'Esta cotización ya no se puede responder.')
    // Cómo estaba la avería, antes de tocarla: es a lo que vuelve si se deshace.
    const [h] = x.hallazgoId ? await tx.select({ estado: hallazgos.estado }).from(hallazgos).where(eq(hallazgos.id, x.hallazgoId)) : []
    // Se descartó con las cotizaciones apagadas: no hay nada que hacer ni que cobrar.
    if (acepta && h?.estado === 'descartado') throw new ErrorHttp(409, 'no_pendiente', 'Esta cotización ya no se puede responder.')
    if (oficina) {
      await apuntar(enTx, oficina.u, 'respuesta', id, { hallazgo: h?.estado ?? null })
    }
    // Con los cobros apagados se acepta igual; el cobro queda por apuntar (`porApuntar`).
    if (acepta && x.sistemaId && esta(enTx, 'cobros')) await facturar(enTx, { ...x, sistemaId: x.sistemaId }, hoy)
    // Vuelve a estar por cotizar, salvo que entretanto se resolviera o descartara.
    else if (!acepta && x.hallazgoId) await tx.update(hallazgos).set({ estado: 'abierto' }).where(and(eq(hallazgos.id, x.hallazgoId), eq(hallazgos.estado, 'en_cotizacion')))
    return x
  })
}

/** Las que llegaron a salir. La que se retiró vuelve a ser borrador, pero no se borra (409 `ya_salio`). */
export async function salieron(ctx: Ctx, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set()
  const filas = await ctx.bd.selectDistinct({ de: registro.de }).from(registro).where(and(inArray(registro.de, ids), eq(registro.que, 'enviada')))
  return new Set(filas.map((x) => x.de))
}

/** Por qué no se deshace una respuesta: el código y lo que dice el 409. */
export const NO_SE_DESHACE = {
  sin_respuesta: 'Esta cotización no está contestada.',
  la_contesto_el_cliente: 'La contestó el cliente desde su app: no se deshace.',
  ya_hecha: 'Ya se hizo una visita por ella: la respuesta no se deshace.',
  con_visita: 'Hay una visita puesta por ella. Cancélala antes.',
  ya_cotizado: 'Ya hay otra cotización por lo mismo.',
  ya_cobrado: 'Su cobro ya está pagado: la respuesta no se deshace.',
  fuera_de_plazo: FUERA_DE_PLAZO,
}

/**
 * Qué impide deshacer la respuesta de cada una; nulo: nada. La misma para el 409 y para lo que se le enseña a la oficina,
 * con las mismas pocas consultas para una que para cientos. `hoyDe`: el día en la zona de su sistema.
 */
export async function loQueImpide(ctx: Ctx, filas: Fila[], hoyDe: (x: Fila) => string): Promise<Map<string, keyof typeof NO_SE_DESHACE | null>> {
  const contestadas = filas.filter((x) => (x.estado === 'aceptada' || x.estado === 'rechazada') && x.anotada), ids = contestadas.map((x) => x.id)
  const deHallazgo = [...new Set(contestadas.flatMap((x) => x.hallazgoId ?? []))]
  // Lo que se puso en la agenda por haberla aceptado.
  const aceptadas = contestadas.filter((x) => x.estado === 'aceptada'), suHallazgo = aceptadas.flatMap((x) => x.hallazgoId ?? [])
  const agendadas = !aceptadas.length ? [] : await ctx.bd.select({ estado: visitas.estado, hallazgoId: visitas.hallazgoId, motivos: visitas.motivos }).from(visitas).where(and(
    or(suHallazgo.length ? inArray(visitas.hallazgoId, suHallazgo) : undefined, sql`${visitas.motivos} ?| array[${sql.join(aceptadas.map((x) => sql`${`cotizacion:${x.id}`}`), sql`, `)}]::text[]`),
    ne(visitas.estado, 'cancelada')))
  const esperando = !deHallazgo.length ? [] : await ctx.bd.select({ id: cotizaciones.id, hallazgoId: cotizaciones.hallazgoId, vence: cotizaciones.vence }).from(cotizaciones)
    .where(and(inArray(cotizaciones.hallazgoId, deHallazgo), inArray(cotizaciones.estado, ['enviada', 'aceptada'])))
  const pagadas = new Set(!ids.length ? [] : (await ctx.bd.select({ id: facturas.cotizacionId }).from(facturas)
    .where(and(inArray(facturas.cotizacionId, ids), isNull(facturas.anulada), eq(facturas.estado, 'pagada')))).map((f) => f.id))
  const apuntes = await ultimoApunte(ctx, 'respuesta', ids)

  const porque = (x: Fila): keyof typeof NO_SE_DESHACE | null => {
    if (x.estado !== 'aceptada' && x.estado !== 'rechazada') return 'sin_respuesta'
    if (!x.anotada) return 'la_contesto_el_cliente'
    const suyas = x.estado !== 'aceptada' ? [] : agendadas.filter((v) => (x.hallazgoId !== null && v.hallazgoId === x.hallazgoId) || v.motivos.includes(`cotizacion:${x.id}`))
    if (suyas.some((v) => v.estado !== 'programada')) return 'ya_hecha'
    if (suyas.length) return 'con_visita'
    // Tras un «no» se pudo volver a cotizar: no pueden quedar dos esperando por lo mismo.
    const hoy = hoyDe(x)
    if (x.hallazgoId && esperando.some((o) => o.id !== x.id && o.hallazgoId === x.hallazgoId && o.vence >= hoy)) return 'ya_cotizado'
    if (pagadas.has(x.id)) return 'ya_cobrado'
    return enPlazo(apuntes.get(x.id), 'respuesta', ctx.ahora()) ? null : 'fuera_de_plazo'
  }
  return new Map(filas.map((x) => [x.id, porque(x)]))
}

type DeOficina = Pick<Api.Cotizacion, 'seguimiento' | 'anotada' | 'salio' | 'noSeDeshace'>
/** Lo que de unas cotizaciones solo se le dice a la oficina, por identificador. */
export async function paraOficina(ctx: Ctx, filas: Fila[], hoyDe: (x: Fila) => string): Promise<Map<string, DeOficina>> {
  const salidas = await salieron(ctx, filas.filter((x) => x.estado === 'borrador').map((x) => x.id))
  const anotadas = filas.filter((x) => x.anotada), impide = await loQueImpide(ctx, anotadas, hoyDe)
  return new Map(filas.map((x) => {
    // Sin anotar no hay nada que deshacer por aquí; y lo que no es respuesta suya, tampoco se dice.
    const no = impide.get(x.id)
    return [x.id, {
      ...deOficina(x),
      ...(x.estado === 'borrador' && { salio: salidas.has(x.id) }),
      ...(no !== undefined && no !== 'sin_respuesta' && no !== 'la_contesto_el_cliente' && { noSeDeshace: no }),
    }]
  }))
}
/** Lo mismo, de una. */
export const paraOficinaDe = async (ctx: Ctx, x: Fila, hoy: string): Promise<DeOficina> => (await paraOficina(ctx, [x], () => hoy)).get(x.id)!
