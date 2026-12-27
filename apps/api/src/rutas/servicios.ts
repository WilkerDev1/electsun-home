import { and, desc, eq, gte, inArray, isNull, ne, or, sql } from 'drizzle-orm'
import { importesDe, type Api } from '@electsun/contratos'
import { alertas, cotizaciones, descartes, equipos, facturas, fotos, hallazgos, sistemas, solicitudes, visitas } from '../bd/esquema.ts'
import { ErrorHttp, noExiste, type Ctx } from '../contexto.ts'
import { aLas, diaLocal, fechaCorta, sumarDias } from '../dominio/tiempo.ts'
import { conHora } from '../consultas/agenda.ts'
import { estadoGarantia, nombreDe, perfilDe, type Perfil } from '../consultas/equipos.ts'
import { cargarCuotas, cobrar, cobradosDe, sinCobro } from '../consultas/cuotas.ts'
import { VISITA_ABIERTA, type Sistema } from '../consultas/sistemas.ts'
import { calcularSalud } from '../consultas/salud.ts'
import { fotosDe, hallazgoApi, porConfirmar } from '../consultas/visitas.ts'
import { momentoDe } from '../consultas/situacion.ts'
import { anotarEntregas, apuntar, deshacer, seguimientoDe } from '../consultas/deshacer.ts'
import { numerar } from '../consultas/numerar.ts'
import { alertaApi, alertasActivas, leToca } from '../alertas.ts'
import { enlaceWhatsapp } from '../whatsapp.ts'
import { exigirQueVaya } from '../consultas/quien-va.ts'
import { admite, RECOMENDACION } from './visitas.ts'
import type { Manejadores } from './tipos.ts'

const SERVICIOS: Record<Api.Solicitud['tipo'], string> = {
  problema: 'Tengo un problema', revision: 'Quiero una revisión', mantenimiento: 'Quiero un mantenimiento',
  expansion: 'Quiero ampliar mi sistema', garantia: 'Consulta de garantía', otro: 'Consulta',
}
const GRAVEDAD = { critica: 3, aviso: 2, info: 1 } as const

/** De qué equipo se habla, según la alerta o el tipo de pedido. */
function equipoDe(p: Perfil, alerta: { codigo: string; clase: string; asunto: Api.Asunto } | undefined, tipo: Api.Solicitud['tipo']) {
  // Del contrato se habla sin equipo.
  if (alerta?.asunto === 'contrato') return undefined
  const [, garantia] = alerta?.codigo.match(/^garantia\.([^.]+)\./) ?? []
  const buscado = alerta?.clase === 'bateria' ? 'bateria' : tipo === 'expansion' ? 'panel' : 'inversor'
  return p.equipos.find((e) => e.id === garantia) ?? p.equipos.find((e) => e.tipo === buscado) ?? p.equipos[0]
}

export function solicitudApi(x: typeof solicitudes.$inferSelect, rol: Api.Rol): Api.Solicitud {
  return {
    id: x.id, tipo: x.tipo, detalle: x.detalle, creada: x.creada.toISOString(), estado: x.estado, alertaId: x.alertaId, equipoId: x.equipoId,
    visitaId: x.visitaId, nota: rol === 'cliente' ? null : x.nota,
  }
}

/**
 * La garantía es del equipo, sea cual sea el tipo de hallazgo; lo que no tiene, lo cubre el contrato si es mantenimiento.
 * Mejoras, ampliaciones y golpes se pagan. Sin saber qué equipo es, no se dice que no esté cubierto.
 */
