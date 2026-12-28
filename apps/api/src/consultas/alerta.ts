/**
 * Una alerta por dentro: lo que significa con sus propios números (`dominio/explica.ts`), la curva que lo prueba y las otras
 * veces. Y todo lo que le pasó al sistema en un rato, por carriles. Lo que no se puede saber no se dice.
 */
import { and, asc, count, desc, eq, gte, inArray, isNull, lt, lte, ne, notInArray, or, sql, type Column } from 'drizzle-orm'
import { z } from 'zod'
import { Api } from '@electsun/contratos'
import { alertas, avisosLeidos, crudo, crudoInversor, cubos, linkCortes, visitas, type Oculta } from '../bd/esquema.ts'
import { abiertos, alertaApi, episodiosDe, leToca, nombresDeInversores, REGLAS, SIN_COMUNICACION, SIN_CORRIENTE, sinSello, type Alerta } from '../alertas.ts'
import { noExiste, type Ctx } from '../contexto.ts'
import { enElBreaker, propuesta } from '../dominio/acometida.ts'
import { entradasDe, GOLPE_CALLE } from '../dominio/entradas.ts'
import { carrilDe, explicacionDe, explicar, llenar, type Clave, type Huecos } from '../dominio/explica.ts'
import { GOLPE, saltoEntre } from '../dominio/golpe.ts'
import { RATOS } from '../dominio/ratos.ts'
import { RUIDO_W, SIN_CALLE_V } from '../dominio/situacion.ts'
import { aLas, diaLocal, fechaCorta, hora12 } from '../dominio/tiempo.ts'
import { cuandoFue } from './agenda.ts'
import { deVisita } from './casos.ts'
import { perfilDe } from './equipos.ts'
import { deCotizaciones, duracionDe, NOMBRE_VISITA, PARPADEO_MS, visibles } from './hechos.ts'
import { origenActual } from './historia.ts'
import { plantaDe, puestoDe } from './planta.ts'
import { detalle, disponiblesDe, series } from './series.ts'
import { momentoDe } from './situacion.ts'
import type { Quien, Sistema } from './sistemas.ts'

const MIN = 60_000, HORA = 60 * MIN, DIA = 24 * HORA
const PESO = { info: 1, aviso: 2, critica: 3 } as const
/** Las tensiones de la red: la de siempre y las de las demás fases. */
const TENSION_RED = /^red(\.\d+)?\.tension$/

// ── Quitarla de las vistas previas ──
/** A cuántos les pasa ahora. De la inestabilidad de la red, si el inversor se desconectó después. */
const cuantos = (a: Pick<Alerta, 'afectados' | 'strings' | 'golpe'>) =>
  (abiertos(a)?.length ?? 0) + (a.strings?.length ?? 0) + (a.golpe?.soltado ? 1 : 0)
export const comoEsta = (a: Pick<Alerta, 'veces' | 'gravedad' | 'afectados' | 'strings' | 'golpe'>): Oculta => ({ veces: a.veces, gravedad: a.gravedad, cuantos: cuantos(a) })
/** Sigue oculta mientras no se haya repetido ni empeorado desde que la quitó. */
export function sigueOculta(o: Oculta | null | undefined, a: Parameters<typeof comoEsta>[0]): boolean {
  return !!o && o.veces >= a.veces && PESO[o.gravedad] >= PESO[a.gravedad] && o.cuantos >= cuantos(a)
}
/** De estas alertas, las que esa cuenta tiene ocultas. */
export async function ocultasDe(ctx: Ctx, usuarioId: string, A: Alerta[]): Promise<Set<string>> {
  if (!A.length) return new Set()
  const filas = await ctx.bd.select({ id: avisosLeidos.alertaId, oculta: avisosLeidos.oculta }).from(avisosLeidos)
    .where(and(eq(avisosLeidos.usuarioId, usuarioId), inArray(avisosLeidos.alertaId, A.map((a) => a.id)), sql`${avisosLeidos.oculta} is not null`))
  const de = new Map(filas.map((f) => [f.id, f.oculta]))
  return new Set(A.filter((a) => sigueOculta(de.get(a.id), a)).map((a) => a.id))
}

// ── Los números ──
const uno = (v: number) => v.toFixed(1)
const entero = (v: number) => String(Math.round(v))
const kw = (w: number) => (w / 1000).toFixed(w >= 10_000 ? 0 : 1)
/** Uno o dos por su nombre, y hasta tres; más, cuántos son. */
const juntos = (L: string[], que: string) => (!L.length ? null : L.length > 3 ? `${L.length} ${que}` : L.length === 1 ? L[0]! : `${L.slice(0, -1).join(', ')} y ${L.at(-1)}`)
export function enTiempo(ms: number): string {
  const min = Math.round(ms / MIN)
  if (min < 1) return 'menos de un minuto'
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  if (h < 48) return min % 60 ? `${h} h ${min % 60} min` : `${h} h`
  return `${Math.round(h / 24)} días`
}

interface Punto { t: number; v: number }
/** Los puntos de una serie con su hora. `extremo`: de una agrupada, lo más bajo o lo más alto de cada tramo. */
const puntosDe = (p: Api.PruebaAlerta | null, clave: string, que: 'valores' | 'minimos' | 'maximos' = 'valores'): Punto[] => {
  const s = p?.series.find((x) => x.clave === clave), V = s?.[que] ?? s?.valores, t0 = p ? Date.parse(p.desde) : 0
  return !s ? [] : s.t.flatMap((t, i) => { const v = V![i]; return typeof v === 'number' ? [{ t: t0 + t * 1000, v }] : [] })
}
const elMayor = (P: Punto[]) => P.reduce<Punto | null>((a, b) => (!a || b.v > a.v ? b : a), null)
const elMenor = (P: Punto[]) => P.reduce<Punto | null>((a, b) => (!a || b.v < a.v ? b : a), null)
const media = (P: Punto[]) => (P.length ? P.reduce((s, x) => s + x.v, 0) / P.length : null)

