/**
 * La cuota del plan. Cada período se cobra una vez y solo una. Con `automatica`, el servidor apunta el cobro pendiente cuando
 * empieza el período; sin ella lo apunta la oficina a mano. Es un cobro pendiente, no una factura fiscal. Cada cuánto se
 * cobra es un dato del contrato, no algo decidido aquí.
 */
import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm'
import { tareaParada, type Api } from '@electsun/contratos'
import { facturas, registro, sistemas } from '../bd/esquema.ts'
import { ErrorHttp, type Ctx } from '../contexto.ts'
import { cargarFunciones, desdeHoy } from '../funciones.ts'
import { redondo } from '../dominio/dato.ts'
import { diaLocal, sumarDias, sumarMeses } from '../dominio/tiempo.ts'
import { candadoNumeros, numerar } from './numerar.ts'

/** Un período con lo que se cobra por él. */
export type Periodo = Api.PeriodoSinCobro
/** La cuota como se guarda: lo que se manda y se lee, más lo que solo lleva el servidor. */
export type CuotaGuardada = Api.Cuota & {
  /** Desde qué día empiezan los períodos que se apuntan solos: lo de antes de encenderlo no se cobra de golpe. */
  automaticaDesde?: string
  /** Quién paró los cobros automáticos desde su cuenta, mientras la oficina no los vuelva a encender. */
  parada?: { cuando: string; quien: string }
  /** Períodos de las condiciones de antes que quedaron sin cobro: con su importe de entonces, y nunca solos. */
  atrasados?: Periodo[]
}
export type Cobrado = { desde: string | null; hasta: string | null }

const PASO: Record<Api.Cuota['cada'], number> = { mes: 1, trimestre: 3, semestre: 6, anio: 12 }
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
/** Lo más atrás que se apunta a mano: antes de eso no se sabe qué se cobró fuera. */
export const MESES_ATRAS = 12

const mes = (dia: string) => MESES[Number(dia.slice(5, 7)) - 1]!
/** «enero 2027», «enero–marzo 2027», «noviembre 2026–enero 2027». */
export function nombrePeriodo(desde: string, cada: Api.Cuota['cada']): string {
  const fin = sumarMeses(desde, PASO[cada] - 1)
  if (PASO[cada] === 1) return `${mes(desde)} ${desde.slice(0, 4)}`
  return desde.slice(0, 4) === fin.slice(0, 4) ? `${mes(desde)}–${mes(fin)} ${fin.slice(0, 4)}` : `${mes(desde)} ${desde.slice(0, 4)}–${mes(fin)} ${fin.slice(0, 4)}`
}

/** Desde cuándo rige: sin anotarlo, el año que termina al vencer. */
export const inicioDe = (c: Pick<Api.Contrato, 'desde' | 'vence'>) => c.desde ?? sumarMeses(c.vence, -12)

/** Los períodos del contrato, en orden, mientras `sigue` los quiera. Lo de antes del contrato no se debe. */
function periodos(c: Api.Contrato, sigue: (desde: string) => boolean): Periodo[] {
  const cuota = c.cuota
  if (!cuota?.desde) return []
  const salen: Periodo[] = []
  for (let k = 0; ; k++) {
    const desde = sumarMeses(cuota.desde, k * PASO[cuota.cada])
    if (desde >= c.vence || !sigue(desde)) return salen
    if (desde < (c.desde ?? desde)) continue
    salen.push({ desde, hasta: sumarDias(sumarMeses(cuota.desde, (k + 1) * PASO[cuota.cada]), -1), concepto: `${c.nombre}, ${nombrePeriodo(desde, cuota.cada)}`, moneda: cuota.moneda, total: cuota.total })
  }
}

const pisa = (p: Periodo, desde: string, hasta: string) => desde <= p.hasta && hasta >= p.desde
/** Lo que ya tiene un cobro, aunque esté anulado, no se vuelve a cobrar. */
const cubierto = (p: Periodo, cobrados: Cobrado[]) => cobrados.some((f) => f.desde && f.hasta && pisa(p, f.desde, f.hasta))

/** Los períodos que ya empezaron y no tienen cobro, hasta un año atrás. Lo atrasado manda sobre lo que se le solape. */
export function sinCobro(c: Api.Contrato, cobrados: Cobrado[], hoy: string): Periodo[] {
  const atrasados = (c.cuota as CuotaGuardada | null | undefined)?.atrasados ?? []
  const nuevos = periodos(c, (d) => d <= hoy).filter((p) => !atrasados.some((a) => pisa(p, a.desde, a.hasta)))
  const tope = sumarMeses(hoy, -MESES_ATRAS)
  return [...atrasados, ...nuevos].filter((p) => p.desde >= tope && !cubierto(p, cobrados)).sort((a, b) => a.desde.localeCompare(b.desde))
}

