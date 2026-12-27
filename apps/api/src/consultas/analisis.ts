/** Rendimiento, ahorro, batería y la calle de un periodo. Todo sale de los mismos días y cubos que la historia. */
import { and, asc, desc, eq, gte, isNotNull, lt, lte, min, or, sql } from 'drizzle-orm'
import { vecesTope, type Api } from '@electsun/contratos'
import { cubos, diarios, sistemas } from '../bd/esquema.ts'
import { diasDe, fuenteDe, lugarDe } from '../clima/index.ts'
import type { Ctx } from '../contexto.ts'
import { calculado, estimado, falta, medido, medidoDe, redondo, sumar } from '../dominio/dato.ts'
import { columnasDe, conMezcla, CUBO_MS, DIAS_ANTES, faltaOrigen, pvDe, resumirDia, sumarTotales, type DiaGuardado } from '../dominio/energia.ts'
import { kwhDespejado, type Paneles } from '../dominio/modelo.ts'
import { esperadoDia, supuestosDe } from '../dominio/produccion.ts'
import { solReal } from '../clima/nasa.ts'
import { SIN_CALLE_V, RUIDO_W } from '../dominio/situacion.ts'
import { tarifaDe } from '../dominio/tarifa.ts'
import { diaLocal, inicioDia, rangoDias, sumarDias, sumarMeses } from '../dominio/tiempo.ts'
import { episodiosDe, sinVerDe } from '../alertas.ts'
import { gruposDe, perfilDe, reservaDe, type Perfil } from './equipos.ts'
import { diasParados } from './averias.ts'
import { avisosEntre, coberturaDe, consolidar, consolidarDia, cubosEntre, diasConMezcla, diasEntre, diasLlenos, origenActual, rango, sinLuz } from './historia.ts'
import { situacionDe } from './situacion.ts'
import { lecturaDe } from './vivo.ts'

export type Sistema = typeof sistemas.$inferSelect

/** El factor simplificado de la red dominicana para huella de carbono. */
export const FACTOR_CO2 = {
  kgPorKwh: 0.6277, anio: 2024,
  fuente: 'Ministerio de Energía y Minas de la República Dominicana, Actualización del factor de emisión de CO₂ del SENI (2019–2024), 2025',
}

export const panelesDe = (s: { latitud: number; longitud: number }, p: Perfil, sinVer: string[]): Paneles =>
  ({ grupos: gruposDe(p, sinVer), kwp: p.potenciaKwp ?? 0, inversorKw: p.inversorKw, zona: { latitud: s.latitud, longitud: s.longitud } })

/** Con menos día leído que esto, no cuenta como un día. */
const ENTERO = 0.8

/** Los días de un periodo, ya sumados, hasta hoy. */
async function periodoDe(ctx: Ctx, s: Sistema, periodo: Api.Periodo, fecha: string | undefined, corridos = false) {
  const hoy = diaLocal(ctx.ahora(), s.zonaHoraria)
  const [primero, ultimo] = rango(periodo, fecha ?? hoy, corridos)
  await consolidar(ctx, s.id)
  if (primero <= hoy && hoy <= ultimo) await consolidarDia(ctx, s.id, hoy)
  const origen = await origenActual(ctx, s.id)
  const filas = (await diasConMezcla(ctx, s, primero, ultimo)).filter((d) => d.origen === origen)
  return { hoy, primero, ultimo, hasta: ultimo < hoy ? ultimo : hoy, origen, filas, zona: s.zonaHoraria, corridos }
}

/** Las claves de los puntos: días, o el primero de cada mes en un año. */
const puntosDe = (periodo: Api.Periodo, primero: string, ultimo: string) =>
  periodo === 'anio' ? Array.from({ length: 12 }, (_, i) => sumarMeses(primero, i)) : rangoDias(primero, ultimo)
const delPunto = <T extends { dia: string }>(periodo: Api.Periodo, filas: T[], clave: string) =>
  filas.filter((f) => (periodo === 'anio' ? f.dia.startsWith(clave.slice(0, 7)) : f.dia === clave))