/** Cuánto se enseña antes y después. */
const margen = (dura: number) => (dura <= 2 * MIN ? 5 * MIN : dura <= 20 * MIN ? 10 * MIN : Math.min(6 * HORA, Math.max(15 * MIN, dura / 4)))

/** Las claves de esta alerta: de los strings, primero la entrada que falla y luego las demás. */
async function clavesDe(ctx: Ctx, s: Sistema, a: Alerta, claves: readonly Clave[], inversorId: string | null) {
  const deStrings = claves.find((k) => k.startsWith('strings.'))
  if (!deStrings) return { claves: [...claves] as string[], malas: new Set<string>(), nombres: new Map<string, string>() }
  const medida = deStrings.slice(8), suyos = new Set(a.afectados?.find((x) => x.inversorId === inversorId)?.strings.map((x) => x.id))
  const E = entradasDe(await perfilDe(ctx, s.id)).filter((e) => !inversorId || e.inversorId === null || e.inversorId === inversorId)
  const falla = (e: (typeof E)[number]) => (a.afectados ? e.ids.some((id) => suyos.has(id)) : e.nombre.split(' y ').some((n) => a.strings?.includes(n)))
  const en = (L: typeof E) => L.map((e) => `pv.${e.mppt}.${medida}`), malas = en(E.filter(falla))
  return { claves: [...malas, ...en(E.filter((e) => !falla(e)))].slice(0, 4), malas: new Set(malas), nombres: new Map(E.map((e) => [`pv.${e.mppt}.${medida}`, e.nombre])) }
}

/** La curva, con lo más fino que quede de ese rato. */
async function curvaDe(ctx: Ctx, s: Sistema, rol: Api.Rol, claves: string[], desde: number, hasta: number, inversor: string | undefined): Promise<Pick<Api.PruebaAlerta, 'fuente' | 'cadaMin' | 'series' | 'desde' | 'hasta'>> {
  const q = { claves: claves.join(','), desde: new Date(desde).toISOString(), hasta: new Date(hasta).toISOString(), ...(inversor && { inversor }) }
  const nada = { desde: q.desde, hasta: q.hasta, fuente: null, cadaMin: null, series: [] }
  if (hasta - desde <= 2 * DIA) {
    const d = await detalle(ctx, s, rol, { ...q, puntos: 400 }), con = d.series.filter((x) => x.t.length)
    return !con.length ? nada : { desde: d.desde, hasta: d.hasta, fuente: d.fuente === 'lecturas' ? 'lecturas' : 'medias', cadaMin: d.fuente === 'lecturas' ? null : 5, series: con }
  }
  const d = await series(ctx, s, rol, q), t0 = Date.parse(d.desde), T = d.ts.map((t) => Math.max(0, (Date.parse(t) - t0) / 1000))
  const con = d.series.filter((x) => x.valores.some((v) => v !== null)).map((x): Api.SerieDetalle => ({ clave: x.clave, etiqueta: x.etiqueta, unidad: x.unidad, motivo: null, pasoS: d.intervaloMin * 60, agrupada: true, t: T, valores: x.valores, min: x.min, max: x.max }))
  return !con.length ? nada : { desde: d.desde, hasta: d.hasta, fuente: 'medias', cadaMin: d.intervaloMin, series: con }
}

/** Lo que se da por normal en esa red: lo anotado o, sin anotar, lo que sugiere lo medido. */
function bandaDe(s: Sistema, P: Punto[]): Api.PruebaAlerta['banda'] {
  const V = P.map((x) => x.v).sort((a, b) => a - b), mide = V[Math.floor(V.length / 2)]
  if (mide === undefined) return null
  const anotada = s.red?.origen === 'anotada' ? s.red : null, red = anotada ?? propuesta(mide, null)
  const rangos = (enElBreaker(red && { ...red, origen: 'anotada' }, (c) => deVisita(c).esperado) ?? []).flatMap(({ esperado: { min, max } }) => (min === null || max === null ? [] : [{ min, max }]))
  // De dos tensiones de servicio, la que mide este equipo.
  const cerca = rangos.sort((a, b) => Math.abs(mide - (a.min + a.max) / 2) - Math.abs(mide - (b.min + b.max) / 2))[0]
  return cerca && Math.abs(mide - (cerca.min + cerca.max) / 2) < mide * 0.35 ? { ...cerca, estimada: !anotada } : null
}

