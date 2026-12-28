import { and, asc, eq, inArray, like, lt, ne, sql } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { alertas, campoVisita, clientes, fotos, hallazgos, hechosVisita, links, sistemas, solicitudes, usuarios, visitas } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { esta, estabaEncendida } from '../funciones.ts'
import { TOPE_GRAVE } from '../dominio/indice.ts'
import { saludVisita } from '../dominio/salud-visita.ts'
import { proponerLlevar } from '../dominio/llevar.ts'
import { diaLocal } from '../dominio/tiempo.ts'
import { avance, esDeLaHoja, sinHoja, sinRevisar, type Contexto } from '@electsun/contratos/visita'
import { armarPerfil, enmascarar, equipoApi, inversoresDe, nombreDe, perfilDe, perfilesDe, type Perfil } from './equipos.ts'
import { contactoCon, VISITA_ABIERTA, type Cliente } from './sistemas.ts'
import { conHora, llegoDe, puestasDe, cargar, soltadaDe, terminoDe, type ConHora } from './agenda.ts'
import { DURACION_MIN, motivosDeLaCasa, origenDe, proximoMantenimiento } from './motivos.ts'
import { lasDelViaje } from './quien-va.ts'
import { campoDeFoto, dePortada, plantillaCliente, respuestasCliente, veCampo, veFoto, type DeHallazgo } from './para-cliente.ts'
import { lecturaPara } from './vivo.ts'

export type Visita = typeof visitas.$inferSelect

export const contextoDe = (tipo: Api.TipoSistema, p: Perfil): Contexto => ({
  tipo,
  string: p.strings.map((s) => ({ id: s.id, nombre: s.nombre })),
  bateria: p.equipos.filter((e) => e.tipo === 'bateria').map((e) => ({ id: e.id, nombre: nombreDe(e) })),
})

/** Cómo era el sistema en esa visita: lo que guardó al empezar, o lo de hoy si aún no empezó o es anterior. */
export const perfilVisita = async (ctx: Ctx, v: Visita): Promise<Perfil> => (v.sistemaInicial ? armarPerfil(v.sistemaInicial) : perfilDe(ctx, v.sistemaId))

/** Lo mismo, para muchas. */
async function perfilesVisita(ctx: Ctx, filas: Visita[]): Promise<(v: Visita) => Perfil> {
  const hoy = await perfilesDe(ctx, filas.flatMap((v) => (v.sistemaInicial ? [] : v.sistemaId)))
  return (v) => (v.sistemaInicial ? armarPerfil(v.sistemaInicial) : hoy.get(v.sistemaId)!)
}

/** Qué llevar a cada una: la lista guardada o, si nadie la ha tocado, la que se propone. De una cerrada o cancelada sin lista no se inventa una. */
export async function llevanDe(ctx: Ctx, filas: Visita[]): Promise<Map<string, Api.ItemLlevar[] | null>> {
  const faltan = filas.filter((v) => !v.llevar && v.estado !== 'cerrada' && v.estado !== 'cancelada'), avisos = faltan.flatMap((v) => v.alertaId ?? []), deHallazgos = faltan.flatMap((v) => v.hallazgoId ?? [])
  const propuestas = new Map<string, Api.ItemLlevar[]>()
  if (faltan.length) {
    const perfil = await perfilesVisita(ctx, faltan)
    const asuntos = new Map(avisos.length ? (await ctx.bd.select({ id: alertas.id, asunto: alertas.asunto }).from(alertas).where(inArray(alertas.id, avisos))).map((a) => [a.id, a.asunto]) : [])
    const tipos = new Map(deHallazgos.length ? (await ctx.bd.select({ id: hallazgos.id, tipo: hallazgos.tipo }).from(hallazgos).where(inArray(hallazgos.id, deHallazgos))).map((h) => [h.id, h.tipo]) : [])
    const conLink = new Set((await ctx.bd.select({ de: links.sistemaId }).from(links).where(inArray(links.sistemaId, faltan.map((v) => v.sistemaId)))).map((l) => l.de))
    for (const v of faltan) {
      const p = perfil(v)
      propuestas.set(v.id, proponerLlevar({
        tipo: v.tipo, asunto: asuntos.get(v.alertaId ?? ''), hallazgo: tipos.get(v.hallazgoId ?? ''),
        baterias: p.equipos.filter((e) => e.tipo === 'bateria').length, strings: p.strings.length, conLink: conLink.has(v.sistemaId),
      }))
    }
  }
  return new Map(filas.map((v) => [v.id, v.llevar ?? propuestas.get(v.id) ?? null]))
}
export const llevarDe = async (ctx: Ctx, v: Visita) => (await llevanDe(ctx, [v])).get(v.id)!

