/** Lo de ahora: última lectura, estado del monitoreo y la frase del sistema. */
import { eq } from 'drizzle-orm'
import { metricaDe, type Api } from '@electsun/contratos'
import { links, sistemas, ultimos } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import type { Alerta } from '../alertas.ts'
import { diaLocal, fechaCorta, horaLocal } from '../dominio/tiempo.ts'

/** Claves de ritmo lento: valen unos minutos aunque no vengan en el último mensaje. */
const LENTAS = /^(energia\.|identidad\.|config\.|bateria\.(soh|ciclos|celda)|.*temperatura$)/
const VIGENCIA_LENTA_MS = 6 * 60_000

export async function lecturaDe(ctx: Ctx, sistemaId: string): Promise<Api.Lectura | null> {
  const [u] = await ctx.bd.select().from(ultimos).where(eq(ultimos.sistemaId, sistemaId))
  if (!u) return null
  const valores: Api.Lectura['valores'] = {}
  for (const [k, [v, t]] of Object.entries(u.valores)) {
    const deAhora = t === u.ts.getTime()
    if (deAhora || (LENTAS.test(k) && u.ts.getTime() - t <= VIGENCIA_LENTA_MS && !u.fallidas.includes(k))) valores[k] = v
  }
  return {
    ts: u.ts.toISOString(), origen: u.origen, valores, fallidas: u.fallidas,
    antigua: ctx.ahora().getTime() - u.ts.getTime() > 3 * Math.max(u.ritmo, 5) * 1000,
  }
}

/** El cliente recibe solo las métricas marcadas para él. */
export function lecturaPara(l: Api.Lectura, rol: Api.Rol): Api.Lectura {
  if (rol !== 'cliente') return l
  const ve = (k: string) => k === 'inversor.estado' || metricaDe(k)?.cliente === true
  return { ...l, valores: Object.fromEntries(Object.entries(l.valores).filter(([k]) => ve(k))), fallidas: l.fallidas.filter(ve) }
}

export const nombreEquipo = (e: { marca: string | null; modelo: string | null } | null | undefined) =>
  [e?.marca, e?.modelo].filter(Boolean).join(' ') || null

export async function monitoreoDe(ctx: Ctx, sistemaId: string): Promise<Api.Monitoreo | null> {
  const [l] = await ctx.bd.select().from(links).where(eq(links.sistemaId, sistemaId))
  if (!l) return null
  const [u] = await ctx.bd.select({ origen: ultimos.origen }).from(ultimos).where(eq(ultimos.sistemaId, sistemaId))
  const [s] = await ctx.bd.select({ planta: sistemas.plantaEmulada }).from(sistemas).where(eq(sistemas.id, sistemaId))
  return {
    linkId: l.linkId, enLinea: l.enLinea, metodo: l.metodo ?? 'manual',
    origen: l.equipo?.origen ?? u?.origen ?? (s?.planta ? 'emulado' : 'real'),
    inversorDetectado: nombreEquipo(l.equipo),
    ultimaLectura: l.ultimaLectura?.toISOString() ?? null,
  }
}

/** Una sola frase corta sobre lo que pasa ahora. */
export function frase(o: {
  monitoreo: Api.Monitoreo | null
  lectura: Api.Lectura | null
  activas: Alerta[]
  conBateria: boolean
  zona: string
  ahora: Date
}): string {
  const { monitoreo, lectura } = o
  if (!monitoreo) return 'Sin monitoreo'
  if (!lectura) return monitoreo.enLinea ? 'Esperando datos' : 'Sin conexión'
  if (lectura.antigua) {
    const t = new Date(lectura.ts)
    const dia = diaLocal(t, o.zona)
    return dia === diaLocal(o.ahora, o.zona) ? `Sin conexión desde las ${horaLocal(t, o.zona)}` : `Sin conexión desde el ${fechaCorta(dia)}`
  }
  if (o.activas.some((a) => a.gravedad === 'critica')) return 'Necesita revisión'
  const n = (k: string) => (typeof lectura.valores[k] === 'number' ? (lectura.valores[k] as number) : null)
  const sinCalle = o.activas.some((a) => a.clase === 'red' && a.titulo.startsWith('Se fue')) || (n('red.tension') !== null && n('red.tension')! < 50)
  if (sinCalle) return !o.conBateria ? 'Sin luz de la calle' : (n('bateria.potencia') ?? 0) > 100 ? 'Sin luz de la calle, usando la batería' : 'Sin luz de la calle, con respaldo'
  const pv = n('pv.potencia'), red = n('red.potencia'), bateria = n('bateria.potencia')
  if (red !== null && red < -150) return 'Entregando energía a la red'
  if (bateria !== null && bateria > 150 && (red ?? 0) < 150) return 'Usando la batería'
  if (pv !== null && pv > 150) return red === null ? 'Produciendo' : red < 150 ? 'Con energía del sol' : 'Con el sol y la luz de la calle'
  if (red !== null && red >= 50) return 'Con luz de la calle'
  return 'En espera'
}
