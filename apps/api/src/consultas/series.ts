/** Cualquier parámetro en el tiempo y el mapa de calor. El servidor elige el intervalo: nunca manda más de lo que se ve. */
import { and, asc, eq, gte, isNotNull, lt, sql } from 'drizzle-orm'
import { metricaDe, type Api } from '@electsun/contratos'
import { crudo, crudoInversor, cubos, cubosInversor, ultimos, ultimosInversor } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { ErrorHttp } from '../contexto.ts'
import { curva, pasoPara, type Muestra } from '../dominio/curva.ts'
import { COLUMNAS } from '../dominio/tramo.ts'
import { redondo } from '../dominio/dato.ts'
import { CUBO_MS, repartir } from '../dominio/energia.ts'
import { SIN_CALLE_V } from '../dominio/situacion.ts'
import { diaLocal, inicioDia, rangoDias, sumarDias } from '../dominio/tiempo.ts'
import type { Sistema } from './analisis.ts'
import { consolidar, consolidarDia, cubosEntre, diasEntre, origenActual, valorDe } from './historia.ts'
import { diasDeUno, puestoDe, tramosDeUno } from './planta.ts'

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

/** Con `puesto`, lo de ese inversor. */
const ultimoDe = (ctx: Ctx, sistemaId: string, puesto: string | null) => (puesto
  ? ctx.bd.select({ valores: ultimosInversor.valores, ritmo: ultimosInversor.ritmo }).from(ultimosInversor).where(and(eq(ultimosInversor.sistemaId, sistemaId), eq(ultimosInversor.puesto, puesto)))
  : ctx.bd.select({ valores: ultimos.valores, ritmo: ultimos.ritmo }).from(ultimos).where(eq(ultimos.sistemaId, sistemaId)))
const tramosEntre = (ctx: Ctx, sistemaId: string, puesto: string | null, desde: Date, hasta: Date) => (puesto ? tramosDeUno(ctx, sistemaId, puesto, desde, hasta) : cubosEntre(ctx, sistemaId, desde, hasta))

/** Todo lo que este sistema ha informado y esa cuenta puede ver. */
export async function disponiblesDe(ctx: Ctx, sistemaId: string, rol: Api.Rol, puesto: string | null = null): Promise<Api.SerieDisponible[]> {
  const [u] = await ultimoDe(ctx, sistemaId, puesto)
  return Object.entries(u?.valores ?? {}).filter(([k, [v]]) => typeof v === 'number' && visible(k, rol)).map(([k]) => k)
    .sort((a, b) => a.localeCompare(b, 'es', { numeric: true })).map(etiquetaDe)
}

function instante(texto: string, zona: string, fin: boolean): number {
  // Un día entero llega hasta donde empieza el siguiente.
  return texto.length === 10 ? inicioDia(fin ? sumarDias(texto, 1) : texto, zona).getTime() : Date.parse(texto)
}

