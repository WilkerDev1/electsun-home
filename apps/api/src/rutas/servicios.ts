import { and, desc, eq, gte, inArray, like, ne, sql } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { alertas, asignaciones, cotizaciones, facturas, hallazgos, solicitudes, visitas } from '../bd/esquema.ts'
import { ErrorHttp, noExiste, type Ctx } from '../contexto.ts'
import { aLas, diaLocal, fechaCorta, inicioDia, sumarDias } from '../dominio/tiempo.ts'
import { estadoGarantia, perfilDe, type Perfil } from '../consultas/equipos.ts'
import type { Sistema } from '../consultas/sistemas.ts'
import { momentoDe } from '../consultas/situacion.ts'
import { alertaApi, alertasActivas } from '../alertas.ts'
import { enlaceWhatsapp } from '../whatsapp.ts'
import { programarVisita } from './visitas.ts'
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
  // Sigue al mayor del año, no a la cuenta: así un hueco no repite un número.
  const serie = `${prefijo}-${ctx.ahora().getUTCFullYear()}-`
  const usados = await ctx.bd.select({ n: tabla.numero }).from(tabla).where(like(tabla.numero, `${serie}%`))
  return `${serie}${String(Math.max(0, ...usados.map((x) => Number(x.n.slice(serie.length)) || 0)) + 1).padStart(4, '0')}`
}

async function hallazgoDe(ctx: Ctx, id: string) {
  const [f] = await ctx.bd.select().from(hallazgos).innerJoin(visitas, eq(hallazgos.visitaId, visitas.id)).where(eq(hallazgos.id, id))
  if (!f) throw noExiste()
  return f
}

/** Lo aceptado queda en la agenda del técnico: en tres días, a las 9, hasta que alguien lo mueva. */
async function programarReparacion(ctx: Ctx, s: Sistema, c: typeof cotizaciones.$inferSelect): Promise<void> {
  if (!c.hallazgoId) return
  const [ya] = await ctx.bd.select({ id: visitas.id }).from(visitas)
    .where(and(eq(visitas.hallazgoId, c.hallazgoId), inArray(visitas.estado, ['programada', 'en_curso', 'pendiente_validacion'])))
  if (ya) return
  const dia = sumarDias(diaLocal(ctx.ahora(), s.zonaHoraria), 3)
  const [a] = await ctx.bd.select().from(asignaciones).where(eq(asignaciones.sistemaId, s.id)).limit(1)
  await programarVisita(ctx, s, {
    tipo: 'correctiva', programada: new Date(inicioDia(dia, s.zonaHoraria).getTime() + 9 * 3_600_000),
    motivo: c.motivo, hallazgoId: c.hallazgoId, tecnicoId: a?.tecnicoId,
  })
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
    const hoy = diaLocal(ctx.ahora(), s.zonaHoraria)
    // Con la cotización vencida se puede volver a cotizar.
    const vigentes = await ctx.bd.select({ id: cotizaciones.id }).from(cotizaciones)
      .where(and(eq(cotizaciones.hallazgoId, h.id), inArray(cotizaciones.estado, ['enviada', 'aceptada']), gte(cotizaciones.vence, hoy)))
    if (h.estado !== 'abierto' && (h.estado !== 'en_cotizacion' || vigentes.length)) throw new ErrorHttp(409, 'ya_cotizado', 'El hallazgo ya está cotizado o resuelto.')
    const { cubierto } = await cobertura(ctx, s, h)
    const subtotal = centavos(entrada.lineas.reduce((a, l) => a + l.cantidad * l.precio, 0))
    const impuesto = cubierto ? 0 : centavos(subtotal * ITBIS)
    const c = await ctx.bd.transaction(async (tx) => {
      // La fila queda tomada: dos a la vez no cotizan el mismo hallazgo.
      const [libre] = await tx.update(hallazgos).set({ estado: 'en_cotizacion' }).where(and(eq(hallazgos.id, h.id), eq(hallazgos.estado, h.estado))).returning()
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
    if (entrada.acepta) await programarReparacion(ctx, s, nueva)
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
    const ahora = await momentoDe(ctx, s.id)
    const desde = alerta && `desde el ${fechaCorta(diaLocal(alerta.desde, s.zonaHoraria))} a ${aLas(alerta.desde, s.zonaHoraria)}`
    return {
      solicitud: solicitudApi(x!),
      whatsapp: enlaceWhatsapp(ctx.config.whatsapp, {
        servicio: SERVICIOS[entrada.tipo], sistema: `${s.nombre} (${s.sector})`,
        equipo: equipo ? `${equipo.marca} ${equipo.modelo}` : null,
        // Va dirigido a Electsun: la voz que no tutea.
        ahora: ahora.s.fraseCampo,
        alerta: alerta && !alerta.hasta ? `${alertaApi(alerta, 'cliente', ahora).titulo} (${desde})` : null,
        detalle: entrada.detalle.trim(),
      }),
    }
  },
  async solicitudes({ ctx, s }) {
    return (await ctx.bd.select().from(solicitudes).where(eq(solicitudes.sistemaId, s.id)).orderBy(desc(solicitudes.creada))).map(solicitudApi)
  },
}