export async function cobertura(ctx: Ctx, s: Sistema, h: typeof hallazgos.$inferSelect): Promise<Api.Cobertura> {
  const hoy = diaLocal(ctx.ahora(), s.zonaHoraria)
  const vigente = (x: { vence: string }) => estadoGarantia(x.vence, hoy) !== 'vencida'
  if (h.tipo === 'mejora' || h.tipo === 'expansion') return { cubierto: null, explicacion: 'Las mejoras y ampliaciones no las cubre contrato ni garantía.' }
  if (h.tipo === 'danio_fisico') return { cubierto: null, explicacion: 'Un daño físico no lo cubre contrato ni garantía.' }
  const porContrato: Api.Cobertura = s.contrato?.cubreMantenimiento && s.contrato.vence >= hoy
    ? { cubierto: 'contrato', explicacion: `Cubierto por ${s.contrato.nombre}.` }
    : { cubierto: null, explicacion: s.contrato ? 'El contrato no cubre este trabajo o está vencido.' : 'No hay contrato de mantenimiento.' }
  const faltaEquipo: Api.Cobertura = { cubierto: null, explicacion: 'Falta decir qué equipo es para mirar su garantía.', faltaEquipo: true }
  const sinGarantia: Api.Cobertura = { cubierto: null, explicacion: 'El equipo no tiene garantía vigente registrada.' }
  const soloGarantia = h.tipo === 'inversor' || h.tipo === 'bateria'

  const p = await perfilDe(ctx, s.id)
  let equipo: { marca: string; modelo: string; garantias: { concepto: string; vence: string }[] } | undefined
  if (h.equipoId) [equipo] = await ctx.bd.select().from(equipos).where(eq(equipos.id, h.equipoId))
  else if (soloGarantia) {
    const suyos = p.equipos.filter((e) => e.tipo === h.tipo)
    if (suyos.length > 1) return faltaEquipo
    equipo = suyos[0]
  }
  if (equipo) {
    const g = equipo.garantias.find(vigente)
    if (g) return { cubierto: 'garantia', explicacion: `${g.concepto} de ${nombreDe(equipo)}, vigente hasta el ${fechaCorta(g.vence)} ${g.vence.slice(0, 4)}. Decide el fabricante.` }
    return soloGarantia ? sinGarantia : porContrato
  }
  if (soloGarantia) return sinGarantia
  // Una avería sin equipo puede ser de uno que aún está en garantía.
  if (h.tipo === 'averia' && !porContrato.cubierto && p.equipos.some((e) => e.garantias.some(vigente))) return faltaEquipo
  return porContrato
}

type FilaDeFactura = typeof facturas.$inferSelect
/** Los cobros de antes de anotarlo se llaman como su primera línea. */
export const conceptoDe = (f: Pick<FilaDeFactura, 'concepto' | 'lineas'>) => f.concepto ?? f.lineas[0]?.concepto ?? ''
export const periodoDe = (f: Pick<FilaDeFactura, 'periodoDesde' | 'periodoHasta'>) => (f.periodoDesde && f.periodoHasta ? { desde: f.periodoDesde, hasta: f.periodoHasta } : null)
const facturaApi = (f: FilaDeFactura): Api.Factura => ({
  id: f.id, numero: f.numero, sistemaId: f.sistemaId, visitaId: f.visitaId, ...importesApi(f),
  estado: f.estado, emitida: f.emitida, cotizacionId: f.cotizacionId, pagada: f.pagada, formaPago: f.formaPago,
  concepto: conceptoDe(f), periodo: periodoDe(f), comprobante: f.comprobante, anulada: f.anulada && { ts: f.anulada.ts, motivo: f.anulada.motivo },
})

const importesApi = (x: { moneda: 'DOP' | 'USD'; lineas: Api.Factura['lineas']; subtotal: number; impuesto: number; total: number }) =>
  ({ moneda: x.moneda, lineas: x.lineas, subtotal: x.subtotal, impuesto: x.impuesto, total: x.total })

type FilaDeCotizacion = typeof cotizaciones.$inferSelect
export function cotizacionApi<C extends FilaDeCotizacion>(c: C, hoy: string, visita: Api.Cotizacion['visita'] = null): Omit<Api.Cotizacion, 'sistemaId'> & Pick<C, 'sistemaId'> {
  return {
    visita,
    id: c.id, numero: c.numero, sistemaId: c.sistemaId, visitaId: c.visitaId, ...importesApi(c), motivo: c.motivo,
    estado: c.estado === 'enviada' && c.vence < hoy ? 'vencida' : c.estado, vence: c.vence, retornoAnios: c.retornoAnios,
    hallazgoId: c.hallazgoId, cubierto: c.cubierto, enviada: c.enviada?.toISOString() ?? null, duracionMin: c.duracionMin,
  }
}

/** Lo aceptado deja su cobro. */
export async function facturar(tx: Ctx, x: FilaDeCotizacion & { sistemaId: string }, hoy: string): Promise<void> {
  await tx.bd.insert(facturas).values({
    numero: await numerar(tx, facturas, 'FAC'), sistemaId: x.sistemaId, visitaId: x.visitaId, cotizacionId: x.id,
    ...importesApi(x), estado: x.cubierto ? 'cubierta' : 'pendiente', emitida: hoy, concepto: x.motivo,
  })
}

