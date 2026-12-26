/**
 * El clima del sector y lo que se espera producir con él: el modelo de los paneles bajo las nubes previstas, ajustado
 * por lo que este sistema ha dado de verdad, con un margen que sale de cuánto se falló en días pasados.
 */
import { and, asc, between, eq, gte, lt } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { diarios, pronosticos, sistemas } from '../bd/esquema.ts'
import { diasDe, estadoDePlanta, fechasDesde, fuenteDe, horaApi, lugarDe, type FuenteClima, type Tramo } from '../clima/index.ts'
import { sinVerDe } from '../alertas.ts'
import type { Ctx } from '../contexto.ts'
import { calculado, estimado, falta, medido, redondo } from '../dominio/dato.ts'
import { cuantil, kwhHora, type Paneles } from '../dominio/modelo.ts'
import { diaLocal, horaDelDia, inicioDia, sumarDias } from '../dominio/tiempo.ts'
import { panelesDe, type Sistema } from './analisis.ts'
import { perfilDe, type Perfil } from './equipos.ts'
import { consolidar, consolidarDia, cubosEntre, origenActual } from './historia.ts'
import { diasComparables } from './salud.ts'

const HORA = 3_600_000

export async function clima(ctx: Ctx, s: Sistema): Promise<Api.Clima> {
  const lugar = lugarDe(s)
  // Con la consola del emulador puesta a otra hora, «ahora» es la suya.
  const planta = lugar.planta.nombre ? await estadoDePlanta(ctx, lugar.planta.nombre) : null
  const fuente = fuenteDe(ctx, s, await origenActual(ctx, s.id))
  const ahora = fuente?.nombre === 'emulador' && planta ? planta.ahora : ctx.ahora().getTime()
  const fechas = fechasDesde(ahora, s.zonaHoraria, 7)
  const desde = inicioDia(fechas[0]!, s.zonaHoraria).getTime(), hasta = inicioDia(sumarDias(fechas[6]!, 1), s.zonaHoraria).getTime()
  // Sin fuente no hay nada que enseñar, ni de dónde preguntarlo.
  const d = fuente ? await fuente.tramos(lugar, desde, hasta) : { fuente: null, obtenido: null, atrasado: false, atribucion: null, tramos: [] }
  const cubre = (t: Tramo) => t.ts + t.horas * HORA
  const horas = d.tramos.filter((t) => cubre(t) > ahora && t.ts < ahora + 48 * HORA)
  const actual = horas.find((t) => t.ts <= ahora)
  const hay = horas.length > 0
  return {
    fuente: hay ? d.fuente : null, obtenido: hay && d.obtenido !== null ? new Date(d.obtenido).toISOString() : null,
    atrasado: hay && d.atrasado, atribucion: hay ? d.atribucion : null, zona: lugar.zona, motivo: hay ? null : 'sin_clima',
    ahora: actual ? horaApi(actual, lugar.zona) : null,
    horas: horas.map((t) => horaApi(t, lugar.zona)),
    dias: hay ? diasDe(d.tramos, lugar.zona, s.zonaHoraria, fechas) : [],
  }
}

/** La nubosidad prevista para la hora que empieza en `ts`, o nada si no se sabe. */
const nubesEn = (tramos: Tramo[], ts: number) => tramos.find((t) => t.ts <= ts && ts < t.ts + t.horas * HORA)?.nubes ?? null
const horasDe = (inicio: number, fin: number) => Array.from({ length: Math.round((fin - inicio) / HORA) }, (_, i) => inicio + i * HORA)
/** La suma del modelo en esas horas; nulo si a alguna le falta el clima. */
const modelo = (p: Paneles, tramos: Tramo[], horas: number[]) => {
  let suma = 0
  for (const ts of horas) {
    const nubes = nubesEn(tramos, ts)
    // De noche da igual no saber las nubes.
    const kwh = kwhHora(p, ts, nubes ?? 0)
    if (nubes === null && kwh > 0) return null
    suma += kwh
  }
  return suma
}

const DIAS_HISTORIA = 5
const DIAS_ERROR = 7

