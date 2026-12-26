/** Cualquier parámetro en el tiempo y el mapa de calor. El servidor elige el intervalo: nunca manda más de lo que se ve. */
import { and, asc, between, eq, gte, lt } from 'drizzle-orm'
import { metricaDe, type Api } from '@electsun/contratos'
import { cubos, diarios, ultimos } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { ErrorHttp } from '../contexto.ts'
import { redondo } from '../dominio/dato.ts'
import { CUBO_MS } from '../dominio/energia.ts'
import { diaLocal, inicioDia, rangoDias, sumarDias } from '../dominio/tiempo.ts'
import type { Sistema } from './analisis.ts'
import { COLUMNAS, consolidar, consolidarDia, cubosEntre, origenActual, valorDe } from './historia.ts'

const HORA = 3_600_000, DIA = 86_400_000
export const MAX_PUNTOS = 800
const INTERVALOS = [5, 15, 30, 60, 120, 180, 360, 1440]
const MAX_DIAS = 400

/** Lo que de un día quedó sumado en kWh: `energia.hoy.pv` en una serie diaria. */
const ENERGIAS = ['pv', 'carga', 'importada', 'exportada', 'cargaBateria', 'descargaBateria'] as const
const energiaDe = (clave: string) => ENERGIAS.find((e) => clave === `energia.hoy.${e}`)

const visible = (clave: string, rol: Api.Rol) => { const m = metricaDe(clave); return !!m && (rol !== 'cliente' || m.cliente) }

function etiquetaDe(clave: string) {
  const m = metricaDe(clave)!
  const n = clave.match(/^\w+\.(\d+)\./)?.[1]
  return { clave, etiqueta: n ? `${m.etiqueta} ${n}` : m.etiqueta, unidad: m.unidad, grupo: m.grupo }
}

/** Todo lo que este sistema ha informado y esa cuenta puede ver. */
export async function disponiblesDe(ctx: Ctx, sistemaId: string, rol: Api.Rol): Promise<Api.SerieDisponible[]> {
  const [u] = await ctx.bd.select({ valores: ultimos.valores }).from(ultimos).where(eq(ultimos.sistemaId, sistemaId))
  return Object.entries(u?.valores ?? {}).filter(([k, [v]]) => typeof v === 'number' && visible(k, rol)).map(([k]) => k)
    .sort((a, b) => a.localeCompare(b, 'es', { numeric: true })).map(etiquetaDe)
}

function instante(texto: string, zona: string, fin: boolean): number {
  // Un día entero llega hasta donde empieza el siguiente.
  return texto.length === 10 ? inicioDia(fin ? sumarDias(texto, 1) : texto, zona).getTime() : Date.parse(texto)
}

