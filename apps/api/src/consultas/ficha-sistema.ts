/** Todo lo que pinta la ficha de un sistema, de una vez. Cada cosa se calcula donde ya se calculaba; aquí se junta. */
import { and, asc, desc, eq, gte, inArray, ne, sql } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { cotizaciones, diarios, fotos, hallazgos, links, ultimos, visitas } from '../bd/esquema.ts'
import { alertaApi, alertasActivas, leToca, sinVer } from '../alertas.ts'
import type { Ctx } from '../contexto.ts'
import { propuesta } from '../dominio/acometida.ts'
import { calculado, estimado, falta, medido } from '../dominio/dato.ts'
import { esperadoDia, supuestosDe } from '../dominio/produccion.ts'
import { diaLocal, sumarDias } from '../dominio/tiempo.ts'
import { panelesDe } from './analisis.ts'
import { paraOficina } from './cotizaciones.ts'
import { anotarEntregas } from './deshacer.ts'
import { conHora } from './agenda.ts'
import { casosDe } from './casos.ts'
import { enlaceDe } from './enlaces.ts'
import { plantaDe } from './planta.ts'
import { perfilDe, type Perfil } from './equipos.ts'
import { imagenDe, lecturasDe, tecnicaDe } from './ficha.ts'
import { circuitoDe, leerInstalacion } from './instalacion.ts'
import { consolidar, consolidarDia, origenActual } from './historia.ts'
import { fichaMonitoreo } from './monitoreo.ts'
import { proximoMantenimiento } from './motivos.ts'
import { puestaDe } from './puesta.ts'
import { calcularSalud } from './salud.ts'
import { detalleSistema, type Quien, type Sistema } from './sistemas.ts'
import { lecturaDe, lecturaPara, perfilDeRegistros } from './vivo.ts'
import { hallazgoApi, resumenVisita } from './visitas.ts'

type Link = typeof links.$inferSelect

async function hoyDe(ctx: Ctx, s: Sistema, perfil: Perfil, sinVer: string[]): Promise<Api.FichaSistema['hoy']> {
  const fecha = diaLocal(ctx.ahora(), s.zonaHoraria)
  await consolidar(ctx, s.id)
  await consolidarDia(ctx, s.id, fecha)
  const origen = await origenActual(ctx, s.id)
  const [d] = await ctx.bd.select().from(diarios).where(and(eq(diarios.sistemaId, s.id), eq(diarios.dia, fecha)))
  const fila = d?.origen === origen ? d : undefined
  const paneles = panelesDe(s, perfil, sinVer)
  return {
    fecha, pvKwh: calculado(fila?.pv, 'sin_datos', 2), consumoKwh: calculado(fila?.carga, 'sin_datos', 2),
    esperadoKwh: paneles.grupos.length ? estimado(esperadoDia(fecha, paneles), 'sin_potencia', 1) : falta('sin_potencia'),
    supuesto: supuestosDe(paneles.grupos),
  }
}

/** La anotada; y si no la hay, lo que sugiere lo medido en 30 días, para confirmarlo en la casa. */
async function redDe(ctx: Ctx, s: Sistema, rol: Api.Rol): Promise<Api.Acometida | null> {
  if (s.red || rol === 'cliente') return s.red
  const dias = await ctx.bd.select({ medidas: diarios.medidas }).from(diarios)
    .where(and(eq(diarios.sistemaId, s.id), gte(diarios.dia, sumarDias(diaLocal(ctx.ahora(), s.zonaHoraria), -30))))
  const suele = (clave: string) => {
    const x = dias.flatMap((d) => { const m = d.medidas?.[clave]; return m ? [m[1]] : [] }).sort((a, b) => a - b)
    return x[x.length >> 1] ?? null
  }
  const [u] = await ctx.bd.select({ v: ultimos.valores }).from(ultimos).where(eq(ultimos.sistemaId, s.id))
  const segunda = suele('red.2.tension') ?? u?.v['red.2.tension']
  return propuesta(suele('red.tension'), suele('red.frecuencia'), { trifasico: !!u?.v['red.3.tension'], segundaV: typeof segunda === 'number' ? segunda : null })
}

/** Solo si el perfil con el que el Link lee ese inversor tiene registros de generador. */
function generadorDe(link: Link | undefined, l: Api.Lectura | null): Api.FichaSistema['generador'] {
  if (!perfilDeRegistros(link?.equipo?.perfil)?.registros.some((r) => r.clave.startsWith('generador.'))) return null
  const de = (k: string, decimales: number) => {
    const v = l?.valores[k]
    return medido(typeof v === 'number' ? v : null, l ? 'sin_medida' : 'sin_datos', decimales)
  }
  return { potenciaW: de('generador.potencia', 0), tensionV: de('generador.tension', 1) }
}

/** La que está en marcha; si no, la primera por venir; si todas pasaron su hora, la más reciente. */
async function proximaDe(ctx: Ctx, s: Sistema, rol: Api.Rol): Promise<Api.VisitaResumen | null> {
  const abiertas = (await conHora(ctx, await ctx.bd.select().from(visitas).where(and(eq(visitas.sistemaId, s.id), inArray(visitas.estado, ['programada', 'en_curso'])))))
    .sort((a, b) => a.programada.getTime() - b.programada.getTime())
  const v = abiertas.find((x) => x.estado === 'en_curso') ?? abiertas.find((x) => x.programada >= ctx.ahora()) ?? abiertas.at(-1)
  if (!v) return null
  const r = await resumenVisita(ctx, v, rol)
  // De lo que aún no se ha publicado, el cliente solo sabe que existe, cuándo y por qué.
  return rol === 'cliente' ? { ...r, salud: null, resumen: null, avance: 0, portada: null } : r
}

