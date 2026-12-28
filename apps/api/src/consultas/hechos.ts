/** Todo lo que le ha pasado a un sistema en una sola línea de tiempo, y sus fotos. Por páginas. */
import { and, count, desc, eq, inArray, ne, sql } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { cuandoFue } from './agenda.ts'
import { anotarEntregas } from './deshacer.ts'
import { campos, esMala } from '@electsun/contratos/visita'
import { alertas, cotizaciones, cubos, fotos, hallazgos, linkCortes, solicitudes, usuarios, visitas, facturas, registro } from '../bd/esquema.ts'
import { alertaApi, episodiosDe, leToca } from '../alertas.ts'
import type { Ctx } from '../contexto.ts'
import { esta } from '../funciones.ts'
import { diaLocal } from '../dominio/tiempo.ts'
import { momentoDe } from './situacion.ts'
import type { Quien, Sistema } from './sistemas.ts'
import { dePortada, respuestasCliente, veFoto } from './para-cliente.ts'
import { contextoDe, fotoApi, fotoCliente, perfilVisita, type Visita } from './visitas.ts'

export const NOMBRE_VISITA: Record<Api.VisitaResumen['tipo'], string> = { puesta_en_marcha: 'Puesta en marcha', preventiva: 'Mantenimiento', correctiva: 'Reparación' }
const NOMBRE_SOLICITUD: Record<Api.Solicitud['tipo'], string> = {
  problema: 'un problema', revision: 'una revisión', mantenimiento: 'mantenimiento', expansion: 'una ampliación', garantia: 'una garantía', otro: 'ayuda',
}
const GRAVEDAD = { alta: 'critica', media: 'aviso', baja: 'info' } as const
/** Menos que esto es un parpadeo al reconectar. */
export const PARPADEO_MS = 60_000
/** Fuera de esto, la duración habla de cuándo volvió la señal y no de la visita. */
const CREIBLE = { min: 5, max: 16 * 60 }

/** Lo que el cliente ve de sus visitas: solo lo publicado. */
export const visibles = (vs: Visita[], rol: Api.Rol) => vs.filter((v) => (rol === 'cliente' ? v.estado === 'cerrada' : v.estado !== 'cancelada' && v.estado !== 'programada'))

export const duracionDe = (v: Pick<Visita, 'empezada' | 'enviada' | 'terminada'>): number | null => {
  // Lo que dijo el técnico; el envío puede haber esperado horas a la señal.
  const fin = v.terminada ?? v.enviada
  if (!v.empezada || !fin) return null
  const min = Math.round((fin.getTime() - v.empezada.getTime()) / 60_000)
  return min >= CREIBLE.min && min <= CREIBLE.max ? min : null
}

/** Lo que se midió en una visita, con su nombre y si quedó fuera de lo que admite la plantilla. */
async function medidasDe(ctx: Ctx, s: Sistema, v: Visita): Promise<NonNullable<Api.Hecho['visita']>['medidas']> {
  if (!Object.values(v.respuestas).some((r) => typeof r === 'number')) return []
  return campos(v.plantilla, contextoDe(s.tipo, await perfilVisita(ctx, v))).flatMap((h) => {
    const r = v.respuestas[h.clave]
    if (typeof r !== 'number') return []
    return [{ campo: h.clave, etiqueta: h.etiqueta, valor: r, unidad: h.campo.unidad ?? null, malo: esMala(h.campo, r) }]
  })
}

/** Cada hecho sin lo que cuesta armar: las medidas de una visita solo se calculan para las de la página que se pide. */
type Fila = Api.Hecho & { de?: Visita }

/** Lo que se deshizo de algo de este sistema, y quién. */
async function deshechos(ctx: Ctx, s: Sistema, que: 'cobro_deshecho' | 'atendida_deshecha' | 'envio_deshecho' | 'respuesta_deshecha', de: typeof facturas | typeof solicitudes | typeof cotizaciones, titulo: (numero: string) => string) {
  const numero = 'numero' in de ? de.numero : sql<string>`''`
  const filas = await ctx.bd.select({ id: registro.id, cuando: registro.cuando, quien: registro.quien, numero, antes: registro.antes }).from(registro).innerJoin(de, eq(registro.de, de.id)).where(and(eq(registro.que, que), eq(de.sistemaId, s.id)))
  return filas.map((x) => ({ id: `${que}:${x.id}`, ts: x.cuando.toISOString(), titulo: titulo(x.numero), detalle: x.antes?.entregada ? 'Al cliente ya le había llegado. No la abrió.' : null, quien: x.quien }))
}

