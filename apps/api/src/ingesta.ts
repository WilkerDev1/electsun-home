/** Lo que llega del Link por MQTT. Un mensaje inválido se descarta; un valor imposible, también. */
import { and, asc, eq, gte, lt, sql } from 'drizzle-orm'
import { claveValida, metricaDe, MsgEquipo, MsgEstado, MsgEvento, MsgRespuesta, MsgTelemetria, TEMA } from '@electsun/contratos'
import { crudo, cubos, linkInversores, links, ordenesLink, ultimos } from './bd/esquema.ts'
import type { Ctx } from './contexto.ts'
import { cerrarComunicacion, deEvento, evaluarReglas } from './alertas.ts'
import { CUBO_MS, esContador } from './dominio/energia.ts'
import { calleSegun } from './dominio/situacion.ts'
import { anotarConexion } from './consultas/conexion.ts'
import { lecturaDe, monitoreoDe } from './consultas/vivo.ts'
import { duermeAhora, emitirSituacion } from './consultas/situacion.ts'
import { anotarInversor, inversorQueLee, ponerInversor, revisarEquipoDetectado } from './consultas/inversor.ts'
import { marcarDia } from './consultas/historia.ts'

/** Deja solo claves conocidas, del tipo correcto y dentro del rango físico. */
export function filtrarValores(valores: Record<string, number | string>): Record<string, number | string> {
  const limpio: Record<string, number | string> = {}
  for (const [k, v] of Object.entries(valores)) {
    if (!claveValida(k)) continue
    const m = metricaDe(k)
    if (m) {
      if (typeof v !== 'number' || !Number.isFinite(v)) continue
      if ((m.min !== undefined && v < m.min) || (m.max !== undefined && v > m.max)) continue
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
    if (sistemaId && m.data.inversorDormido) await cerrarComunicacion(ctx, sistemaId, ctx.ahora())
    await avisar()
  } else if (canal === 'equipo') {
    const m = MsgEquipo.safeParse(dato)
    if (!m.success) return
    await ctx.bd.update(links).set({ equipo: m.data }).where(eq(links.linkId, linkId))
    if (sistemaId) {
      // La hora de cuando lo vio el Link, sin pasar de ahora ni de antes de estar en este sistema.
      const visto = Math.min(Date.parse(m.data.ts), ctx.ahora().getTime())
      await anotarInversor(ctx, sistemaId, m.data, new Date(Math.max(visto, link.vinculado?.getTime() ?? 0)))
      const [sabe] = await ctx.bd.select({ id: linkInversores.inversorId }).from(linkInversores).where(eq(linkInversores.linkId, linkId))
      if (!sabe) await ponerInversor(ctx, linkId, await inversorQueLee(ctx, sistemaId, { linkId, equipo: m.data }))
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
    if (!sistemaId || (m.data.activo && m.data.tipo === 'comunicacion' && (await duermeAhora(ctx, sistemaId, link)))) return
    await deEvento(ctx, sistemaId, m.data)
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
    const valores = filtrarValores(m.data.valores)
    const ajena = deAntes(link, ts)
    await ctx.bd.update(links).set({ enLinea: true, visto: ahora, ...(!ajena && (!link.ultimaLectura || ts > link.ultimaLectura) ? { ultimaLectura: ts } : {}) }).where(eq(links.linkId, linkId))
    if (!link.enLinea || !link.registradoDesde) await anotarConexion(ctx, link, true, ahora)
    if (sistemaId && !ajena) await guardarLectura(ctx, sistemaId, ts, m.data.origen, valores, m.data.fallidas)
  }
}

type Origen = 'real' | 'emulado' | 'grabado'
/** Más vieja que esto al llegar, salió de la cola del Link: es historia, no lo de ahora. */
const ATRASO_MS = 10 * 60_000

export async function guardarLectura(
  ctx: Ctx, sistemaId: string, ts: Date, origen: Origen, valores: Record<string, number | string>, fallidas: string[],
): Promise<void> {
  const inicio = new Date(Math.floor(ts.getTime() / CUBO_MS) * CUBO_MS)
  const tarde = ctx.ahora().getTime() - ts.getTime() >= ATRASO_MS
  // Todo o nada: o la lectura queda entera, o el Link no recibe confirmación y la reenvía.
  const antes = await ctx.bd.transaction(async (tx) => {
    const nueva = await tx.insert(crudo).values({ sistemaId, ts, origen, valores, fallidas }).onConflictDoNothing().returning({ ts: crudo.ts })
    if (!nueva.length) return null

    const [previo] = await tx.select().from(ultimos).where(eq(ultimos.sistemaId, sistemaId))
    const reciente = !previo || ts >= previo.ts
    // Al cambiar de origen no se mezcla: ni se arrastra lo anterior ni entra lo rezagado del otro.
    const otro = !!previo && previo.origen !== origen
    const acumulado = previo && !(otro && reciente) ? { ...previo.valores } : {}
    for (const [k, v] of Object.entries(otro && !reciente ? {} : valores)) {
      if (!acumulado[k] || acumulado[k][1] <= ts.getTime()) acumulado[k] = [v, ts.getTime()]
    }
    const intervalo = previo ? (ts.getTime() - previo.ts.getTime()) / 1000 : 0
    const fila = {
      sistemaId,
      ts: reciente ? ts : previo.ts,
      origen: reciente ? origen : previo.origen,
      fallidas: reciente ? fallidas : previo.fallidas,
      // Un silencio largo no es un ritmo nuevo.
      ritmo: intervalo >= 1 && intervalo <= 300 ? Math.round(intervalo) : (previo?.ritmo ?? 10),
      valores: acumulado,
    }
    await tx.insert(ultimos).values(fila).onConflictDoUpdate({ target: ultimos.sistemaId, set: fila })
    await recalcularCubo({ ...ctx, bd: tx }, sistemaId, inicio, tarde)
    // Lo que la lectura de hace un momento decía de la calle.
    const hace = Object.entries(previo?.valores ?? {}).filter(([, [, t]]) => ts.getTime() - t < 120_000)
    return { reciente, faltaba: calleSegun(Object.fromEntries(hace.map(([k, [v]]) => [k, v]))) === false }
  })
  if (!antes) return
  marcarDia(ctx, sistemaId, inicio)

  // Lo reenviado desde la cola del Link completa la historia, pero no dispara avisos de «ahora».
  if (antes.reciente && !tarde) {
    if (Object.keys(valores).length) await cerrarComunicacion(ctx, sistemaId, ts)
    await evaluarReglas(ctx, sistemaId, valores, ts, antes.faltaba)
    if (!ctx.vivo.escuchado(sistemaId)) return
    const lectura = await lecturaDe(ctx, sistemaId)
    if (lectura) ctx.vivo.emitir(sistemaId, { event: 'lectura', data: lectura })
    await emitirSituacion(ctx, sistemaId)
  }
}

const POTENCIAS = { pv: 'pv.potencia', carga: 'carga.potencia', red: 'red.potencia', bateria: 'bateria.potencia', soc: 'bateria.soc', generador: 'generador.potencia' } as const

const redondo = (x: number) => Math.round(x * 10) / 10
/** Lo que ya tiene columna propia en el cubo. */
const APARTE = new Set<string>([...Object.values(POTENCIAS), 'red.tension'])

async function recalcularCubo(ctx: Ctx, sistemaId: string, inicio: Date, tarde: boolean): Promise<void> {
  const todas = await ctx.bd.select({ valores: crudo.valores, origen: crudo.origen }).from(crudo)
    .where(and(eq(crudo.sistemaId, sistemaId), gte(crudo.ts, inicio), lt(crudo.ts, new Date(inicio.getTime() + CUBO_MS))))
    .orderBy(asc(crudo.ts))
  // Nunca se promedia una lectura real con una emulada.
  const { origen } = todas.at(-1)!
  const filas = todas.filter((f) => f.origen === origen)
  const de = (k: string) => filas.map((f) => f.valores[k]).filter((x): x is number => typeof x === 'number')
  const media = (k: string) => { const v = de(k); return v.length ? redondo(v.reduce((a, b) => a + b, 0) / v.length) : null }
  const contadores: Record<string, number> = {}
  for (const { valores } of filas) {
    for (const [k, v] of Object.entries(valores)) if (esContador(k) && typeof v === 'number') contadores[k] = v
  }
  const tensiones = de('red.tension').sort((a, b) => a - b)
  const medidas: Record<string, number> = {}
  for (const k of new Set(filas.flatMap((f) => Object.keys(f.valores)))) {
    const m = metricaDe(k)
    if (!m || APARTE.has(k) || k.startsWith('energia.')) continue
    const v = de(k)
    if (v.length) medidas[k] = Number((v.reduce((a, b) => a + b, 0) / v.length).toFixed(m.decimales + 1))
  }
  const cubo = {
    sistemaId, ts: inicio, origen, contadores, medidas, tarde,
    pv: media(POTENCIAS.pv), carga: media(POTENCIAS.carga), red: media(POTENCIAS.red), bateria: media(POTENCIAS.bateria), soc: media(POTENCIAS.soc),
    generador: media(POTENCIAS.generador),
    // La mediana: dice si hubo luz en la mayor parte del tramo, sin valores a medias.
    tension: tensiones.length ? redondo(tensiones[Math.floor((tensiones.length - 1) / 2)]!) : null,
  }
  await ctx.bd.insert(cubos).values(cubo).onConflictDoUpdate({
    target: [cubos.sistemaId, cubos.ts],
    set: {
      ...Object.fromEntries((['origen', 'contadores', 'medidas', 'pv', 'carga', 'red', 'bateria', 'soc', 'generador', 'tension'] as const).map((k) => [k, sql.raw(`excluded.${k}`)])),
      // Basta una lectura a tiempo para que el tramo no llegara tarde.
      tarde: sql`${cubos.tarde} and excluded.tarde`,
    },
  })
}