// ── Rendimiento ────────────────────────────────────────────────────────────
export async function rendimiento(ctx: Ctx, s: Sistema, periodo: Api.Periodo, fecha?: string, corridos?: boolean): Promise<Api.Rendimiento> {
  const q = await periodoDe(ctx, s, periodo, fecha, corridos)
  const p = await perfilDe(ctx, s.id)
  const paneles = panelesDe(s, p, await sinVerDe(ctx, s.id))
  const kwp = p.potenciaKwp
  const { kwh: generacion, van, diasIncompletos } = pvDe(q.filas)
  // Contra lo normal y contra el cielo despejado solo se comparan días enteros: el de hoy va a medias.
  const leidos = q.filas.filter((f) => f.pv !== null && f.dia < q.hoy && f.cobertura >= 0.8)
  // Averiado estaba parado con motivo: esos días no dicen cómo rinde.
  const parados = (await diasParados(ctx, [s], inicioDia(q.primero, q.zona), inicioDia(sumarDias(q.ultimo, 1), q.zona))).get(s.id)
  const completos = leidos.filter((f) => !parados?.has(f.dia))
  // Con la batería llena y sin poder entregar, los paneles se frenan: lo que dieron no dice lo que pueden dar.
  const llenos = (await diasLlenos(ctx, [s.id], inicioDia(q.primero, q.zona), inicioDia(sumarDias(q.ultimo, 1), q.zona))).get(s.id) ?? new Set<string>()
  const libres = completos.filter((f) => !llenos.has(f.dia))
  // Los pocos que queden entre tantos llenos tampoco dicen nada: suelen haberse frenado a ratos.
  const llena = libres.length < completos.length && libres.length < 4
  const enteros = llena ? [] : libres, sinComparar: Api.Motivo = llena ? 'bateria_llena' : completos.length < leidos.length ? 'averiado' : 'sin_historia'
  const real = sumar(enteros.map((f) => f.pv))
  const sol = q.origen === 'real' ? await solReal(ctx, q.primero, q.ultimo) : null
  const esperado = paneles.grupos.length ? sumar(enteros.map((f) => esperadoDia(f.dia, paneles, sol))) : null
  // En un año, del mes de ahora solo cuenta lo que ha pasado, y del mes en que empezó a leerse, lo de después: con el sol
  // real no vale repartir el mes a partes iguales.
  const [estreno] = periodo !== 'anio' || q.origen === null ? [] : await ctx.bd.select({ dia: min(diarios.dia) }).from(diarios)
    .where(and(eq(diarios.sistemaId, s.id), eq(diarios.origen, q.origen)))
  const aMedias = (dias: string[]) => dias.includes(q.hoy) || (!!estreno?.dia && dias.indexOf(estreno.dia) > 0)
  const alDia = (dias: string[]) => {
    const parte = (ctx.ahora().getTime() - inicioDia(q.hoy, q.zona).getTime()) / 86_400_000
    return dias.filter((d) => d <= q.hoy && d >= (estreno?.dia ?? d)).reduce((a, d) => a + esperadoDia(d, paneles, sol) * (d === q.hoy ? parte : 1), 0)
  }
  const despejado = paneles.grupos.length ? sumar(enteros.map((f) => kwhDespejado(paneles, inicioDia(f.dia, q.zona).getTime()))) : null

  // La irradiación estimada solo de los días que el clima cubre enteros, y solo si cubre casi todos.
  const conSol = q.filas.filter((f) => f.pv !== null && f.dia < q.hoy).map((f) => f.dia)
  let horasSol: number | null = null
  const fuente = fuenteDe(ctx, s, q.origen)
  if (conSol.length && fuente) {
    const lugar = lugarDe(s)
    const clima = await fuente.tramos(lugar, inicioDia(conSol[0]!, q.zona).getTime(), inicioDia(sumarDias(conSol.at(-1)!, 1), q.zona).getTime())
    const sol = diasDe(clima.tramos, lugar.zona, q.zona, conSol).filter((d) => d.completo && d.irradiacionEstimadaKwhM2 !== null)
    if (sol.length >= conSol.length * 0.8) horasSol = sol.reduce((a, d) => a + d.irradiacionEstimadaKwhM2!, 0)
  }

  const inicio = inicioDia(q.primero, q.zona), fin = inicioDia(sumarDias(q.ultimo, 1), q.zona)
  const [pico] = q.origen === null ? [] : await ctx.bd.select({ w: cubos.pv, ts: cubos.ts }).from(cubos)
    .where(and(eq(cubos.sistemaId, s.id), eq(cubos.origen, q.origen), gte(cubos.ts, inicio), lt(cubos.ts, fin), isNotNull(cubos.pv)))
    .orderBy(desc(cubos.pv), asc(cubos.ts)).limit(1)
  const [record] = q.origen === null ? [] : await ctx.bd.select({ dia: diarios.dia, pv: diarios.pv }).from(diarios)
    .where(and(eq(diarios.sistemaId, s.id), eq(diarios.origen, q.origen), isNotNull(diarios.pv))).orderBy(desc(diarios.pv), asc(diarios.dia)).limit(1)

  const sinPotencia = !kwp
  return {
    periodo, desde: q.primero, hasta: q.ultimo, origen: q.filas.length ? q.origen : null,
    cobertura: await coberturaDe(ctx, s, q.filas, q.primero, q.ultimo),
    potenciaKwp: kwp, ...(diasIncompletos && { diasIncompletos }),
    generacionKwh: medidoDe(generacion, van),
    kwhPorKwp: sinPotencia ? falta('sin_potencia') : diasIncompletos ? falta('incompleto') : calculado(generacion === null ? null : generacion / kwp),
    horasSolPico: estimado(horasSol, conSol.length ? 'sin_clima' : 'sin_datos'),
    frenteALoEsperado: sinPotencia ? falta('sin_potencia') : estimado(esperado ? real! / esperado : null, sinComparar),
    frenteADespejado: sinPotencia ? falta('sin_potencia') : estimado(despejado ? real! / despejado : null, sinComparar),
    pico: pico && pico.w! > RUIDO_W ? { w: Math.round(pico.w!), ts: pico.ts.toISOString() } : null,
    supuesto: supuestosDe(paneles.grupos),
    diasLlenos: q.filas.filter((f) => llenos.has(f.dia)).length,
    record: record && record.pv! > 0 ? { fecha: record.dia, kwh: record.pv! } : null,
    puntos: puntosDe(periodo, q.primero, q.ultimo).map((clave) => {
      const suyas = delPunto(periodo, q.filas, clave)
      const { kwh, van, diasIncompletos } = pvDe(suyas)
      const dias = periodo === 'anio' ? rangoDias(clave, sumarDias(sumarMeses(clave, 1), -1)) : [clave]
      return {
        fecha: clave,
        kwh: kwh === null ? null : redondo(kwh), ...(van && { van }), ...(diasIncompletos && { diasIncompletos }),
        kwhPorKwp: kwh === null || !kwp || diasIncompletos ? null : redondo(kwh / kwp),
        diasLlenos: suyas.filter((f) => llenos.has(f.dia)).length,
        esperadoKwh: paneles.grupos.length ? redondo(dias.reduce((a, d) => a + esperadoDia(d, paneles, sol), 0)) : null,
        ...(periodo === 'anio' && paneles.grupos.length && aMedias(dias) && { esperadoAlDiaKwh: redondo(alDia(dias)) }),
      }
    }),
  }
}

