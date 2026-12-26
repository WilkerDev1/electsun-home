/**
 * El negocio de la demostración, todo inventado: contratos con su cuota, un año de cobros del plan con unos cuantos sin
 * pagar, y cotizaciones y solicitudes en todos sus estados. Se apoya en lo que ya sembraron las casas y la flota: se
 * va con sus sistemas, así que sembrar otra vez no lo duplica.
 */
import { eq, inArray } from 'drizzle-orm'
import { importesDe, type Api } from '@electsun/contratos'
import * as t from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { revisarVencimientos } from '../consultas/equipos.ts'
import { nombrePeriodo } from '../consultas/cuotas.ts'
import { redondo } from '../dominio/dato.ts'
import { diaLocal, inicioDia, sumarDias, sumarMeses, ZONA } from '../dominio/tiempo.ts'

interface Plan {
  /** La clave con la que se sembró el sistema: su id es `idDe(clave)`. */
  clave: string
  /** El contrato, si este sistema no lo trae ya puesto. `dias`: cuánto falta para vencer; negativo, ya venció. */
  contrato?: { nombre: string; dias: number }
  cuota?: [moneda: 'DOP' | 'USD', total: number, cada: Api.Cuota['cada']]
  /** Los períodos sin cobrar, contando hacia atrás desde el que corre (0). */
  debe?: number[]
}

const PLAN = 'Plan Cuidado (demo)'
export const PLANES: Plan[] = [
  { clave: 'casa-hibrida', cuota: ['DOP', 1850, 'mes'] },
  { clave: 'casa-deye', cuota: ['DOP', 1850, 'mes'], debe: [0] },
  { clave: 'flota:santiago', contrato: { nombre: PLAN, dias: 23 }, cuota: ['DOP', 5200, 'mes'], debe: [0, 1] },
  { clave: 'flota:lavega', cuota: ['DOP', 2400, 'mes'], debe: [0, 4] },
  { clave: 'flota:haina', cuota: ['DOP', 38_000, 'trimestre'], debe: [0] },
  { clave: 'flota:bavaro', cuota: ['USD', 45, 'mes'], debe: [0, 2] },
  { clave: 'flota:puertoplata', contrato: { nombre: PLAN, dias: -20 }, cuota: ['DOP', 1600, 'mes'], debe: [1, 3] },
  // Con contrato y sin cuota anotada: no genera nada, y se ve que falta.
  { clave: 'flota:sanjuan', contrato: { nombre: 'Plan básico (demo)', dias: 150 } },
]

const HORA = 3_600_000
const FORMAS = ['transferencia', 'efectivo', 'tarjeta', 'transferencia', 'cheque'] as const