/** Lo que dice se corrige mientras la visita está abierta para esa cuenta, y nunca lo que ya se cotizó. */
async function exigirCorregible(tx: Ctx, u: { id: string; rol: Api.Rol }, h: typeof hallazgos.$inferSelect, visitaId: string, cotizado: string): Promise<void> {
  const [c] = await tx.bd.select({ id: cotizaciones.id }).from(cotizaciones).where(eq(cotizaciones.hallazgoId, h.id)).limit(1)
  if (c) throw new ErrorHttp(409, 'cotizado', cotizado)
  // La fila queda tomada: no se corrige a la vez que se envía.
  const [v] = await tx.bd.select().from(visitas).where(eq(visitas.id, visitaId)).for('update')
  exigirQueVaya(v!, u)
  await admite(tx, v!, u)
}

async function hallazgoDe(ctx: Ctx, id: string) {
  const [f] = await ctx.bd.select().from(hallazgos).innerJoin(visitas, eq(hallazgos.visitaId, visitas.id)).where(eq(hallazgos.id, id))
  if (!f) throw noExiste()
  return f
}

/** La visita con la que se hace lo aceptado. */
async function visitaDe(ctx: Ctx, c: typeof cotizaciones.$inferSelect): Promise<Api.Cotizacion['visita']> {
  if (c.estado !== 'aceptada' || !c.hallazgoId) return null
  const suyas = await ctx.bd.select().from(visitas).where(and(or(eq(visitas.hallazgoId, c.hallazgoId), sql`${visitas.motivos} ? ${`cotizacion:${c.id}`}`), ne(visitas.estado, 'cancelada')))
  const [v] = (await conHora(ctx, suyas)).sort((a, b) => b.programada.getTime() - a.programada.getTime())
  return v ? { id: v.id, programada: v.programada.toISOString(), porConfirmar: porConfirmar(ctx, v) } : null
}

export const serviciosRutas: Manejadores<
  'cotizaciones' | 'apuntarCuota' | 'facturas' | 'pagarFactura' | 'deshacerPago' | 'anularFactura' | 'anotarComprobante' | 'editarHallazgo' | 'quitarHallazgo' | 'coberturaHallazgo' | 'cotizarHallazgo' |
  'responderCotizacion' | 'solicitar' | 'solicitudes' | 'atenderSolicitud' | 'deshacerAtender' | 'soporte'