// ── Independencia, ahorro y dinero ─────────────────────────────────────────
/** El mismo tramo del periodo de antes: tantos días como lleve este y, el último, hasta la misma hora. */
async function anteriorDe(ctx: Ctx, s: Sistema, periodo: Api.Periodo, q: Awaited<ReturnType<typeof periodoDe>>) {
  // De los días corridos, los que terminan justo antes de que empiecen estos.
  const antes = q.corridos ? sumarDias(q.primero, -1)
    : periodo === 'dia' ? sumarDias(q.primero, -1)
    : periodo === 'semana' ? sumarDias(q.primero, -7)
    : sumarMeses(q.primero, periodo === 'mes' ? -1 : -12)
  const [primero, ultimo] = rango(periodo, antes, q.corridos)
  const enCurso = q.hoy >= q.primero && q.hoy <= q.ultimo
  const dias = rangoDias(q.primero, q.hasta).length
  const corte = enCurso ? [sumarDias(primero, Math.max(dias, 1) - 1), ultimo].sort()[0]! : ultimo
  let filas: DiaGuardado[] = (await diasConMezcla(ctx, s, primero, corte)).filter((d) => d.origen === q.origen)
  let hastaHora: Date | null = null
  if (enCurso) {
    // El último día se cuenta solo hasta la hora que es ahora, si sus tramos aún se guardan.
    const llevado = ctx.ahora().getTime() - inicioDia(q.hoy, q.zona).getTime()
    const inicio = inicioDia(corte, q.zona), fin = new Date(inicio.getTime() + llevado)
    const cerca = await cubosEntre(ctx, s.id, new Date(inicio.getTime() - 36 * 3_600_000), new Date(fin.getTime() + CUBO_MS))
    const mismos = cerca.filter((c) => c.origen === q.origen && !c.van)
    const delDia = mismos.filter((c) => c.ts >= inicio && c.ts < fin)
    if (delDia.length) {
      const suyo = await perfilDe(ctx, s.id), veces = vecesTope(suyo.inversorKw)
      const r = resumirDia(delDia, inicio, Math.max(Math.floor(llevado / CUBO_MS), 1), { antes: mismos.filter((c) => c.ts < inicio), conBateria: suyo.conBateria, fin, veces: { suyo: veces, sitio: veces } })
      const parcial: DiaGuardado = {
        dia: corte, pv: r.pv, carga: r.carga, cargaCalculada: r.cargaCalculada, importada: r.importada, exportada: r.exportada, cargaBateria: r.cargaBateria, descargaBateria: r.descargaBateria, bateriaDeCalle: r.bateriaDeCalle,
        ...columnasDe(r.origen, r.generador), cobertura: r.cobertura,
      }
      const antesDelCorte: DiaGuardado[] = await diasEntre(ctx, s.id, sumarDias(corte, -DIAS_ANTES), sumarDias(corte, -1))
      filas = [...filas.filter((f) => f.dia !== corte), conMezcla([...antesDelCorte, Object.assign(parcial, { origen: q.origen })], { bateria: true, calle: s.tipo !== 'aislado' }).at(-1)!]
      hastaHora = fin
    } else filas = filas.filter((f) => f.dia !== corte)
  }
  return { primero, corte, filas, hastaHora, dias: rangoDias(primero, corte).length }
}

/** Es una medida solo si la contó el equipo todos los días. */
const consumo = (t: { carga: number | null; cargaCalculada: boolean | null }) => (t.cargaCalculada === false ? medido : calculado)(t.carga)

/** Cuánto del sol se quedó en casa. Solo los días en que se midió lo producido y lo entregado: con unos sí y otros no, mentiría. */
function autoconsumoDe(filas: DiaGuardado[], tipo: Api.TipoSistema): Api.Dato {
  if (tipo === 'aislado') return falta('sin_calle')
  const dias = filas.filter((f) => f.pv !== null && f.exportada !== null)
  const pv = sumar(dias.map((f) => f.pv)), exportada = sumar(dias.map((f) => f.exportada))
  return calculado(pv ? Math.min(1, Math.max(0, (pv - exportada!) / pv)) : null, pv === 0 ? 'sin_sol' : 'sin_datos', 3)
}

function balance(tipo: Api.TipoSistema, filas: DiaGuardado[], desde: string, hasta: string, hastaHora: Date | null, cobertura: number, tarifa: number | null | 'oculta'): Api.Balance {
  const { totales: t, deCasa } = sumarTotales(filas, null)
  return {
    desde, hasta, hastaHora: hastaHora?.toISOString() ?? null, cobertura, ...(t.diasIncompletos && { diasIncompletos: t.diasIncompletos }),
    generacionKwh: medidoDe(t.pv, t.van?.pv),
    consumoKwh: consumo(t),
    compradoKwh: medido(t.importada),
    entregadoKwh: medido(t.exportada),
    autoconsumo: autoconsumoDe(filas, tipo),
    autosuficiencia: calculado(t.autonomia, t.motivo ?? 'sin_datos', 3),
    co2EvitadoKg: estimado(t.pv === null ? null : t.pv * FACTOR_CO2.kgPorKwh, 'sin_datos', 1),
    ahorro: enPesos(deCasa?.propio ?? null, tarifa, t.motivo),
    costoCalle: enPesos(t.importada, tarifa),
    propioKwh: calculado(deCasa?.propio ?? null, t.motivo ?? 'sin_datos', 3),
    calleEnBateriaKwh: calculado(deCasa?.deCalleEnBateria ?? null, 'sin_datos', 3),
    sinSaberKwh: calculado(deCasa?.sinSaber ?? null, 'sin_datos', 3),
  }
}