type DeCotizacion = Pick<Api.Hecho, 'id' | 'ts' | 'titulo' | 'detalle'> & { tipo: 'cotizacion' } & Partial<Api.Hecho>
/** Las cotizaciones enviadas y, a la oficina, lo que se deshizo de ellas y de los cobros. Sin importes. `entregar`: quien lo pide las está viendo. */
export async function deCotizaciones(ctx: Ctx, u: Quien, s: Sistema, entregar = false): Promise<DeCotizacion[]> {
  const r: DeCotizacion[] = [], hay = esta(ctx, 'cotizaciones')
  if (!u.sinDinero && hay) {
    const suyas = await ctx.bd.select().from(cotizaciones).where(and(eq(cotizaciones.sistemaId, s.id), ne(cotizaciones.estado, 'borrador')))
    if (entregar) await anotarEntregas(ctx, u, suyas)
    // Sin fecha de envío no se sabe dónde va en la línea: no se le pone una.
    for (const c of suyas) if (c.enviada) r.push({ id: `cotizacion:${c.id}`, tipo: 'cotizacion', ts: c.enviada.toISOString(), titulo: `Cotización ${c.numero}`, detalle: c.motivo, visitaId: c.visitaId, abierto: c.estado === 'enviada' })
  }
  if (u.rol === 'administrador') {
    r.push(...[
      ...hay ? await deshechos(ctx, s, 'envio_deshecho', cotizaciones, (n) => `Se retiró la cotización ${n}`) : [],
      ...hay ? await deshechos(ctx, s, 'respuesta_deshecha', cotizaciones, (n) => `Se deshizo la respuesta a la cotización ${n}`) : [],
      ...esta(ctx, 'cobros') ? await deshechos(ctx, s, 'cobro_deshecho', facturas, (n) => `Se deshizo el cobro ${n}`) : [],
    ].map((x) => ({ ...x, tipo: 'cotizacion' as const })))
  }
  return r
}