export async function series(ctx: Ctx, s: Sistema, rol: Api.Rol, q: { claves?: string; desde?: string; hasta?: string; intervalo?: 'dia'; inversor?: string }): Promise<Api.Series> {
  const puesto = q.inversor ? await puestoDe(ctx, s.id, q.inversor) : null
  const zona = s.zonaHoraria, ahora = ctx.ahora().getTime()
  const claves = [...new Set((q.claves ?? '').split(',').map((k) => k.trim()).filter(Boolean))]
  if (claves.length > 8) throw new ErrorHttp(400, 'demasiadas_claves', 'Como mucho 8 parámetros a la vez.')
  const hasta = Math.min(q.hasta ? instante(q.hasta, zona, true) : ahora, ahora)
  const desde = q.desde ? instante(q.desde, zona, false) : hasta - DIA
  if (!(desde < hasta)) throw new ErrorHttp(400, 'rango_invalido', 'El rango termina antes de empezar.')
  if (hasta - desde > MAX_DIAS * DIA) throw new ErrorHttp(400, 'rango_largo', `Como mucho ${MAX_DIAS} días.`)

  const disponibles = await disponiblesDe(ctx, s.id, rol, puesto)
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
    const filas = (await tramosEntre(ctx, s.id, puesto, new Date(primero), new Date(hasta))).filter((c) => c.origen === origen)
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
    await consolidar(ctx, s.id)
    const hoy = diaLocal(ctx.ahora(), zona)
    const dias = rangoDias(diaLocal(new Date(desde), zona), diaLocal(new Date(hasta - 1), zona))
    if (dias.includes(hoy)) await consolidarDia(ctx, s.id, hoy)
    instantes = dias.map((d) => inicioDia(d, zona).getTime())
    const filas = new Map((await (puesto ? diasDeUno(ctx, s.id, puesto, dias[0]!, dias.at(-1)!) : diasEntre(ctx, s.id, dias[0]!, dias.at(-1)!))).filter((d) => d.origen === origen).map((d) => [d.dia, d]))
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

/** Más ancho que esto no es mirar de cerca: para eso está `series`. */
const MAX_DETALLE = 2 * DIA

/** Lo más antiguo que queda de un sistema, de ese origen. */
async function masAntiguo(ctx: Ctx, tabla: typeof crudo | typeof cubos | typeof crudoInversor | typeof cubosInversor, sistemaId: string, origen: Api.Lectura['origen'] | null, dias: number, puesto?: string): Promise<number | null> {
  if (origen === null) return null
  // Lo que ya toca borrar puede irse en cualquier momento.
  const [f] = await ctx.bd.select({ ts: tabla.ts }).from(tabla)
    .where(and(eq(tabla.sistemaId, sistemaId), eq(tabla.origen, origen), gte(tabla.ts, new Date(ctx.ahora().getTime() - dias * DIA)), 'puesto' in tabla ? eq(tabla.puesto, puesto!) : undefined)).orderBy(asc(tabla.ts)).limit(1)
  return f?.ts.getTime() ?? null
}

/** Con más hueco que esto entre dos lecturas, son dos ratos. */
const RITMO_LENTO = 2 * 60_000
/** Los ratos de los que quedan lecturas aunque ya sean viejas: los de alrededor de cada alerta. Salen de lo que hay, no de lo que debería. */
async function ratosGuardados(ctx: Ctx, s: Sistema, puesto: string | null, deAntes: boolean, origen: Api.Lectura['origen'] | null, desde: number, hasta: number): Promise<{ desde: number; hasta: number }[]> {
  if (origen === null || hasta <= desde || (!puesto && s.variosDesde && hasta > s.variosDesde.getTime())) return []
  const de = async (t: typeof crudo | typeof crudoInversor) => ((await ctx.bd.execute(sql`
    select min(ts) as desde, max(ts) as hasta from (
      select ts, count(*) filter (where hueco) over (order by ts) as grupo from (
        select ${t.ts} as ts, ${t.ts} - lag(${t.ts}) over (order by ${t.ts}) > ${`${RITMO_LENTO} milliseconds`}::interval as hueco from ${t}
        where ${and(eq(t.sistemaId, s.id), eq(t.origen, origen), gte(t.ts, new Date(desde)), lt(t.ts, new Date(hasta)), 'puesto' in t ? eq(t.puesto, puesto!) : undefined)}
      ) a
    ) b group by grupo order by 1`)) as unknown as { rows: { desde: string; hasta: string }[] }).rows
  const filas = puesto ? [...(deAntes ? await de(crudo) : []), ...await de(crudoInversor)] : await de(crudo)
  return filas.map((f) => ({ desde: new Date(f.desde).getTime(), hasta: new Date(f.hasta).getTime() })).filter((r) => r.hasta > r.desde)
}

const elPrimero = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.min(a, b))