const enPesos = (kwh: number | null, tarifa: number | null | 'oculta', motivo?: Api.Motivo) =>
  tarifa === 'oculta' ? null : tarifa === null ? falta('sin_tarifa') : estimado(kwh === null ? null : kwh * tarifa, motivo)

/** Todos los días con datos de un origen, hasta hoy: lo que se cuenta «desde siempre». */
async function historiaDe(ctx: Ctx, s: Sistema, origen: Api.Lectura['origen'] | null) {
  return origen === null ? [] : (await diasConMezcla(ctx, s, null, diaLocal(ctx.ahora(), s.zonaHoraria))).filter((d) => d.origen === origen)
}
type Historia = Awaited<ReturnType<typeof historiaDe>>

/** Hoy, este mes, este año y siempre: cuánto no se compró y cuánto del sol se quedó. */
function propiaDe(ctx: Ctx, s: Sistema, dias: Historia): NonNullable<Api.Ahorro['propia']> {
  const hoy = diaLocal(ctx.ahora(), s.zonaHoraria)
  const de = (empieza: string): Api.Propia => {
    const suyos = dias.filter((d) => d.dia.startsWith(empieza) && (d.pv !== null || d.carga !== null || !!d.van))
    const { totales: { autonomia, motivo }, deCasa } = sumarTotales(suyos, null)
    return {
      autosuficiencia: calculado(autonomia, motivo ?? 'sin_datos', 3), autoconsumo: autoconsumoDe(suyos, s.tipo),
      desde: suyos[0]?.dia ?? null, dias: suyos.length,
      propioKwh: calculado(deCasa?.propio ?? null, motivo ?? 'sin_datos', 3), sinSaberKwh: calculado(deCasa?.sinSaber ?? null, 'sin_datos', 3),
    }
  }
  return { hoy: de(hoy), mes: de(hoy.slice(0, 7)), anio: de(hoy.slice(0, 4)), siempre: de('') }
}

const cambio = (ahora: Api.Dato, antes: Api.Dato): Api.Dato =>
  ahora.valor === null || antes.valor === null || antes.valor === 0 ? falta('sin_historia') : calculado(ahora.valor / antes.valor - 1, 'sin_historia', 3)

/** Lo propio de un día: el sol directo y lo que la batería devolvió del sol. Nulo si no se sabe de dónde salió lo gastado. */
const propioDelDia = (d: Historia[number]) => (d.origenSolar === null || d.origenBateria === null ? null : Math.max(0, d.origenSolar + d.origenBateria - (d.bateriaAjena ?? 0) - (d.bateriaSinSaber ?? 0)))

async function dineroDe(ctx: Ctx, s: Sistema, origen: Api.Lectura['origen'] | null, historia: Historia): Promise<Api.Dinero> {
  // Para proyectar, solo días acabados y leídos casi enteros: el de hoy, o uno a medias, contaría como un día de poco ahorro.
  const hoy = diaLocal(ctx.ahora(), s.zonaHoraria)
  const meses = [...Map.groupBy(historia, (d) => d.dia.slice(0, 7))].map(([mes, suyos]) => {
    const sabidos = suyos.flatMap((d) => { const propio = propioDelDia(d); return propio === null ? [] : [{ d, propio }] })
    const enteros = sabidos.filter(({ d }) => d.dia < hoy && d.cobertura >= ENTERO)
    const sumaDe = (L: typeof sabidos, de: (x: (typeof sabidos)[number]) => number) => L.reduce((a, x) => a + de(x), 0)
    return {
      mes, propio: sabidos.length ? sumaDe(sabidos, (x) => x.propio) : null,
      gasto: sumaDe(sabidos, ({ d }) => d.carga ?? 0),
      nadie: sumaDe(sabidos, ({ d }) => (d.carga === null || d.origenRed === null ? 0 : Math.max(d.carga - d.origenSolar! - d.origenBateria! - d.origenRed - (d.origenGenerador ?? 0), 0)) + (d.bateriaSinSaber ?? 0)),
      enteros: enteros.length, enEnteros: sumaDe(enteros, (x) => x.propio), desde: sabidos[0]?.d.dia ?? null,
    }
  })
  const conDatos = meses.filter((m) => m.propio !== null)
  const tarifa = tarifaDe(s), costo = s.costoInstalacion
  const sinSaber = (L: typeof conDatos) => faltaOrigen(L.reduce((a, m) => a + m.gasto, 0), L.reduce((a, m) => a + m.nadie, 0))
  const noSeSabe = sinSaber(conDatos), propio = noSeSabe ? null : sumar(conDatos.map((m) => m.propio))
  const dias = conDatos.reduce((a, m) => a + m.enteros, 0), enEnteros = conDatos.reduce((a, m) => a + m.enEnteros, 0)
  const desde = conDatos[0]?.desde ?? null
  const acumulado = tarifa === null || propio === null ? null : propio * tarifa
  // Con menos de un mes, proyectar un año sería inventarlo.
  const anual = tarifa === null || noSeSabe || dias < 30 ? null : ((enEnteros * tarifa) / dias) * 365
  const sinAhorro: Api.Motivo = tarifa === null ? 'sin_tarifa' : noSeSabe ? 'sin_origen' : 'sin_datos', sinAnual: Api.Motivo = tarifa === null || noSeSabe ? sinAhorro : 'sin_historia'
  let lleva = 0
  const porMes = tarifa === null || noSeSabe ? [] : conDatos.flatMap((m) => {
    const ahorrado = m.propio! * tarifa
    lleva += ahorrado
    // Un mes del que no se sabe no se dice, pero lo que sí se sabe de él ya está en la suma.
    return sinSaber([m]) ? [] : [{ mes: m.mes, ahorro: redondo(ahorrado), acumulado: redondo(lleva) }]
  })
  return {
    tarifaKwh: tarifa === null ? falta('sin_tarifa') : medido(tarifa),
    fuenteTarifa: tarifa === null ? null : s.tarifaFuente,
    ahorroAcumulado: estimado(acumulado, sinAhorro),
    desde,
    porMes,
    recuperacion: recuperacionDe(ctx, s, historia, { tarifa, costo, acumulado, anual, sinSaber: noSeSabe }),
    ahorroAnual: estimado(anual, sinAnual),
    costo: costo === null ? falta('sin_costo') : medido(costo),
    retorno: costo === null ? falta('sin_costo') : estimado(acumulado === null ? null : acumulado / costo, sinAhorro, 4),
    recuperacionAnios: costo === null ? falta('sin_costo') : estimado(anual ? costo / anual : null, sinAnual, 1),
  }
}

