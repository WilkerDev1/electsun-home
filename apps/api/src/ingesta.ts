/** Lo que llega del Link por MQTT. Un mensaje inválido se descarta; un valor imposible, también. */
import { and, asc, eq, gte, lt, sql } from 'drizzle-orm'
import { claveValida, creceConTamano, metricaDe, MsgEquipo, MsgEstado, MsgEvento, MsgRespuesta, MsgTelemetria, pasaPorLaEntrada, TEMA, vecesTope } from '@electsun/contratos'
import { crudo, cubos, equipos, linkCanales, linkInversores, links, ordenesLink, sistemas, ultimos } from './bd/esquema.ts'
import type { Ctx } from './contexto.ts'
import { cerrarComunicacion, deEvento, evaluarInversor, evaluarReglas, nombresDeInversores } from './alertas.ts'
import { CUBO_MS, type Veces } from './dominio/energia.ts'
import { acumular, resumirTramo } from './dominio/tramo.ts'
import { calleSegun } from './dominio/situacion.ts'
import { anotarConexion } from './consultas/conexion.ts'
import { lecturaDe, monitoreoDe } from './consultas/vivo.ts'
import { duermeAhora, emitirSituacion } from './consultas/situacion.ts'
import { anotarInversor, inversorQueLee, ponerInversor, revisarEquipoDetectado } from './consultas/inversor.ts'
import { marcarDia } from './consultas/historia.ts'
import { lectores, ponerCanales } from './consultas/enlaces.ts'
import { caminoDe, guardarDeUno, revisarPlanta, vecesDelSitio, plantaDe, type DeQuien } from './consultas/planta.ts'
import { vigilarGolpe } from './consultas/golpe.ts'

/**
 * Deja solo claves conocidas, del tipo correcto y dentro del rango físico. `veces`: por cuánto se multiplica el tope de las potencias
 * y las energías según el tamaño del inversor y, para lo que pasa por la entrada del sitio, del de todos. Sin decirlo, el de una casa.
 */
export function filtrarValores(valores: Record<string, number | string>, veces: Veces = { suyo: 1, sitio: 1 }): Record<string, number | string> {
  const limpio: Record<string, number | string> = {}
  for (const [k, v] of Object.entries(valores)) {
    if (!claveValida(k)) continue
    const m = metricaDe(k)
    if (m) {
      if (typeof v !== 'number' || !Number.isFinite(v)) continue
      const x = !creceConTamano(k) ? 1 : pasaPorLaEntrada(k) ? veces.sitio : veces.suyo
      if ((m.min !== undefined && v < m.min * x) || (m.max !== undefined && v > m.max * x)) continue
    } else if (typeof v === 'string' && v.length > 200) continue
    limpio[k] = v
  }
  return limpio
}


/** Cuánto se le perdona al reloj de un Link. */
const MARGEN_MS = 5 * 60_000
/** De antes de vincularlo aquí: su cola puede entregar días de atraso, medidos en otra casa. */
const deAntes = (l: { vinculado: Date | null }, ts: Date) => !!l.vinculado && ts.getTime() < l.vinculado.getTime() - MARGEN_MS

const canales = { estado: MsgEstado, equipo: MsgEquipo, telemetria: MsgTelemetria, evento: MsgEvento, respuesta: MsgRespuesta }
const relojAvisado = new WeakMap<Ctx, Map<string, number>>()

/** Un reloj adelantado deja el sistema «sin datos» sin explicación: se anota, una vez por hora. */
function avisarDelReloj(ctx: Ctx, linkId: string, ts: Date) {
  const vistos = relojAvisado.get(ctx) ?? new Map<string, number>()
  relojAvisado.set(ctx, vistos)
  if (ctx.ahora().getTime() - (vistos.get(linkId) ?? 0) < 3_600_000) return
  vistos.set(linkId, ctx.ahora().getTime())
  console.warn(`${linkId}: su reloj va adelantado (${ts.toISOString()}); se descarta lo que manda.`)
}

