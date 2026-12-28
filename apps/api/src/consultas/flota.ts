/**
 * Todos los sistemas de un vistazo: el inicio de la oficina, del técnico y del cliente, cada uno con lo suyo. Se lee cada
 * tabla una vez para todos y se arma en memoria: cien sistemas cuestan las mismas consultas que tres. Lo que aquí es «de
 * hoy» va como mucho con la ronda de medio minuto de retraso.
 */
import { and, asc, desc, eq, gte, inArray, isNull, lt, or, sql, ne } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { proponerLlevar } from '../dominio/llevar.ts'
import { alertas, asignaciones, avisosLeidos, clientes, cotizaciones, crudo, cubos, diarios, equipos, facturas, fotos, hallazgos, linkCortes, links, saludes, solicitudes, strings, ultimos, usuarios, visitas } from '../bd/esquema.ts'
import { alertaApi, leToca, sinVer, type Alerta } from '../alertas.ts'
import { sigueOculta } from './alerta.ts'
import { solicitudApi } from '../rutas/servicios.ts'
import type { Ctx } from '../contexto.ts'
import { calculado, estimado, falta, medido, medidoDe, redondo, sumar } from '../dominio/dato.ts'
import { CUBO_MS } from '../dominio/energia.ts'
import { kwNormal } from '../dominio/modelo.ts'
import { esperadoDia, supuestosDe } from '../dominio/produccion.ts'
import { solReal } from '../clima/nasa.ts'
import { porRenovar, TARIFAS } from '../dominio/tarifas.ts'
import { diaLocal, diasHasta, inicioDia, sumarDias, ZONA } from '../dominio/tiempo.ts'
import { porAgendar } from '@electsun/agenda'
import { cargar, conHora } from './agenda.ts'
import { diasParados } from './averias.ts'
import { cobroDelPlan, cuotaApi, type Cobrado } from './cuotas.ts'
import { anotarEntregas } from './deshacer.ts'
import { panelesDe } from './analisis.ts'
import { estarSegun } from './conexion.ts'
import { armarPerfil, inversoresDe, nombreDe as nombreEquipo, type Perfil } from './equipos.ts'
import { contarLlegadas, diasLlenos } from './historia.ts'
import { EQUIPO_DISTINTO } from './inversor.ts'
import { comoUno, lectores } from './enlaces.ts'
import { proximosMantenimientos } from './motivos.ts'
import { enPuestaEnMarcha } from './puesta.ts'
import { armarSituacion } from './situacion.ts'
import { conSistema, fotosDeSistemas, sistemasDe, VISITA_ABIERTA, visitasDelPlan, type Quien, type Sistema } from './sistemas.ts'
import { armarResumen } from './visitas.ts'
import { armarMonitoreo, enlacesApi, lecturaDesde } from './vivo.ts'

const HORA = 3_600_000, MEDIA_HORA = HORA / 2
const PESO = { info: 0, aviso: 1, critica: 2 } as const
/** Los avisos abiertos que se mandan a quien atiende: el menú los cuenta y su pantalla los enseña todos. */
const TOPE_AVISOS = 1000
const DIAS_GARANTIA = 90, DIAS_CONTRATO = 60, DIAS_MANTENIMIENTO = 30, DIAS_ACTIVIDAD = 14

const porSistema = <T extends { sistemaId: string }>(filas: T[]) => {
  const m = new Map<string, T[]>()
  for (const f of filas) m.get(f.sistemaId)?.push(f) ?? m.set(f.sistemaId, [f])
  return m
}

const sumaPorPunto = (listas: number[][], puntos: number) =>
  Array.from({ length: puntos }, (_, i) => { const s = sumar(listas[i] ?? []); return s === null ? null : redondo(s) })

/** La primera lectura desde que se instaló, con su hora exacta mientras se conserve lo crudo. */
async function primerasLecturas(ctx: Ctx, lista: Sistema[]): Promise<Map<string, Date>> {
  if (!lista.length) return new Map()
  const tramos = await ctx.bd.select({ sistemaId: cubos.sistemaId, ts: sql<string>`min(${cubos.ts})` }).from(cubos)
    .where(or(...lista.map((s) => and(eq(cubos.sistemaId, s.id), s.instalado ? gte(cubos.ts, inicioDia(s.instalado, s.zonaHoraria)) : undefined))))
    .groupBy(cubos.sistemaId)
  const primeras = new Map(tramos.map((t) => [t.sistemaId, new Date(t.ts)]))
  if (!primeras.size) return primeras
  const exactas = await ctx.bd.select({ sistemaId: crudo.sistemaId, ts: sql<string>`min(${crudo.ts})` }).from(crudo)
    .where(or(...[...primeras].map(([id, ts]) => and(eq(crudo.sistemaId, id), gte(crudo.ts, ts), lt(crudo.ts, new Date(ts.getTime() + CUBO_MS))))))
    .groupBy(crudo.sistemaId)
  for (const e of exactas) primeras.set(e.sistemaId, new Date(e.ts))
  return primeras
}