/** El día en que lo ahorrado cubrió lo que costó o, si aún no, cuándo lo cubrirá al ritmo que lleva. */
function recuperacionDe(ctx: Ctx, s: Sistema, historia: Historia, d: { tarifa: number | null; costo: number | null; acumulado: number | null; anual: number | null; sinSaber: boolean }): Api.Dinero['recuperacion'] {
  if (d.costo === null) return { fecha: null, motivo: 'sin_costo' }
  if (d.tarifa === null) return { fecha: null, motivo: 'sin_tarifa' }
  if (d.sinSaber) return { fecha: null, motivo: 'sin_origen' }
  if (d.acumulado !== null && d.acumulado >= d.costo) {
    const falta = d.costo / d.tarifa
    let lleva = 0
    for (const x of historia) if ((lleva += propioDelDia(x) ?? 0) >= falta) return { fecha: x.dia, yaRecuperado: true }
  }
  if (!d.anual || d.acumulado === null) return { fecha: null, motivo: 'sin_historia' }
  const resta = Math.ceil((d.costo - d.acumulado) / (d.anual / 365.25))
  // A más de un siglo no es una fecha: es que así no se recupera.
  if (resta > 36_525) return { fecha: null, motivo: 'sin_historia' }
  return { fecha: sumarDias(diaLocal(ctx.ahora(), s.zonaHoraria), Math.max(resta, 0)), yaRecuperado: false }
}

export async function ahorro(ctx: Ctx, s: Sistema, rol: Api.Rol, periodo: Api.Periodo, fecha?: string, corridos?: boolean): Promise<Api.Ahorro> {
  const q = await periodoDe(ctx, s, periodo, fecha, corridos)
  const tarifa = rol === 'tecnico' ? ('oculta' as const) : tarifaDe(s)
  const a = await anteriorDe(ctx, s, periodo, q)
  const historia = await historiaDe(ctx, s, q.origen)
  const actual = balance(s.tipo, q.filas, q.primero, q.hasta < q.primero ? q.primero : q.hasta, null, await coberturaDe(ctx, s, q.filas, q.primero, q.ultimo), tarifa)
  const cobAntes = a.dias ? Math.round(Math.min(1, a.filas.reduce((x, f) => x + f.cobertura, 0) / a.dias) * 1000) / 1000 : 0
  const anterior = balance(s.tipo, a.filas, a.primero, a.corte, a.hastaHora, cobAntes, tarifa)
  // Frente a un periodo a medio medir, el cambio diría más del hueco que del sistema.
  const comparable = actual.cobertura >= 0.8 && anterior.cobertura >= 0.8 && [...q.filas, ...a.filas].every((f) => !f.van)
  const c = (x: Api.Dato, y: Api.Dato) => (comparable ? cambio(x, y) : falta('incompleto'))
  return {
    periodo, origen: q.filas.length ? q.origen : null, actual, anterior,
    cambio: { generacion: c(actual.generacionKwh, anterior.generacionKwh), consumo: c(actual.consumoKwh, anterior.consumoKwh), autosuficiencia: c(actual.autosuficiencia, anterior.autosuficiencia) },
    factorCo2: FACTOR_CO2,
    puntos: puntosDe(periodo, q.primero, q.ultimo).filter((clave) => clave <= q.hoy).map((clave) => {
      const { totales: t, deCasa } = sumarTotales(delPunto(periodo, q.filas, clave), null)
      const propio = deCasa?.propio ?? null
      return {
        fecha: clave, ...(t.diasIncompletos && { diasIncompletos: t.diasIncompletos }),
        generacionKwh: medidoDe(t.pv, t.van?.pv),
        consumoKwh: consumo(t),
        propioKwh: calculado(propio, t.motivo),
        compradoKwh: medido(t.importada),
        entregadoKwh: medido(t.exportada),
        co2Kg: estimado(t.pv === null ? null : t.pv * FACTOR_CO2.kgPorKwh, 'sin_datos', 1),
        ahorro: enPesos(propio, tarifa, t.motivo),
      }
    }),
    dinero: rol === 'tecnico' ? null : await dineroDe(ctx, s, q.origen, historia),
    propia: propiaDe(ctx, s, historia),
  }
}