export async function series(ctx: Ctx, s: Sistema, rol: Api.Rol, q: { claves?: string; desde?: string; hasta?: string; intervalo?: 'dia' }): Promise<Api.Series> {
  const zona = s.zonaHoraria, ahora = ctx.ahora().getTime()
  const claves = [...new Set((q.claves ?? '').split(',').map((k) => k.trim()).filter(Boolean))]
  if (claves.length > 8) throw new ErrorHttp(400, 'demasiadas_claves', 'Como mucho 8 parámetros a la vez.')
  const hasta = Math.min(q.hasta ? instante(q.hasta, zona, true) : ahora, ahora)
  const desde = q.desde ? instante(q.desde, zona, false) : hasta - DIA
  if (!(desde < hasta)) throw new ErrorHttp(400, 'rango_invalido', 'El rango termina antes de empezar.')
  if (hasta - desde > MAX_DIAS * DIA) throw new ErrorHttp(400, 'rango_largo', `Como mucho ${MAX_DIAS} días.`)

  const disponibles = await disponiblesDe(ctx, s.id, rol)
  const pedidas = claves.filter((k) => visible(k, rol))
  // Lo que no tiene columna se guarda de cinco en cinco minutos solo un tiempo: más atrás, por días.
  const detalle = ahora - ctx.config.retencionDetalleDias * DIA
  const porDia = q.intervalo === 'dia'
  const soloDias = porDia || desde < ahora - ctx.config.retencionCubosDias * DIA
    || (desde < detalle && pedidas.some((k) => !(k in COLUMNAS) && !k.startsWith('energia.')))
  const minutos = (hasta - desde) / 60_000
  const intervalo = soloDias ? 1440 : INTERVALOS.find((i) => minutos / i <= MAX_PUNTOS) ?? 1440
  const origen = await origenActual(ctx, s.id)

  let instantes: number[] = []
  const valores = new Map<string, (number | null)[]>()
  const extremos = new Map<string, { min: number; max: number }>()
  /** El mínimo y el máximo de cada día, si se piden por días. */
  const porDias = new Map<string, { minimos: (number | null)[]; maximos: (number | null)[] }>()
  const extremo = (k: string, min: number, max: number) => {
    const e = extremos.get(k)
    extremos.set(k, e ? { min: Math.min(e.min, min), max: Math.max(e.max, max) } : { min, max })
  }

  if (intervalo < 1440) {
    const paso = intervalo * 60_000
    const medianoche = inicioDia(diaLocal(new Date(desde), zona), zona).getTime()
    const primero = medianoche + Math.floor((desde - medianoche) / paso) * paso
    for (let t = primero; t < hasta; t += paso) instantes.push(t)
    const filas = (await cubosEntre(ctx, s.id, new Date(primero), new Date(hasta))).filter((c) => c.origen === origen)
    for (const k of pedidas) {
      const cubetas: number[][] = instantes.map(() => [])
      for (const c of filas) {
        const v = valorDe(c, k)
        if (v === null) continue
        cubetas[Math.floor((c.ts.getTime() - primero) / paso)]!.push(v)
        extremo(k, v, v)
      }
      // Un contador vale por lo último que marcaba; lo demás, por su media.
      valores.set(k, cubetas.map((v) => (!v.length ? null : redondo(k.startsWith('energia.') ? v.at(-1)! : v.reduce((a, b) => a + b, 0) / v.length, 3))))
    }
  } else {
    await consolidar(ctx)
    const hoy = diaLocal(ctx.ahora(), zona)
    const dias = rangoDias(diaLocal(new Date(desde), zona), diaLocal(new Date(hasta - 1), zona))
    if (dias.includes(hoy)) await consolidarDia(ctx, s.id, hoy)
    instantes = dias.map((d) => inicioDia(d, zona).getTime())
    const filas = new Map((await ctx.bd.select().from(diarios)
      .where(and(eq(diarios.sistemaId, s.id), between(diarios.dia, dias[0]!, dias.at(-1)!)))).filter((d) => d.origen === origen).map((d) => [d.dia, d]))
    for (const k of pedidas) {
      const energia = energiaDe(k)
      if (porDia && !energia) porDias.set(k, { minimos: dias.map((d) => filas.get(d)?.medidas?.[k]?.[0] ?? null), maximos: dias.map((d) => filas.get(d)?.medidas?.[k]?.[2] ?? null) })
      valores.set(k, dias.map((d) => {
        const fila = filas.get(d)
        if (energia) {
          const v = fila?.[energia] ?? null
          if (v !== null) extremo(k, v, v)
          return v
        }
        const m = fila?.medidas?.[k]
        if (!m) return null
        extremo(k, m[0], m[2])
        // De un contador acumulado interesa dónde acabó el día.
        return k.startsWith('energia.') ? m[2] : m[1]
      }))
    }
  }

  return {
    desde: new Date(desde).toISOString(), hasta: new Date(hasta).toISOString(), intervaloMin: intervalo,
    origen, ts: instantes.map((t) => new Date(t).toISOString()), disponibles,
    series: claves.map((k): Api.Serie => {
      const m = metricaDe(k)
      if (!m || !visible(k, rol)) {
        return { clave: k, etiqueta: m?.etiqueta ?? k, unidad: m?.unidad ?? null, motivo: m ? 'sin_permiso' : 'sin_medida', valores: instantes.map(() => null), min: null, max: null, media: null }
      }
      const v = valores.get(k)!
      const hay = v.filter((x): x is number => x !== null)
      const e = extremos.get(k)
      // Sin un solo dato: o el equipo nunca lo informa, o no en este rango.
      const { etiqueta, unidad } = etiquetaDe(k)
      return {
        clave: k, etiqueta, unidad, motivo: hay.length ? null : disponibles.some((d) => d.clave === k) ? 'sin_datos' : 'sin_medida', valores: v,
        min: e ? redondo(e.min, 3) : null, max: e ? redondo(e.max, 3) : null, media: hay.length ? redondo(hay.reduce((a, b) => a + b, 0) / hay.length, 3) : null,
        ...porDias.get(k),
      }
    }),
  }
}

/** Energía de cada hora de cada día. Una hora con menos de tres cuartos de sus tramos es un hueco. */
export async function calor(ctx: Ctx, s: Sistema, q: { dato: Api.DatoCalor; desde?: string; hasta?: string }): Promise<Api.Calor> {
  const zona = s.zonaHoraria, hoy = diaLocal(ctx.ahora(), zona)
  const hasta = [q.hasta ?? hoy, hoy].sort()[0]!
  const desde = q.desde ?? sumarDias(hasta, -29)
  if (desde > hasta) throw new ErrorHttp(400, 'rango_invalido', 'El rango termina antes de empezar.')
  if (desde < sumarDias(hasta, -91)) throw new ErrorHttp(400, 'rango_largo', 'Como mucho 92 días.')
  const origen = await origenActual(ctx, s.id)
  const inicio = inicioDia(desde, zona)
  const filas = origen === null ? [] : await ctx.bd.select({ ts: cubos.ts, pv: cubos.pv, carga: cubos.carga, red: cubos.red }).from(cubos)
    .where(and(eq(cubos.sistemaId, s.id), eq(cubos.origen, origen), gte(cubos.ts, inicio), lt(cubos.ts, inicioDia(sumarDias(hasta, 1), zona)))).orderBy(asc(cubos.ts))
  const potencia = (c: (typeof filas)[number]) => q.dato === 'pv' ? c.pv : q.dato === 'carga' ? c.carga : c.red === null ? null : Math.max(q.dato === 'importada' ? c.red : -c.red, 0)
  const horas = new Map<number, { suma: number; n: number }>()
  for (const c of filas) {
    const w = potencia(c)
    if (w === null) continue
    const h = Math.floor((c.ts.getTime() - inicio.getTime()) / HORA)
    const x = horas.get(h) ?? { suma: 0, n: 0 }
    horas.set(h, { suma: x.suma + w, n: x.n + 1 })
  }
  let maximo: number | null = null
  const dias = rangoDias(desde, hasta).map((fecha) => {
    const base = Math.round((inicioDia(fecha, zona).getTime() - inicio.getTime()) / HORA)
    return {
      fecha,
      horas: Array.from({ length: 24 }, (_, i) => {
        const x = horas.get(base + i)
        if (!x || x.n < (0.75 * HORA) / CUBO_MS) return null
        const kwh = redondo(x.suma / x.n / 1000, 3)
        maximo = Math.max(maximo ?? 0, kwh)
        return kwh
      }),
    }
  })
  return { dato: q.dato, unidad: 'kWh', desde, hasta, origen: filas.length ? origen : null, maximo, dias }
}