/** Las dos lecturas entre las que saltó la tensión, si aún se conservan. */
async function elSalto(ctx: Ctx, s: Sistema, a: Alerta, puesto: string | null): Promise<{ clave: string; antes: Punto; despues: Punto } | null> {
  const t = puesto ? crudoInversor : crudo, origen = await origenActual(ctx, s.id)
  if (origen === null || !a.golpe) return null
  const desde = new Date(a.desde.getTime() - GOLPE.huecoMs), hasta = new Date(Math.min(a.hasta!.getTime(), a.desde.getTime() + 2 * HORA) + GOLPE.huecoMs)
  const filas = await ctx.bd.select({ ts: t.ts, valores: t.valores }).from(t)
    .where(and(eq(t.sistemaId, s.id), eq(t.origen, origen), gte(t.ts, desde), lte(t.ts, hasta), puesto ? eq(crudoInversor.puesto, puesto) : undefined)).orderBy(asc(t.ts)).limit(3000)
  const previas = new Map<string, [number | string, number]>()
  let mejor: { clave: string; antes: Punto; despues: Punto; v: number } | null = null
  for (const f of filas) {
    const ts = f.ts.getTime(), antes = Object.fromEntries([...previas].filter(([, [, x]]) => ts - x <= GOLPE.huecoMs).map(([k, [v]]) => [k, v])), v = saltoEntre(antes, f.valores)
    if (v !== null && (!mejor || Math.abs(v - a.golpe.mayorV) < Math.abs(mejor.v - a.golpe.mayorV))) {
      const [clave] = Object.keys(f.valores).filter((k) => TENSION_RED.test(k) && typeof antes[k] === 'number').sort((x, y) => Math.abs(Number(f.valores[y]) - Number(antes[y])) - Math.abs(Number(f.valores[x]) - Number(antes[x])))
      if (clave) mejor = { clave, v, antes: { t: previas.get(clave)![1], v: Number(antes[clave]) }, despues: { t: ts, v: Number(f.valores[clave]) } }
    }
    for (const [k, x] of Object.entries(f.valores)) previas.set(k, [x, ts])
  }
  // Otro salto que no es el que se apuntó no lo prueba.
  return mejor && Math.abs(mejor.v - a.golpe.mayorV) < 0.15 ? mejor : null
}

/** Qué equipo habla, cuando el aviso es suyo. */
const quienHabla = (a: Alerta, nombres: string | null) => nombres ?? (a.clase === 'bateria' ? 'La batería' : 'El inversor')