/** Visto, si quien pide ya lo marcó y desde entonces no ha vuelto a pasar. */
async function conLeidos(ctx: Ctx, usuarioId: string, avisos: (Api.Flota['alertas'][number] & { peso: number; fila: Alerta })[]): Promise<Api.Flota['alertas']> {
  const vistos = !avisos.length ? [] : await ctx.bd.select().from(avisosLeidos)
    .where(and(eq(avisosLeidos.usuarioId, usuarioId), inArray(avisosLeidos.alertaId, avisos.map((a) => a.alerta.id))))
  const suyo = new Map(vistos.map((x) => [x.alertaId, x]))
  return avisos.map(({ peso: _, fila, ...x }) => {
    const v = suyo.get(x.alerta.id)
    return { ...x, alerta: { ...x.alerta, ...(sigueOculta(v?.oculta, fila) && { oculta: true as const }) }, leido: (v?.veces ?? 0) >= fila.veces }
  })
}

export async function flota(ctx: Ctx, u: Quien, clienteId?: string): Promise<Api.Flota> {
  const lista = await sistemasDe(ctx, u, clienteId)
  const ids = lista.map((s) => s.id)
  const ahora = ctx.ahora()
  // Todos en la misma zona horaria de la demostración; el día local se calcula por sistema donde importa.
  const hoyDe = (s: Sistema) => diaLocal(ahora, s.zonaHoraria)
  const hoy = diaLocal(ahora, lista[0]?.zonaHoraria ?? ZONA)
  const mes = `${hoy.slice(0, 7)}-01`
  // Treinta días para lo que llega de cada Link; el mes, para la energía.
  const desdeDias = [mes, sumarDias(hoy, -29)].sort()[0]!
  const medianoche = new Date(Math.min(ahora.getTime(), ...lista.map((s) => inicioDia(hoyDe(s), s.zonaHoraria).getTime())))
  const hace24 = Math.floor(ahora.getTime() / HORA) - 23

  const de = ids.length ? ids : ['00000000-0000-0000-0000-000000000000']
  // A la oficina, además, cuántas casas esperan fecha: se carga la agenda una vez y sirve también para las horas.
  const agendaEntera = u.rol === 'administrador' ? cargar(ctx).then((x) => x.agenda) : null
  const [filasEquipos, filasStrings, filasLinks, filasUltimos, filasClientes, filasSaludes, abiertas, filasAsignaciones, filasVisitas, filasDiarios, filasHoras, filasCubos, portadas] = await Promise.all([
    ctx.bd.select().from(equipos).where(and(inArray(equipos.sistemaId, de), isNull(equipos.retirado))).orderBy(asc(equipos.orden)),
    ctx.bd.select().from(strings).where(inArray(strings.sistemaId, de)).orderBy(asc(strings.mppt), asc(strings.nombre)),
    ctx.bd.select().from(links).where(inArray(links.sistemaId, de)).orderBy(asc(links.vinculado), asc(links.linkId)),
    ctx.bd.select().from(ultimos).where(inArray(ultimos.sistemaId, de)),
    ctx.bd.select().from(clientes),
    ctx.bd.select().from(saludes).where(and(inArray(saludes.sistemaId, de), gte(saludes.dia, sumarDias(hoy, -7)))).orderBy(asc(saludes.dia)),
    ctx.bd.select().from(alertas).where(and(inArray(alertas.sistemaId, de), or(isNull(alertas.hasta), gte(alertas.desde, new Date(ahora.getTime() - DIAS_ACTIVIDAD * 86_400_000))))),
    ctx.bd.select({ sistemaId: asignaciones.sistemaId, id: usuarios.id, nombre: usuarios.nombre }).from(asignaciones)
      .innerJoin(usuarios, eq(asignaciones.tecnicoId, usuarios.id)).where(inArray(asignaciones.sistemaId, de)).orderBy(asc(usuarios.nombre)),
    ctx.bd.select().from(visitas).where(inArray(visitas.sistemaId, de)).then(async (v) => conHora(ctx, v, (await agendaEntera) ?? undefined)),
    ctx.bd.select({
      sistemaId: diarios.sistemaId, dia: diarios.dia, pv: diarios.pv, cobertura: diarios.cobertura, origen: diarios.origen, van: diarios.van,
    }).from(diarios).where(and(inArray(diarios.sistemaId, de), gte(diarios.dia, desdeDias))),
    ctx.bd.select({
      sistemaId: cubos.sistemaId, origen: cubos.origen, hora: sql<number>`floor(extract(epoch from ${cubos.ts}) / 3600)::int`, pv: sql<number | null>`avg(${cubos.pv})`,
    }).from(cubos).where(and(inArray(cubos.sistemaId, de), gte(cubos.ts, new Date(hace24 * HORA)))).groupBy(cubos.sistemaId, cubos.origen, sql`floor(extract(epoch from ${cubos.ts}) / 3600)::int`),
    // Los tramos de hoy, para el día por medias horas y lo que llega.
    ctx.bd.select({ sistemaId: cubos.sistemaId, origen: cubos.origen, ts: cubos.ts, pv: cubos.pv, carga: cubos.carga })
      .from(cubos).where(and(inArray(cubos.sistemaId, de), gte(cubos.ts, medianoche))),
    fotosDeSistemas(ctx, ids),
  ])
  const enlaces = filasLinks.map((l) => l.linkId)
  // El último corte de cada Link en donde está ahora: dice desde cuándo está como está.
  const cortes = !enlaces.length ? [] : await ctx.bd.selectDistinctOn([linkCortes.linkId, linkCortes.sistemaId]).from(linkCortes)
    .where(inArray(linkCortes.linkId, enlaces)).orderBy(linkCortes.linkId, linkCortes.sistemaId, desc(linkCortes.desde))
  const leidos = Map.groupBy(enlaces.length ? await lectores(ctx, inArray(links.linkId, enlaces)) : [], (x) => x.link.sistemaId!)
  const corteDe = new Map(cortes.map((c) => [`${c.linkId}|${c.sistemaId}`, c]))
  const instalando = lista.filter((s) => enPuestaEnMarcha(s.instalado, hoyDe(s), filasVisitas.filter((v) => v.sistemaId === s.id)))
  const primeras = await primerasLecturas(ctx, instalando)
  const [mapaEquipos, mapaStrings, mapaDiarios, mapaHoras, mapaVisitas, mapaAlertas, mapaTecnicos, mapaCubos] = [
    porSistema(filasEquipos), porSistema(filasStrings), porSistema(filasDiarios), porSistema(filasHoras), porSistema(filasVisitas), porSistema(abiertas), porSistema(filasAsignaciones), porSistema(filasCubos),
  ]
  const linksDe = Map.groupBy(filasLinks, (l) => l.sistemaId!)
  const ultimoDe = new Map(filasUltimos.map((x) => [x.sistemaId, x]))
  const clienteDe = new Map(filasClientes.map((c) => [c.id, c]))
  const saludDe = new Map(filasSaludes.map((x) => [x.sistemaId, x.puntaje]))
  const llenos = await diasLlenos(ctx, lista.filter((s) => (mapaEquipos.get(s.id) ?? []).some((e) => e.tipo === 'bateria')).map((s) => s.id), new Date(medianoche.getTime() - 7 * 86_400_000), ahora)
  const parados = await diasParados(ctx, lista, new Date(medianoche.getTime() - 7 * 86_400_000), ahora)
  // El sol de la semana, una vez para todos los reales.
  const sol = filasUltimos.some((x) => x.origen === 'real') ? await solReal(ctx, sumarDias(hoy, -8), hoy) : null
  const perfiles = new Map<string, Perfil>(lista.map((s) => [s.id, armarPerfil({ equipos: mapaEquipos.get(s.id) ?? [], strings: mapaStrings.get(s.id) ?? [] })]))

  const provincias = new Map<string | null, { sistemas: number; kwp: (number | null)[]; hoy: (number | null)[] }>()
  const avisos: (Api.Flota['alertas'][number] & { peso: number; fila: Alerta })[] = []
  const actividad: Api.Flota['actividad'] = []
  const estados = { bien: 0, aviso: 0, falla: 0, sin_conexion: 0, sin_datos: 0 }
  const potencias: (number | null)[] = [], hoyKwh: (number | null)[] = [], mesKwh: (number | null)[] = []
  let conDatos = 0, incompletos = 0, diasIncompletos = 0
  const delDia = { pv: [] as number[][], consumo: [] as number[][], esperado: [] as number[][], comparable: [] as number[][], conDatos: [] as number[], puntos: 48 }
  const consumos: (number | null)[] = [], capacidades: (number | null)[] = [], almacenados: (number | null)[] = [], leidas: (number | null)[] = []
  const esCliente = u.rol === 'cliente'
  // Lo que ya tiene cobro, para decirle a la oficina lo que falta por apuntar.
  const cobrados = new Map<string, Cobrado[]>()
  if (u.rol === 'administrador' && ids.length) {
    for (const f of await ctx.bd.select({ de: facturas.sistemaId, desde: facturas.periodoDesde, hasta: facturas.periodoHasta }).from(facturas).where(inArray(facturas.sistemaId, ids))) cobrados.set(f.de, [...(cobrados.get(f.de) ?? []), f])
  }

  const tocan = await proximosMantenimientos(ctx, lista.map((s) => s.id))
  const sistemas = lista.map((s): Api.SistemaFlota => {
    const p = perfiles.get(s.id)!
    const suyosLinks = linksDe.get(s.id) ?? [], link = comoUno(suyosLinks), ultimo = ultimoDe.get(s.id)
    const lectura = ultimo ? lecturaDesde(ultimo, link?.equipo, ahora) : null
    const viva = lectura && !lectura.antigua ? lectura : null
    const todas = mapaAlertas.get(s.id) ?? []
    const suyas = todas.filter((a) => leToca(a, u.rol, ctx.funciones.apagadas))
    const activas = suyas.filter((a) => !a.hasta)
    const situacion = armarSituacion(ctx, s, p, link, lectura, todas.filter((a) => !a.hasta))
    const equipoDistinto = activas.some((a) => a.codigo === EQUIPO_DISTINTO)
    const origen = ultimo?.origen ?? null
    const dias = (mapaDiarios.get(s.id) ?? []).filter((d) => origen === null || d.origen === origen)
    const elHoy = hoyDe(s)

    const n = (k: string) => (typeof viva?.valores[k] === 'number' ? (viva.valores[k] as number) : null)
    const produccion = n('pv.potencia'), vanAhora = viva?.ausentes?.['pv.potencia']?.van, deHoy = dias.find((d) => d.dia === elHoy), hoyPv = deHoy?.pv ?? null, vanHoy = deHoy?.van?.pv
    const paneles = panelesDe(s, p, sinVer(todas))
    const semana = dias.filter((d) => d.dia < elHoy && d.dia >= sumarDias(elHoy, -7) && d.pv !== null && d.cobertura >= 0.8)
    const andando = semana.filter((d) => !parados.get(s.id)?.has(d.dia)), libres = andando.filter((d) => !llenos.get(s.id)?.has(d.dia))
    const esperado = paneles.grupos.length ? sumar(libres.map((d) => esperadoDia(d.dia, paneles, origen === 'real' ? sol : null))) : null
    const chispa = new Array<number | null>(24).fill(null)
    for (const h of mapaHoras.get(s.id) ?? []) {
      const i = Number(h.hora) - hace24
      if (i >= 0 && i < 24 && (origen === null || h.origen === origen) && h.pv !== null) chispa[i] = Math.round(Number(h.pv))
    }

    // Hoy, por medias horas.
    const inicio = inicioDia(elHoy, s.zonaHoraria).getTime()
    const puntos = Math.round((inicioDia(sumarDias(elHoy, 1), s.zonaHoraria).getTime() - inicio) / MEDIA_HORA)
    const cubosHoy = (mapaCubos.get(s.id) ?? []).filter((c) => c.ts.getTime() >= inicio && c.ts.getTime() < inicio + puntos * MEDIA_HORA)
    const porMediaHora = (k: 'pv' | 'carga') => {
      const cubetas = Array.from({ length: puntos }, () => [] as number[])
      for (const c of cubosHoy) if (c[k] !== null && (origen === null || c.origen === origen)) cubetas[Math.floor((c.ts.getTime() - inicio) / MEDIA_HORA)]!.push(c[k]! / 1000)
      return cubetas.map((x) => (x.length ? x.reduce((a, b) => a + b, 0) / x.length : null))
    }
    const pvKw = porMediaHora('pv'), consumoKw = porMediaHora('carga')
    const esperadoKw = paneles.grupos.length ? kwNormal(paneles, inicio, puntos, esperadoDia(elHoy, paneles)) : null
    delDia.puntos = puntos
    for (let i = 0; i < puntos; i++) {
      const suma = (lista: number[][], v: number | null | undefined) => { if (v !== null && v !== undefined) (lista[i] ??= []).push(v) }
      suma(delDia.pv, pvKw[i])
      suma(delDia.consumo, consumoKw[i])
      suma(delDia.esperado, esperadoKw?.[i])
      if (pvKw[i] !== null) suma(delDia.comparable, esperadoKw?.[i])
      if (pvKw[i] !== null || consumoKw[i] !== null) delDia.conDatos[i] = (delDia.conDatos[i] ?? 0) + 1
    }

    consumos.push(n('carga.potencia'))
    if (p.conBateria) {
      const soc = n('bateria.soc'), cabe = p.almacenamientoKwh
      capacidades.push(cabe)
      if (soc !== null && cabe !== null) {
        almacenados.push((cabe * soc) / 100)
        leidas.push(cabe)
      }
    }

    const desdeQueLlego = link ? link.vinculado ?? link.registradoDesde : null
    const inversor = p.equipos.find((e) => e.tipo === 'inversor')
    const reciente = instalando.includes(s)

    const critica = activas.some((a) => a.gravedad === 'critica')
    const estado: Api.EstadoFlota = s.averia || critica || situacion.tono === 'urgente' ? 'falla'
      : !link ? 'sin_datos'
      : !link.enLinea || (situacion.tono === 'sin_datos' && !!lectura) ? 'sin_conexion'
      : situacion.tono === 'sin_datos' ? 'sin_datos'
      : situacion.tono === 'aviso' || equipoDistinto || activas.some((a) => a.gravedad === 'aviso') ? 'aviso' : 'bien'
    estados[estado]++
    if (viva) conDatos++
    if (vanAhora || vanHoy) incompletos++
    // Al total de todos se suma lo que se sabe de cada uno, y se dice de cuántos no es entero.
    const hoySuma = hoyPv ?? vanHoy?.valor ?? null
    potencias.push(produccion ?? vanAhora?.valor ?? null)
    hoyKwh.push(hoySuma)
    diasIncompletos += dias.filter((d) => d.dia >= mes && d.van).length
    mesKwh.push(sumar(dias.filter((d) => d.dia >= mes).map((d) => d.pv ?? d.van?.pv?.valor)))
    const prov = provincias.get(s.provincia) ?? { sistemas: 0, kwp: [], hoy: [] }
    provincias.set(s.provincia, { sistemas: prov.sistemas + 1, kwp: [...prov.kwp, p.potenciaKwp], hoy: [...prov.hoy, hoySuma] })

    // La semana solo dice cómo va si llega hasta ayer y no está averiado ahora: si no, el número engaña.
    const sinDecir = !semana.some((d) => d.dia === sumarDias(elHoy, -1)) ? 'sin_datos'
      : s.averia || activas.some((a) => a.gravedad === 'critica' && a.clase === 'equipo') ? 'averiado' : null

    const momento = { s: situacion, zona: s.zonaHoraria, momento: ahora, escena: s.escena }
    for (const a of activas) avisos.push({ sistemaId: s.id, sistema: s.nombre, alerta: alertaApi(a, u.rol, momento), peso: PESO[a.gravedad], fila: a })
    for (const a of suyas) {
      if (a.desde.getTime() < ahora.getTime() - DIAS_ACTIVIDAD * 86_400_000 || a.clase === 'garantia') continue
      actividad.push({ ts: a.desde.toISOString(), tipo: 'alerta', sistemaId: s.id, sistema: s.nombre, texto: alertaApi(a, u.rol, momento).titulo, asunto: a.asunto })
    }

    return {
      id: s.id, nombre: s.nombre, cliente: esCliente ? null : clienteDe.get(s.clienteId)?.nombre ?? null, sector: s.sector, provincia: s.provincia,
      latitud: s.latitud, longitud: s.longitud, tipo: s.tipo, escena: s.escena, estado, situacion,
      potenciaKwp: p.potenciaKwp, salud: saludDe.get(s.id) ?? null, alertas: activas.length, equipoDistinto,
      socPct: !p.conBateria ? falta('sin_bateria') : medido(n('bateria.soc'), viva ? 'sin_medida' : 'sin_datos', 0),
      produccionW: medidoDe(produccion, vanAhora, viva ? 'sin_medida' : 'sin_datos', 0),
      consumoW: (viva?.cargaCalculada ? calculado : medido)(n('carga.potencia'), viva ? 'sin_medida' : 'sin_datos', 0),
      hoyKwh: medidoDe(hoyPv, vanHoy),
      ...(viva?.inversores && { inversores: viva.inversores }),
      ...(!esCliente && { averiado: s.averia }),
      rendimiento: !p.potenciaKwp ? falta('sin_potencia') : sinDecir ? falta(sinDecir) : estimado(esperado && libres.length >= 4 ? sumar(libres.map((d) => d.pv))! / esperado : null, andando.length >= 4 && libres.length < 4 ? 'bateria_llena' : andando.length < semana.length ? 'averiado' : 'sin_historia', 3),
      supuesto: supuestosDe(paneles.grupos),
      chispa,
      ultimaLectura: link?.ultimaLectura?.toISOString() ?? lectura?.ts ?? null,
      tecnico: !esCliente && mapaTecnicos.get(s.id)?.[0] ? { id: mapaTecnicos.get(s.id)![0]!.id, nombre: mapaTecnicos.get(s.id)![0]!.nombre } : null,
      zonaHoraria: s.zonaHoraria,
      almacenamientoKwh: p.almacenamientoKwh,
      inversor: inversor ? { marca: inversor.marca, modelo: inversor.modelo, potenciaKw: p.inversorKw } : null,
      foto: portadas.get(s.id) ?? null,
      mantenimiento: tocan.get(s.id) ?? null,
      monitoreo: !link ? null : armarMonitoreo(link, {
        ...enlacesApi(link.linkId, (leidos.get(s.id) ?? []).map((x) => ({ ...x, inversorId: p.equipos.find((i) => i.id === x.inversorId)?.id ?? null })), inversoresDe(p).length),
        origen: ultimo?.origen, planta: s.plantaEmulada, estar: estarSegun(ctx, link, corteDe.get(`${link.linkId}|${s.id}`)),
        llegaron: desdeQueLlego
          ? contarLlegadas({ ...s, conBateria: p.conBateria }, desdeQueLlego, ahora, (mapaCubos.get(s.id) ?? []).map((c) => c.ts), mapaDiarios.get(s.id) ?? [])
          : { hoy: null, dias30: null },
      }),
      dia: { pvKw: pvKw.map((v) => (v === null ? null : redondo(v))), esperadoKw: Array.from({ length: puntos }, (_, i) => (esperadoKw ? redondo(esperadoKw[i]!) : null)) },
      puesta: reciente ? { instalado: s.instalado, primeraLectura: primeras.get(s.id)?.toISOString() ?? null } : null,
      // Al técnico no le llega ningún importe, y con la cuota iría uno.
      contrato: u.rol === 'tecnico' || !s.contrato ? null : {
        nombre: s.contrato.nombre, desde: s.contrato.desde ?? null, vence: s.contrato.vence, cubreMantenimiento: s.contrato.cubreMantenimiento,
        visitas: visitasDelPlan(s, mapaVisitas.get(s.id) ?? []), cuota: cuotaApi(s.contrato.cuota),
      },
      ...(u.rol !== 'tecnico' && s.contrato?.cuota && { cobroDelPlan: cobroDelPlan(s.contrato, u.rol === 'administrador' ? cobrados.get(s.id) ?? [] : null, diaLocal(ahora, s.zonaHoraria)) }),
    }
  })

  const porId = new Map(lista.map((s) => [s.id, s]))
  const nombreDe = (id: string) => porId.get(id)!.nombre
  const vivas = filasVisitas.filter((v) => (VISITA_ABIERTA as readonly string[]).includes(v.estado)).sort((a, b) => a.programada.getTime() - b.programada.getTime())
  const hechas = filasVisitas.filter((v) => { const s = porId.get(v.sistemaId)!; return v.estado === 'cerrada' && diaLocal(v.programada, s.zonaHoraria) === hoyDe(s) })
    .sort((a, b) => a.programada.getTime() - b.programada.getTime())
  const conFotos = [...vivas, ...hechas].map((v) => v.id)
  const fotosVivas = conFotos.length ? await ctx.bd.select().from(fotos).where(inArray(fotos.visitaId, conFotos)).orderBy(asc(fotos.tomada)) : []
  // Con nombre, todo el equipo: lo hecho sigue siendo de quien lo hizo. La carga, solo de los técnicos con acceso.
  const gente = await ctx.bd.select({ id: usuarios.id, nombre: usuarios.nombre, rol: usuarios.rol, sinAcceso: usuarios.sinAcceso }).from(usuarios).where(ne(usuarios.rol, 'cliente')).orderBy(asc(usuarios.nombre))
  const tecnicos = gente.filter((t) => t.rol === 'tecnico' && !t.sinAcceso), nombreTecnico = new Map(gente.map((t) => [t.id, t.nombre]))
  const resumida = (v: (typeof filasVisitas)[number]) => {
    const s = porId.get(v.sistemaId)!
    const c = clienteDe.get(s.clienteId)
    const resumen = armarResumen(ctx, v, u.rol, {
      s, tecnico: v.tecnicoId ? nombreTecnico.get(v.tecnicoId) ?? null : null, fotos: fotosVivas.filter((f) => f.visitaId === v.id),
      contacto: esCliente || !c ? null : { nombre: c.nombre, telefono: c.telefono, direccion: s.direccion, latitud: s.latitud, longitud: s.longitud },
      perfil: v.sistemaInicial ? armarPerfil(v.sistemaInicial) : perfiles.get(s.id),
    })
    // Lo que aún no se ha validado, para el cliente solo existe (como en `/visitas`).
    return esCliente && v.estado !== 'cerrada' ? { ...resumen, salud: null, resumen: null, avance: 0, portada: null } : resumen
  }
  const enFila = vivas.map(resumida)

  const agenda: Api.Flota['agenda'] = enFila
  // Qué llevar es cosa de quien va: lo mismo que `llevarDe` da en la visita, con lo de todas leído de una vez.
  if (!esCliente) {
    const deAvisos = vivas.flatMap((v) => v.alertaId ?? []), deHallazgos = vivas.flatMap((v) => v.hallazgoId ?? [])
    const asuntos = new Map((deAvisos.length ? await ctx.bd.select({ id: alertas.id, asunto: alertas.asunto }).from(alertas).where(inArray(alertas.id, deAvisos)) : []).map((a) => [a.id, a.asunto]))
    const tipos = new Map((deHallazgos.length ? await ctx.bd.select({ id: hallazgos.id, tipo: hallazgos.tipo }).from(hallazgos).where(inArray(hallazgos.id, deHallazgos)) : []).map((h) => [h.id, h.tipo]))
    for (const [i, v] of vivas.entries()) {
      const p = v.sistemaInicial ? armarPerfil(v.sistemaInicial) : perfiles.get(v.sistemaId)!
      const llevar = v.llevar ?? proponerLlevar({
        tipo: v.tipo, asunto: v.alertaId ? asuntos.get(v.alertaId) : undefined, hallazgo: v.hallazgoId ? tipos.get(v.hallazgoId) : undefined,
        baterias: p.equipos.filter((e) => e.tipo === 'bateria').length, strings: p.strings.length, conLink: linksDe.has(v.sistemaId),
      })
      agenda[i] = { ...agenda[i]!, llevar }
    }
  }

  const garantias: Api.Flota['vencimientos']['garantias'] = []
  for (const e of filasEquipos) {
    for (const g of e.garantias) {
      const s = porId.get(e.sistemaId)!
      const dias = diasHasta(g.vence, hoyDe(s))
      if (dias >= -30 && dias <= DIAS_GARANTIA) garantias.push({ sistemaId: s.id, sistema: s.nombre, equipoId: e.id, equipo: nombreEquipo(e), concepto: g.concepto, vence: g.vence, dias })
    }
  }
  const mantenimientos: Api.Flota['vencimientos']['mantenimientos'] = []
  for (const s of lista) {
    const vence = tocan.get(s.id)
    if (!vence) continue
    const dias = diasHasta(vence, hoyDe(s))
    if (dias <= DIAS_MANTENIMIENTO) mantenimientos.push({ sistemaId: s.id, sistema: s.nombre, vence, dias })
  }
  const contratos = lista.flatMap((s) => {
    if (!s.contrato) return []
    const dias = diasHasta(s.contrato.vence, hoyDe(s))
    return dias >= -30 && dias <= DIAS_CONTRATO ? [{ sistemaId: s.id, sistema: s.nombre, nombre: s.contrato.nombre, vence: s.contrato.vence, dias }] : []
  })

  const pedidas = await ctx.bd.select().from(solicitudes).where(inArray(solicitudes.sistemaId, de))
  for (const x of pedidas) {
    if (x.creada.getTime() >= ahora.getTime() - DIAS_ACTIVIDAD * 86_400_000) actividad.push({ ts: x.creada.toISOString(), tipo: 'solicitud', sistemaId: x.sistemaId, sistema: nombreDe(x.sistemaId), texto: x.detalle || 'Solicitud de servicio' })
  }
  for (const v of filasVisitas) {
    if (v.estado === 'cerrada' && v.cerrada && v.cerrada.getTime() >= ahora.getTime() - DIAS_ACTIVIDAD * 86_400_000) actividad.push({ ts: v.cerrada.toISOString(), tipo: 'visita', sistemaId: v.sistemaId, sistema: nombreDe(v.sistemaId), texto: v.resumen ?? 'Visita cerrada' })
  }

  // Al técnico no le llega ningún importe: de las cotizaciones, en qué van y hasta cuándo valen. Los borradores, solo a la oficina.
  const oficina = u.rol === 'administrador', sinImportes = u.rol === 'tecnico' || u.sinDinero
  const [cotizadas, emitidas] = await Promise.all([
    ctx.bd.select().from(cotizaciones).where(and(inArray(cotizaciones.sistemaId, de), inArray(cotizaciones.estado, oficina ? ['borrador', 'enviada', 'aceptada'] : ['enviada', 'aceptada']))),
    ctx.bd.select().from(facturas).where(inArray(facturas.sistemaId, de)).orderBy(asc(facturas.emitida)),
  ])
  await anotarEntregas(ctx, u, cotizadas)
  // Lo anulado tampoco se va a cobrar: no está ni entre lo pendiente ni entre lo que espera cobro.
  const saldadas = new Set(emitidas.filter((f) => f.estado !== 'pendiente' || f.anulada).map((f) => f.cotizacionId))
  const porCobrar: Api.Flota['facturas'] = sinImportes ? null : emitidas.filter((f) => f.estado === 'pendiente' && !f.anulada)
    .map((f) => ({ id: f.id, numero: f.numero, sistemaId: f.sistemaId, sistema: nombreDe(f.sistemaId), moneda: f.moneda, total: f.total, emitida: f.emitida }))
  const cobros: Api.Flota['cotizaciones'] = conSistema(u.sinDinero ? [] : cotizadas).filter((c) => !saldadas.has(c.id)).map((c) => ({
    id: c.id, numero: c.numero, sistemaId: c.sistemaId, sistema: nombreDe(c.sistemaId), moneda: sinImportes ? null : c.moneda, total: sinImportes ? null : c.total, estado: c.estado, vence: c.vence,
  })).sort((a, b) => a.vence.localeCompare(b.vence))

  const cargaDe = u.rol !== 'administrador' ? null : await (async () => {
    const todas = await ctx.bd.select({ tecnicoId: asignaciones.tecnicoId }).from(asignaciones)
    return tecnicos.map((t) => {
      const suyas = vivas.filter((v) => v.tecnicoId === t.id)
      return { id: t.id, nombre: t.nombre, sistemas: todas.filter((a) => a.tecnicoId === t.id).length, visitas: suyas.length, proxima: suyas.find((v) => v.estado === 'programada' && v.programada >= ahora)?.programada.toISOString() ?? null }
    })
  })()

  const conPotencia = sumar(sistemas.map((s) => s.potenciaKwp))
  return {
    ts: ahora.toISOString(),
    resumen: {
      sistemas: lista.length, conDatos, ...(incompletos > 0 && { incompletos }),
      potenciaKwp: calculado(conPotencia, 'sin_potencia'),
      produccionW: medido(sumar(potencias), 'sin_datos', 0),
      hoyKwh: medido(sumar(hoyKwh), 'sin_datos', 1),
      mesKwh: medido(sumar(mesKwh), 'sin_datos', 1), ...(diasIncompletos && { diasIncompletos }),
      consumoW: medido(sumar(consumos), 'sin_datos', 0),
      almacenadoKwh: calculado(sumar(almacenados), capacidades.length ? 'sin_datos' : 'sin_bateria'),
      capacidadKwh: calculado(sumar(capacidades), 'sin_bateria'),
      capacidadLeidaKwh: sumar(leidas),
    },
    dia: {
      fecha: hoy, intervaloMin: MEDIA_HORA / 60_000,
      pvKw: sumaPorPunto(delDia.pv, delDia.puntos), consumoKw: sumaPorPunto(delDia.consumo, delDia.puntos), esperadoKw: sumaPorPunto(delDia.esperado, delDia.puntos),
      esperadoConDatosKw: sumaPorPunto(delDia.comparable, delDia.puntos),
      conDatos: Array.from({ length: delDia.puntos }, (_, i) => delDia.conDatos[i] ?? 0),
    },
    estados,
    provincias: [...provincias].map(([provincia, x]) => ({
      provincia, sistemas: x.sistemas, potenciaKwp: sumar(x.kwp) === null ? null : redondo(sumar(x.kwp)!), hoyKwh: sumar(x.hoy) === null ? null : redondo(sumar(x.hoy)!, 1),
    })).sort((a, b) => b.sistemas - a.sistemas || (a.provincia ?? '~').localeCompare(b.provincia ?? '~', 'es')),
    sistemas,
    alertas: await conLeidos(ctx, u.id, avisos.sort((a, b) => b.peso - a.peso || b.alerta.desde.localeCompare(a.alerta.desde)).slice(0, esCliente ? 50 : TOPE_AVISOS)),
    agenda,
    ...(agendaEntera && { porAgendar: porAgendar(await agendaEntera).length }),
    hechas: hechas.map(resumida),
    vencimientos: {
      garantias: garantias.sort((a, b) => a.dias - b.dias),
      mantenimientos: mantenimientos.sort((a, b) => a.dias - b.dias),
      contratos: contratos.sort((a, b) => a.dias - b.dias),
      ...(u.rol === 'administrador' && { tarifas: porRenovar(TARIFAS, diaLocal(ctx.ahora(), ZONA)) }),
    },
    cotizaciones: cobros,
    facturas: porCobrar,
    solicitudes: pedidas.filter((x) => x.estado === 'enviada').sort((a, b) => a.creada.getTime() - b.creada.getTime())
      .map((x) => ({ sistemaId: x.sistemaId, sistema: nombreDe(x.sistemaId), solicitud: solicitudApi(x, u.rol) })),
    actividad: actividad.sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, 40),
    tecnicos: cargaDe,
  }
}
