/**
 * Por qué hay que ir a cada casa. No hay una tabla de motivos: cada uno se lee de donde nació, y su identificador dice de
 * dónde (`solicitud:<id>`). Uno por necesidad: una alerta que empeora o vuelve a saltar es otro.
 */
import { and, desc, eq, inArray, isNull, ne, notInArray, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import type { Descarte, Motivo } from '@electsun/agenda'
import type { Api } from '@electsun/contratos'
import { alertas, cotizaciones, descartes, facturas, hallazgos, solicitudes, visitas } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { esta } from '../funciones.ts'
import { textoAlerta } from '../dominio/situacion.ts'
import { diaLocal, inicioDia, sumarMeses, ZONA } from '../dominio/tiempo.ts'
import type { Sistema } from './sistemas.ts'

/** Lo que dura una visita mientras nadie diga otra cosa. */
export const DURACION_MIN: Record<Api.VisitaResumen['tipo'], number> = { preventiva: 90, correctiva: 120, puesta_en_marcha: 240 }
/** Un corte de internet suele volver solo: antes de esto, un sistema callado no pide visita. */
const CALLADO_MS = 24 * 3_600_000
/** Lo que está roto. Una mejora se cotiza y una sombra se comenta: por ellas no se va hasta que alguien lo acepte. */
const ROTO = ['averia', 'danio_fisico', 'inversor', 'bateria', 'monitoreo'] as const
const EN_EL_TECHO: string[] = ['suciedad', 'sombra', 'aves']
const PEDIDO: Record<Api.Solicitud['tipo'], string> = {
  problema: 'Tiene un problema', revision: 'Revisión', mantenimiento: 'Mantenimiento pedido', expansion: 'Ampliación', garantia: 'Garantía', otro: 'Consulta',
}
const NOMBRE: Record<Api.VisitaResumen['tipo'], string> = { preventiva: 'Mantenimiento', correctiva: 'Reparación', puesta_en_marcha: 'Puesta en marcha' }

/** Una línea: va en una lista y en un mensaje. */
const corto = (t: string) => { const x = t.replace(/\s+/g, ' ').trim().replace(/\.$/, ''); return x.length > 120 ? `${x.slice(0, 119).trimEnd()}…` : x }
/** De dónde nació: el identificador sin lo que distingue una vez de otra. */
export const origenDe = (motivo: string) => motivo.split(':').slice(0, 2).join(':')
/** Los identificadores de una tabla que nombran estos motivos. */
export const deTipo = (motivos: Iterable<string>, tipo: string) => [...new Set([...motivos].filter((m) => m.startsWith(`${tipo}:`)).map((m) => m.split(':')[1]!))]

/** La última cerrada que cuenta para el calendario: una reparación solo cuenta si no hay otra. */
const ultimas = (ctx: Ctx, sistemas?: string[]) =>
  ctx.bd.selectDistinctOn([visitas.sistemaId], { sistemaId: visitas.sistemaId, cerrada: visitas.cerrada, proxima: visitas.proxima, cada: sql<string | null>`${visitas.respuestas} ->> 'proxima_visita'` })
    .from(visitas).where(and(eq(visitas.estado, 'cerrada'), sistemas && inArray(visitas.sistemaId, sistemas)))
    .orderBy(visitas.sistemaId, desc(sql`${visitas.tipo} <> 'correctiva'`), desc(visitas.cerrada))
export const mesesDe = (cada: unknown) => parseInt(String(cada ?? ''), 10) || 6
/** El día que toca: lo que dejó anotado el último hecho y, si ese se descartó, el siguiente. */
function tocaDe(u: Awaited<ReturnType<typeof ultimas>>[number], descartados: Set<string>): string {
  let dia = u.proxima ?? sumarMeses(diaLocal(u.cerrada!, ZONA), mesesDe(u.cada))
  while (descartados.has(`mantenimiento:${u.sistemaId}:${dia}`)) dia = sumarMeses(dia, mesesDe(u.cada))
  return dia
}
/** El próximo mantenimiento de un sistema. Nulo si no hay ninguna visita cerrada desde la que contar. */
export async function proximoMantenimiento(ctx: Ctx, sistemaId: string): Promise<string | null> {
  const [u] = await ultimas(ctx, [sistemaId])
  if (!u) return null
  const suyos = await ctx.bd.select({ id: descartes.id }).from(descartes).where(eq(descartes.sistemaId, sistemaId))
  return tocaDe(u, new Set(suyos.map((x) => x.id)))
}

/** Los de muchos sistemas, leídos de una vez. */
export async function proximosMantenimientos(ctx: Ctx, sistemas: string[]): Promise<Map<string, string>> {
  if (!sistemas.length) return new Map()
  const fuera = new Set((await ctx.bd.select({ id: descartes.id }).from(descartes).where(inArray(descartes.sistemaId, sistemas))).map((x) => x.id))
  return new Map((await ultimas(ctx, sistemas)).map((u) => [u.sistemaId, tocaDe(u, fuera)]))
}

/** Una visita a la que nadie le puso otro motivo: ella misma. */
export interface VisitaSuelta { id: string; sistemaId: string; tipo: Api.VisitaResumen['tipo']; estado: Api.VisitaResumen['estado']; motivo: string | null; programada: Date | null; dia: string | null; sinResolver: boolean }

/** Los que siguen sin resolver y los que nombra alguna visita (`nombrados`), que se mandan aunque ya no hagan falta. */
export async function leerMotivos(ctx: Ctx, sistemas: Pick<Sistema, 'id' | 'escena'>[], sueltas: VisitaSuelta[], nombrados: Set<string>, descartados: Descarte[]): Promise<Motivo[]> {
  const ahora = ctx.ahora(), en = (tipo: string) => { const ids = deTipo(nombrados, tipo); return ids.length ? ids : null }
  const escenas = new Map(sistemas.map((s) => [s.id, s.escena])), fuera = new Set(descartados.map((x) => x.id)), M: Motivo[] = []
  const pon = (id: string, casa: string, tipo: Motivo['tipo'], texto: string, desde: Date, x: Partial<Motivo> = {}) =>
    M.push({ id, casa, tipo, texto: corto(texto), desde: desde.getTime(), grave: false, minutos: DURACION_MIN.correctiva, techo: false, resuelto: false, ...x })

  const suyas = en('alerta')
  const abiertas = await ctx.bd.select().from(alertas).where(or(and(isNull(alertas.hasta), notInArray(alertas.clase, ['red', 'garantia'])), suyas ? inArray(alertas.id, suyas) : undefined))
  const conAlerta = new Set<string>()
  for (const a of abiertas) {
    const texto = textoAlerta(a, escenas.get(a.sistemaId), undefined, true), nombradas = [...nombrados].filter((m) => origenDe(m) === `alerta:${a.id}`)
    const pideIr = a.clase === 'comunicacion' ? ahora.getTime() - a.desde.getTime() >= CALLADO_MS : (texto?.accion ?? a.accion) === 'contactar' || a.gravedad === 'critica'
    if (!nombradas.length && !pideIr) continue
    // Con los planes apagados, un contrato que vence no pide ir.
    const dePlan = a.asunto === 'contrato' && !esta(ctx, 'planes')
    if (dePlan && !nombradas.length) continue
    if (!a.hasta) conAlerta.add(a.id)
    // Acabada, con el nombre que tenía cuando se decidió ir: así se dice cuál sobra.
    for (const id of a.hasta ? nombradas : [`alerta:${a.id}:${a.gravedad}:${a.reabierta}`]) pon(id, a.sistemaId, 'alerta', dePlan ? 'Visita' : texto?.titulo ?? a.titulo, a.desde, { grave: a.gravedad === 'critica', resuelto: !!a.hasta })
  }

  const pedidas = en('solicitud')
  for (const s of await ctx.bd.select().from(solicitudes).where(or(ne(solicitudes.estado, 'cerrada'), pedidas ? inArray(solicitudes.id, pedidas) : undefined))) {
    // Lo que se pidió por un aviso que también está aquí es el mismo trabajo.
    pon(`solicitud:${s.id}`, s.sistemaId, 'solicitud', s.detalle.trim() || PEDIDO[s.tipo], s.creada, {
      minutos: s.alertaId && conAlerta.has(s.alertaId) ? 0 : DURACION_MIN[s.tipo === 'mantenimiento' ? 'preventiva' : 'correctiva'], techo: s.tipo === 'mantenimiento', resuelto: s.estado === 'cerrada',
    })
  }

  const aceptadas = en('cotizacion'), conCotizacion = new Set<string>(), conCotizaciones = esta(ctx, 'cotizaciones')
  const cotizado = await ctx.bd.select({ id: cotizaciones.id, sistemaId: cotizaciones.sistemaId, motivo: cotizaciones.motivo, hallazgoId: hallazgos.id, tipo: hallazgos.tipo, estado: hallazgos.estado, emitida: facturas.emitida, enviada: cotizaciones.enviada, duracionMin: cotizaciones.duracionMin })
    .from(cotizaciones).innerJoin(hallazgos, eq(cotizaciones.hallazgoId, hallazgos.id)).leftJoin(facturas, and(eq(facturas.cotizacionId, cotizaciones.id), isNull(facturas.anulada)))
    .where(or(and(eq(cotizaciones.estado, 'aceptada'), notInArray(hallazgos.estado, ['resuelto', 'descartado'])), aceptadas ? inArray(cotizaciones.id, aceptadas) : undefined))
  for (const c of cotizado) {
    // Lo que nace de un hallazgo siempre tiene sistema.
    if (!c.sistemaId || conCotizacion.has(c.hallazgoId)) continue
    conCotizacion.add(c.hallazgoId)
    // Sin cotizaciones es la avería que hay que arreglar.
    pon(`cotizacion:${c.id}`, c.sistemaId, conCotizaciones ? 'cotizacion' : 'averia', c.motivo, c.emitida ? inicioDia(c.emitida, ZONA) : c.enviada ?? ahora, { minutos: c.duracionMin ?? DURACION_MIN.correctiva, techo: EN_EL_TECHO.includes(c.tipo), resuelto: c.estado === 'resuelto' || c.estado === 'descartado' })
  }

  const anotados = en('hallazgo')
  const averias = await ctx.bd.select({ h: hallazgos, sistemaId: visitas.sistemaId, enviada: visitas.enviada, cerrada: visitas.cerrada }).from(hallazgos).innerJoin(visitas, eq(hallazgos.visitaId, visitas.id)).where(or(
    // Lo que quedó arreglado allí no pide volver.
    and(conCotizaciones ? eq(hallazgos.estado, 'abierto') : inArray(hallazgos.estado, ['abierto', 'en_cotizacion']), sql`${hallazgos.queda} is distinct from 'aqui'`, inArray(hallazgos.tipo, [...ROTO]), inArray(visitas.estado, ['pendiente_validacion', 'cerrada']),
      // Un borrador aún no se le ha ofrecido a nadie: la avería sigue por atender. Con las cotizaciones apagadas nadie va a contestar ninguna.
      !conCotizaciones ? undefined : sql`not exists (select 1 from ${cotizaciones} where ${cotizaciones.hallazgoId} = ${hallazgos.id} and ${cotizaciones.estado} <> 'borrador')`),
    anotados ? inArray(hallazgos.id, anotados) : undefined,
  ))
  for (const { h, sistemaId, enviada, cerrada } of averias) {
    if (conCotizacion.has(h.id)) continue
    pon(`hallazgo:${h.id}`, sistemaId, 'averia', h.titulo, enviada ?? cerrada ?? ahora, { grave: h.severidad === 'alta', techo: EN_EL_TECHO.includes(h.tipo), resuelto: h.estado === 'resuelto' || h.estado === 'descartado' || h.queda === 'aqui' })
  }

  const enCalendario = { minutos: DURACION_MIN.preventiva, techo: true }
  const tocan = new Set<string>()
  for (const u of await ultimas(ctx)) {
    const dia = tocaDe(u, fuera), id = `mantenimiento:${u.sistemaId}:${dia}`
    tocan.add(id)
    pon(id, u.sistemaId, 'mantenimiento', 'Mantenimiento', inicioDia(dia, ZONA), enCalendario)
  }
  for (const id of nombrados) {
    const [tipo, casa, dia] = id.split(':')
    if (tipo === 'mantenimiento' && !tocan.has(id) && escenas.has(casa!) && dia) pon(id, casa!, 'mantenimiento', 'Mantenimiento', inicioDia(dia, ZONA), { ...enCalendario, resuelto: true })
  }

  for (const v of sueltas) {
    pon(`visita:${v.id}`, v.sistemaId, 'otro', v.motivo || NOMBRE[v.tipo], v.programada ?? (v.dia ? inicioDia(v.dia, ZONA) : ahora), { minutos: DURACION_MIN[v.tipo], techo: v.tipo === 'preventiva', resuelto: v.estado === 'cerrada' && !v.sinResolver })
  }
  return M
}

/** Cuáles de estos son de esa casa, y qué dice cada uno. Lo que no existe, o es de otra, no sale. */
export async function motivosDeLaCasa(ctx: Ctx, sistemaId: string, motivos: string[]): Promise<Map<string, string>> {
  const { bd } = ctx, validos = motivos.filter((m) => z.uuid().safeParse(m.split(':')[1]).success), dicen = new Map<string, string>()
  const en = async (tipo: string, leer: (ids: string[]) => Promise<{ id: string; texto: string }[]>) => { const ids = deTipo(validos, tipo); if (ids.length) for (const x of await leer(ids)) dicen.set(`${tipo}:${x.id}`, corto(x.texto)) }
  await en('alerta', async (ids) => (await bd.select().from(alertas).where(and(eq(alertas.sistemaId, sistemaId), inArray(alertas.id, ids)))).map((a) => ({ id: a.id, texto: textoAlerta(a, undefined, undefined, true)?.titulo ?? a.titulo })))
  await en('solicitud', async (ids) => (await bd.select().from(solicitudes).where(and(eq(solicitudes.sistemaId, sistemaId), inArray(solicitudes.id, ids)))).map((s) => ({ id: s.id, texto: s.detalle.trim() || PEDIDO[s.tipo] })))
  await en('cotizacion', async (ids) => (await bd.select({ id: cotizaciones.id, texto: cotizaciones.motivo }).from(cotizaciones).where(and(eq(cotizaciones.sistemaId, sistemaId), inArray(cotizaciones.id, ids)))))
  await en('hallazgo', async (ids) => (await bd.select({ id: hallazgos.id, texto: hallazgos.titulo }).from(hallazgos).innerJoin(visitas, eq(hallazgos.visitaId, visitas.id)).where(and(eq(visitas.sistemaId, sistemaId), inArray(hallazgos.id, ids)))))
  await en('visita', async (ids) => (await bd.select().from(visitas).where(and(eq(visitas.sistemaId, sistemaId), inArray(visitas.id, ids)))).map((v) => ({ id: v.id, texto: v.motivo || NOMBRE[v.tipo] })))
  if (deTipo(validos, 'mantenimiento').includes(sistemaId)) dicen.set(`mantenimiento:${sistemaId}`, 'Mantenimiento')
  return new Map(validos.flatMap((m) => { const texto = dicen.get(origenDe(m)); return texto ? [[m, texto] as const] : [] }))
}

/** Se cerró dando por hecho que quedó todo, y el técnico dice que no: lo suyo vuelve a esperar. Los avisos vuelven solos. */
export async function volverAAbrir(tx: Ctx, visitaId: string, motivos: string[]): Promise<void> {
  const en = async (tipo: string, hacer: (ids: string[]) => Promise<unknown>) => { const ids = deTipo(motivos, tipo); if (ids.length) await hacer(ids) }
  await en('solicitud', (ids) => tx.bd.update(solicitudes).set({ estado: 'enviada', visitaId: null }).where(and(inArray(solicitudes.id, ids), eq(solicitudes.visitaId, visitaId), eq(solicitudes.estado, 'cerrada'))))
  await en('hallazgo', (ids) => tx.bd.update(hallazgos).set({ estado: 'abierto' }).where(and(inArray(hallazgos.id, ids), eq(hallazgos.estado, 'resuelto'))))
  await en('cotizacion', (ids) => tx.bd.update(hallazgos).set({ estado: 'en_cotizacion' }).where(and(eq(hallazgos.estado, 'resuelto'), inArray(hallazgos.id, tx.bd.select({ id: cotizaciones.hallazgoId }).from(cotizaciones).where(inArray(cotizaciones.id, ids))))))
  await en('visita', async (ids) => {
    for (const id of ids) await tx.bd.update(visitas).set({ ...(id !== visitaId && { motivos: [`visita:${id}`] }), sinResolver: sql`${visitas.estado} = 'cerrada'` }).where(eq(visitas.id, id))
  })
  await en('mantenimiento', () => tx.bd.update(visitas).set({ tipo: 'correctiva', proxima: null }).where(and(eq(visitas.id, visitaId), eq(visitas.tipo, 'preventiva'))))
}

/** Al validar una visita: lo que quedó resuelto se cierra donde nació, si es de su casa. Lo demás sigue abierto y vuelve solo a la agenda. */
export async function darPorResueltos(tx: Ctx, { id: visitaId, sistemaId }: { id: string; sistemaId: string }, dichos: string[]): Promise<void> {
  const motivos = [...(await motivosDeLaCasa(tx, sistemaId, dichos)).keys()]
  const en = async (tipo: string, hacer: (ids: string[]) => Promise<unknown>) => { const ids = deTipo(motivos, tipo); if (ids.length) await hacer(ids) }
  await en('alerta', (ids) => tx.bd.update(alertas).set({ hasta: tx.ahora() }).where(and(inArray(alertas.id, ids), isNull(alertas.hasta), ne(alertas.clase, 'garantia'))))
  await en('solicitud', (ids) => tx.bd.update(solicitudes).set({ estado: 'cerrada', visitaId }).where(inArray(solicitudes.id, ids)))
  await en('hallazgo', (ids) => tx.bd.update(hallazgos).set({ estado: 'resuelto' }).where(inArray(hallazgos.id, ids)))
  await en('cotizacion', (ids) => tx.bd.update(hallazgos).set({ estado: 'resuelto' }).where(inArray(hallazgos.id, tx.bd.select({ id: cotizaciones.hallazgoId }).from(cotizaciones).where(inArray(cotizaciones.id, ids)))))
  // Una cancelada, o cerrada sin resolverlo, que solo esperaba por sí misma ya no espera nada.
  await en('visita', (ids) => tx.bd.update(visitas).set({ motivos: [], sinResolver: false }).where(and(inArray(visitas.id, ids), ne(visitas.id, visitaId))))
}