/** El primero que se apuntará solo. */
function proximo(c: Api.Contrato, hoy: string): string | null {
  const cuota = c.cuota as CuotaGuardada | null | undefined
  if (!cuota?.automatica || !cuota.automaticaDesde) return null
  let hallado: string | null = null
  periodos(c, (d) => { if (d > hoy && d >= cuota.automaticaDesde!) hallado ??= d; return !hallado })
  return hallado
}

/** Sin anotar no se supone; pasada la fecha hasta la que estaba comprometido, sí puede. */
export const cancelableDe = (c: Api.Cuota, hoy: string): Api.CobroDelPlan['cancelable'] =>
  c.cancelable === true ? 'si' : c.cancelable === false ? (c.comprometidoHasta && c.comprometidoHasta < hoy ? 'si' : 'no') : 'sin_anotar'

/** Cómo se cobra el plan hoy. `cobrados`: solo para la oficina, que ve además lo que falta por apuntar. */
export function cobroDelPlan(c: Api.Contrato, cobrados: Cobrado[] | null, hoy: string): Api.CobroDelPlan {
  const cuota = c.cuota as CuotaGuardada
  const automatico = !!cuota.automatica, siguiente = proximo(c, hoy), cancelable = cancelableDe(cuota, hoy)
  return {
    automatico, proximo: siguiente, cancelable,
    puedeParar: automatico && cancelable === 'si' && siguiente !== null,
    parado: cuota.parada ?? null,
    ...(cobrados && { sinCobro: sinCobro(c, cobrados, hoy) }),
  }
}

/** La cuota que se lee: sin lo que solo lleva el servidor, para que se pueda devolver tal cual. */
export function cuotaApi(c: Api.Cuota | null | undefined): Api.Cuota | null {
  if (!c) return null
  const { automaticaDesde: _, parada: _p, atrasados: _a, ...suya } = c as CuotaGuardada
  return suya
}

/**
 * El contrato que se guarda, con `cuota.desde` puesto. Lo que no se manda, se queda: un cliente que no sabe de cuotas no
 * la borra al renovar. El primer período cambia solo si cambia algo de lo que lo decide; lo ya cobrado no se repite.
 * `deNacimiento`: con qué nace una cuota que no dice si es automática. `pendientes`: lo que había sin cobro.
 */
export function conCuota(nuevo: Api.Contrato, anterior: Api.Contrato | null, hoy: string, deNacimiento: boolean, pendientes: Periodo[] = []): Api.Contrato {
  const antes = (anterior?.cuota ?? null) as CuotaGuardada | null
  const cuota = nuevo.cuota === undefined ? antes : nuevo.cuota
  if (!cuota) return { ...nuevo, cuota: null }
  // Devolver la fecha que ya estaba no es pedirla: el que la manda es el que la leyó.
  const pedida = nuevo.cuota?.desde && nuevo.cuota.desde !== antes?.desde ? nuevo.cuota.desde : null
  const igual = antes && anterior && antes.moneda === cuota.moneda && antes.total === redondo(cuota.total) && antes.cada === cuota.cada
    && inicioDe(anterior) === inicioDe(nuevo) && anterior.vence >= hoy
  if (pedida && pedida < sumarMeses(hoy, -MESES_ATRAS)) throw new ErrorHttp(400, 'desde_lejano', 'Solo se apunta hacia atrás hasta un año.')
  let desde = pedida ?? (igual ? antes.desde : null)
  if (!desde) {
    // El primer período del calendario del contrato que empieza de este mes en adelante. Sin fecha de inicio anotada,
    // los períodos van por meses enteros: el día que saldría de restar un año al vencimiento no lo dijo nadie.
    const inicio = nuevo.desde ?? `${inicioDe(nuevo).slice(0, 7)}-01`, tope = `${hoy.slice(0, 7)}-01`
    const periodo = (k: number) => sumarMeses(inicio, k * PASO[cuota.cada])
    let k = 0
    // Con un vencimiento lejano, el inicio que se supone cae en el futuro: el calendario vale también hacia atrás.
    if (!nuevo.desde) while (periodo(k - 1) >= tope) k--
    while (periodo(k) < tope) k++
    desde = periodo(k)
  }

  const queda = <K extends 'cancelable' | 'comprometidoHasta' | 'motivoCompromiso'>(k: K) => (cuota[k] === undefined ? antes?.[k] : cuota[k])
  const automatica = cuota.automatica ?? (antes ? !!antes.automatica : deNacimiento)
  const cancelable = queda('cancelable') ?? null
  const hasta = cancelable === false ? queda('comprometidoHasta') || null : null, motivo = cancelable === false ? queda('motivoCompromiso') || null : null
  if (cancelable === false && !hasta && !motivo) throw new ErrorHttp(400, 'compromiso_sin_motivo', 'Di por qué no se puede cancelar o hasta cuándo está comprometido.')
  // Si cambian las condiciones, lo que faltaba por cobrar se queda con las de entonces; con una fecha nueva, solo lo anterior a ella.
  const atrasados = igual && !pedida ? antes.atrasados : pendientes.filter((p) => !pedida || p.desde < pedida)

  const guardada: CuotaGuardada = {
    moneda: cuota.moneda, total: redondo(cuota.total), cada: cuota.cada, desde,
    // Encendida ahora: desde hoy en adelante. Ya lo estaba: sigue contando desde cuando se encendió.
    ...(automatica && { automatica: true, automaticaDesde: antes?.automatica ? antes.automaticaDesde ?? hoy : hoy }),
    ...(cancelable !== null && { cancelable }),
    ...(hasta && { comprometidoHasta: hasta }), ...(motivo && { motivoCompromiso: motivo }),
    ...(!automatica && antes?.parada && { parada: antes.parada }),
    ...(atrasados?.length && { atrasados }),
  }
  return { ...nuevo, cuota: guardada }
}