export async function fichaAlerta(ctx: Ctx, u: Quien, s: Sistema, alertaId: string): Promise<Api.FichaAlerta> {
  // Viene de una dirección: puede ser cualquier cosa.
  if (!z.uuid().safeParse(alertaId).success) throw noExiste()
  const [a] = await ctx.bd.select().from(alertas).where(and(eq(alertas.id, alertaId), eq(alertas.sistemaId, s.id)))
  // La que no es suya, o la que es solo de la casa: como si no existiera.
  if (!a || !leToca(a, u.rol, ctx.funciones.apagadas)) throw noExiste()
  const zona = s.zonaHoraria, ahora = ctx.ahora().getTime(), rol = u.rol, x = explicacionDe(a), cliente = rol === 'cliente'
  const [momento, planta, ocultas] = await Promise.all([momentoDe(ctx, s.id), plantaDe(ctx, s.id), ocultasDe(ctx, u.id, [a])])
  const alerta = { ...alertaApi(a, rol, momento), ...(ocultas.has(a.id) && { oculta: true as const }) }

  // Con varios inversores, la curva es la de uno: del que habla la alerta, o del que lleva la pinza si va de la red.
  const varios = planta.inversores.length > 1, carril = carrilDe(a)
  const suyo = !varios ? null : (abiertos(a)?.[0] ?? a.afectados?.[0])?.inversorId ?? (carril === 'red' ? planta.inversores.find((i) => i.conPinza)?.id ?? null : null)
  const inversorId = suyo && planta.inversores.some((i) => i.id === suyo) ? suyo : null, puesto = inversorId ? await puestoDe(ctx, s.id, inversorId) : null
  const d0 = a.desde.getTime(), h0 = a.hasta?.getTime() ?? ahora, M = margen(h0 - d0)

  let prueba: Api.PruebaAlerta | null = null, malas = new Set<string>()
  if (x.claves.length) {
    const quiere = await clavesDe(ctx, s, a, x.claves, inversorId), hay = new Set((await disponiblesDe(ctx, s.id, rol, puesto)).map((k) => k.clave))
    malas = quiere.malas
    const claves = quiere.claves.filter((k) => hay.has(k)), desde = d0 - M, hasta = Math.min(h0 + M, ahora)
    const c = claves.length ? await curvaDe(ctx, s, rol, claves, Math.max(desde, hasta - 400 * DIA), hasta, inversorId ?? undefined) : null
    // Un string se llama como en la ficha, no por su entrada.
    for (const q of c?.series ?? []) q.etiqueta = quiere.nombres.get(q.clave) ?? q.etiqueta
    prueba = {
      desde: new Date(desde).toISOString(), hasta: new Date(hasta).toISOString(), fuente: null, cadaMin: null, series: [], ...c, malas: claves.filter((k) => malas.has(k)),
      inversor: inversorId ? nombresDeInversores(planta).find((i) => i.inversorId === inversorId)?.nombre ?? null : null, banda: null, limite: null, puntos: [],
    }
  }
  const dentro = (P: Punto[]) => { const holgura = (prueba?.cadaMin ?? 0) * MIN; return P.filter((p) => p.t >= d0 - holgura && p.t <= h0) }
  const marca = (clave: string, p: Punto | null | undefined) => { if (p && prueba) prueba.puntos.push({ clave, ts: new Date(p.t).toISOString(), valor: p.v }) }
  const valores: NonNullable<Api.FichaAlerta['tecnico']>['valores'] = []
  const exacto = (que: string, valor: string | null) => { if (valor !== null) valores.push({ que, valor }) }
  const aLaHora = (t: number) => { const f = new Date(t); return `${fechaCorta(diaLocal(f, zona))}, ${segundos(f, zona)}` }
  exacto('Empezó', aLaHora(d0))
  if (a.hasta) exacto('Terminó', aLaHora(h0))

  const h: Huecos = { hay: a.hasta ? 'Había' : 'Hay', esta: a.hasta ? 'estaba' : 'está', iba: a.hasta ? 'iba' : 'va', equipo: null }
  const lugar = Api.LUGAR[s.escena][cliente ? 'suyo' : 'del']
  h.sitio = lugar[0]!.toUpperCase() + lugar.slice(1)
  h.sitioMin = lugar

  // ── La red ──
  // Cada tensión con lo suyo: entre líneas pueden ser 240 V y a neutro 120. Se habla de una: la que saltó o, si no, la que se salió.
  const par = a.codigo === GOLPE_CALLE ? await elSalto(ctx, s, a, puesto) : null
  const lineas = x.claves.filter((k) => TENSION_RED.test(k)).flatMap((clave) => {
    const P = puntosDe(prueba, clave), b = bandaDe(s, P), bajo = elMenor(dentro(puntosDe(prueba, clave, 'minimos'))), alto = elMayor(dentro(puntosDe(prueba, clave, 'maximos')))
    return P.length ? [{ clave, b, bajo, alto, sale: !!b && (!!bajo && bajo.v < b.min || !!alto && alto.v > b.max) }] : []
  })
  const linea = par ? lineas.find((q) => q.clave === par.clave) : lineas.find((q) => q.sale) ?? lineas[0], b = linea?.b, bajo = linea?.bajo, alto = linea?.alto, ap = b?.estimada ? '≈' : ''
  if (prueba) prueba.banda = b ?? null
  if (bajo && alto) {
    h.bajo = uno(bajo.v)
    h.alto = uno(alto.v)
    exacto('Tensión de la red', `${uno(bajo.v)} a ${uno(alto.v)} V`)
  }
  const rango = b && { min: `${ap}${entero(b.min)}`, max: `${ap}${entero(b.max)}` }, fuera = (v: number) => !!b && (v < b.min || v > b.max)
  if (a.codigo === GOLPE_CALLE && a.golpe) {
    const g = a.golpe
    h.salto = uno(g.mayorV)
    h.saltos = g.saltos > 1 ? String(g.saltos) : null
    h.dura = enTiempo(h0 - d0)
    exacto('Saltos', String(g.saltos))
    exacto('El mayor', `${uno(g.mayorV)} V`)
    if (par) {
      h.antes = uno(par.antes.v)
      h.despues = uno(par.despues.v)
      h.subio = par.despues.v > par.antes.v ? 'subió' : 'bajó'
      marca(par.clave, par.antes)
      marca(par.clave, par.despues)
      exacto('Antes', `${uno(par.antes.v)} V · ${segundos(new Date(par.antes.t), zona)}`)
      exacto('Después', `${uno(par.despues.v)} V · ${segundos(new Date(par.despues.t), zona)}`)
    }
    const vistos = [bajo?.v, alto?.v, par?.antes.v, par?.despues.v].filter((v) => v !== undefined)
    if (rango && vistos.length) Object.assign(h, vistos.some(fuera) ? { fueraMin: rango.min, fueraMax: rango.max } : rango)
    if (g.soltado) {
      h.soltadoHora = aLas(new Date(g.soltado.ts), zona)
      h.soltado = g.soltado.sinLuz ? 'se cortó la red' : 'el inversor se desconectó de la red'
    }
  } else if (a.asunto === 'voltaje_calle' && bajo && alto) {
    const lejos = !b ? null : b.min - bajo.v > alto.v - b.max ? bajo : alto
    if (rango && lejos && fuera(lejos.v)) {
      Object.assign(h, { extremo: uno(lejos.v), fueraMin: rango.min, fueraMax: rango.max })
      marca(linea!.clave, lejos)
    } else if (rango) Object.assign(h, rango)
  } else if (a.asunto === 'apagon') {
    // Lo último entero antes del corte: un tramo que ya lo pisa daría una media de los dos.
    const E = episodiosDe(a), ancho = (prueba?.cadaMin ?? 0) * MIN, antes = puntosDe(prueba, 'red.tension', 'maximos').filter((p) => p.t < d0 && p.t + ancho <= d0 && p.t >= d0 - 15 * MIN && p.v >= SIN_CALLE_V).at(-1)
    if (antes) {
      h.antes = entero(antes.v)
      marca('red.tension', antes)
    }
    if (E.length > 1) {
      h.veces = String(E.length)
      h.total = E.every((e) => e.hasta) ? enTiempo(E.reduce((t, e) => t + e.hasta!.getTime() - e.desde.getTime(), 0)) : null
    }
    // Siguió con energía si se leyó gasto durante el corte, y no una vez suelta.
    const enCorte = (p: Punto) => E.some((e) => p.t >= e.desde.getTime() + 30_000 && p.t < (e.hasta?.getTime() ?? ahora)), C = puntosDe(prueba, 'carga.potencia').filter(enCorte)
    if (!C.length || C.filter((p) => p.v > RUIDO_W).length < C.length * 0.9) h.sitio = null
  }

  // ── La batería y el calor ──
  const soc = puntosDe(prueba, 'bateria.soc')
  if (soc.length && carril !== 'inversor') {
    const de = soc.filter((p) => p.t <= d0 + MIN && p.t >= d0 - 15 * MIN).at(-1) ?? dentro(soc)[0], a2 = dentro(soc).at(-1)
    if (de && a2 && Math.round(de.v) > Math.round(a2.v)) {
      h.socAntes = entero(de.v)
      h.socDespues = entero(a2.v)
    }
  }
  if (a.asunto === 'bateria_baja') {
    const m = elMenor(dentro(puntosDe(prueba, 'bateria.soc', 'minimos'))), umbral = ctx.config.socBajo
    h.umbral = String(umbral)
    if (m) {
      // Con medias, lo más bajo pudo ser menos: por encima del aviso no se dice cuánto fue.
      if (m.v <= umbral || prueba?.fuente === 'lecturas') h.minimo = entero(m.v)
      marca('bateria.soc', m)
    }
    if (prueba) prueba.limite = { valor: umbral, nombre: `Se avisa a ${umbral} %` }
  }
  const regla = REGLAS.find((r) => r.codigo === a.asunto)
  if (regla) {
    const m = elMayor(dentro(puntosDe(prueba, regla.clave, 'maximos')))
    Object.assign(h, { umbral: String(regla.abre), cierra: String(regla.cierra) })
    // Con medias, el pico pudo no llegar: entonces no se dice cuánto fue.
    if (m && m.v >= regla.abre) h.maximo = uno(m.v)
    else if (m && prueba?.fuente === 'lecturas') h.maximoBajo = uno(m.v)
    marca(regla.clave, m)
    if (m) exacto('La más alta leída', `${uno(m.v)} °C · ${segundos(new Date(m.t), zona)}`)
    if (prueba) prueba.limite = { valor: regla.abre, nombre: `Se avisa a ${regla.abre} °C` }
  }

  // ── Los strings, los inversores y lo que diga el equipo ──
  const quienes = juntos((a.hasta ? a.afectados : abiertos(a))?.map((q) => q.nombre) ?? [], 'inversores')
  h.quienes = quienes
  h.equipo = quienHabla(a, quienes)
  h.strings = juntos(a.strings ?? [], 'strings')
  const plural = (a.strings?.length ?? a.afectados?.length ?? 1) > 1
  h.daba = a.hasta ? (plural ? 'daban' : 'daba') : plural ? 'dan' : 'da'
  const dif = Math.min(0, ...(a.afectados ?? []).map((q) => q.diferencia ?? 0))
  if (dif < 0) h.menos = `${(a.afectados?.length ?? 0) > 1 || (a.strings?.length ?? 0) > 1 ? 'hasta ' : ''}un ${Math.round(-dif * 100)} %`
  if (malas.size && x.claves.includes('strings.corriente')) {
    const otras = elMayor((prueba?.series ?? []).filter((q) => !malas.has(q.clave)).flatMap((q) => dentro(puntosDe(prueba, q.clave, 'maximos'))))
    if (otras && otras.v >= 1) h.otros = uno(otras.v)
  }
  h.fabricante = a.tecnico?.split(SIN_CORRIENTE)[0] || null
  if (a.asunto === 'falla_equipo' || a.asunto === 'aviso_equipo') {
    // Solo si de verdad cayeron al empezar: se dice lo que se leyó, no que fuera por eso.
    const pv = puntosDe(prueba, 'pv.potencia'), antes = media(pv.filter((p) => p.t < d0 && p.t >= d0 - 10 * MIN)), despues = media(pv.filter((p) => p.t >= d0 + MIN && p.t <= Math.min(h0, d0 + 10 * MIN)))
    if (antes !== null && despues !== null && antes >= 300 && despues < antes * 0.6) Object.assign(h, { pvAntes: kw(antes), pvDespues: kw(despues) })
  }
  if (a.asunto === 'sin_conexion' && a.hasta) {
    h.desdeHora = aLas(a.desde, zona)
    const [c] = await ctx.bd.select({ n: count(), tarde: sql<number>`count(*) filter (where ${cubos.tarde})` }).from(cubos)
      .where(and(eq(cubos.sistemaId, s.id), gte(cubos.ts, a.desde), lt(cubos.ts, new Date(h0 - 5 * MIN))))
    if (Number(c!.tarde)) h.luego = 'después'
    else if (!Number(c!.n)) h.sinLecturas = 'De ese rato no hay lecturas.'
  } else if (a.asunto === 'sin_conexion') h.desdeHora = aLas(a.desde, zona)
  h.propio = alerta.detalle || null

  // Dos tensiones de niveles distintos (la de línea y la de una fase) no caben en la misma curva sin aplastar el salto: quedan las del nivel de la que se habla.
  const nivel = (k: string) => { const P = puntosDe(prueba, k).map((p) => p.v).sort((p, q) => p - q); return P[Math.floor(P.length / 2)] ?? null }, suyoV = linea ? nivel(linea.clave) : null
  if (prueba && suyoV !== null) prueba.series = prueba.series.filter((q) => { const v = TENSION_RED.test(q.clave) ? nivel(q.clave) : null; return v === null || Math.abs(v - suyoV) <= 0.2 * Math.max(v, suyoV) })

  const dice = explicar(a, rol, h, !a.hasta)
  if (!dice) throw noExiste()
  // Lo que la alerta traía escrito, si no hay nada mejor que decir.
  const significa = dice.significa || alerta.detalle
  for (const q of prueba?.series ?? []) {
    if (q.min === null || q.max === null || q.clave.startsWith('red.') && q.clave.endsWith('tension')) continue
    exacto(q.etiqueta, `${ajustado(q.min)} a ${ajustado(q.max)}${q.unidad ? ` ${q.unidad}` : ''}`)
  }

  const mismas = and(eq(alertas.sistemaId, s.id), eq(alertas.codigo, a.codigo), ne(alertas.id, a.id), gte(alertas.desde, new Date(ahora - 365 * DIA)))
  const [[total], lista] = await Promise.all([
    ctx.bd.select({ n: count() }).from(alertas).where(mismas),
    ctx.bd.select({ id: alertas.id, desde: alertas.desde, hasta: alertas.hasta, gravedad: alertas.gravedad }).from(alertas).where(mismas).orderBy(desc(alertas.desde)).limit(60),
  ])
  return {
    sistema: { id: s.id, nombre: s.nombre, zona }, alerta, carril, veces: a.veces,
    episodios: episodiosDe(a).map((e) => ({ desde: e.desde.toISOString(), hasta: e.hasta?.toISOString() ?? null })),
    significa, hacer: dice.hacer, prueba,
    tecnico: cliente ? null : { regla: llenar(x.regla, { umbral: String(ctx.config.socBajo), ...h }) ?? x.regla, codigo: a.codigo, fabricante: sinSello(a.tecnico), valores },
    otras: { cuantas: Number(total!.n), lista: lista.map((r) => ({ id: r.id, desde: r.desde.toISOString(), hasta: r.hasta?.toISOString() ?? null, gravedad: r.gravedad })) },
  }
}
const ajustado = (v: number) => (Math.abs(v) >= 100 ? entero(v) : String(Math.round(v * 100) / 100))
/** «7:33:05 pm» */
function segundos(t: Date, zona: string): string {
  const [hora, parte] = hora12(t, zona).split(' ')
  return `${hora}:${String(t.getUTCSeconds()).padStart(2, '0')} ${parte}`
}