/** Cuándo se hará el próximo mantenimiento: el día de la visita que va por él o, si nadie la ha puesto, el que toca. */
async function proximaDe(ctx: Ctx, sistemaId: string): Promise<string | null> {
  const toca = await proximoMantenimiento(ctx, sistemaId)
  const [abierta] = await ctx.bd.select({ id: visitas.id }).from(visitas).where(and(eq(visitas.sistemaId, sistemaId), inArray(visitas.estado, [...VISITA_ABIERTA]))).limit(1)
  if (!abierta) return toca
  const { agenda } = await cargar(ctx)
  const puesta = [...puestasDe(agenda).values()].find((p) => p.parada.casa === sistemaId && p.parada.motivos.some((m) => m.tipo === 'mantenimiento'))
  return puesta?.dia ?? toca
}

/** Pasó su hora sin que nadie la empezara: la fecha ya no vale. */
export const porConfirmar = (ctx: Ctx, v: Pick<ConHora<Visita>, 'estado' | 'programada'>) => v.estado === 'programada' && v.programada < ctx.ahora()

export const fotosDe = (ctx: Ctx, visitaId: string) => ctx.bd.select().from(fotos).where(eq(fotos.visitaId, visitaId)).orderBy(asc(fotos.tomada))

export const fotoApi = (f: typeof fotos.$inferSelect): Api.Foto =>
  ({ id: f.id, url: `/api/fotos/${f.id}`, tipo: f.tipo, rotulo: f.rotulo, tomada: f.tomada.toISOString(), recibida: f.recibida?.toISOString() ?? null, sha256: f.sha256, campo: f.campo ?? (f.hallazgoId && `hallazgo:${f.hallazgoId}`) })

/** La foto como se le manda al cliente: sin nombrar una pregunta que no ve. */
export const fotoCliente = (f: typeof fotos.$inferSelect, plantilla: string, hs: DeHallazgo[]): Api.Foto => ({ ...fotoApi(f), campo: campoDeFoto(plantilla, f, hs) })

/** `plantilla`: la de su visita. Solo hace falta para el cliente. */
export const hallazgoApi = (h: typeof hallazgos.$inferSelect, suyas: (typeof fotos.$inferSelect)[], rol: Api.Rol, plantilla = ''): Api.Hallazgo => ({
  id: h.id, tipo: h.tipo, severidad: h.severidad, titulo: h.titulo, descripcion: h.descripcion, estado: h.estado,
  fotos: suyas.filter((f) => f.hallazgoId === h.id || (h.campo !== null && f.campo === h.campo)).map((f) => (rol === 'cliente' ? fotoCliente(f, plantilla, [h]) : fotoApi(f))),
  equipoId: h.equipoId, motivoDescarte: rol === 'cliente' ? null : h.motivoDescarte, queda: h.queda,
  campo: rol !== 'cliente' || veCampo(plantilla, h.campo) ? h.campo : null,
})

/** La salud de la visita con lo que hay contestado. */
export function calculoDe(p: Perfil, r: Record<string, Api.Respuesta>) {
  const numero = (k: string) => (typeof r[k] === 'number' ? (r[k] as number) : null)
  return saludVisita({
    strings: p.strings.map((s) => ({
      clave: `${s.catalogoId}|${s.enSerie}|${s.azimut}|${s.inclinacion}`, wp: s.wp, imp: s.imp, corriente: numero(`string_corriente#${s.id}`),
    })),
    picoKw: numero('pico_potencia'), kwp: p.potenciaKwp, inversorKw: p.inversorKw,
    cielo: typeof r.cielo === 'string' ? r.cielo : null, irradiancia: numero('irradiancia'),
  })
}

