/**
 * La cuota del plan. Con ella anotada en el contrato, el servidor apunta el cobro pendiente de cada período: una vez y
 * solo una, aunque se reinicie, porque dos cobros del mismo sistema no pueden empezar el mismo día. Es un cobro
 * pendiente, no una factura fiscal. Cada cuánto se cobra es un dato del contrato, no algo decidido aquí.
 */
import { and, eq, isNotNull, sql } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { facturas, sistemas } from '../bd/esquema.ts'
import { ErrorHttp, type Ctx } from '../contexto.ts'
import { redondo } from '../dominio/dato.ts'
import { diaLocal, sumarDias, sumarMeses } from '../dominio/tiempo.ts'
import { numerar } from './numerar.ts'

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

/**
 * El contrato que se guarda, con `cuota.desde` puesto. Lo que no se manda, se queda: un cliente que no sabe de cuotas no
 * la borra al renovar. El primer período cambia solo si cambia algo de lo que lo decide; lo ya cobrado no se repite.
 */
export function conCuota(nuevo: Api.Contrato, anterior: Api.Contrato | null, hoy: string): Api.Contrato {
  const antes = anterior?.cuota ?? null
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
  return { ...nuevo, cuota: { moneda: cuota.moneda, total: redondo(cuota.total), cada: cuota.cada, desde } }
}

/** Apunta los cobros que faltan hasta hoy, de un sistema o de todos. Repetirlo no apunta nada dos veces. */
export async function cargarCuotas(ctx: Ctx, sistemaId?: string): Promise<number> {
  const lista = await ctx.bd.select({ id: sistemas.id, zonaHoraria: sistemas.zonaHoraria, contrato: sistemas.contrato }).from(sistemas)
    .where(and(isNotNull(sistemas.contrato), sistemaId ? eq(sistemas.id, sistemaId) : undefined))
  let nuevos = 0
  for (const s of lista) {
    const c = s.contrato, cuota = c?.cuota
    if (!c || !cuota?.desde) continue
    const hoy = diaLocal(ctx.ahora(), s.zonaHoraria)
    nuevos += await ctx.bd.transaction(async (tx) => {
      // El mismo candado que al numerar: dos rondas a la vez no miran lo cobrado antes de que la otra lo apunte.
      await tx.execute(sql`select pg_advisory_xact_lock(7001)`)
      const [cobrado] = await tx.select({ hasta: sql<string | null>`max(${facturas.periodoHasta})::text` }).from(facturas).where(eq(facturas.sistemaId, s.id))
      let puestos = 0
      for (let k = 0; ; k++) {
        const desde = sumarMeses(cuota.desde!, k * PASO[cuota.cada])
        if (desde > hoy || desde >= c.vence) return puestos
        // Lo de antes del contrato no se debe, y lo que ya cubre un cobro (aunque esté anulado) no se vuelve a cobrar.
        if (desde < (c.desde ?? desde) || (cobrado?.hasta && desde <= cobrado.hasta)) continue
        const concepto = `${c.nombre}, ${nombrePeriodo(desde, cuota.cada)}`
        const hecho = await tx.insert(facturas).values({
          numero: await numerar({ ...ctx, bd: tx }, facturas, 'CUO'), sistemaId: s.id,
          moneda: cuota.moneda, lineas: [{ concepto, cantidad: 1, precio: cuota.total }], subtotal: cuota.total, impuesto: 0, total: cuota.total,
          estado: 'pendiente', emitida: desde, concepto, periodoDesde: desde, periodoHasta: sumarDias(sumarMeses(cuota.desde!, (k + 1) * PASO[cuota.cada]), -1),
        }).onConflictDoNothing().returning({ id: facturas.id })
        puestos += hecho.length
      }
    })
  }
  return nuevos
}