// ── Todo lo que le pasó, por carriles ──
export const MAX_EVENTOS = 2000

/** Un suceso con sus horas y por dónde va. `que`, lo demás: solo se pide de los que caben. */
interface Suceso {
  id: string; desde: Date; hasta: Date | null; abierto: boolean; carril: Api.Carril; gravedad: Api.Alerta['gravedad'] | null
  que: () => Pick<Api.Evento, 'titulo' | 'alertaId' | 'visitaId' | 'dato'>
}
/** Lo que vence no es algo que pasó: va con los papeles. */
const VENCE: readonly Api.Asunto[] = ['garantia', 'contrato']
const minimo = (c: Column, k: string) => sql<number | null>`min(case when jsonb_typeof(${c} -> ${k}) = 'number' then (${c} ->> ${k})::float end)`
const maximo = (c: Column, k: string) => sql<number | null>`max(case when jsonb_typeof(${c} -> ${k}) = 'number' then (${c} ->> ${k})::float end)`

/** Una de las veces que pasó algo: `clave` es la de su suceso, y `ultima`, si no volvió a pasar después dentro de la misma alerta. */
interface Vez { clave: string; a: Alerta; desde: Date; hasta: Date | null; ultima: boolean }

/**
 * El dato corto de cada vez. Los de la tensión, la batería y el calor salen de las lecturas de ese rato, con las mismas reglas que
 * la ficha: si no queda lo bastante para asegurarlo, no se dice. El cliente no recibe el texto del fabricante.
 */
