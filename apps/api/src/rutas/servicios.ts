import { and, count, desc, eq, ne, sql } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { alertas, cotizaciones, facturas, hallazgos, solicitudes, visitas } from '../bd/esquema.ts'
import { ErrorHttp, noExiste, type Ctx } from '../contexto.ts'
import { diaLocal, fechaCorta, horaLocal, sumarDias } from '../dominio/tiempo.ts'
import { estadoGarantia, perfilDe, type Perfil } from '../consultas/equipos.ts'
import { alertasActivas, type Sistema } from '../consultas/sistemas.ts'
import { enlaceWhatsapp } from '../whatsapp.ts'
import type { Manejadores } from './tipos.ts'

export const ITBIS = 0.18
const SERVICIOS: Record<Api.Solicitud['tipo'], string> = {
  problema: 'Tengo un problema', revision: 'Quiero una revisión', mantenimiento: 'Quiero un mantenimiento',
  expansion: 'Quiero ampliar mi sistema', garantia: 'Consulta de garantía', otro: 'Consulta',
}
const GRAVEDAD = { critica: 3, aviso: 2, info: 1 } as const

/** De qué equipo se habla, según la alerta o el tipo de pedido. */
function equipoDe(p: Perfil, alerta: { codigo: string; clase: string } | undefined, tipo: Api.Solicitud['tipo']) {
  const [, garantia] = alerta?.codigo.match(/^garantia\.([^.]+)\./) ?? []
  const buscado = alerta?.clase === 'bateria' ? 'bateria' : tipo === 'expansion' ? 'panel' : 'inversor'
  return p.equipos.find((e) => e.id === garantia) ?? p.equipos.find((e) => e.tipo === buscado) ?? p.equipos[0]
}

export function solicitudApi(x: typeof solicitudes.$inferSelect): Api.Solicitud {
  return { id: x.id, tipo: x.tipo, detalle: x.detalle, creada: x.creada.toISOString(), estado: x.estado, alertaId: x.alertaId, equipoId: x.equipoId }
}

/** El contrato cubre el mantenimiento; la garantía del equipo, sus averías. Mejoras, ampliaciones y golpes se pagan. */
export async function cobertura(ctx: Ctx, s: Sistema, h: typeof hallazgos.$inferSelect): Promise<Api.Cobertura> {
  const hoy = diaLocal(ctx.ahora(), s.zonaHoraria)
  if (h.tipo === 'mejora' || h.tipo === 'expansion') return { cubierto: null, explicacion: 'Las mejoras y ampliaciones no las cubre contrato ni garantía.' }
  if (h.tipo === 'danio_fisico') return { cubierto: null, explicacion: 'Un daño físico no lo cubre contrato ni garantía.' }
  if (h.tipo === 'inversor' || h.tipo === 'bateria') {
    const p = await perfilDe(ctx, s.id)
    const e = p.equipos.find((x) => x.tipo === h.tipo)
    const g = e?.garantias.find((x) => estadoGarantia(x.vence, hoy) !== 'vencida')
    if (e && g) return { cubierto: 'garantia', explicacion: `${g.concepto} de ${e.marca} ${e.modelo}, vigente hasta el ${fechaCorta(g.vence)} ${g.vence.slice(0, 4)}. Decide el fabricante.` }
    return { cubierto: null, explicacion: 'El equipo no tiene garantía vigente registrada.' }
  }
  if (s.contrato?.cubreMantenimiento && s.contrato.vence >= hoy) return { cubierto: 'contrato', explicacion: `Cubierto por ${s.contrato.nombre}.` }
  return { cubierto: null, explicacion: s.contrato ? 'El contrato no cubre este trabajo o está vencido.' : 'No hay contrato de mantenimiento.' }
}

const importesApi = (x: { moneda: 'DOP' | 'USD'; lineas: Api.Factura['lineas']; subtotal: number; impuesto: number; total: number }) =>
  ({ moneda: x.moneda, lineas: x.lineas, subtotal: x.subtotal, impuesto: x.impuesto, total: x.total })