export async function historial(
  ctx: Ctx, u: Quien, s: Sistema, q: { pagina: number; porPagina: number; tipos?: string | undefined },
): Promise<Api.PaginaHistorial> {
  const rol = u.rol, campo = rol !== 'cliente'
  const pedidos = q.tipos ? new Set(q.tipos.split(',').map((t) => t.trim())) : null
  const quiere = (t: Api.TipoHecho) => !pedidos || pedidos.has(t)
  const filas: Fila[] = []
  const hecho = (x: Pick<Api.Hecho, 'id' | 'tipo' | 'ts' | 'titulo'> & Partial<Fila>) => filas.push({
    hasta: null, abierto: false, detalle: null, quien: null, equipoId: null, visitaId: null, gravedad: null, visita: null, ...x,
  })

  const todas = await ctx.bd.select().from(visitas).where(eq(visitas.sistemaId, s.id))
  const vistas = visibles(todas, rol)
  const tecnicos = new Map((await ctx.bd.select({ id: usuarios.id, nombre: usuarios.nombre }).from(usuarios).where(ne(usuarios.rol, 'cliente'))).map((t) => [t.id, t.nombre]))
  const quien = (v: Visita) => (v.tecnicoId ? tecnicos.get(v.tecnicoId) ?? null : null)

  if (quiere('visita')) {
    for (const v of vistas) {
      hecho({
        id: `visita:${v.id}`, tipo: 'visita', ts: cuandoFue(v).toISOString(), titulo: NOMBRE_VISITA[v.tipo], abierto: v.estado !== 'cerrada',
        detalle: v.resumen ?? (campo ? v.motivo : null), quien: quien(v), visitaId: v.id, de: v,
      })
    }
  }
  if (quiere('cambio')) {
    for (const v of vistas) {
      v.cambios.forEach((c, i) => hecho({
        id: `cambio:${v.id}:${c.id ?? i}`, tipo: 'cambio', ts: cuandoFue(v).toISOString(), titulo: c.descripcion, detalle: campo ? c.nota : null,
        quien: quien(v), equipoId: c.equipoId, visitaId: v.id,
      }))
    }
  }
  const deVisitas = vistas.length ? await ctx.bd.select().from(hallazgos).where(inArray(hallazgos.visitaId, vistas.map((v) => v.id))) : []
  if (quiere('hallazgo')) {
    for (const h of deVisitas) {
      if (!campo && h.estado === 'descartado') continue
      const v = vistas.find((x) => x.id === h.visitaId)!
      hecho({
        id: `hallazgo:${h.id}`, tipo: 'hallazgo', ts: cuandoFue(v).toISOString(), titulo: h.titulo, detalle: h.descripcion, quien: quien(v),
        equipoId: h.equipoId, visitaId: v.id, gravedad: GRAVEDAD[h.severidad], abierto: h.estado === 'abierto' || h.estado === 'en_cotizacion',
      })
    }
  }
  if (quiere('alerta') || quiere('apagon')) {
    const avisos = await ctx.bd.select().from(alertas).where(eq(alertas.sistemaId, s.id))
    const momento = await momentoDe(ctx, s.id)
    for (const a of avisos) {
      if (!leToca(a, rol, ctx.funciones.apagadas)) continue
      if (a.asunto === 'apagon') {
        if (!quiere('apagon')) continue
        for (const e of episodiosDe(a)) {
          hecho({
            id: `apagon:${a.id}:${e.desde.getTime()}`, tipo: 'apagon', ts: e.desde.toISOString(), hasta: e.hasta?.toISOString() ?? null,
            abierto: !e.hasta, titulo: 'Corte de red', gravedad: 'info',
          })
        }
      } else if (quiere('alerta')) {
        const x = alertaApi(a, rol, momento)
        hecho({ id: `alerta:${a.id}`, tipo: 'alerta', ts: x.desde, hasta: x.hasta, abierto: !x.hasta, titulo: x.titulo, detalle: x.detalle, gravedad: x.gravedad })
      }
    }
  }
  if (quiere('corte_link')) {
    const cortes = await ctx.bd.select().from(linkCortes).where(eq(linkCortes.sistemaId, s.id))
    const atrasados = !cortes.length ? [] : (await ctx.bd.select({ ts: cubos.ts }).from(cubos).where(and(eq(cubos.sistemaId, s.id), eq(cubos.tarde, true)))).map((c) => c.ts.getTime())
    for (const c of cortes) {
      const hasta = c.hasta?.getTime() ?? null
      if (hasta !== null && hasta - c.desde.getTime() < PARPADEO_MS) continue
      const llego = hasta !== null && atrasados.some((t) => t >= c.desde.getTime() && t < hasta)
      hecho({
        id: `corte_link:${c.linkId}:${c.desde.getTime()}`, tipo: 'corte_link', ts: c.desde.toISOString(), hasta: c.hasta?.toISOString() ?? null, abierto: !c.hasta,
        titulo: 'El monitoreo se quedó sin conexión', detalle: llego ? 'Las lecturas llegaron después.' : null,
      })
    }
  }
  if (quiere('cotizacion')) for (const x of await deCotizaciones(ctx, u, s, true)) hecho(x)
  if (quiere('solicitud')) {
    for (const x of await ctx.bd.select().from(solicitudes).where(eq(solicitudes.sistemaId, s.id))) {
      hecho({
        id: `solicitud:${x.id}`, tipo: 'solicitud', ts: x.creada.toISOString(), titulo: `Se pidió ${NOMBRE_SOLICITUD[x.tipo]}`, detalle: x.detalle || null,
        equipoId: x.equipoId, visitaId: x.visitaId && vistas.some((v) => v.id === x.visitaId) ? x.visitaId : null, abierto: x.estado !== 'cerrada',
      })
    }
  }

  // Lo que se deshizo y quién: cosa de la casa. Un técnico, solo lo de las solicitudes.
  if (campo && quiere('solicitud')) for (const x of await deshechos(ctx, s, 'atendida_deshecha', solicitudes, () => 'Se volvió a abrir una solicitud')) hecho({ ...x, tipo: 'solicitud' })

  filas.sort((a, b) => b.ts.localeCompare(a.ts) || a.id.localeCompare(b.id))
  const pagina: Api.Hecho[] = []
  for (const { de, ...fila } of filas.slice((q.pagina - 1) * q.porPagina, q.pagina * q.porPagina)) {
    if (de) {
      const hs = deVisitas.filter((h) => h.visitaId === de.id), hoja = de.plantilla.id
      const todasSuyas = await ctx.bd.select().from(fotos).where(eq(fotos.visitaId, de.id))
      const suyas = campo ? todasSuyas : todasSuyas.filter((f) => veFoto(hoja, f, hs))
      const candidatas = campo ? suyas : suyas.filter((f) => dePortada(hoja, f))
      const portada = candidatas.find((f) => f.tipo === 'despues') ?? candidatas[0]
      fila.visita = {
        tipo: de.tipo, duracionMin: duracionDe(de), salud: de.estado === 'cerrada' ? de.salud : (de.saludCalculada?.puntaje ?? null),
        medidas: await medidasDe(ctx, s, campo ? de : { ...de, respuestas: respuestasCliente(hoja, de.respuestas, hs) }),
        fotos: suyas.length, hallazgos: hs.filter((h) => campo || h.estado !== 'descartado').length,
        cambios: de.cambios.length, portada: portada ? fotoApi(portada).url : null,
      }
    }
    pagina.push(fila)
  }
  return { filas: pagina, totalFilas: filas.length, pagina: q.pagina, porPagina: q.porPagina }
}