> = {
  async soporte({ ctx }) {
    return { whatsapp: ctx.config.whatsapp ?? null, telefono: ctx.config.telefono ?? null, demo: ctx.config.modoDemo }
  },
  async cotizaciones({ ctx, u, s }) {
    const filas = await ctx.bd.select().from(cotizaciones)
      .where(and(eq(cotizaciones.sistemaId, s.id), u.rol === 'cliente' ? ne(cotizaciones.estado, 'borrador') : undefined)).orderBy(desc(cotizaciones.numero))
    await anotarEntregas(ctx, u, filas)
    const hoy = diaLocal(ctx.ahora(), s.zonaHoraria)
    return Promise.all(filas.map(async (c) => ({
      ...cotizacionApi({ ...c, sistemaId: s.id }, hoy, await visitaDe(ctx, c)), ...(u.rol === 'administrador' && { seguimiento: seguimientoDe(c) }),
    })))
  },
  async apuntarCuota({ ctx, s, entrada: { desde } }) {
    // Lo automático que falte se apunta antes: así no quedan dos caminos para el mismo período.
    await cargarCuotas(ctx, s.id)
    return ctx.bd.transaction(async (bd) => {
      const tx = { ...ctx, bd }
      await bd.execute(sql`select pg_advisory_xact_lock(7001)`)
      const [ya] = await bd.select().from(facturas).where(and(eq(facturas.sistemaId, s.id), eq(facturas.periodoDesde, desde)))
      if (ya?.anulada) throw new ErrorHttp(409, 'anulado', 'El cobro de ese período se anuló.')
      if (ya) return facturaApi(ya)
      const [fila] = await bd.select().from(sistemas).where(eq(sistemas.id, s.id))
      if (!fila!.contrato?.cuota) throw new ErrorHttp(409, 'sin_cuota', 'Este sistema no tiene cuota.')
      const periodo = sinCobro(fila!.contrato, await cobradosDe(tx, s.id), diaLocal(ctx.ahora(), fila!.zonaHoraria)).find((p) => p.desde === desde)
      if (!periodo) throw new ErrorHttp(400, 'periodo_desconocido', 'No hay un período sin cobrar que empiece ese día.')
      return facturaApi((await cobrar(tx, s.id, periodo))!)
    })
  },
  async facturas({ ctx, s }) {
    const filas = await ctx.bd.select().from(facturas).where(and(eq(facturas.sistemaId, s.id), isNull(facturas.anulada))).orderBy(desc(facturas.emitida), desc(facturas.numero))
    return filas.map(facturaApi)
  },
  async pagarFactura({ ctx, u, s, id, entrada }) {
    if (entrada.fecha > diaLocal(ctx.ahora(), s.zonaHoraria)) throw new ErrorHttp(400, 'fecha_futura', 'No se cobra en una fecha que no ha llegado.')
    // Solo pasa a pagada la que está pendiente.
    return ctx.bd.transaction(async (tx) => {
      const [f] = await tx.update(facturas).set({ estado: 'pagada', pagada: entrada.fecha, formaPago: entrada.forma })
        .where(and(eq(facturas.id, id), eq(facturas.estado, 'pendiente'), isNull(facturas.anulada))).returning()
      if (!f) throw new ErrorHttp(409, 'no_pendiente', 'Esta factura no tiene nada que cobrar.')
      await apuntar({ ...ctx, bd: tx }, u, 'cobro', id)
      return facturaApi(f)
    })
  },
  async deshacerPago({ ctx, u, id }) {
    return ctx.bd.transaction(async (tx) => {
      const [f] = await tx.select().from(facturas).where(eq(facturas.id, id)).for('update')
      if (f!.estado !== 'pagada') throw new ErrorHttp(409, 'sin_cobrar', 'Esta factura no está cobrada.')
      await deshacer({ ...ctx, bd: tx }, u, 'cobro', id)
      return facturaApi((await tx.update(facturas).set({ estado: 'pendiente', pagada: null, formaPago: null }).where(eq(facturas.id, id)).returning())[0]!)
    })
  },
  async anularFactura({ ctx, u, id, entrada }) {
    // Solo lo pendiente: un cobro hecho no se borra con un motivo.
    const [f] = await ctx.bd.update(facturas).set({ anulada: { ts: ctx.ahora().toISOString(), motivo: entrada.motivo, por: u.nombre } })
      .where(and(eq(facturas.id, id), eq(facturas.estado, 'pendiente'), isNull(facturas.anulada))).returning()
    if (!f) throw new ErrorHttp(409, 'no_pendiente', 'Solo se anula un cobro pendiente.')
    return facturaApi(f)
  },
  async anotarComprobante({ ctx, id, entrada }) {
    const [f] = await ctx.bd.update(facturas).set({ comprobante: entrada.comprobante }).where(and(eq(facturas.id, id), isNull(facturas.anulada))).returning()
    if (!f) throw new ErrorHttp(409, 'anulada', 'Ese cobro está anulado.')
    return facturaApi(f)
  },
  async editarHallazgo({ ctx, u, s, id, entrada }) {
    const { hallazgos: h, visitas: v } = await hallazgoDe(ctx, id)
    const { equipoId, descartar, ...dice } = entrada, corrige = Object.values(dice).some((x) => x !== undefined)
    if (equipoId === undefined && !descartar && !corrige) throw new ErrorHttp(400, 'datos_invalidos', 'No hay nada que cambiar.')
    if (equipoId) {
      const [e] = await ctx.bd.select({ id: equipos.id }).from(equipos).where(and(eq(equipos.id, equipoId), eq(equipos.sistemaId, s.id)))
      if (!e) throw new ErrorHttp(400, 'equipo_ajeno', 'Ese equipo no es de este sistema.')
    }
    if (descartar) {
      if (h.estado === 'resuelto') throw new ErrorHttp(409, 'resuelto', 'Ya está resuelto.')
      const [vigente] = await ctx.bd.select({ id: cotizaciones.id }).from(cotizaciones).where(and(
        eq(cotizaciones.hallazgoId, id), inArray(cotizaciones.estado, ['enviada', 'aceptada']), gte(cotizaciones.vence, diaLocal(ctx.ahora(), s.zonaHoraria))))
      if (h.estado === 'en_cotizacion' && vigente) throw new ErrorHttp(409, 'cotizado', 'Tiene una cotización en curso.')
    }
    const nuevo = await ctx.bd.transaction(async (tx) => {
      if (corrige) {
        await exigirCorregible({ ...ctx, bd: tx }, u, h, v.id, 'Ya se cotizó con lo que decía: no se cambia.')
        if (h.campo === RECOMENDACION && (dice.titulo !== undefined || dice.descripcion !== undefined)) throw new ErrorHttp(409, 'sale_de_pregunta', 'Este texto es el de la mejora propuesta: se cambia en su pregunta.')
      }
      const [x] = await tx.update(hallazgos)
        .set({ equipoId, ...dice, ...(descartar ? { estado: 'descartado' as const, motivoDescarte: descartar.motivo } : {}) })
        .where(and(eq(hallazgos.id, id), eq(hallazgos.estado, h.estado))).returning()
      if (x && corrige) await tx.update(visitas).set({ trabajada: true }).where(eq(visitas.id, v.id))
      return x
    })
    if (!nuevo) throw new ErrorHttp(409, 'cambiado', 'El hallazgo cambió mientras tanto.')
    // Un hallazgo grave abierto limita la salud.
    if (descartar && v.estado === 'cerrada') {
      const [como] = await ctx.bd.select().from(sistemas).where(eq(sistemas.id, s.id))
      await calcularSalud(ctx, como!)
    }
    return hallazgoApi(nuevo, await fotosDe(ctx, v.id), u.rol)
  },
  async quitarHallazgo({ ctx, u, id }) {
    await ctx.bd.transaction(async (tx) => {
      const enTx = { ...ctx, bd: tx }
      const [h] = await tx.select().from(hallazgos).where(eq(hallazgos.id, id))
      // Repetido: ya no estaba. El acceso ya se comprobó con la visita que lo tuvo.
      if (!h) return
      await exigirCorregible(enTx, u, h, h.visitaId, 'Ya se cotizó: la cotización habla de él y no se borra. Se puede descartar con motivo.')
      if (h.campo) throw new ErrorHttp(409, 'sale_de_pregunta', 'Sale de una respuesta: corrígela y se quita solo, o descártalo con motivo.')
      const [va] = await tx.select({ id: visitas.id }).from(visitas).where(or(eq(visitas.hallazgoId, id), sql`${visitas.motivos} ? ${`hallazgo:${id}`}`)).limit(1)
      if (va) throw new ErrorHttp(409, 'con_visita', 'Ya hay una visita para arreglarlo: no se borra. Se puede descartar con motivo.')
      // Las fotos se hicieron en la visita: se quedan en ella, sin él.
      await tx.update(fotos).set({ hallazgoId: null, campo: null }).where(eq(fotos.hallazgoId, id))
      await tx.delete(hallazgos).where(eq(hallazgos.id, id))
      const quitados = [...new Set([id, ...(h.clienteId ? [h.clienteId] : [])])]
      await tx.update(visitas).set({ quitados: sql`${visitas.quitados} || ${JSON.stringify(quitados)}::jsonb` }).where(eq(visitas.id, h.visitaId))
    })
    return null
  },
  async coberturaHallazgo({ ctx, s, id }) {
    return cobertura(ctx, s, (await hallazgoDe(ctx, id)).hallazgos)
  },
  async cotizarHallazgo({ ctx, u, s, id, entrada }) {
    const { hallazgos: h, visitas: v } = await hallazgoDe(ctx, id)
    if (v.estado !== 'cerrada') throw new ErrorHttp(409, 'visita_abierta', 'Cierra la visita antes de cotizar.')
    const hoy = diaLocal(ctx.ahora(), s.zonaHoraria)
    // Con la cotización vencida se puede volver a cotizar.
    const vigentes = await ctx.bd.select({ id: cotizaciones.id }).from(cotizaciones)
      .where(and(eq(cotizaciones.hallazgoId, h.id), inArray(cotizaciones.estado, ['enviada', 'aceptada']), gte(cotizaciones.vence, hoy)))
    if (h.estado !== 'abierto' && (h.estado !== 'en_cotizacion' || vigentes.length)) throw new ErrorHttp(409, 'ya_cotizado', 'El hallazgo ya está cotizado o resuelto.')
    const { cubierto } = await cobertura(ctx, s, h)
    const c = await ctx.bd.transaction(async (tx) => {
      // La fila queda tomada: dos a la vez no cotizan el mismo hallazgo.
      const [libre] = await tx.update(hallazgos).set({ estado: 'en_cotizacion' }).where(and(eq(hallazgos.id, h.id), eq(hallazgos.estado, h.estado))).returning()
      if (!libre) throw new ErrorHttp(409, 'ya_cotizado', 'El hallazgo ya está cotizado o resuelto.')
      const [c] = await tx.insert(cotizaciones).values({
        numero: await numerar({ ...ctx, bd: tx }, cotizaciones, 'COT'), sistemaId: s.id, visitaId: v.id, hallazgoId: h.id,
        moneda: entrada.moneda, lineas: entrada.lineas, ...importesDe(entrada.lineas, Boolean(cubierto)),
        motivo: h.titulo, estado: 'enviada', seguida: true, enviada: ctx.ahora(), vence: sumarDias(hoy, 30), cubierto, duracionMin: entrada.duracionMin ?? null,
      }).returning()
      await apuntar({ ...ctx, bd: tx }, u, 'enviada', c!.id)
      return c!
    })
    return { ...cotizacionApi({ ...c, sistemaId: s.id }, hoy), seguimiento: seguimientoDe(c) }
  },
  async responderCotizacion({ ctx, s, id, entrada }) {
    const [c] = await ctx.bd.select().from(cotizaciones).where(eq(cotizaciones.id, id))
    const hoy = diaLocal(ctx.ahora(), s.zonaHoraria)
    if (cotizacionApi(c!, hoy).estado !== 'enviada') throw new ErrorHttp(409, 'no_pendiente', 'Esta cotización ya no se puede responder.')
    const nueva = await ctx.bd.transaction(async (tx) => {
      const [x] = await tx.update(cotizaciones).set({ estado: entrada.acepta ? 'aceptada' : 'rechazada' })
        .where(and(eq(cotizaciones.id, id), eq(cotizaciones.estado, 'enviada'))).returning()
      if (!x) throw new ErrorHttp(409, 'no_pendiente', 'Esta cotización ya no se puede responder.')
      if (entrada.acepta) await facturar({ ...ctx, bd: tx }, { ...x, sistemaId: s.id }, hoy)
      else if (x.hallazgoId) await tx.update(hallazgos).set({ estado: 'abierto' }).where(eq(hallazgos.id, x.hallazgoId))
      return x
    })
    return cotizacionApi({ ...nueva, sistemaId: s.id }, diaLocal(ctx.ahora(), s.zonaHoraria), await visitaDe(ctx, nueva))
  },
  async solicitar({ ctx, u, s, entrada }) {
    const p = await perfilDe(ctx, s.id)
    let alerta
    if (entrada.alertaId) {
      ;[alerta] = await ctx.bd.select().from(alertas).where(and(eq(alertas.id, entrada.alertaId), eq(alertas.sistemaId, s.id)))
      if (!alerta || !leToca(alerta, u.rol)) throw new ErrorHttp(400, 'origen_ajeno', 'Esa alerta no es de este sistema.')
    } else {
      alerta = (await alertasActivas(ctx, s.id))
        .filter((a) => leToca(a, u.rol) && (a.clase !== 'garantia' || entrada.tipo === 'garantia'))
        .sort((a, b) => GRAVEDAD[b.gravedad] - GRAVEDAD[a.gravedad])[0]
    }
    if (entrada.equipoId && !p.equipos.some((e) => e.id === entrada.equipoId)) throw new ErrorHttp(400, 'origen_ajeno', 'Ese equipo no es de este sistema.')
    const equipo = entrada.equipoId ? p.equipos.find((e) => e.id === entrada.equipoId) : equipoDe(p, alerta, entrada.tipo)
    // Si de ese aviso ya hay una visita en marcha, se resuelve con ella.
    const [abierta] = alerta && entrada.tipo !== 'expansion' && entrada.tipo !== 'otro'
      ? await ctx.bd.select({ id: visitas.id }).from(visitas).where(and(eq(visitas.alertaId, alerta.id), inArray(visitas.estado, [...VISITA_ABIERTA]))).limit(1)
      : []
    const [x] = await ctx.bd.insert(solicitudes).values({
      sistemaId: s.id, tipo: entrada.tipo, detalle: entrada.detalle.trim(), creada: ctx.ahora(), alertaId: alerta?.id ?? null, equipoId: equipo?.id ?? null,
      visitaId: abierta?.id ?? null, estado: abierta ? 'en_proceso' : 'enviada',
    }).returning()
    const ahora = await momentoDe(ctx, s.id)
    const desde = alerta && `desde el ${fechaCorta(diaLocal(alerta.desde, s.zonaHoraria))} a ${aLas(alerta.desde, s.zonaHoraria)}`
    return {
      solicitud: solicitudApi(x!, u.rol),
      whatsapp: enlaceWhatsapp(ctx.config.whatsapp, {
        servicio: alerta?.asunto === 'contrato' ? 'Consulta de contrato' : SERVICIOS[entrada.tipo], sistema: `${s.nombre} (${s.sector})`,
        equipo: equipo ? nombreDe(equipo) : null,
        // Va dirigido a Electsun: la voz que no tutea.
        ahora: ahora.s.fraseCampo,
        alerta: alerta && !alerta.hasta ? `${alertaApi(alerta, 'tecnico', ahora).titulo} (${desde})` : null,
        detalle: entrada.detalle.trim(),
      }),
    }
  },
  async solicitudes({ ctx, u, s }) {
    return (await ctx.bd.select().from(solicitudes).where(eq(solicitudes.sistemaId, s.id)).orderBy(desc(solicitudes.creada))).map((x) => solicitudApi(x, u.rol))
  },
  async atenderSolicitud({ ctx, u, id, entrada }) {
    const [x] = await ctx.bd.select().from(solicitudes).where(eq(solicitudes.id, id))
    if (x!.estado === 'cerrada') return solicitudApi(x!, u.rol)
    const [v] = x!.visitaId ? await ctx.bd.select({ estado: visitas.estado }).from(visitas).where(eq(visitas.id, x!.visitaId)) : []
    // Descartada, ya no espera a esa visita: solo queda contestar y cerrarla.
    const [fuera] = await ctx.bd.select({ id: descartes.id }).from(descartes).where(eq(descartes.id, `solicitud:${id}`))
    if (!fuera && v && (VISITA_ABIERTA as readonly string[]).includes(v.estado)) throw new ErrorHttp(409, 'con_visita', 'Tiene una visita abierta: se resuelve con ella.')
    return ctx.bd.transaction(async (tx) => {
      const [nueva] = await tx.update(solicitudes).set({ estado: 'cerrada', nota: entrada.nota || null, cerrada: { ts: ctx.ahora().toISOString(), por: u.nombre } })
        .where(and(eq(solicitudes.id, id), ne(solicitudes.estado, 'cerrada'))).returning()
      // Otro la atendió a la vez: vale la suya.
      if (!nueva) return solicitudApi((await tx.select().from(solicitudes).where(eq(solicitudes.id, id)))[0]!, u.rol)
      await apuntar({ ...ctx, bd: tx }, u, 'atendida', id, { estado: x!.estado, nota: x!.nota, visitaId: x!.visitaId })
      return solicitudApi(nueva, u.rol)
    })
  },
  async deshacerAtender({ ctx, u, id }) {
    return ctx.bd.transaction(async (tx) => {
      const [x] = await tx.select().from(solicitudes).where(eq(solicitudes.id, id)).for('update')
      if (x!.estado !== 'cerrada') throw new ErrorHttp(409, 'abierta', 'Esta solicitud sigue abierta.')
      const antes = await deshacer({ ...ctx, bd: tx }, u, 'atendida', id) as Pick<typeof solicitudes.$inferSelect, 'estado' | 'nota' | 'visitaId'>
      if (antes.visitaId !== x!.visitaId) throw new ErrorHttp(409, 'con_visita', 'Se resolvió con una visita.')
      return solicitudApi((await tx.update(solicitudes).set({ estado: antes.estado, nota: antes.nota, cerrada: null }).where(eq(solicitudes.id, id)).returning())[0]!, u.rol)
    })
  },
}