async function datosCortos(ctx: Ctx, s: Sistema, rol: Api.Rol, veces: Vez[]): Promise<Map<string, string>> {
  const r = new Map<string, string>(), ahora = ctx.ahora(), umbral = ctx.config.socBajo
  const deLecturas = veces.filter(({ a }) => (a.asunto === 'voltaje_calle' && !a.golpe) || a.asunto === 'bateria_baja' || REGLAS.some((q) => q.codigo === a.asunto))
  const origen = deLecturas.length ? await origenActual(ctx, s.id) : null
  /** Los ratos de esas veces, como tabla: cada una mira solo sus lecturas. */
  const ratos = (V: Vez[]) => sql`jsonb_to_recordset(${JSON.stringify(V.map((v) => ({ clave: v.clave, desde: v.desde, hasta: v.hasta ?? ahora })))}::jsonb) as rato(clave text, desde timestamptz, hasta timestamptz)`, clave = sql<string>`rato.clave`
  const L = new Map(origen === null ? [] : (await ctx.bd.select({
    clave, v1: minimo(crudo.valores, 'red.tension'), V1: maximo(crudo.valores, 'red.tension'), v2: minimo(crudo.valores, 'red.2.tension'), V2: maximo(crudo.valores, 'red.2.tension'),
    v3: minimo(crudo.valores, 'red.3.tension'), V3: maximo(crudo.valores, 'red.3.tension'), soc: minimo(crudo.valores, 'bateria.soc'),
    bateria_caliente: maximo(crudo.valores, 'bateria.temperatura'), inversor_caliente: maximo(crudo.valores, 'inversor.temperatura'),
  }).from(ratos(deLecturas)).innerJoin(crudo, and(eq(crudo.sistemaId, s.id), eq(crudo.origen, origen), sql`${crudo.ts} between rato.desde and rato.hasta`)).groupBy(clave)).map((x) => [x.clave, x]))
  const bajas = deLecturas.filter(({ a }) => a.asunto === 'bateria_baja')
  const M = new Map(origen === null || !bajas.length ? [] : (await ctx.bd.select({ clave, soc: sql<number | null>`min(${cubos.soc})` })
    .from(ratos(bajas)).innerJoin(cubos, and(eq(cubos.sistemaId, s.id), eq(cubos.origen, origen), sql`${cubos.ts} between rato.desde and rato.hasta`)).groupBy(clave)).map((x) => [x.clave, x.soc]))

  for (const { clave: k, a, desde, hasta, ultima } of veces) {
    const x = L.get(k), di = (t: string | null | undefined) => { if (t) r.set(k, t) }
    // De una larga y vieja solo se guardan el principio y el final: ahí no se sabe hasta dónde llegó.
    const entera = (hasta ?? ahora).getTime() - desde.getTime() <= 2 * RATOS.dentroMs || ahora.getTime() - desde.getTime() < ctx.config.retencionCrudoDias * DIA
    const regla = REGLAS.find((q) => q.codigo === a.asunto)
    // Los saltos y lo que pierde un string se guardan una sola vez por alerta: son los de la última.
    if (a.golpe) di(!ultima ? null : a.golpe.saltos > 1 ? `${a.golpe.saltos} saltos, ${uno(a.golpe.mayorV)} V` : `saltó ${uno(a.golpe.mayorV)} V`)
    else if (a.asunto === 'voltaje_calle' && x && entera) {
      const Q = ([[x.v1, x.V1], [x.v2, x.V2], [x.v3, x.V3]] as const).flatMap(([bajo, alto]) => (bajo === null || alto === null ? [] : [{ bajo, alto, b: bandaDe(s, [{ t: 0, v: bajo }, { t: 0, v: alto }]) }]))
      const q = Q.find(({ bajo, alto, b }) => b && (bajo < b.min || alto > b.max)) ?? Q[0]
      if (q) di(uno(q.bajo) === uno(q.alto) ? `${uno(q.alto)} V` : `${uno(q.bajo)} a ${uno(q.alto)} V`)
    } else if (a.asunto === 'bateria_baja') {
      // Los cubos guardan medias de cinco minutos: lo que solo sale de ellos, o de un rato con huecos, no es el mínimo leído.
      const leido = x?.soc ?? null, media = M.get(k) ?? null, exacto = leido !== null && entera && (media === null || leido <= media), bajo = leido === null ? media : media === null ? leido : Math.min(leido, media)
      if (bajo !== null && (exacto || bajo <= umbral)) di(`bajó a ${exacto ? '' : '≈ '}${entero(bajo)} %`)
    } else if (regla) {
      const alto = x?.[a.asunto as 'bateria_caliente' | 'inversor_caliente'] ?? null
      if (alto !== null && alto >= regla.abre) di(`llegó a ${uno(alto)} °C`)
    } else if (rol !== 'cliente' && (a.asunto === 'falla_equipo' || a.asunto === 'aviso_equipo')) di(a.tecnico?.split(SIN_CORRIENTE)[0])
    else if (ultima && a.afectados?.some((q) => (q.diferencia ?? 0) < 0)) di(`${Math.round(-Math.min(...a.afectados.map((q) => q.diferencia ?? 0)) * 100)} % menos`)
  }
  return r
}