export async function ingerir(ctx: Ctx, linkId: string, tema: string, carga: string): Promise<void> {
  const canal = tema.startsWith(`${TEMA}/${linkId}/`) ? tema.slice(TEMA.length + linkId.length + 2) : ''
  if (!(canal in canales)) return
  let dato: unknown
  try { dato = JSON.parse(carga) } catch { return }
  const [link] = await ctx.bd.select().from(links).where(eq(links.linkId, linkId))
  if (!link) return
  const sistemaId = link.sistemaId
  const avisar = async () => {
    if (!sistemaId) return
    ctx.vivo.emitir(sistemaId, { event: 'monitoreo', data: await monitoreoDe(ctx, sistemaId) })
    await emitirSituacion(ctx, sistemaId)
  }

  if (canal === 'estado') {
    const m = MsgEstado.safeParse(dato)
    if (!m.success) return
    // Al despedirse (o su última voluntad) solo dice que se va: lo demás que sabíamos de él se conserva.
    const estado = m.data.enLinea ? m.data : { ...link.estado, ...m.data }
    await ctx.bd.update(links).set({ estado, enLinea: m.data.enLinea, ...(m.data.enLinea ? { visto: ctx.ahora() } : {}) }).where(eq(links.linkId, linkId))
    await anotarConexion(ctx, link, m.data.enLinea)
    // Al despedirse no dice qué lee. Si dice otra cosa que antes, lo de la planta se rehace.
    if (m.data.enLinea && (await ponerCanales(ctx, link, m.data.inversores ?? [])) && sistemaId) await revisarPlanta(ctx, sistemaId)
    if (sistemaId && m.data.inversorDormido) await cerrarComunicacion(ctx, sistemaId, ctx.ahora())
    await avisar()
  } else if (canal === 'equipo') {
    const m = MsgEquipo.safeParse(dato)
    if (!m.success) return
    const canal = m.data.idModbus ?? 0
    if (canal) await ctx.bd.insert(linkCanales).values({ linkId, canal, equipo: m.data }).onConflictDoUpdate({ target: [linkCanales.linkId, linkCanales.canal], set: { equipo: m.data } })
    // Lo del Link en conjunto, donde solo cabe un equipo, es el de la primera dirección.
    if (!canal || canal === Math.min(canal, ...(link.estado?.inversores ?? []))) await ctx.bd.update(links).set({ equipo: m.data }).where(eq(links.linkId, linkId))
    if (sistemaId) {
      // La hora de cuando lo vio el Link, sin pasar de ahora ni de antes de estar en este sistema.
      const visto = Math.min(Date.parse(m.data.ts), ctx.ahora().getTime())
      await anotarInversor(ctx, sistemaId, m.data, new Date(Math.max(visto, link.vinculado?.getTime() ?? 0)), linkId)
      const [sabe] = await ctx.bd.select({ id: linkInversores.inversorId }).from(linkInversores).where(and(eq(linkInversores.linkId, linkId), eq(linkInversores.canal, canal)))
      if (!sabe) await ponerInversor(ctx, linkId, await inversorQueLee(ctx, sistemaId, { linkId, equipo: m.data }, undefined, canal), canal)
      await revisarEquipoDetectado(ctx, sistemaId)
    }
    await avisar()
  } else if (canal === 'evento') {
    const m = MsgEvento.safeParse(dato)
    if (!m.success) return
    const ts = new Date(m.data.ts)
    if (ts.getTime() > ctx.ahora().getTime() + MARGEN_MS) return avisarDelReloj(ctx, linkId, ts)
    // Lo que sigue activo pasa aunque empezara antes de vincular; lo atrasado, no.
    if (deAntes(link, ts) && !m.data.repetido) return
    // De noche el inversor duerme: que no conteste no es un aviso.
    // Y si a los demás inversores se les oye, el sistema sigue con conexión.
    const canal = m.data.idModbus ?? 0
    if (sistemaId && m.data.activo && m.data.tipo === 'comunicacion' && await otroLee(ctx, sistemaId, linkId, canal)) return
    if (!sistemaId || (m.data.activo && m.data.tipo === 'comunicacion' && (await duermeAhora(ctx, sistemaId, link)))) return
    const p = await plantaDe(ctx, sistemaId), suyo = p.inversores.length > 1 ? p.links.find((l) => l.link.linkId === linkId && l.canal === canal)?.inversorId : null
    await deEvento(ctx, sistemaId, m.data, suyo ? nombresDeInversores(p).find((i) => i.inversorId === suyo) : undefined)
    await emitirSituacion(ctx, sistemaId)
  } else if (canal === 'respuesta') {
    const m = MsgRespuesta.safeParse(dato)
    // Una orden a la que ya nadie espera también queda anotada, pero solo si la contesta su propio Link.
    if (m.success) await ctx.bd.update(ordenesLink).set({ ok: m.data.ok, error: m.data.error ?? null, respondido: ctx.ahora() })
      .where(and(eq(ordenesLink.id, m.data.id), eq(ordenesLink.linkId, linkId)))
    const espera = m.success ? ctx.esperas.get(m.data.id) : undefined
    if (m.success && espera?.linkId === linkId) espera.resolver(m.data)
  } else {
    const m = MsgTelemetria.safeParse(dato)
    if (!m.success) return
    const ts = new Date(m.data.ts)
    const ahora = ctx.ahora()
    // Ni del futuro ni más vieja que lo que se conserva en crudo.
    if (ts.getTime() > ahora.getTime() + MARGEN_MS) return avisarDelReloj(ctx, linkId, ts)
    if (ts.getTime() < ahora.getTime() - ctx.config.retencionCrudoDias * 86_400_000) return
    let valores = filtrarValores(m.data.valores)
    const canal = m.data.idModbus ?? 0
    // Algo pasa de lo de una casa: hay que saber de qué tamaño es el inversor. En las demás no se pregunta.
    if (sistemaId && Object.keys(m.data.valores).some((k) => creceConTamano(k) && metricaDe(k) && !(k in valores))) valores = filtrarValores(m.data.valores, await vecesDe(ctx, sistemaId, linkId, canal))
    const ajena = deAntes(link, ts)
    await ctx.bd.update(links).set({ enLinea: true, visto: ahora, ...(!ajena && (!link.ultimaLectura || ts > link.ultimaLectura) ? { ultimaLectura: ts } : {}) }).where(eq(links.linkId, linkId))
    if (!link.enLinea || !link.registradoDesde) await anotarConexion(ctx, link, true, ahora)
    // De varios en el cable, cada uno con su última lectura: así se sabe cuál calla.
    if (canal) await ctx.bd.insert(linkCanales).values({ linkId, canal, ultimaLectura: ajena ? null : ts }).onConflictDoUpdate({ target: [linkCanales.linkId, linkCanales.canal], set: { ultimaLectura: sql`greatest(${linkCanales.ultimaLectura}, excluded.ultima_lectura)` } })
    if (sistemaId && !ajena) await guardarLectura(ctx, sistemaId, ts, m.data.origen, valores, m.data.fallidas, { linkId, canal })
  }
}