/** Lo que se publicará si nadie lo cambia: lo escrito para el cliente y la salud calculada, con el mismo tope que la del sistema si queda algo grave. El cierre usa esto mismo. */
export function propuestaDe(p: Perfil, v: Visita, encontrados: Pick<typeof hallazgos.$inferSelect, 'severidad' | 'estado' | 'queda'>[]): NonNullable<Api.Visita['propuesta']> {
  const texto = v.respuestas.resumen_cliente
  const { puntaje } = v.saludCalculada ?? calculoDe(p, v.respuestas)
  const grave = encontrados.some((h) => h.severidad === 'alta' && h.queda !== 'aqui' && (h.estado === 'abierto' || h.estado === 'en_cotizacion'))
  return { resumen: (typeof texto === 'string' && texto.trim()) || null, salud: puntaje !== null && grave ? Math.min(puntaje, TOPE_GRAVE) : puntaje }
}

/**
 * La plantilla con la que se enseña y se llena. Con el formulario de mantenimiento apagado, la corta: salvo la visita que ya
 * tiene algo anotado en él o se empezó con él, que lo conserva entero para poder terminarlo.
 */
export function hojaDe(ctx: Ctx, v: Pick<Visita, 'plantilla' | 'respuestas' | 'delInversor' | 'empezada'>, fotos: { campo: string | null }[]): { plantilla: Api.Plantilla; larga: boolean } {
  const larga = esta(ctx, 'hoja') || (!!v.empezada && estabaEncendida(ctx, 'hoja', v.empezada))
    || Object.keys(v.respuestas).some((k) => !v.delInversor?.includes(k) && esDeLaHoja(v.plantilla, k))
    || fotos.some((f) => !!f.campo && esDeLaHoja(v.plantilla, f.campo))
  return { larga, plantilla: larga ? v.plantilla : sinHoja(v.plantilla) }
}

/** `rol`: a quién se le cuenta. */
export const resumenVisita = async (ctx: Ctx, v: Visita, rol: Api.Rol) => (await resumenesDe(ctx, await conHora(ctx, [v]), rol))[0]!

/** El de cada una, en el mismo orden y con las mismas consultas para una que para cientos. La hora sale de la agenda entera: por eso llega ya puesta. */
export async function resumenesDe(ctx: Ctx, filas: ConHora<Visita>[], rol: Api.Rol): Promise<Api.VisitaResumen[]> {
  if (!filas.length) return []
  const casas = new Map((await ctx.bd.select({ s: sistemas, c: clientes }).from(sistemas).innerJoin(clientes, eq(sistemas.clienteId, clientes.id)).where(inArray(sistemas.id, filas.map((v) => v.sistemaId)))).map((x) => [x.s.id, x]))
  const tecnicos = await nombresDe(ctx, filas.map((v) => v.tecnicoId))
  const suyas = Map.groupBy(await ctx.bd.select().from(fotos).where(inArray(fotos.visitaId, filas.map((v) => v.id))).orderBy(asc(fotos.tomada)), (f) => f.visitaId)
  // El perfil solo hace falta para el avance de una visita sin terminar.
  const sinAcabar = filas.filter((v) => v.estado !== 'cerrada' && v.estado !== 'pendiente_validacion'), perfil = await perfilesVisita(ctx, sinAcabar)
  return filas.map((v) => {
    const { s, c } = casas.get(v.sistemaId)!
    return armarResumen(ctx, v, rol, { s, tecnico: tecnicos.get(v.tecnicoId ?? '') ?? null, fotos: suyas.get(v.id) ?? [], cliente: c, perfil: sinAcabar.includes(v) ? perfil(v) : undefined })
  })
}