/** Todo lo de un sistema que esa cuenta puede ver, sin orden. `entre`: solo lo que toca ese rato. */
async function sucesosDe(ctx: Ctx, u: Quien, s: Sistema, papeles: boolean, entre?: { desde: Date; hasta: Date }) {
  const rol = u.rol, E: Suceso[] = [], pon = (e: Suceso) => { if (!entre || (e.desde < entre.hasta && (e.hasta ? e.hasta >= entre.desde : e.abierto || e.desde >= entre.desde))) E.push(e) }

  // De todas, solo sus horas: una alerta vieja pudo repetirse hoy, así que el tope va por cada vez y no por cuándo empezó.
  const [momento, horas, cortes, suyas, dinero] = await Promise.all([
    momentoDe(ctx, s.id),
    ctx.bd.select({ id: alertas.id, codigo: alertas.codigo, clase: alertas.clase, asunto: alertas.asunto, gravedad: alertas.gravedad, desde: alertas.desde, hasta: alertas.hasta, episodios: alertas.episodios }).from(alertas)
      .where(and(eq(alertas.sistemaId, s.id), papeles ? undefined : notInArray(alertas.asunto, [...VENCE]), entre && lt(alertas.desde, entre.hasta), entre && or(isNull(alertas.hasta), gte(alertas.hasta, entre.desde)))),
    ctx.bd.select({ linkId: linkCortes.linkId, desde: linkCortes.desde, hasta: linkCortes.hasta }).from(linkCortes)
      .where(and(eq(linkCortes.sistemaId, s.id), entre && lt(linkCortes.desde, entre.hasta), entre && or(isNull(linkCortes.hasta), gte(linkCortes.hasta, entre.desde)))),
    ctx.bd.select().from(visitas).where(eq(visitas.sistemaId, s.id)),
    papeles ? deCotizaciones(ctx, u, s) : [],
  ])
  const enteras = new Map<string, Alerta>(), datos = new Map<string, string>(), ratos = new Map<string, Omit<Vez, 'clave' | 'a'>>()
  for (const { id, ...a } of horas) {
    if (!leToca(a, rol, ctx.funciones.apagadas)) continue
    const vence = VENCE.includes(a.asunto), de = { carril: vence ? 'papeles' as const : carrilDe(a), gravedad: a.gravedad }
    const que = () => {
      const x = enteras.get(id)!, api = alertaApi({ ...x, veces: 1 }, rol, momento)
      return { titulo: x.asunto === 'apagon' ? 'Corte de red' : api.titulo, alertaId: id, visitaId: null, dato: vence ? api.detalle || null : null }
    }
    // Lo que vence es de un día: el aviso sigue abierto, pero no está pasando nada.
    if (vence) pon({ id: `alerta:${id}:0`, desde: a.desde, hasta: null, abierto: false, ...de, que })
    // Cada vez que pasó, en su sitio.
    else episodiosDe(a).forEach((e, i, E) => { const clave = `alerta:${id}:${i}`; ratos.set(clave, { ...e, ultima: i === E.length - 1 }); pon({ id: clave, ...e, abierto: !e.hasta, ...de, que: () => ({ ...que(), dato: datos.get(clave) ?? null }) }) })
  }
  // El silencio que ya cuenta su alerta no se pinta dos veces.
  const callado = horas.filter((a) => a.codigo === SIN_COMUNICACION).flatMap(episodiosDe)
  for (const c of cortes) {
    const h = c.hasta ?? ctx.ahora()
    if (h.getTime() - c.desde.getTime() < PARPADEO_MS || callado.some((e) => e.desde < h && (e.hasta ?? ctx.ahora()) > c.desde)) continue
    pon({ id: `corte_link:${c.linkId}:${c.desde.getTime()}`, desde: c.desde, hasta: c.hasta, abierto: !c.hasta, carril: 'conexion', gravedad: 'info', que: () => ({ titulo: 'El monitoreo se quedó sin conexión', alertaId: null, visitaId: null, dato: null }) })
  }
  for (const v of visibles(suyas, rol)) {
    const dura = duracionDe(v), cuando = dura ? v.empezada! : cuandoFue(v), de = { gravedad: null, abierto: false }, suya = { alertaId: null, visitaId: v.id }, salud = v.estado === 'cerrada' ? v.salud : v.saludCalculada?.puntaje ?? null
    pon({ id: `visita:${v.id}`, desde: cuando, hasta: dura ? new Date(cuando.getTime() + dura * MIN) : null, carril: 'visitas', ...de, que: () => ({ titulo: NOMBRE_VISITA[v.tipo], ...suya, dato: salud === null ? null : `Salud ${salud}` }) })
    // La nota del cambio es de la casa.
    v.cambios.forEach((c, i) => pon({ id: `cambio:${v.id}:${c.id ?? i}`, desde: cuando, hasta: null, carril: 'cambios', ...de, que: () => ({ titulo: c.descripcion, ...suya, dato: (rol !== 'cliente' && c.nota) || null }) }))
  }
  for (const c of dinero) pon({ id: c.id, desde: new Date(c.ts), hasta: null, abierto: false, carril: 'papeles', gravedad: null, que: () => ({ titulo: c.titulo, alertaId: null, visitaId: null, dato: c.detalle }) })
  /** Lo que hace falta para `que`, de las alertas que se vayan a decir. */
  const llena = async (L: Suceso[]) => {
    const ids = [...new Set(L.flatMap((e) => (e.id.startsWith('alerta:') ? [e.id.split(':')[1]!] : [])))]
    if (!ids.length) return
    const A = await ctx.bd.select().from(alertas).where(inArray(alertas.id, ids))
    for (const a of A) enteras.set(a.id, a)
    const veces = L.flatMap((e): Vez[] => { const v = ratos.get(e.id), a = v && enteras.get(e.id.split(':')[1]!); return v && a ? [{ clave: e.id, a, ...v }] : [] })
    for (const [clave, d] of await datosCortos(ctx, s, rol, veces)) datos.set(clave, d)
  }
  return { E, enteras, llena }
}