export async function sembrarDinero(ctx: Ctx, o: { idDe: (clave: string) => string; flota: boolean; oficina: string }) {
  const ahora = ctx.ahora(), hoy = diaLocal(ahora, ZONA)
  const esteMes = `${hoy.slice(0, 7)}-01`
  const a = (dias: number, hora: number) => new Date(inicioDia(sumarDias(hoy, dias), ZONA).getTime() + hora * HORA)
  const planes = PLANES.filter((p) => o.flota || !p.clave.startsWith('flota:'))
  const suyos = await ctx.bd.select({ id: t.sistemas.id, contrato: t.sistemas.contrato, instalado: t.sistemas.instalado }).from(t.sistemas)
    .where(inArray(t.sistemas.id, planes.map((p) => o.idDe(p.clave))))

  for (const plan of planes) {
    const s = suyos.find((x) => x.id === o.idDe(plan.clave))
    if (!s) continue
    const contrato: Api.Contrato | null = plan.contrato
      ? { nombre: plan.contrato.nombre, vence: sumarDias(hoy, plan.contrato.dias), cubreMantenimiento: true, visitasIncluidas: 2 }
      : s.contrato
    if (!contrato) continue
    if (!plan.cuota) {
      await ctx.bd.update(t.sistemas).set({ contrato }).where(eq(t.sistemas.id, s.id))
      await revisarVencimientos(ctx, s.id)
      continue
    }
    const [moneda, total, cada] = plan.cuota, paso = { mes: 1, trimestre: 3, semestre: 6, anio: 12 }[cada]
    // Hasta doce meses atrás, y nunca antes del mes siguiente al de la instalación.
    const trasInstalar = sumarMeses(`${(s.instalado ?? hoy).slice(0, 7)}-01`, 1)
    let desde = sumarMeses(esteMes, -Math.floor(11 / paso) * paso)
    while (desde < trasInstalar) desde = sumarMeses(desde, paso)
    await ctx.bd.update(t.sistemas).set({ contrato: { ...contrato, cuota: { moneda, total, cada, desde } } }).where(eq(t.sistemas.id, s.id))
    const periodos: string[] = []
    for (let d = desde; d <= hoy && d < contrato.vence; d = sumarMeses(d, paso)) periodos.push(d)
    for (const [i, inicio] of periodos.entries()) {
      const concepto = `${contrato.nombre}, ${nombrePeriodo(inicio, cada)}`
      const pago = sumarDias(inicio, 4 + ((i * 3 + plan.clave.length) % 9))
      // Lo que aún no ha llegado a su día de pago sigue pendiente.
      const sinPagar = plan.debe?.includes(periodos.length - 1 - i) || pago > hoy
      await ctx.bd.insert(t.facturas).values({
        // El número sale del sistema y del período: sembrar solo las casas no choca con los de la flota.
        numero: `CUO-DEMO-${String(PLANES.indexOf(plan) * 100 + i + 1).padStart(4, '0')}`, sistemaId: s.id, moneda, lineas: [{ concepto, cantidad: 1, precio: total }],
        subtotal: total, impuesto: 0, total, emitida: inicio, concepto, periodoDesde: inicio, periodoHasta: sumarDias(sumarMeses(inicio, paso), -1),
        ...(sinPagar ? { estado: 'pendiente' as const } : { estado: 'pagada' as const, pagada: pago, formaPago: FORMAS[(i + plan.clave.length) % FORMAS.length]! }),
      }).onConflictDoNothing()
    }
    await revisarVencimientos(ctx, s.id)
  }

  // ── Cotizaciones en todos los estados ──
  const duraciones: [string, number][] = [['cot:a', 90], ['cot:c', 180]]
  for (const [clave, duracionMin] of duraciones) await ctx.bd.update(t.cotizaciones).set({ duracionMin }).where(eq(t.cotizaciones.id, o.idDe(clave)))
  if (!o.flota) return
  const cotizar = async (clave: string, numero: string, sistema: string, motivo: string, moneda: 'DOP' | 'USD', precio: number,
    estado: Api.Cotizacion['estado'], x: { enviada: number | null; vence: number; duracionMin: number; /** Días hasta que la abrió; nulo, le llegó y no la ha abierto. */ abierta?: number | null }) => {
    const lineas = [{ concepto: motivo, cantidad: 1, precio }]
    await ctx.bd.insert(t.cotizaciones).values({
      id: o.idDe(clave), numero, sistemaId: o.idDe(sistema), moneda, lineas, ...importesDe(lineas), motivo, estado,
      enviada: x.enviada === null ? null : a(x.enviada, 11), vence: sumarDias(hoy, x.vence), duracionMin: x.duracionMin,
      ...(x.enviada !== null && { seguida: true, entregada: a(x.enviada, 13), vista: x.abierta == null ? null : a(x.enviada + x.abierta, 19) }),
    }).onConflictDoNothing()
    return { lineas, ...importesDe(lineas) }
  }
  await cotizar('dinero:santiago:borrador', 'COT-DEMO-0103', 'flota:santiago', 'Cambio del breaker de entrada', 'DOP', 7200, 'borrador', { enviada: null, vence: 15, duracionMin: 90 })
  await cotizar('dinero:bavaro:rechazada', 'COT-DEMO-0104', 'flota:bavaro', 'Segundo juego de paneles', 'USD', 2150, 'rechazada', { enviada: -20, vence: 10, duracionMin: 240, abierta: 1 })
  // «Vencida» no se guarda: es una enviada con el plazo pasado.
  await cotizar('dinero:romana:vencida', 'COT-DEMO-0105', 'flota:romana', 'Protector de sobretensión en el tablero', 'DOP', 9200, 'enviada', { enviada: -35, vence: -5, duracionMin: 120 })
  const mc4 = await cotizar('dinero:puertoplata:aceptada', 'COT-DEMO-0106', 'flota:puertoplata', 'Cambio de conectores de los paneles', 'DOP', 4800, 'aceptada', { enviada: -55, vence: -25, duracionMin: 60, abierta: 0 })
  await ctx.bd.update(t.cotizaciones).set({ duracionMin: 150 }).where(eq(t.cotizaciones.id, o.idDe('flota:lavega:cot')))
  await ctx.bd.update(t.cotizaciones).set({ duracionMin: 120 }).where(eq(t.cotizaciones.id, o.idDe('flota:sanjuan:cot')))
  const [sanjuan] = await ctx.bd.select().from(t.cotizaciones).where(eq(t.cotizaciones.id, o.idDe('flota:sanjuan:cot')))
  await ctx.bd.insert(t.facturas).values([
    {
      numero: 'FAC-DEMO-0102', sistemaId: o.idDe('flota:puertoplata'), cotizacionId: o.idDe('dinero:puertoplata:aceptada'), moneda: 'DOP', ...mc4,
      concepto: 'Cambio de conectores de los paneles', estado: 'pagada', emitida: sumarDias(hoy, -50), pagada: sumarDias(hoy, -44), formaPago: 'efectivo',
    },
    // Lo aceptado deja su cobro pendiente.
    ...(sanjuan?.sistemaId ? [{
      numero: 'FAC-DEMO-0103', sistemaId: sanjuan.sistemaId, cotizacionId: sanjuan.id, moneda: sanjuan.moneda, lineas: sanjuan.lineas,
      subtotal: sanjuan.subtotal, impuesto: sanjuan.impuesto, total: redondo(sanjuan.total), concepto: sanjuan.motivo, estado: 'pendiente' as const, emitida: sumarDias(hoy, -9),
    }] : []),
  ]).onConflictDoNothing()

  // ── Solicitudes atendidas y en marcha ──
  const pedida = (dias: number) => a(-dias, 9)
  const atendida = (dias: number) => ({ ts: a(-dias, 15).toISOString(), por: o.oficina })
  const deBavaro = o.idDe('flota:bavaro:correctiva'), [callado] = await ctx.bd.select({ alertaId: t.visitas.alertaId }).from(t.visitas).where(eq(t.visitas.id, deBavaro))
  await ctx.bd.insert(t.solicitudes).values([
    { sistemaId: o.idDe('flota:bavaro'), tipo: 'problema', detalle: 'Desde ayer no veo datos.', creada: pedida(1), estado: 'en_proceso', visitaId: deBavaro, alertaId: callado?.alertaId ?? null },
    { sistemaId: o.idDe('flota:santiago'), tipo: 'mantenimiento', detalle: 'Toca la limpieza.', creada: pedida(100), estado: 'cerrada', visitaId: o.idDe('flota:santiago:revision') },
    {
      sistemaId: o.idDe('flota:lavega'), tipo: 'garantia', detalle: '¿La garantía cubre la batería?', creada: pedida(8), estado: 'cerrada',
      nota: 'Se le explicó por teléfono: cubierta hasta que venza.', cerrada: atendida(7),
    },
    { sistemaId: o.idDe('flota:romana'), tipo: 'otro', detalle: '¿Me pueden mandar la factura de la instalación?', creada: pedida(21), estado: 'cerrada', nota: 'Enviada por correo.', cerrada: atendida(20) },
  ])
}