/** La tarifa y el costo tal como quedaron, con lo que sale de ellos. */
export async function dineroActual(ctx: Ctx, s: Sistema): Promise<Api.Dinero> {
  await consolidar(ctx, s.id)
  await consolidarDia(ctx, s.id, diaLocal(ctx.ahora(), s.zonaHoraria))
  const origen = await origenActual(ctx, s.id)
  return dineroDe(ctx, s, origen, await historiaDe(ctx, s, origen))
}

// ── Batería ────────────────────────────────────────────────────────────────
export async function bateria(ctx: Ctx, s: Sistema, periodo: Api.Periodo, fecha?: string, corridos?: boolean): Promise<Api.Bateria> {
  const q = await periodoDe(ctx, s, periodo, fecha, corridos)
  const p = await perfilDe(ctx, s.id)
  const hay = p.conBateria
  const lectura = hay ? await lecturaDe(ctx, s.id) : null
  const viva = lectura && !lectura.antigua ? lectura : null
  const n = (k: string): number | null => (typeof viva?.valores[k] === 'number' ? (viva.valores[k] as number) : null)
  const dato = (k: string) => (!hay ? falta('sin_bateria') : medido(n(k), viva ? 'sin_medida' : 'sin_datos', 3))
  const capacidad = p.almacenamientoKwh
  const potencia = n('bateria.potencia'), soc = n('bateria.soc'), soh = n('bateria.soh')
  const max = n('bateria.celda.max'), min = n('bateria.celda.min')
  const situacion = hay ? await situacionDe(ctx, s, p) : null
  const util = capacidad === null ? null : capacidad * ((soh ?? 100) / 100)
  const { pct: reserva, supuesta } = reservaDe(ctx, s)

  // Cuánto duraría la casa solo con la batería. En un apagón manda la misma cuenta que dice el titular.
  const carga = n('carga.potencia')
  const autonomia = situacion?.autonomiaMin ?? (util === null || soc === null || carga === null || carga <= RUIDO_W ? null : (((Math.max(0, soc - reserva) / 100) * util * 1000) / carga) * 60)

  const horas = util === null || soc === null || carga === null || carga <= RUIDO_W ? null : ((Math.max(0, soc - reserva) / 100) * util) / (carga / 1000)

  let estimacion: Api.Bateria['ahora']['estimacion'] = { tipo: null, motivo: !hay ? 'sin_bateria' : !viva ? 'sin_datos' : util === null ? 'sin_capacidad' : potencia === null || soc === null ? 'sin_medida' : 'en_reposo' }
  if (util !== null && soc !== null && potencia !== null) {
    const llenando = potencia < -RUIDO_W && soc < 99
    const vaciando = potencia > RUIDO_W && soc > reserva
    const horas = llenando ? (((100 - soc) / 100) * util * 1000) / -potencia : vaciando ? (((soc - reserva) / 100) * util * 1000) / potencia : null
    // Más allá de dos días la hora no significa nada.
    if (horas !== null && horas <= 48) estimacion = { tipo: llenando ? 'llena' : 'vacia', ts: new Date(Math.round((ctx.ahora().getTime() + horas * 3_600_000) / 600_000) * 600_000).toISOString() }
  }

  const cargado = sumar(q.filas.map((f) => f.cargaBateria)), usado = sumar(q.filas.map((f) => f.descargaBateria))
  let eficiencia: Api.Dato = falta(!hay ? 'sin_bateria' : capacidad === null ? 'sin_capacidad' : 'sin_datos')
  if (hay && capacidad !== null && cargado !== null && usado !== null) {
    const inicio = inicioDia(q.primero, q.zona), fin = inicioDia(sumarDias(q.ultimo, 1), q.zona)
    const extremo = async (orden: typeof asc) => (await ctx.bd.select({ soc: cubos.soc }).from(cubos)
      .where(and(eq(cubos.sistemaId, s.id), eq(cubos.origen, q.origen!), gte(cubos.ts, inicio), lt(cubos.ts, fin), isNotNull(cubos.soc))).orderBy(orden(cubos.ts)).limit(1))[0]?.soc ?? null
    const antes = await extremo(asc), despues = await extremo(desc)
    // Con poco movimiento, el redondeo del porcentaje pesa más que las pérdidas.
    if (cargado < capacidad * 0.5) eficiencia = falta('sin_historia')
    else if (antes === null || despues === null) eficiencia = falta('sin_datos')
    else {
      const x = (usado + ((despues - antes) / 100) * capacidad) / cargado
      eficiencia = x > 0.5 && x <= 1.02 ? estimado(Math.min(x, 1), 'sin_datos', 3) : falta('incompleto')
    }
  }
  const sin = (v: number | null): Api.Dato => (!hay ? falta('sin_bateria') : medido(v))

  return {
    periodo, desde: q.primero, hasta: q.ultimo, origen: q.filas.length ? q.origen : null, motivo: hay ? null : 'sin_bateria',
    capacidadKwh: !hay ? falta('sin_bateria') : medido(capacidad, 'sin_capacidad'),
    ahora: {
      estado: situacion?.bateria ?? 'no_tiene',
      socPct: dato('bateria.soc'), sohPct: dato('bateria.soh'), potenciaW: dato('bateria.potencia'), tensionV: dato('bateria.tension'),
      corrienteA: dato('bateria.corriente'), temperaturaC: dato('bateria.temperatura'), ciclos: dato('bateria.ciclos'),
      celdaMaxV: dato('bateria.celda.max'), celdaMinV: dato('bateria.celda.min'),
      diferenciaCeldasMv: !hay ? falta('sin_bateria') : calculado(max === null || min === null ? null : (max - min) * 1000, viva ? 'sin_medida' : 'sin_datos', 0),
      autonomiaMin: !hay ? falta('sin_bateria') : estimado(autonomia, util === null ? 'sin_capacidad' : 'sin_datos', 0),
      guardadoKwh: !hay ? falta('sin_bateria') : estimado(util === null || soc === null ? null : (soc / 100) * util, util === null ? 'sin_capacidad' : viva ? 'sin_medida' : 'sin_datos', 1),
      reserva: hay ? { pct: reserva, supuesta } : null,
      ...(hay && s.tipo !== 'aislado' && { siSeVaLaLuz: {
        horas: estimado(horas, util === null ? 'sin_capacidad' : viva ? 'sin_medida' : 'sin_datos', 1), ...(supuesta && horas !== null && { supuesto: true as const }),
      } }),
      estimacion,
    },
    resumen: {
      cargadoKwh: sin(cargado), usadoKwh: sin(usado), eficiencia,
      ciclos: !hay ? falta('sin_bateria') : calculado(capacidad && usado !== null ? usado / capacidad : null, capacidad ? 'sin_datos' : 'sin_capacidad'),
    },
    puntos: !hay ? [] : puntosDe(periodo, q.primero, q.ultimo).map((clave) => {
      const suyas = delPunto(periodo, q.filas, clave)
      const c = sumar(suyas.map((f) => f.cargaBateria)), u = sumar(suyas.map((f) => f.descargaBateria))
      return { fecha: clave, cargadoKwh: c === null ? null : redondo(c), usadoKwh: u === null ? null : redondo(u) }
    }),
  }
}