/** El resumen con todo ya leído: para quien ya lo tiene de otra cosa. */
export function armarResumen(ctx: Ctx, v: ConHora<Visita>, rol: Api.Rol, x: {
  s: typeof sistemas.$inferSelect; tecnico: string | null; fotos: (typeof fotos.$inferSelect)[]; cliente: Cliente | undefined; perfil?: Perfil
}): Api.VisitaResumen {
  // De lo que aún no se ha publicado, el cliente solo sabe que existe, cuándo y por qué.
  const velada = rol === 'cliente' && v.estado !== 'cerrada'
  const candidatas = rol === 'cliente' ? x.fotos.filter((f) => dePortada(v.plantilla.id, f)) : x.fotos
  const portada = candidatas.find((f) => f.tipo === 'despues') ?? candidatas[0]
  return {
    id: v.id, sistemaId: v.sistemaId, sistema: x.s.nombre, sector: x.s.sector, tipo: v.tipo, estado: v.estado,
    tecnicoId: rol === 'cliente' ? null : v.tecnicoId,
    porConfirmar: porConfirmar(ctx, v),
    cancelada: v.cancelada ? { motivo: v.motivoCancelada ?? '', fecha: v.cancelada.toISOString() } : null,
    programada: v.programada.toISOString(), dia: v.dia, dicho: v.dichoDesde === null || v.dichoHasta === null ? null : { desde: v.dichoDesde, hasta: v.dichoHasta }, confirmada: !!v.confirmada,
    ...(rol !== 'cliente' && { soltada: soltadaDe(v), llego: llegoDe(v) }),
    // Nombra la visita de otra casa: al cliente no le toca.
    ...(rol !== 'cliente' && { tramo: v.tramo }),
    cerrada: v.cerrada?.toISOString() ?? null, tecnico: x.tecnico,
    resumen: velada ? null : v.resumen, salud: velada ? null : v.estado === 'cerrada' ? v.salud : (v.saludCalculada?.puntaje ?? null),
    portada: portada && !velada ? fotoApi(portada).url : null,
    contacto: rol !== 'cliente' && x.cliente ? contactoCon(x.s, x.cliente) : null,
    motivo: v.motivo, alertaId: v.alertaId, solicitudId: v.solicitudId, hallazgoId: v.hallazgoId,
    duracionMin: v.duracionMin ?? DURACION_MIN[v.tipo],
    avance: velada ? 0 : v.estado === 'cerrada' || v.estado === 'pendiente_validacion' ? 1
      : x.perfil ? avance(hojaDe(ctx, v, x.fotos).plantilla, contextoDe(x.s.tipo, x.perfil), v.respuestas, x.fotos.map((f) => f.campo)) : 0,
  }
}

/**
 * Lo que quedó sin revisar en las visitas ya hechas de ese sistema y nadie ha contestado después. De cada pregunta manda la
 * última visita que la respondió.
 */
async function porRevisarDe(ctx: Ctx, v: Visita, larga: boolean): Promise<NonNullable<Api.Visita['porRevisar']>> {
  const hecha = sql<Date>`coalesce(${visitas.enviada}, ${visitas.cerrada})`
  const ultimas = ctx.bd.selectDistinctOn([sql`r.clave`], { clave: sql<string>`r.clave`.as('clave'), valor: sql`r.valor`.as('valor'), visitaId: visitas.id })
    .from(visitas).innerJoin(sql`lateral jsonb_each(${visitas.respuestas}) as r(clave, valor)`, sql`true`)
    .where(and(eq(visitas.sistemaId, v.sistemaId), ne(visitas.id, v.id), inArray(visitas.estado, ['pendiente_validacion', 'cerrada']), v.enviada ? lt(hecha, v.enviada) : undefined))
    .orderBy(sql`r.clave`, sql`${hecha} desc`).as('ultimas')
  const quedan = await ctx.bd.select({ clave: ultimas.clave, visitaId: ultimas.visitaId }).from(ultimas).where(sql`jsonb_typeof(${ultimas.valor}) = 'object'`)
  if (!quedan.length) return []
  const de = await ctx.bd.select().from(visitas).where(inArray(visitas.id, [...new Set(quedan.map((q) => q.visitaId))]))
  const [s] = await ctx.bd.select({ tipo: sistemas.tipo, zona: sistemas.zonaHoraria }).from(sistemas).where(eq(sistemas.id, v.sistemaId))
  // Con lo que hay hoy: lo de una batería que ya no está se va con ella.
  const hoy = contextoDe(s!.tipo, await perfilVisita(ctx, v))
  return de.flatMap((x) => sinRevisar(x.plantilla, hoy, x.respuestas).filter((q) => quedan.some((k) => k.clave === q.clave && k.visitaId === x.id) && (larga || !esDeLaHoja(x.plantilla, q.clave)))
    .map((q) => ({ ...q, fecha: diaLocal((x.enviada ?? x.cerrada)!, s!.zona), visitaId: x.id })))
}