export const cobradosDe = (ctx: Ctx, sistemaId: string): Promise<Cobrado[]> =>
  ctx.bd.select({ desde: facturas.periodoDesde, hasta: facturas.periodoHasta }).from(facturas).where(eq(facturas.sistemaId, sistemaId))

/** Cuándo se apuntó cada cobro del plan. Los de antes de anotarlo no están. */
export async function apuntadasDe(ctx: Ctx, filas: { id: string; periodoDesde: string | null }[]): Promise<Map<string, string>> {
  const ids = filas.flatMap((f) => (f.periodoDesde ? [f.id] : []))
  if (!ids.length) return new Map()
  const apuntes = await ctx.bd.select({ de: registro.de, cuando: registro.cuando }).from(registro).where(and(inArray(registro.de, ids), eq(registro.que, 'cuota_apuntada')))
  return new Map(apuntes.map((x) => [x.de, x.cuando.toISOString()]))
}

/** Con el candado de `numerar` ya tomado. Nulo: ese período ya tenía el suyo. `quien`: el de la oficina; sin él, se apuntó solo. */
export async function cobrar(tx: Ctx, sistemaId: string, p: Periodo, quien = 'Automático'): Promise<typeof facturas.$inferSelect | null> {
  const [f] = await tx.bd.insert(facturas).values({
    numero: await numerar(tx, facturas, 'CUO'), sistemaId,
    moneda: p.moneda, lineas: [{ concepto: p.concepto, cantidad: 1, precio: p.total }], subtotal: p.total, impuesto: 0, total: p.total,
    estado: 'pendiente', emitida: p.desde, concepto: p.concepto, periodoDesde: p.desde, periodoHasta: p.hasta,
  }).onConflictDoNothing().returning()
  if (f) await tx.bd.insert(registro).values({ que: 'cuota_apuntada', de: f.id, cuando: tx.ahora(), quien })
  return f ?? null
}

/** Apunta los cobros automáticos que faltan hasta hoy, de un sistema o de todos. Repetirlo no apunta nada dos veces. */
export async function cargarCuotas(ctx: Ctx, sistemaId?: string): Promise<number> {
  // Parada: no se cobra, y se corre la fecha desde la que se cobrará para que lo de estos días no caiga de golpe al volver.
  if (tareaParada('cuotas', ctx.funciones.apagadas) && await ctx.bd.transaction(async (bd) => {
    const tx = { ...ctx, bd }
    await candadoNumeros(tx)
    await cargarFunciones(tx)
    const parada = tareaParada('cuotas', tx.funciones.apagadas)
    if (parada) await desdeHoy(tx)
    return parada
  })) return 0
  const lista = await ctx.bd.select({ id: sistemas.id }).from(sistemas)
    .where(and(isNotNull(sistemas.contrato), sql`${sistemas.contrato} -> 'cuota' ->> 'automatica' = 'true'`, sistemaId ? eq(sistemas.id, sistemaId) : undefined))
  let nuevos = 0
  for (const { id } of lista) {
    nuevos += await ctx.bd.transaction(async (bd) => {
      const tx = { ...ctx, bd }
      // El mismo candado que al numerar: dos rondas a la vez no miran lo cobrado antes de que la otra lo apunte.
      await candadoNumeros(tx)
      // Con el candado tomado se vuelve a mirar: se pudo apagar entretanto.
      await cargarFunciones(tx)
      if (tareaParada('cuotas', tx.funciones.apagadas)) return 0
      // Se lee ya con el candado: quien lo para mientras tanto no recibe un cobro de después.
      const [s] = await bd.select({ zona: sistemas.zonaHoraria, contrato: sistemas.contrato }).from(sistemas).where(eq(sistemas.id, id))
      const cuota = s?.contrato?.cuota as CuotaGuardada | null | undefined
      if (!cuota?.automatica || !cuota.automaticaDesde) return 0
      const hoy = diaLocal(ctx.ahora(), s!.zona), cobrados = await cobradosDe(tx, id)
      let puestos = 0
      for (const p of periodos(s!.contrato!, (d) => d <= hoy)) {
        if (p.desde >= cuota.automaticaDesde && !cubierto(p, cobrados) && await cobrar(tx, id, p)) puestos++
      }
      return puestos
    })
  }
  return nuevos
}