export function cotizacionApi(c: typeof cotizaciones.$inferSelect, hoy: string): Api.Cotizacion {
  return {
    id: c.id, numero: c.numero, sistemaId: c.sistemaId, visitaId: c.visitaId, ...importesApi(c), motivo: c.motivo,
    estado: c.estado === 'enviada' && c.vence < hoy ? 'vencida' : c.estado, vence: c.vence, retornoAnios: c.retornoAnios,
    hallazgoId: c.hallazgoId, cubierto: c.cubierto,
  }
}

const centavos = (x: number) => Math.round(x * 100) / 100

export async function numerar(ctx: Ctx, tabla: typeof cotizaciones | typeof facturas, prefijo: string): Promise<string> {
  // Dentro de una transacción: dos a la vez no pueden tomar el mismo número.
  await ctx.bd.execute(sql`select pg_advisory_xact_lock(7001)`)
  const [{ n }] = await ctx.bd.select({ n: count() }).from(tabla) as [{ n: number }]
  return `${prefijo}-${ctx.ahora().getUTCFullYear()}-${String(n + 1).padStart(4, '0')}`
}

async function hallazgoDe(ctx: Ctx, id: string) {
  const [f] = await ctx.bd.select().from(hallazgos).innerJoin(visitas, eq(hallazgos.visitaId, visitas.id)).where(eq(hallazgos.id, id))
  if (!f) throw noExiste()
  return f
}

export const serviciosRutas: Manejadores<
  'cotizaciones' | 'facturas' | 'coberturaHallazgo' | 'cotizarHallazgo' | 'responderCotizacion' | 'solicitar' | 'solicitudes'