/** Un rato de cerca: las lecturas tal como llegaron y, donde ya no queden, las medias de cinco minutos. */
export async function detalle(ctx: Ctx, s: Sistema, rol: Api.Rol, q: { claves: string; desde: string; hasta?: string; puntos: number; inversor?: string }): Promise<Api.DetalleSeries> {
  const puesto = q.inversor ? await puestoDe(ctx, s.id, q.inversor) : null, deAntes = puesto !== null && s.historiaDe === puesto
  const zona = s.zonaHoraria, ahora = ctx.ahora().getTime()
  const claves = [...new Set(q.claves.split(',').map((k) => k.trim()).filter(Boolean))]
  if (!claves.length || claves.length > 8) throw new ErrorHttp(400, 'demasiadas_claves', 'De 1 a 8 parámetros a la vez.')
  const desde = instante(q.desde, zona, false), hasta = Math.min(q.hasta ? instante(q.hasta, zona, true) : ahora, ahora)
  if (!(desde < hasta)) throw new ErrorHttp(400, 'rango_invalido', 'El rango termina antes de empezar.')
  if (hasta - desde > MAX_DETALLE) throw new ErrorHttp(400, 'rango_largo', 'Como mucho 48 horas.')

  const { retencionCrudoDias, retencionCubosDias } = ctx.config
  const origen = await origenActual(ctx, s.id)
  const [disponibles, lecturasDesde, tramosDesde, [u]] = await Promise.all([
    disponiblesDe(ctx, s.id, rol, puesto),
    // Lo del que hubo primero empieza en las tablas del sistema.
    !puesto ? masAntiguo(ctx, crudo, s.id, origen, retencionCrudoDias) : elPrimero(await masAntiguo(ctx, crudoInversor, s.id, origen, retencionCrudoDias, puesto), deAntes ? await masAntiguo(ctx, crudo, s.id, origen, retencionCrudoDias) : null),
    !puesto ? masAntiguo(ctx, cubos, s.id, origen, retencionCubosDias) : elPrimero(await masAntiguo(ctx, cubosInversor, s.id, origen, retencionCubosDias, puesto), deAntes ? await masAntiguo(ctx, cubos, s.id, origen, retencionCubosDias) : null),
    ultimoDe(ctx, s.id, puesto),
  ])
  const pedidas = claves.filter((k) => visible(k, rol))
  const rejilla = inicioDia(diaLocal(new Date(desde), zona), zona).getTime()
  // Desde donde empieza su primer tramo, para que no salga a medias.
  const paso = pasoPara(hasta - desde, q.puntos) * 1000
  const primero = rejilla + Math.floor((desde - rejilla) / paso) * paso
  // Si de parte del rango ya solo quedan medias, van las medias en todo: mezcladas, el pico de un lado parecería de los dos.
  // Menos alrededor de las alertas: ahí se conservan, y si cubren todo lo que hay de lo pedido, van ellas.
  const ratos = lecturasDesde === null || desde < lecturasDesde ? await ratosGuardados(ctx, s, puesto, deAntes, origen, desde, Math.min(hasta, lecturasDesde ?? hasta)) : []
  const cubre = (ts: number) => ts >= (lecturasDesde ?? Infinity) - CUBO_MS || ratos.some((r) => ts > r.desde - CUBO_MS && ts <= r.hasta)
  const enUno = ratos.length > 0 && (await tramosEntre(ctx, s.id, puesto, new Date(desde), new Date(hasta))).every((c) => c.origen !== origen || cubre(c.ts.getTime()))
  const enteras = (enUno || lecturasDesde !== null && (tramosDesde === null || Math.max(desde, tramosDesde) >= Math.floor(lecturasDesde / CUBO_MS) * CUBO_MS))
    // Con varios inversores, lo de la planta es una suma por tramos: no hay lecturas suyas.
    && !(!puesto && s.variosDesde && hasta > s.variosDesde.getTime())

  const leidas = new Map<string, Muestra[]>(pedidas.map((k) => [k, []]))
  if (origen !== null && pedidas.length && enteras) {
    const de = (t: typeof crudo | typeof crudoInversor, fin: number) => ctx.bd.select({ ts: t.ts, v: sql<unknown[]>`jsonb_build_array(${sql.join(pedidas.map((k) => sql`${t.valores} -> ${k}::text`), sql`, `)})` }).from(t)
      .where(and(eq(t.sistemaId, s.id), eq(t.origen, origen), gte(t.ts, new Date(primero)), lt(t.ts, new Date(fin)), 'puesto' in t ? eq(t.puesto, puesto!) : undefined)).orderBy(asc(t.ts))
    const filas = !puesto ? await de(crudo, hasta) : [...(deAntes ? await de(crudo, Math.min(hasta, s.variosDesde?.getTime() ?? hasta)) : []), ...await de(crudoInversor, hasta)]
    for (const f of filas) {
      pedidas.forEach((k, i) => {
        const v = f.v[i]
        // En un apagón no hay tensión que medir. Y lo que esa lectura no trae no es un hueco: hay cosas que se leen más despacio.
        if (typeof v === 'number') leidas.get(k)!.push({ t: f.ts.getTime(), v: k === 'red.tension' && v < SIN_CALLE_V ? null : v })
      })
    }
  } else if (origen !== null && pedidas.length) {
    for (const c of await tramosEntre(ctx, s.id, puesto, new Date(primero), new Date(hasta))) {
      if (c.origen !== origen) continue
      for (const k of pedidas) {
        const v = valorDe(c, k)
        if (v !== null || (k === 'red.tension' && c.tension !== null)) leidas.get(k)!.push({ t: c.ts.getTime(), v })
      }
    }
  }

  const fecha = (t: number | null) => (t === null ? null : new Date(t).toISOString())
  return {
    desde: new Date(desde).toISOString(), hasta: new Date(hasta).toISOString(), origen, fuente: enteras || tramosDesde === null ? 'lecturas' : 'tramos',
    guardado: { lecturas: { dias: retencionCrudoDias, desde: fecha(lecturasDesde), ...(ratos.length && { ratos: ratos.map((r) => ({ desde: fecha(r.desde)!, hasta: fecha(r.hasta)! })) }) }, tramos: { dias: retencionCubosDias, desde: fecha(tramosDesde) } },
    series: claves.map((k): Api.SerieDetalle => {
      const m = metricaDe(k)
      if (!m || !visible(k, rol)) return { clave: k, etiqueta: m?.etiqueta ?? k, unidad: m?.unidad ?? null, motivo: m ? 'sin_permiso' : 'sin_medida', pasoS: null, agrupada: false, t: [], valores: [], min: null, max: null }
      const { etiqueta, unidad } = etiquetaDe(k)
      const c = curva(leidas.get(k)!, { desde, hasta, rejilla, tope: q.puntos, ritmoS: enteras ? u?.ritmo ?? 10 : CUBO_MS / 1000, contador: k.startsWith('energia.') })
      return { clave: k, etiqueta, unidad, motivo: c.t.length ? null : disponibles.some((d) => d.clave === k) ? 'sin_datos' : 'sin_medida', ...c }
    }),
  }
}