export async function eventosDe(ctx: Ctx, u: Quien, s: Sistema, q: { desde: string; hasta: string; papeles?: boolean | undefined }): Promise<Api.EventosSistema> {
  const desde = new Date(q.desde), hasta = new Date(q.hasta), { E, enteras, llena } = await sucesosDe(ctx, u, s, !!q.papeles, { desde, hasta })
  E.sort((a, b) => a.desde.getTime() - b.desde.getTime() || a.id.localeCompare(b.id))
  const caben = E.slice(-MAX_EVENTOS)
  await llena(caben)
  return {
    desde: desde.toISOString(), hasta: hasta.toISOString(), faltan: E.length - caben.length,
    // Una alerta que se borrara entre las dos preguntas ya no está.
    eventos: caben.filter((e) => !e.id.startsWith('alerta:') || enteras.has(e.id.split(':')[1]!)).map(({ que, ...e }) => ({ ...e, ...que(), desde: e.desde.toISOString(), hasta: e.hasta?.toISOString() ?? null })),
  }
}

/** Cuánto pasó cada día, desde lo primero que hay. Sin títulos ni datos: años enteros caben en una respuesta. */
export async function diasEventos(ctx: Ctx, u: Quien, s: Sistema, q: { papeles?: boolean | undefined }): Promise<Api.DiasEventos> {
  const { E } = await sucesosDe(ctx, u, s, !!q.papeles), ahora = ctx.ahora(), dias = new Map<number, string>()
  // El día cambia, como mucho, de cuarto en cuarto de hora: darle formato a cada una es lo que más pesa.
  const diaDe = (t: Date) => { const k = Math.floor(t.getTime() / (15 * MIN)), v = dias.get(k) ?? diaLocal(t, s.zonaHoraria); dias.set(k, v); return v }
  const G = new Map<string, Api.DiasEventos['dias'][number]>()
  for (const e of E) {
    const dia = diaDe(e.desde), fin = e.hasta ?? (e.abierto ? ahora : e.desde), hasta = diaDe(fin), k = `${dia}|${e.carril}|${e.gravedad}`, g = G.get(k)
    if (!g) { G.set(k, { dia, carril: e.carril, gravedad: e.gravedad, n: 1, hasta: hasta > dia ? hasta : null }); continue }
    g.n++
    if (hasta > dia && (!g.hasta || hasta > g.hasta)) g.hasta = hasta
  }
  const primero = E.reduce<Date | null>((a, e) => (!a || e.desde < a ? e.desde : a), null)
  return { primero: primero?.toISOString() ?? null, dias: [...G.values()].sort((a, b) => a.dia.localeCompare(b.dia) || a.carril.localeCompare(b.carril)) }
}