> = {
  async cotizaciones({ ctx, u, s }) {
    const filas = await ctx.bd.select().from(cotizaciones)
      .where(and(eq(cotizaciones.sistemaId, s.id), u.rol === 'cliente' ? ne(cotizaciones.estado, 'borrador') : undefined)).orderBy(desc(cotizaciones.numero))
    return filas.map((c) => cotizacionApi(c, diaLocal(ctx.ahora(), s.zonaHoraria)))
  },
  async facturas({ ctx, s }) {
    const filas = await ctx.bd.select().from(facturas).where(eq(facturas.sistemaId, s.id)).orderBy(desc(facturas.emitida), desc(facturas.numero))
    return filas.map((f) => ({
      id: f.id, numero: f.numero, sistemaId: f.sistemaId, visitaId: f.visitaId, ...importesApi(f),
      estado: f.estado, emitida: f.emitida, cotizacionId: f.cotizacionId,
    }))
  },
  async coberturaHallazgo({ ctx, s, id }) {
    return cobertura(ctx, s, (await hallazgoDe(ctx, id)).hallazgos)
  },
  async cotizarHallazgo({ ctx, s, id, entrada }) {
    const { hallazgos: h, visitas: v } = await hallazgoDe(ctx, id)
    if (v.estado !== 'cerrada') throw new ErrorHttp(409, 'visita_abierta', 'Cierra la visita antes de cotizar.')
    if (h.estado !== 'abierto') throw new ErrorHttp(409, 'ya_cotizado', 'El hallazgo ya está cotizado o resuelto.')
    const { cubierto } = await cobertura(ctx, s, h)
    const subtotal = centavos(entrada.lineas.reduce((a, l) => a + l.cantidad * l.precio, 0))
    const impuesto = cubierto ? 0 : centavos(subtotal * ITBIS)
    const hoy = diaLocal(ctx.ahora(), s.zonaHoraria)
    const c = await ctx.bd.transaction(async (tx) => {
      const [libre] = await tx.update(hallazgos).set({ estado: 'en_cotizacion' }).where(and(eq(hallazgos.id, h.id), eq(hallazgos.estado, 'abierto'))).returning()
      if (!libre) throw new ErrorHttp(409, 'ya_cotizado', 'El hallazgo ya está cotizado o resuelto.')
      const [c] = await tx.insert(cotizaciones).values({
        numero: await numerar({ ...ctx, bd: tx }, cotizaciones, 'COT'), sistemaId: s.id, visitaId: v.id, hallazgoId: h.id,
        moneda: entrada.moneda, lineas: entrada.lineas, subtotal, impuesto, total: cubierto ? 0 : centavos(subtotal + impuesto),
        motivo: h.titulo, estado: 'enviada', vence: sumarDias(hoy, 30), cubierto,
      }).returning()
      return c!
    })
    return cotizacionApi(c, hoy)
  },
  async responderCotizacion({ ctx, s, id, entrada }) {
    const [c] = await ctx.bd.select().from(cotizaciones).where(eq(cotizaciones.id, id))
    const hoy = diaLocal(ctx.ahora(), s.zonaHoraria)
    if (cotizacionApi(c!, hoy).estado !== 'enviada') throw new ErrorHttp(409, 'no_pendiente', 'Esta cotización ya no se puede responder.')
    const nueva = await ctx.bd.transaction(async (tx) => {
      const [x] = await tx.update(cotizaciones).set({ estado: entrada.acepta ? 'aceptada' : 'rechazada' })
        .where(and(eq(cotizaciones.id, id), eq(cotizaciones.estado, 'enviada'))).returning()
      if (!x) throw new ErrorHttp(409, 'no_pendiente', 'Esta cotización ya no se puede responder.')
      if (entrada.acepta) {
        await tx.insert(facturas).values({
          numero: await numerar({ ...ctx, bd: tx }, facturas, 'FAC'), sistemaId: x.sistemaId, visitaId: x.visitaId, cotizacionId: x.id,
          ...importesApi(x), estado: x.cubierto ? 'cubierta' : 'pendiente', emitida: hoy,
        })
      } else if (x.hallazgoId) await tx.update(hallazgos).set({ estado: 'abierto' }).where(eq(hallazgos.id, x.hallazgoId))
      return x
    })
    return cotizacionApi(nueva, diaLocal(ctx.ahora(), s.zonaHoraria))
  },
  async solicitar({ ctx, s, entrada }) {
    const p = await perfilDe(ctx, s.id)
    let alerta
    if (entrada.alertaId) {
      ;[alerta] = await ctx.bd.select().from(alertas).where(and(eq(alertas.id, entrada.alertaId), eq(alertas.sistemaId, s.id)))
      if (!alerta) throw new ErrorHttp(400, 'origen_ajeno', 'Esa alerta no es de este sistema.')
    } else {
      alerta = (await alertasActivas(ctx, s.id))
        .filter((a) => a.clase !== 'garantia' || entrada.tipo === 'garantia')
        .sort((a, b) => GRAVEDAD[b.gravedad] - GRAVEDAD[a.gravedad])[0]
    }
    if (entrada.equipoId && !p.equipos.some((e) => e.id === entrada.equipoId)) throw new ErrorHttp(400, 'origen_ajeno', 'Ese equipo no es de este sistema.')
    const equipo = entrada.equipoId ? p.equipos.find((e) => e.id === entrada.equipoId) : equipoDe(p, alerta, entrada.tipo)
    const [x] = await ctx.bd.insert(solicitudes).values({
      sistemaId: s.id, tipo: entrada.tipo, detalle: entrada.detalle.trim(), creada: ctx.ahora(), alertaId: alerta?.id ?? null, equipoId: equipo?.id ?? null,
    }).returning()
    const desde = alerta && `${fechaCorta(diaLocal(alerta.desde, s.zonaHoraria))}, ${horaLocal(alerta.desde, s.zonaHoraria)}`
    return {
      solicitud: solicitudApi(x!),
      whatsapp: enlaceWhatsapp(ctx.config.whatsapp, {
        servicio: SERVICIOS[entrada.tipo], sistema: `${s.nombre} (${s.sector})`,
        equipo: equipo ? `${equipo.marca} ${equipo.modelo}` : null,
        alerta: alerta && !alerta.hasta ? `${alerta.titulo} (desde el ${desde})` : null,
        detalle: entrada.detalle.trim(),
      }),
    }
  },
  async solicitudes({ ctx, s }) {
    return (await ctx.bd.select().from(solicitudes).where(eq(solicitudes.sistemaId, s.id)).orderBy(desc(solicitudes.creada))).map(solicitudApi)
  },
}