/** De un inversor sin tamaño conocido, el tope de una casa. */
async function vecesDe(ctx: Ctx, sistemaId: string, linkId: string, canal: number): Promise<Veces> {
  const p = await plantaDe(ctx, sistemaId), suyo = p.inversores.length > 1 ? p.links.find((l) => l.link.linkId === linkId && l.canal === canal)?.inversorId : p.inversores[0]?.id
  return { suyo: vecesTope(p.inversores.find((i) => i.id === suyo)?.kw), sitio: vecesDelSitio(p) }
}

/** Otro inversor del mismo sistema se ha leído hace un momento. `canal`: cuál de los de ese Link es el que calla; cero, ninguno suyo cuenta. */
const otroLee = async (ctx: Ctx, sistemaId: string, linkId: string, canal: number) =>
  (await lectores(ctx, eq(links.sistemaId, sistemaId))).some((l) => !(l.link.linkId === linkId && (!canal || l.canal === canal)) && !!l.link.ultimaLectura && ctx.ahora().getTime() - l.link.ultimaLectura.getTime() < ATRASO_MS)

type Origen = 'real' | 'emulado' | 'grabado'
/** Más vieja que esto al llegar, salió de la cola del Link: es historia, no lo de ahora. */
const ATRASO_MS = 10 * 60_000