/** Qué quedó resuelto y qué no, según el técnico; si no lo dijo, lo que se supuso al enviarla. */
async function cierreDe(ctx: Ctx, v: Visita): Promise<Api.Visita['cierre']> {
  if (!v.enviada) return null
  const marcas = await ctx.bd.select().from(hechosVisita).where(and(eq(hechosVisita.visitaId, v.id), eq(hechosVisita.que, 'termine'))).orderBy(asc(hechosVisita.cuando)), vale = terminoDe(marcas)
  if (!vale) return null
  const enlazadas = await ctx.bd.select({ id: solicitudes.id }).from(solicitudes).where(eq(solicitudes.visitaId, v.id))
  // Y lo que se sumó y el técnico contestó que no quedó hecho, para que la oficina pueda corregirlo.
  const contestadas = await ctx.bd.select({ clave: campoVisita.clave, valor: campoVisita.valor }).from(campoVisita).where(and(eq(campoVisita.visitaId, v.id), like(campoVisita.clave, 'notas.sumado:%')))
  const iba = [...v.motivos.filter((m) => !v.deja?.includes(m)), ...enlazadas.map((s) => `solicitud:${s.id}`), ...contestadas.flatMap((x) => (x.valor === 'no' ? [x.clave.slice('notas.sumado:'.length)] : []))]
  const dicen = await motivosDeLaCasa(ctx, v.sistemaId, [...new Set([...marcas.flatMap((h) => h.resueltos ?? []), ...iba])]), nombres = await nombresDe(ctx, marcas.map((h) => h.tecnicoId))
  // El mismo aviso puede venir con dos nombres, si empeoró entre medias.
  const decir = (ids: string[]) => { const vistos = new Set<string>(); return ids.flatMap((id) => { const texto = dicen.get(id), de = origenDe(id); if (!texto || vistos.has(de)) return []; vistos.add(de); return [{ id, texto }] }) }
  const contar = (h: (typeof marcas)[number]) => {
    const hechos = h.resueltos ?? [], quedaron = new Set(hechos.map(origenDe))
    return {
      quien: h.dijo === 'tecnico' ? nombres.get(h.tecnicoId) ?? null : h.dijo === 'oficina' ? 'La oficina' : null, cuando: h.cuando.toISOString(),
      resueltos: decir(hechos), pendientes: decir(iba.filter((m) => !quedaron.has(origenDe(m)))), nota: h.nota,
    }
  }
  const otros = marcas.filter((h) => h.id !== vale.id && h.dijo !== 'nadie')
  return { dicho: vale.dijo !== 'nadie', ...contar(vale), ...(otros.length && { otros: otros.map(contar) }) }
}

/**
 * La misma visita sin nada de la casa: para quien manda lo que hizo en una que ya no es suya. Ve lo que él anotó; ni a quién
 * llamar, ni lo que mide el equipo, ni las series.
 */
export const sinLaCasa = (v: Api.Visita): Api.Visita => ({
  ...v, contacto: null, lecturaInversor: null, lecturasAnteriores: [], delInversor: null, salud: null, propuesta: null, porRevisar: null, proxima: null,
  respuestas: Object.fromEntries(Object.entries(v.respuestas).filter(([k]) => !v.delInversor?.includes(k))),
  sistemaInicial: v.sistemaInicial && { ...v.sistemaInicial, equipos: v.sistemaInicial.equipos.map((e) => ({ ...e, serie: null, instalado: null, instaladoPor: null, garantias: [], notas: null })) },
})