// ── La calle ───────────────────────────────────────────────────────────────
/** Si en cada corte la casa siguió gastando; nulo si no se sabe. Solo hablan los tramos que caen enteros dentro: los del borde llevan un rato con luz. */
async function cubiertos(ctx: Ctx, s: Sistema, origen: Api.Lectura['origen'] | null, cortes: { desde: Date; hasta: Date | null }[]): Promise<('si' | 'no' | null)[]> {
  const ahora = ctx.ahora()
  const suyos = cortes.map((e) => ({ de: e.desde.getTime(), a: (e.hasta ?? ahora).getTime() - CUBO_MS }))
  const dentro = suyos.filter((e) => e.a >= e.de)
  const filas = origen === null || !dentro.length ? [] : await ctx.bd.select({ ts: cubos.ts, carga: cubos.carga }).from(cubos)
    .where(and(eq(cubos.sistemaId, s.id), eq(cubos.origen, origen), isNotNull(cubos.carga), or(...dentro.map((e) => and(gte(cubos.ts, new Date(e.de)), lte(cubos.ts, new Date(e.a)))))))
  return suyos.map((e) => {
    const medidos = filas.filter((c) => c.ts.getTime() >= e.de && c.ts.getTime() <= e.a)
    return !medidos.length ? null : medidos.every((c) => c.carga! > RUIDO_W) ? 'si' : 'no'
  })
}

/** Los ratos seguidos en que se leyó el equipo, de los tramos guardados: [desde, hasta]. */
async function ratosLeidos(ctx: Ctx, sistemaId: string, origen: Api.Lectura['origen'] | null, inicio: Date, fin: Date): Promise<[number, number][]> {
  if (origen === null) return []
  const enOrden = ctx.bd.select({
    ts: cubos.ts, grupo: sql`${cubos.ts} - row_number() over (order by ${cubos.ts}) * interval '5 minutes'`.as('grupo'),
  }).from(cubos).where(and(eq(cubos.sistemaId, sistemaId), eq(cubos.origen, origen), gte(cubos.ts, inicio), lt(cubos.ts, fin))).as('en_orden')
  const filas = await ctx.bd.select({
    desde: sql<number>`extract(epoch from min(${enOrden.ts})) * 1000`, hasta: sql<number>`extract(epoch from max(${enOrden.ts})) * 1000`,
  }).from(enOrden).groupBy(enOrden.grupo).orderBy(sql`1`)
  // El tramo de ahora mismo va a medias.
  return filas.map((f) => [Number(f.desde), Math.min(Number(f.hasta) + CUBO_MS, Math.max(ctx.ahora().getTime(), Number(f.hasta)))])
}

/** La parte de esos ratos que cae entre dos momentos. */
const entre = (ratos: [number, number][], desde: number, hasta: number) =>
  ratos.flatMap(([a, b]): [number, number][] => { const de = Math.max(a, desde), al = Math.min(b, hasta); return al > de ? [[de, al]] : [] })
const horasDe = (ratos: [number, number][]) => redondo(ratos.reduce((s, [a, b]) => s + b - a, 0) / 3_600_000)