export async function guardarLectura(
  ctx: Ctx, sistemaId: string, ts: Date, origen: Origen, valores: Record<string, number | string>, fallidas: string[], quien: DeQuien = {},
): Promise<void> {
  const inicio = new Date(Math.floor(ts.getTime() / CUBO_MS) * CUBO_MS)
  const tarde = ctx.ahora().getTime() - ts.getTime() >= ATRASO_MS
  // Todo o nada: o la lectura queda entera, o el Link no recibe confirmación y la reenvía.
  const antes = await ctx.bd.transaction(async (bd) => {
    const tx = bd, conTx = { ...ctx, bd }
    // Con un inversor y un Link, que es lo corriente, no hay que preguntar de quién es la lectura.
    const [hay] = await tx.select({ previa: ultimos, rato: sistemas.golpe, porVer: sistemas.golpePorVer, varios: sql<boolean>`(select count(*) from ${equipos} where ${equipos.sistemaId} = ${sistemas.id} and ${equipos.tipo} = 'inversor' and ${equipos.retirado} is null) > 1 or (select count(*) from ${links} left join ${linkCanales} on ${linkCanales.linkId} = ${links.linkId} where ${links.sistemaId} = ${sistemas.id}) > 1` })
      .from(sistemas).leftJoin(ultimos, eq(ultimos.sistemaId, sistemas.id)).where(eq(sistemas.id, sistemaId))
    const camino = hay?.varios ? await caminoDe(conTx, sistemaId, ts, quien) : 'uno', previa = hay?.previa ?? undefined
    if (!camino) return null
    // Lo que la lectura de hace un momento decía de la calle.
    const hace = Object.entries(previa?.valores ?? {}).filter(([, [, t]]) => ts.getTime() - t < 120_000), faltaba = calleSegun(Object.fromEntries(hace.map(([k, [v]]) => [k, v]))) === false
    if (camino !== 'uno') {
      const r = await guardarDeUno(conTx, camino, { ts, origen, valores, fallidas }, inicio, tarde)
      // La calle la mide quien tiene la pinza; los demás no saben lo que gasta la casa entera.
      return r && { ...r, faltaba, golpe: r.pinza ? { previa: r.previa, rato: hay!.rato, porVer: hay!.porVer, puesto: camino.puesto } : null }
    }
    const nueva = await tx.insert(crudo).values({ sistemaId, ts, origen, valores, fallidas }).onConflictDoNothing().returning({ ts: crudo.ts })
    if (!nueva.length) return null

    // De la cola, de cuando era el único: lo de ahora ya es de varios y no se toca.
    const rezagada = !!previa?.planta && ts < previa.ts
    const { reciente, ...ultimo } = acumular(previa?.planta ? undefined : previa, { ts, origen, valores, fallidas }), fila = { sistemaId, ...ultimo, planta: null }
    if (!rezagada) await tx.insert(ultimos).values(fila).onConflictDoUpdate({ target: ultimos.sistemaId, set: fila })
    await recalcularCubo(conTx, sistemaId, inicio, tarde)
    const golpe = rezagada ? null : { previa: previa?.planta ? undefined : previa, rato: hay!.rato, porVer: hay!.porVer }
    return { reciente: reciente && !rezagada, faltaba, valores, manda: true, quien: undefined, golpe }
  })
  if (!antes) return
  marcarDia(ctx, sistemaId, inicio)

  // También lo de la cola: es un hecho de su momento, no un aviso de ahora.
  if (antes.reciente && antes.golpe) await vigilarGolpe(ctx, sistemaId, { ...antes.golpe, origen, valores, ts })

  // Lo reenviado desde la cola del Link completa la historia, pero no dispara avisos de «ahora».
  if (antes.reciente && !tarde) {
    if (Object.keys(valores).length) await cerrarComunicacion(ctx, sistemaId, ts)
    if (antes.manda) await evaluarReglas(ctx, sistemaId, antes.valores, ts, antes.faltaba, antes.quien !== undefined)
    if (antes.quien) await evaluarInversor(ctx, sistemaId, antes.quien, valores, ts)
    if (!ctx.vivo.escuchado(sistemaId)) return
    const lectura = await lecturaDe(ctx, sistemaId)
    if (lectura) ctx.vivo.emitir(sistemaId, { event: 'lectura', data: lectura })
    await emitirSituacion(ctx, sistemaId)
  }
}

async function recalcularCubo(ctx: Ctx, sistemaId: string, inicio: Date, tarde: boolean): Promise<void> {
  const todas = await ctx.bd.select({ valores: crudo.valores, origen: crudo.origen }).from(crudo)
    .where(and(eq(crudo.sistemaId, sistemaId), gte(crudo.ts, inicio), lt(crudo.ts, new Date(inicio.getTime() + CUBO_MS))))
    .orderBy(asc(crudo.ts))
  const cubo = { sistemaId, ts: inicio, tarde, ...resumirTramo(todas) }
  await ctx.bd.insert(cubos).values(cubo).onConflictDoUpdate({
    target: [cubos.sistemaId, cubos.ts],
    set: {
      ...Object.fromEntries((['origen', 'contadores', 'medidas', 'pv', 'carga', 'red', 'bateria', 'soc', 'generador', 'tension'] as const).map((k) => [k, sql.raw(`excluded.${k}`)])),
      // Basta una lectura a tiempo para que el tramo no llegara tarde.
      tarde: sql`${cubos.tarde} and excluded.tarde`, van: null, pvEstimado: null,
    },
  })
}