const nombresDe = async (ctx: Ctx, ids: (string | null)[]) => {
  const suyos = ids.filter((x) => x !== null)
  return new Map(suyos.length ? (await ctx.bd.select({ id: usuarios.id, nombre: usuarios.nombre }).from(usuarios).where(inArray(usuarios.id, suyos))).map((x) => [x.id, x.nombre]) : [])
}

export async function detalleVisita(ctx: Ctx, v: Visita, rol: Api.Rol): Promise<Api.Visita> {
  const suyas = await fotosDe(ctx, v.id)
  const encontrados = await ctx.bd.select().from(hallazgos).where(eq(hallazgos.visitaId, v.id))
  const [sis] = await ctx.bd.select({ zona: sistemas.zonaHoraria }).from(sistemas).where(eq(sistemas.id, v.sistemaId))
  const hoy = diaLocal(ctx.ahora(), sis!.zona)
  const foto = v.sistemaInicial && armarPerfil(v.sistemaInicial)
  // En el informe, la próxima visita es la de la agenda de hoy, no la que se anotó al cerrar.
  let proxima = v.proxima
  if (v.estado === 'cerrada') {
    const dia = await proximaDe(ctx, v.sistemaId)
    proxima = dia && (rol !== 'cliente' || dia >= hoy) ? dia : null
  }
  const otras = rol === 'cliente' ? [] : await lasDelViaje(ctx, v), nombres = await nombresDe(ctx, otras.map((x) => x.tecnicoId))
  const paraEl = rol === 'cliente', hoja = v.plantilla.id, suya = hojaDe(ctx, v, suyas)
  // Lo descartado no le llega, ni sus fotos.
  const vistas = paraEl ? suyas.filter((f) => veFoto(hoja, f, encontrados)) : suyas
  return {
    ...(await resumenVisita(ctx, v, rol)),
    ...(rol !== 'cliente' && {
      aparte: otras.map((x) => ({ id: x.id, tecnico: nombres.get(x.tecnicoId ?? '') ?? null, estado: x.estado })), cierre: await cierreDe(ctx, v),
      ...(v.llego?.faltan && { faltan: v.llego.faltan }),
    }),
    plantilla: paraEl ? plantillaCliente(suya.plantilla) : suya.plantilla,
    respuestas: paraEl ? respuestasCliente(hoja, v.respuestas, encontrados) : v.respuestas,
    fotos: paraEl ? vistas.map((f) => fotoCliente(f, hoja, encontrados)) : vistas.map(fotoApi),
    hallazgos: encontrados.filter((h) => !paraEl || h.estado !== 'descartado').map((h) => hallazgoApi(h, vistas, rol, hoja)),
    lecturaInversor: v.lectura && lecturaPara(v.lectura, rol),
    lecturasAnteriores: v.lecturasAnteriores.map((l) => lecturaPara(l, rol)),
    ...(rol !== 'cliente' && { delInversor: v.delInversor }),
    llevar: rol === 'cliente' ? null : await llevarDe(ctx, v),
    // Al cliente, la serie de lo que se instaló le llega enmascarada, como en la ficha del equipo.
    cambios: rol === 'cliente' ? v.cambios.map((c) => ({ ...c, nota: null, ...(c.serie && { serie: enmascarar(c.serie)! }) })) : v.cambios,
    proxima,
    porRevisar: rol === 'cliente' || v.estado === 'cerrada' || v.estado === 'cancelada' ? null : await porRevisarDe(ctx, v, suya.larga),
    propuesta: rol === 'cliente' || v.estado === 'cerrada' || v.estado === 'cancelada' ? null : propuestaDe(await perfilVisita(ctx, v), v, encontrados),
    sistemaInicial: foto ? {
      equipos: foto.equipos.map((e) => equipoApi(e, rol, hoy)),
      strings: foto.strings.map((x) => ({ id: x.id, mppt: x.mppt, nombre: x.nombre, panelId: x.panelId, enSerie: x.enSerie, azimut: x.azimut, inclinacion: x.inclinacion, ...(inversoresDe(foto).length > 1 && { inversorId: x.inversorId ?? null }) })),
    } : null,
  }
}