export async function calle(ctx: Ctx, s: Sistema, periodo: Api.Periodo, fecha?: string, corridos?: boolean): Promise<Api.Calle> {
  const q = await periodoDe(ctx, s, periodo, fecha, corridos)
  const ahora = ctx.ahora()
  const inicio = inicioDia(q.primero, q.zona), fin = inicioDia(sumarDias(q.ultimo, 1), q.zona)
  if (s.tipo === 'aislado') {
    const no = falta('sin_calle')
    return { periodo, desde: q.primero, hasta: q.ultimo, motivo: 'sin_calle', horasSinLuz: no, apagones: no, masLargoMin: no, cortes: [], tensionMinV: no, tensionMaxV: no, tensionMediaV: no, frecuenciaMinHz: no, frecuenciaMaxHz: no, puntos: [] }
  }
  const avisos = await avisosEntre(ctx, s.id, inicio, fin)
  const cortes = avisos.filter((a) => a.asunto === 'apagon').flatMap(episodiosDe)
    .filter((e) => e.desde < fin && (e.hasta ?? ahora) > inicio)
    .sort((a, b) => b.desde.getTime() - a.desde.getTime())
  const minutos = (e: (typeof cortes)[number]) => Math.round((Math.min((e.hasta ?? ahora).getTime(), fin.getTime()) - Math.max(e.desde.getTime(), inicio.getTime())) / 60_000)
  // Sin una sola lectura del periodo no se puede decir que no hubo cortes.
  const seSabe = q.filas.length > 0 || cortes.length > 0

  const [t] = q.origen === null ? [] : await ctx.bd.select({
    min: sql<number | null>`min(${cubos.tension})`, max: sql<number | null>`max(${cubos.tension})`, media: sql<number | null>`avg(${cubos.tension})`,
  }).from(cubos).where(and(eq(cubos.sistemaId, s.id), eq(cubos.origen, q.origen), gte(cubos.ts, inicio), lt(cubos.ts, fin), gte(cubos.tension, SIN_CALLE_V)))
  const frecuencias = (await ctx.bd.select({ medidas: diarios.medidas }).from(diarios)
    .where(and(eq(diarios.sistemaId, s.id), gte(diarios.dia, q.primero), lt(diarios.dia, sumarDias(q.ultimo, 1)), eq(diarios.origen, q.origen ?? 'emulado'))))
    .flatMap((f) => (f.medidas?.['red.frecuencia'] ? [f.medidas['red.frecuencia']] : []))
  const num = (x: number | null | undefined) => (x === null || x === undefined ? null : Number(x))
  const visibles = cortes.slice(0, 200), cubrio = (await perfilDe(ctx, s.id)).conBateria ? await cubiertos(ctx, s, q.origen, visibles) : null
  const cuantos = (x: 'si' | 'no' | null) => cubrio!.filter((c) => c === x).length
  const ratos = await ratosLeidos(ctx, s.id, q.origen, inicio, fin)
  // Días importados o de antes de lo que se guarda: hay totales, pero no a qué horas se leyó.
  const sinTramos = new Set(q.filas.filter((f) => !entre(ratos, inicioDia(f.dia, q.zona).getTime(), inicioDia(sumarDias(f.dia, 1), q.zona).getTime()).length).map((f) => f.dia))

  return {
    periodo, desde: q.primero, hasta: q.ultimo, motivo: null,
    leidas: { horas: horasDe(ratos), de: redondo(Math.max(0, Math.min(ahora.getTime(), fin.getTime()) - inicio.getTime()) / 3_600_000), diasSinTramos: sinTramos.size },
    horasSinLuz: medido(seSabe ? cortes.reduce((a, e) => a + minutos(e), 0) / 60 : null),
    apagones: medido(seSabe ? cortes.length : null),
    masLargoMin: medido(seSabe && cortes.length ? Math.max(...cortes.map(minutos)) : null),
    cubrio: cubrio && { si: cuantos('si'), no: cuantos('no'), noSeSabe: cuantos(null) },
    cortes: visibles.map((e, i) => ({ ...(cubrio && { cubrio: cubrio[i]! }), desde: e.desde.toISOString(), hasta: e.hasta?.toISOString() ?? null, minutos: minutos(e) })),
    tensionMinV: medido(num(t?.min), 'sin_medida', 1),
    tensionMaxV: medido(num(t?.max), 'sin_medida', 1),
    tensionMediaV: calculado(num(t?.media), 'sin_medida', 1),
    frecuenciaMinHz: medido(frecuencias.length ? Math.min(...frecuencias.map((f) => f[0])) : null, 'sin_medida'),
    frecuenciaMaxHz: medido(frecuencias.length ? Math.max(...frecuencias.map((f) => f[2])) : null, 'sin_medida'),
    puntos: puntosDe(periodo, q.primero, q.ultimo).map((clave) => {
      const siguiente = periodo === 'anio' ? sumarMeses(clave, 1) : sumarDias(clave, 1)
      const desde = inicioDia(clave, q.zona), hasta = inicioDia(siguiente, q.zona)
      const conDatos = delPunto(periodo, q.filas, clave).length > 0
      const suyos = cortes.filter((e) => e.desde >= desde && e.desde < hasta)
      const leido = entre(ratos, desde.getTime(), hasta.getTime()), seSabeCuando = !q.filas.some((f) => sinTramos.has(f.dia) && delPunto(periodo, [f], clave).length)
      return {
        fecha: clave, minutosSinLuz: conDatos ? sinLuz(avisos, desde, hasta, ahora) : null, cortes: conDatos ? suyos.length : null,
        horasLeidas: seSabeCuando ? horasDe(leido) : undefined,
        leido: seSabeCuando && periodo !== 'anio' ? leido.map(([a, b]) => ({ desde: new Date(a).toISOString(), hasta: new Date(b).toISOString() })) : undefined,
      }
    }),
  }
}