/** Cuánto da este sistema frente al modelo, con el clima que hubo cada día. */
async function rendimientoPropio(ctx: Ctx, s: Sistema, fuente: FuenteClima, perfil: Perfil, paneles: Paneles, hoy: string): Promise<{ factor: number | null; dias: number }> {
  const { dias: comparables } = await diasComparables(ctx, s, perfil, hoy)
  if (!comparables.length) return { factor: null, dias: 0 }
  const zona = s.zonaHoraria
  const clima = await fuente.tramos(lugarDe(s), inicioDia(comparables[0]!.dia, zona).getTime(), inicioDia(sumarDias(comparables.at(-1)!.dia, 1), zona).getTime())
  const razones = comparables.flatMap((d) => {
    const m = modelo(paneles, clima.tramos, horasDe(inicioDia(d.dia, zona).getTime(), inicioDia(sumarDias(d.dia, 1), zona).getTime()))
    return m && m > 0.5 ? [d.real / m] : []
  })
  return { factor: razones.length >= DIAS_HISTORIA ? Math.min(1.3, Math.max(0.2, cuantil(razones, 0.5))) : null, dias: razones.length }
}

/** Lo dicho y lo que dio cada día pasado cuyo pronóstico se anotó a tiempo. */
async function acertado(ctx: Ctx, s: Sistema, hoy: string): Promise<Api.DiaPasado[]> {
  const desde = sumarDias(hoy, -45), hasta = sumarDias(hoy, -1)
  const origen = await origenActual(ctx, s.id)
  if (origen === null) return []
  const previstos = await ctx.bd.select().from(pronosticos).where(and(eq(pronosticos.sistemaId, s.id), between(pronosticos.dia, desde, hasta))).orderBy(asc(pronosticos.dia))
  const reales = new Map((await ctx.bd.select({ dia: diarios.dia, pv: diarios.pv, cobertura: diarios.cobertura }).from(diarios)
    .where(and(eq(diarios.sistemaId, s.id), eq(diarios.origen, origen), gte(diarios.dia, desde), lt(diarios.dia, hoy)))).map((d) => [d.dia, d]))
  return previstos.flatMap((p) => {
    const r = reales.get(p.dia)
    return r && r.pv !== null && r.cobertura >= 0.8 && p.kwh > 0.5 ? [{ fecha: p.dia, dichoKwh: redondo(p.kwh), realKwh: redondo(r.pv) }] : []
  })
}

async function anotar(ctx: Ctx, sistemaId: string, dia: string, kwh: number, pisar: boolean) {
  const fila = { sistemaId, dia, kwh: redondo(kwh, 3), creado: ctx.ahora() }
  const insercion = ctx.bd.insert(pronosticos).values(fila)
  await (pisar ? insercion.onConflictDoUpdate({ target: [pronosticos.sistemaId, pronosticos.dia], set: fila }) : insercion.onConflictDoNothing())
}