/** Energía de cada hora de cada día. Una hora con menos de tres cuartos de sus tramos es un hueco. */
/** Un día corriente de la casa: lo que gasta a cada hora, de media, y de dónde sale. Hoy no entra: va a medias. */
export async function relojCasa(ctx: Ctx, s: Sistema, dias: number): Promise<Api.RelojCasa> {
  const zona = s.zonaHoraria, hasta = sumarDias(diaLocal(ctx.ahora(), zona), -1), desde = sumarDias(hasta, 1 - dias)
  const origen = await origenActual(ctx, s.id)
  const inicios = rangoDias(desde, sumarDias(hasta, 1)).map((d) => inicioDia(d, zona).getTime())
  const filas = origen === null ? [] : await ctx.bd.select({ ts: cubos.ts, pv: cubos.pv, carga: cubos.carga, red: cubos.red, bateria: cubos.bateria, generador: cubos.generador }).from(cubos)
    .where(and(eq(cubos.sistemaId, s.id), eq(cubos.origen, origen), gte(cubos.ts, new Date(inicios[0]!)), lt(cubos.ts, new Date(inicios.at(-1)!)), isNotNull(cubos.carga))).orderBy(asc(cubos.ts))
  const horas = Array.from({ length: 24 }, () => ({ n: 0, w: 0, conOrigen: 0, solar: 0, bateria: 0, red: 0, generador: 0, sinOrigen: 0 }))
  const conDatos = new Set<number>()
  let i = 0
  for (const c of filas) {
    while (c.ts.getTime() >= inicios[i + 1]!) i++
    conDatos.add(i)
    const x = horas[Math.min(23, Math.floor((c.ts.getTime() - inicios[i]!) / HORA))]!, r = repartir(c)
    x.n++
    x.w += Math.max(0, c.carga!)
    if (!r) continue
    x.conOrigen++
    x.solar += r.solar; x.bateria += r.bateria; x.red += r.red; x.generador += r.generador ?? 0; x.sinOrigen += r.sinOrigen ?? 0
  }
  return {
    desde, hasta, origen: filas.length ? origen : null, dias: conDatos.size,
    horas: horas.map((x, hora) => {
      const kwh = x.n ? x.w / x.n / 1000 : null, suma = x.solar + x.bateria + x.red + x.generador + x.sinOrigen
      // Las partes se ajustan al total: suman lo que dice `kwh` aunque a algún tramo le falte de dónde salió.
      const parte = (v: number) => redondo(suma > 0 ? (v / suma) * kwh! : 0, 3)
      return { hora, kwh: kwh === null ? null : redondo(kwh, 3), origenConsumo: x.conOrigen ? { solar: parte(x.solar), bateria: parte(x.bateria), red: parte(x.red), ...(x.generador > 0 && { generador: parte(x.generador) }), ...(x.sinOrigen > 0 && { sinOrigen: parte(x.sinOrigen) }) } : null }
    }),
  }
}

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
