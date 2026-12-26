/** Lo que llega del Link por MQTT. Un mensaje inválido se descarta; un valor imposible, también. */
import { and, asc, eq, gte, lt, sql } from 'drizzle-orm'
import { claveValida, metricaDe, MsgEquipo, MsgEstado, MsgEvento, MsgRespuesta, MsgTelemetria, TEMA } from '@electsun/contratos'
import { crudo, cubos, links, ultimos } from './bd/esquema.ts'
import type { Ctx } from './contexto.ts'
import { cerrarAlerta, deEvento, evaluarReglas, SIN_COMUNICACION } from './alertas.ts'
import { CUBO_MS } from './dominio/energia.ts'
import { lecturaDe, monitoreoDe } from './consultas/vivo.ts'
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

const canales = { estado: MsgEstado, equipo: MsgEquipo, telemetria: MsgTelemetria, evento: MsgEvento, respuesta: MsgRespuesta }

export async function ingerir(ctx: Ctx, linkId: string, tema: string, carga: string): Promise<void> {
  const canal = tema.startsWith(`${TEMA}/${linkId}/`) ? tema.slice(TEMA.length + linkId.length + 2) : ''
  if (!(canal in canales)) return
  let dato: unknown
  try { dato = JSON.parse(carga) } catch { return }
  const [link] = await ctx.bd.select().from(links).where(eq(links.linkId, linkId))
  if (!link) return
  const sistemaId = link.sistemaId
  const avisarMonitoreo = async () => {
    if (sistemaId) ctx.vivo.emitir(sistemaId, { event: 'monitoreo', data: await monitoreoDe(ctx, sistemaId) })
  }

  if (canal === 'estado') {
    const m = MsgEstado.safeParse(dato)
    if (!m.success) return
    await ctx.bd.update(links).set({ estado: m.data, enLinea: m.data.enLinea, ...(m.data.enLinea ? { visto: ctx.ahora() } : {}) }).where(eq(links.linkId, linkId))
    await avisarMonitoreo()
  } else if (canal === 'equipo') {
    const m = MsgEquipo.safeParse(dato)
    if (!m.success) return
    await ctx.bd.update(links).set({ equipo: m.data }).where(eq(links.linkId, linkId))
    await avisarMonitoreo()
  } else if (canal === 'evento') {
    const m = MsgEvento.safeParse(dato)
    if (m.success && sistemaId) await deEvento(ctx, sistemaId, m.data)
  } else if (canal === 'respuesta') {
    const m = MsgRespuesta.safeParse(dato)
    const espera = m.success ? ctx.esperas.get(m.data.id) : undefined
    if (m.success && espera?.linkId === linkId) espera.resolver(m.data)
  } else {
    const m = MsgTelemetria.safeParse(dato)
    if (!m.success) return
    const ts = new Date(m.data.ts)
    const ahora = ctx.ahora()
    // Ni del futuro ni más vieja que lo que se conserva en crudo.
    if (ts.getTime() > ahora.getTime() + 5 * 60_000 || ts.getTime() < ahora.getTime() - ctx.config.retencionCrudoDias * 86_400_000) return
    await ctx.bd.update(links).set({ enLinea: true, visto: ahora, ...(!link.ultimaLectura || ts > link.ultimaLectura ? { ultimaLectura: ts } : {}) }).where(eq(links.linkId, linkId))
    if (sistemaId) await guardarLectura(ctx, sistemaId, ts, m.data.origen, filtrarValores(m.data.valores), m.data.fallidas)
  }
}

export async function guardarLectura(
  ctx: Ctx, sistemaId: string, ts: Date, origen: 'real' | 'emulado' | 'grabado',
  valores: Record<string, number | string>, fallidas: string[],
): Promise<void> {
  const nueva = await ctx.bd.insert(crudo).values({ sistemaId, ts, origen, valores, fallidas }).onConflictDoNothing().returning({ ts: crudo.ts })
  if (!nueva.length) return

  const [previo] = await ctx.bd.select().from(ultimos).where(eq(ultimos.sistemaId, sistemaId))
  const reciente = !previo || ts >= previo.ts
  const acumulado = { ...previo?.valores }
  for (const [k, v] of Object.entries(valores)) {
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
  await ctx.bd.insert(ultimos).values(fila).onConflictDoUpdate({ target: ultimos.sistemaId, set: fila })

  await recalcularCubo(ctx, sistemaId, ts)

  // Lo reenviado desde la cola del Link completa la historia, pero no dispara avisos de «ahora».
  if (reciente && ctx.ahora().getTime() - ts.getTime() < 10 * 60_000) {
    await cerrarAlerta(ctx, sistemaId, SIN_COMUNICACION, ts)
    await evaluarReglas(ctx, sistemaId, valores, ts)
    const lectura = await lecturaDe(ctx, sistemaId)
    if (lectura) ctx.vivo.emitir(sistemaId, { event: 'lectura', data: lectura })
  }
}

const POTENCIAS = { pv: 'pv.potencia', carga: 'carga.potencia', red: 'red.potencia', bateria: 'bateria.potencia', soc: 'bateria.soc' } as const

async function recalcularCubo(ctx: Ctx, sistemaId: string, ts: Date): Promise<void> {
  const inicio = new Date(Math.floor(ts.getTime() / CUBO_MS) * CUBO_MS)
  const filas = await ctx.bd.select({ valores: crudo.valores }).from(crudo)
    .where(and(eq(crudo.sistemaId, sistemaId), gte(crudo.ts, inicio), lt(crudo.ts, new Date(inicio.getTime() + CUBO_MS))))
    .orderBy(asc(crudo.ts))
  const media = (k: string) => {
    const v = filas.map((f) => f.valores[k]).filter((x): x is number => typeof x === 'number')
    return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null
  }
  const contadores: Record<string, number> = {}
  for (const { valores } of filas) {
    for (const [k, v] of Object.entries(valores)) if (k.startsWith('energia.') && typeof v === 'number') contadores[k] = v
  }
  const cubo = {
    sistemaId, ts: inicio, contadores,
    pv: media(POTENCIAS.pv), carga: media(POTENCIAS.carga), red: media(POTENCIAS.red), bateria: media(POTENCIAS.bateria), soc: media(POTENCIAS.soc),
  }
  await ctx.bd.insert(cubos).values(cubo).onConflictDoUpdate({
    target: [cubos.sistemaId, cubos.ts],
    set: { contadores: sql`excluded.contadores`, pv: sql`excluded.pv`, carga: sql`excluded.carga`, red: sql`excluded.red`, bateria: sql`excluded.bateria`, soc: sql`excluded.soc` },
  })
  await marcarDia(ctx, sistemaId, inicio)
}
