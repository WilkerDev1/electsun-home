/** Cada sistema, día a día, frente a lo que da un día normal de esa época. Las mismas reglas que `/flota` y que el rendimiento de cada uno. */
import { and, asc, eq, gte, inArray, isNull, lt, lte, or } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { sinVer } from '../alertas.ts'
import { alertas, diarios, equipos, strings, ultimos } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { redondo } from '../dominio/dato.ts'
import { esperadoDia, supuestosDe } from '../dominio/produccion.ts'
import { diaLocal, inicioDia, rangoDias, sumarDias, ZONA } from '../dominio/tiempo.ts'
import { panelesDe } from './analisis.ts'
import { armarPerfil } from './equipos.ts'
import { consolidar, diasLlenos } from './historia.ts'
import { sistemasDe, type Quien } from './sistemas.ts'

const HORA = 3_600_000
/** Con menos día leído que esto, lo producido no se compara. */
const ENTERO = 0.8

export async function rendimientoFlota(ctx: Ctx, u: Quien, cuantos: number): Promise<Api.RendimientoFlota> {
  const lista = await sistemasDe(ctx, u), ids = lista.map((s) => s.id)
  // Los días enteros: el de hoy va a medias.
  const ayer = sumarDias(diaLocal(ctx.ahora(), lista[0]?.zonaHoraria ?? ZONA), -1), dias = rangoDias(sumarDias(ayer, 1 - cuantos), ayer)
  if (!ids.length) return { dias, sistemas: [] }
  await consolidar(ctx)
  // Un día de margen a cada lado, por si alguno está en otra zona horaria.
  const desde = inicioDia(sumarDias(dias[0]!, -1), ZONA), hasta = inicioDia(sumarDias(ayer, 2), ZONA)
  const [filasEquipos, filasStrings, filasUltimos, filasDiarios, filasAlertas, llenos] = await Promise.all([
    ctx.bd.select().from(equipos).where(and(inArray(equipos.sistemaId, ids), isNull(equipos.retirado))).orderBy(asc(equipos.orden)),
    ctx.bd.select().from(strings).where(inArray(strings.sistemaId, ids)).orderBy(asc(strings.mppt), asc(strings.nombre)),
    ctx.bd.select({ sistemaId: ultimos.sistemaId, origen: ultimos.origen }).from(ultimos).where(inArray(ultimos.sistemaId, ids)),
    ctx.bd.select({ sistemaId: diarios.sistemaId, dia: diarios.dia, pv: diarios.pv, cobertura: diarios.cobertura, origen: diarios.origen }).from(diarios)
      .where(and(inArray(diarios.sistemaId, ids), gte(diarios.dia, dias[0]!), lte(diarios.dia, ayer))),
    ctx.bd.select().from(alertas).where(and(inArray(alertas.sistemaId, ids), eq(alertas.clase, 'equipo'), or(isNull(alertas.hasta), gte(alertas.hasta, desde)), lt(alertas.desde, hasta))),
    diasLlenos(ctx, ids, desde, hasta),
  ])
  const deSistema = <T extends { sistemaId: string }>(filas: T[]) => Map.groupBy(filas, (f) => f.sistemaId)
  const [deEquipos, deStrings, deDiarios, deAlertas] = [deSistema(filasEquipos), deSistema(filasStrings), deSistema(filasDiarios), deSistema(filasAlertas)]
  const origenDe = new Map(filasUltimos.map((x) => [x.sistemaId, x.origen]))

  return {
    dias,
    sistemas: lista.map((s) => {
      const p = armarPerfil({ equipos: deEquipos.get(s.id) ?? [], strings: deStrings.get(s.id) ?? [] }), suyas = deAlertas.get(s.id) ?? []
      const paneles = panelesDe(s, p, sinVer(suyas)), origen = origenDe.get(s.id) ?? null
      const leidos = new Map((deDiarios.get(s.id) ?? []).filter((d) => origen === null || d.origen === origen).map((d) => [d.dia, d]))
      const graves = suyas.filter((a) => a.gravedad === 'critica')
      const averiado = (dia: string) => {
        // Una falla que tapó al menos una hora de sol.
        const sol = inicioDia(dia, s.zonaHoraria).getTime() + 7 * HORA, pone = sol + 10 * HORA
        const tapa = (a: number, b: number) => Math.min(b, pone) - Math.max(a, sol) >= HORA
        return (!!s.averia && tapa(Date.parse(s.averia.desde), Infinity)) || graves.some((a) => tapa(a.desde.getTime(), a.hasta?.getTime() ?? Infinity))
      }
      const filas = dias.map((dia) => {
        const d = leidos.get(dia), kwh = d?.pv ?? null, esperado = paneles.grupos.length ? esperadoDia(dia, paneles) : null
        const motivo: Api.SinMedir | null = averiado(dia) ? 'averia'
          : kwh === null || d!.cobertura < ENTERO ? 'sin_datos'
          : !esperado ? 'sin_potencia'
          : llenos.get(s.id)?.has(dia) ? 'bateria_llena' : null
        return { kwh: kwh === null ? null : redondo(kwh), esperado: esperado === null ? null : redondo(esperado), rinde: motivo ? null : redondo(kwh! / esperado!, 3), motivo }
      })
      return {
        sistemaId: s.id, kwh: filas.map((f) => f.kwh), esperadoKwh: filas.map((f) => f.esperado), rinde: filas.map((f) => f.rinde),
        sinMedir: filas.map((f) => f.motivo), supuesto: supuestosDe(paneles.grupos),
      }
    }),
  }
}