/** Lo de hoy, mañana y la semana. De paso anota lo que dice de los días que aún no han pasado. */
export async function pronostico(ctx: Ctx, s: Sistema): Promise<Api.Pronostico> {
  const zona = s.zonaHoraria, ahora = ctx.ahora().getTime()
  const hoy = diaLocal(ctx.ahora(), zona)
  const fechas = fechasDesde(ahora, zona, 7)
  const inicio = (dia: string) => inicioDia(dia, zona).getTime()
  await consolidar(ctx, s.id)
  await consolidarDia(ctx, s.id, hoy)
  const perfil = await perfilDe(ctx, s.id)
  const paneles = panelesDe(s, perfil, await sinVerDe(ctx, s.id))
  const vacio = (motivo: 'sin_clima' | 'sin_potencia'): Api.Pronostico => ({
    fuente: null, obtenido: null, atrasado: false, motivo,
    hoy: { fecha: hoy, esperadoKwh: falta(motivo), esperadoHastaAhoraKwh: falta(motivo), producidoKwh: falta(motivo), vsEsperado: falta(motivo) },
    horas: [], dias: [], base: { kwp: perfil.potenciaKwp, rendimiento: falta(motivo), diasDeHistoria: 0, diasDeError: 0 }, margen: falta(motivo),
  })
  if (!perfil.potenciaKwp || !paneles.grupos.length) return vacio('sin_potencia')
  const fuente = fuenteDe(ctx, s, await origenActual(ctx, s.id))
  if (!fuente) return vacio('sin_clima')
  const d = await fuente.tramos(lugarDe(s), inicio(hoy), inicio(sumarDias(fechas[6]!, 1)))
  if (!d.tramos.some((t) => t.ts + t.horas * HORA > ahora)) return vacio('sin_clima')

  const { factor, dias: diasDeHistoria } = await rendimientoPropio(ctx, s, fuente, perfil, paneles, hoy)
  const f = factor ?? 1
  const pasados = await acertado(ctx, s, hoy), fallos = pasados.map((d) => d.realKwh / d.dichoKwh)
  const [abajo, arriba] = fallos.length >= DIAS_ERROR ? [Math.min(1, cuantil(fallos, 0.1)), Math.max(1, cuantil(fallos, 0.9))] : [null, null]
  const margen = (x: number | null, m: number | null) => (x === null || m === null ? null : redondo(x * m))

  const dias: Api.DiaPronostico[] = fechas.map((fecha) => {
    const m = modelo(paneles, d.tramos, horasDe(inicio(fecha), inicio(sumarDias(fecha, 1))))
    const kwh = m === null ? null : m * f
    return { fecha, kwh: estimado(kwh, 'sin_clima'), bajo: margen(kwh, abajo), alto: margen(kwh, arriba) }
  })

  const origen = await origenActual(ctx, s.id)
  const cubos = (await cubosEntre(ctx, s.id, new Date(inicio(hoy)), ctx.ahora())).filter((c) => c.origen === origen && c.pv !== null)
  const real = (ts: number) => {
    const suyos = cubos.filter((c) => c.ts.getTime() >= ts && c.ts.getTime() < ts + HORA)
    // La hora en curso cuenta lo que lleva; las pasadas, solo si casi no les falta nada.
    const deben = Math.floor(Math.min(HORA, ahora - ts) / 300_000)
    return deben > 0 && suyos.length >= deben * 0.75 ? redondo(suyos.reduce((a, c) => a + c.pv!, 0) / 12_000, 3) : null
  }
  const horas: Api.HoraPronostico[] = horasDe(inicio(hoy), inicio(sumarDias(hoy, 2))).map((ts) => {
    const m = modelo(paneles, d.tramos, [ts])
    const kwh = m === null ? null : redondo(m * f, 3)
    return { ts: new Date(ts).toISOString(), kwh, bajo: margen(kwh, abajo), alto: margen(kwh, arriba), real: ts < ahora ? real(ts) : null }
  })

  // Lo esperado hasta ahora: las horas enteras que pasaron y la parte de la que corre.
  let llevado: number | null = 0
  for (const ts of horasDe(inicio(hoy), Math.ceil((ahora - inicio(hoy)) / HORA) * HORA + inicio(hoy))) {
    const m = modelo(paneles, d.tramos, [ts])
    if (m === null) { llevado = null; break }
    llevado += m * f * Math.min(1, (ahora - ts) / HORA)
  }
  const [fila] = origen === null ? [] : await ctx.bd.select({ pv: diarios.pv }).from(diarios)
    .where(and(eq(diarios.sistemaId, s.id), eq(diarios.dia, hoy), eq(diarios.origen, origen)))
  const producido = fila?.pv ?? null

  if (factor !== null) {
    if (dias[1]!.kwh.valor !== null) await anotar(ctx, s.id, fechas[1]!, dias[1]!.kwh.valor, true)
    // La de hoy solo vale como pronóstico si se hace antes de que el día esté visto.
    if (horaDelDia(ctx.ahora(), zona) < 8 && dias[0]!.kwh.valor !== null) await anotar(ctx, s.id, hoy, dias[0]!.kwh.valor, false)
  }

  return {
    fuente: d.fuente, obtenido: d.obtenido === null ? null : new Date(d.obtenido).toISOString(), atrasado: d.atrasado, motivo: null,
    hoy: {
      fecha: hoy,
      esperadoKwh: dias[0]!.kwh,
      esperadoHastaAhoraKwh: estimado(llevado, 'sin_clima'),
      producidoKwh: medido(producido),
      vsEsperado: llevado === null ? falta('sin_clima') : producido === null ? falta('sin_datos') : llevado < 0.3 ? falta('sin_sol') : calculado(producido / llevado, 'sin_datos', 3),
    },
    horas, dias, pasados: pasados.slice(-7),
    base: { kwp: perfil.potenciaKwp, rendimiento: estimado(factor, 'sin_historia'), diasDeHistoria, diasDeError: fallos.length },
    margen: estimado(abajo === null ? null : Math.max(1 - abajo, arriba! - 1), 'sin_historia', 3),
  }
}

/** Para que mañana se pueda saber cuánto se falló hoy, haya mirado alguien o no. */
export async function anotarPronosticos(ctx: Ctx): Promise<void> {
  for (const s of await ctx.bd.select().from(sistemas)) {
    await pronostico(ctx, s).catch((e: Error) => console.warn(`Pronóstico de ${s.id}: ${e.message}`))
  }
}