async function hallazgosAbiertos(ctx: Ctx, s: Sistema, rol: Api.Rol): Promise<Api.HallazgoAbierto[]> {
  const filas = await ctx.bd.select({ h: hallazgos, cerrada: visitas.cerrada, hoja: sql<string>`${visitas.plantilla} ->> 'id'` }).from(hallazgos).innerJoin(visitas, eq(hallazgos.visitaId, visitas.id))
    .where(and(eq(visitas.sistemaId, s.id), eq(visitas.estado, 'cerrada'), inArray(hallazgos.estado, ['abierto', 'en_cotizacion'])))
    .orderBy(desc(visitas.cerrada), asc(hallazgos.titulo))
  if (!filas.length) return []
  const suyas = await ctx.bd.select().from(fotos).where(inArray(fotos.visitaId, [...new Set(filas.map((f) => f.h.visitaId))]))
  return filas.map(({ h, cerrada, hoja }) => ({
    ...hallazgoApi(h, suyas.filter((f) => f.visitaId === h.visitaId), rol, hoja), visitaId: h.visitaId, fecha: diaLocal(cerrada!, s.zonaHoraria),
  }))
}

/** Al técnico, sin importes: sabe qué se cotizó y en qué quedó. */
async function cotizacionesDe(ctx: Ctx, s: Sistema, u: Quien): Promise<Api.FichaSistema['cotizaciones']> {
  if (u.sinDinero) return []
  const hoy = diaLocal(ctx.ahora(), s.zonaHoraria)
  const filas = await ctx.bd.select().from(cotizaciones).where(and(eq(cotizaciones.sistemaId, s.id), ne(cotizaciones.estado, 'borrador'))).orderBy(desc(cotizaciones.numero))
  await anotarEntregas(ctx, u, filas)
  const sinImportes = u.rol === 'tecnico'
  // La ficha no lleva borradores ni quién contestó por el cliente: de la oficina, solo si se le entregó y si la respuesta se deshace.
  const oficina = u.rol === 'administrador' ? await paraOficina(ctx, filas, () => hoy) : null
  return filas.map((c) => ({
    id: c.id, numero: c.numero, motivo: c.motivo, estado: c.estado === 'enviada' && c.vence < hoy ? 'vencida' : c.estado, vence: c.vence,
    cubierto: c.cubierto, hallazgoId: c.hallazgoId, enviada: c.enviada?.toISOString() ?? null,
    moneda: sinImportes ? null : c.moneda, total: sinImportes ? null : c.total,
    ...(oficina && { seguimiento: oficina.get(c.id)!.seguimiento, noSeDeshace: oficina.get(c.id)!.noSeDeshace }),
  }))
}

export async function fichaSistema(ctx: Ctx, u: Quien, s: Sistema): Promise<Api.FichaSistema> {
  const rol = u.rol, ahora = ctx.ahora()
  // Primero la salud: deja guardada la de hoy, que es la que lee el resumen.
  const salud = await calcularSalud(ctx, s, ahora, rol)
  const sistema = await detalleSistema(ctx, s, rol)
  const perfil = await perfilDe(ctx, s.id)
  const cruda = await lecturaDe(ctx, s.id)
  const lectura = cruda && lecturaPara(cruda, rol)
  const link = await enlaceDe(ctx, s.id)
  const todas = await alertasActivas(ctx, s.id)
  const activas = todas.filter((a) => leToca(a, rol, ctx.funciones.apagadas))
  const momento = { s: sistema.situacion, zona: s.zonaHoraria, momento: ahora, escena: s.escena }
  const vence = await proximoMantenimiento(ctx, s.id)
  const planta = await plantaDe(ctx, s.id)
  // El Link habla con un inversor: es de él lo que dice.
  const dice = (id: string) => (planta.inversores.length > 1 ? planta.links.find((l) => l.inversorId === id)?.link : planta.inversores[0]?.id === id ? link : undefined)?.equipo?.firmware ?? null

  return {
    ts: ahora.toISOString(),
    sistema,
    salud,
    lectura,
    equipos: perfil.equipos.map((e) => ({
      id: e.id,
      imagen: imagenDe(e),
      firmware: dice(e.id),
      cambiado: e.reemplazaA ? e.instalado : null,
      lecturas: lecturasDe(e, perfil, lectura, rol),
      tecnica: tecnicaDe(e),
    })),
    hoy: await hoyDe(ctx, s, perfil, sinVer(todas)),
    generador: generadorDe(link, lectura),
    circuito: circuitoDe(s, await leerInstalacion(ctx, s)),
    red: await redDe(ctx, s, rol),
    alertas: activas.map((a) => alertaApi(a, rol, momento)),
    casos: await casosDe({ ctx, u, s, perfil, activas, lectura, momento, link, salud }),
    proximaVisita: await proximaDe(ctx, s, rol),
    mantenimientoVence: vence,
    monitoreo: await fichaMonitoreo(ctx, s.id, rol),
    puesta: await puestaDe(ctx, s, perfil, link, rol),
    hallazgos: await hallazgosAbiertos(ctx, s, rol),
    cotizaciones: await cotizacionesDe(ctx, s, u),
  }
}