export async function fotosDelSistema(ctx: Ctx, u: Quien, s: Sistema, q: { pagina: number; porPagina: number }): Promise<Api.PaginaFotos> {
  const donde = and(eq(visitas.sistemaId, s.id), u.rol === 'cliente' ? eq(visitas.estado, 'cerrada') : ne(visitas.estado, 'cancelada'))
  const ordenadas = ctx.bd.select({ foto: fotos, visita: { id: visitas.id, tipo: visitas.tipo, programada: visitas.programada, dia: visitas.dia, empezada: visitas.empezada, enviada: visitas.enviada, cerrada: visitas.cerrada, hoja: sql<string>`${visitas.plantilla} ->> 'id'` } })
    .from(fotos).innerJoin(visitas, eq(fotos.visitaId, visitas.id)).where(donde)
    .orderBy(desc(sql`coalesce(${visitas.cerrada}, ${visitas.enviada}, ${visitas.empezada}, ${visitas.programada}, ${visitas.dia}::timestamptz)`), desc(fotos.tomada), desc(fotos.id))
  const desde = (q.pagina - 1) * q.porPagina
  const contar = (filas: Awaited<typeof ordenadas>, totalFilas: number, ver: (x: (typeof filas)[number]) => Api.Foto) => ({
    filas: filas.map((x) => ({ ...ver(x), visitaId: x.visita.id, visitaTipo: x.visita.tipo, fecha: diaLocal(cuandoFue(x.visita), s.zonaHoraria) })),
    totalFilas, pagina: q.pagina, porPagina: q.porPagina,
  })
  if (u.rol !== 'cliente') {
    const [total] = await ctx.bd.select({ n: count() }).from(fotos).innerJoin(visitas, eq(fotos.visitaId, visitas.id)).where(donde)
    return contar(await ordenadas.limit(q.porPagina).offset(desde), Number(total!.n), (x) => fotoApi(x.foto))
  }
  // Cuáles ve el cliente se decide aquí, con la misma regla que en la visita: se cuenta y se pagina después.
  const todas = await ordenadas
  const hs = todas.length ? await ctx.bd.select({ id: hallazgos.id, visitaId: hallazgos.visitaId, campo: hallazgos.campo, estado: hallazgos.estado }).from(hallazgos).where(inArray(hallazgos.visitaId, [...new Set(todas.map((x) => x.visita.id))])) : []
  const de = (visitaId: string) => hs.filter((h) => h.visitaId === visitaId)
  const suyas = todas.filter((x) => veFoto(x.visita.hoja, x.foto, de(x.visita.id)))
  return contar(suyas.slice(desde, desde + q.porPagina), suyas.length, (x) => fotoCliente(x.foto, x.visita.hoja, de(x.visita.id)))
}
