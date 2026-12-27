/**
 * La agenda guardada: se carga entera, `@electsun/agenda` la calcula y decide, y se escriben solo las filas que cambian.
 * Aquí no hay reglas de la agenda: si hace falta una, va en el paquete.
 */
import { and, asc, eq, gte, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm'
import { aplicar, diaDe, instante, jornada, porAgendar, type Agenda, type Casa, type Decision, type Hecho, type Parada, type Semana, type Tecnico, type Visita } from '@electsun/agenda'
import type { Api } from '@electsun/contratos'
import { PLANTILLA } from '@electsun/contratos/visita'
import { ausencias, cotizaciones, descartes, hechosVisita, sistemas, solicitudes, ultimos, usuarios, visitas } from '../bd/esquema.ts'
import { lluviaFuerte } from '../clima/index.ts'
import { autor, ErrorHttp, type Ctx } from '../contexto.ts'
import { redondo } from '../dominio/dato.ts'
import { diaLocal, sumarDias, ZONA } from '../dominio/tiempo.ts'
import { deTipo, leerMotivos, motivosDeLaCasa, origenDe, volverAAbrir } from './motivos.ts'

/** El horario de la empresa: de lunes a sábado, de 8 a 6. */
export const SEMANA: Semana = [null, ...Array.from({ length: 6 }, () => ({ desde: 480, hasta: 1080 }))]
const DESCANSA: Semana = Array.from({ length: 7 }, () => null)
/** Lo terminado y lo cancelado se enseña y cuenta para decir «quedó a medias el martes» hasta aquí. */
const DIAS_ATRAS = 31
const CANDADO = 7002

/** Lo que la agenda necesita de una fila: sin la plantilla ni las respuestas, que pesan. */
const COLUMNAS = {
  id: visitas.id, sistemaId: visitas.sistemaId, tipo: visitas.tipo, estado: visitas.estado, motivo: visitas.motivo, tecnicoId: visitas.tecnicoId, duracionMin: visitas.duracionMin,
  dia: visitas.dia, orden: visitas.orden, dichoDesde: visitas.dichoDesde, dichoHasta: visitas.dichoHasta, confirmada: visitas.confirmada, confirmadaPor: visitas.confirmadaPor,
  motivos: visitas.motivos, sigue: visitas.sigue, acompanan: visitas.acompanan, deja: visitas.deja, tuvieron: visitas.tuvieron, dejaron: visitas.dejaron,
  cancelada: visitas.cancelada, motivoCancelada: visitas.motivoCancelada, soltada: visitas.soltada, trabajada: visitas.trabajada, empezada: visitas.empezada, enviada: visitas.enviada, programada: visitas.programada,
  llego: visitas.llego, aparteDe: visitas.aparteDe, sinResolver: visitas.sinResolver,
}
export type FilaVisita = Pick<typeof visitas.$inferSelect, keyof typeof COLUMNAS>

export const visitaDe = (f: FilaVisita): Visita => ({
  id: f.id, casa: f.sistemaId, tecnico: f.tecnicoId, dia: f.dia, orden: f.orden,
  dicho: f.dichoDesde === null || f.dichoHasta === null ? null : { desde: f.dichoDesde, hasta: f.dichoHasta },
  confirmada: f.confirmada && { cuando: f.confirmada.getTime(), quien: f.confirmadaPor ?? '' },
  cancelada: f.cancelada && { cuando: f.cancelada.getTime(), porque: f.motivoCancelada ?? '' },
  motivos: f.motivos, minutos: f.duracionMin, sigue: f.sigue, ...(f.acompanan && { acompanan: f.acompanan }), ...(f.deja && { deja: f.deja }),
})
const columnasDe = (v: Visita) => ({
  sistemaId: v.casa, tecnicoId: v.tecnico, dia: v.dia, orden: v.orden, dichoDesde: v.dicho?.desde ?? null, dichoHasta: v.dicho?.hasta ?? null,
  confirmada: v.confirmada && new Date(v.confirmada.cuando), confirmadaPor: v.confirmada?.quien ?? null,
  cancelada: v.cancelada && new Date(v.cancelada.cuando), motivoCancelada: v.cancelada?.porque ?? null,
  motivos: v.motivos, duracionMin: v.minutos, sigue: v.sigue, acompanan: v.acompanan ?? null, deja: v.deja ?? null,
})
/** Una recién creada que se deshizo es la única cancelada sin motivo: no se enseña. */
export const SIN_DESHACER = or(ne(visitas.estado, 'cancelada'), isNotNull(visitas.motivoCancelada))
/** Quién la soltó, mientras siga sin día. */
export const soltadaDe = (v: Pick<FilaVisita, 'soltada' | 'dia' | 'estado'>): Api.VisitaResumen['soltada'] => {
  if (!v.soltada || v.dia !== null || v.estado === 'cancelada') return null
  const { id: _, ...x } = v.soltada
  return x
}
/** Si llegó trabajo de quien ya no la llevaba. */
export const llegoDe = (v: Pick<FilaVisita, 'llego' | 'aparteDe'>): Api.VisitaResumen['llego'] => v.llego && { porque: v.llego.porque, motivo: v.llego.motivo, fecha: v.llego.fecha, visitaId: v.aparteDe }
/** Quienes van a una visita. */
export const vanA = (v: Pick<FilaVisita, 'tecnicoId' | 'acompanan'>): string[] => [...(v.tecnicoId ? [v.tecnicoId] : []), ...(v.acompanan ?? [])]

export interface Cargada {
  agenda: Agenda
  filas: Map<string, FilaVisita>
  /** Quienes trabajan aquí. Los demás de `agenda.tecnicos` solo están porque tienen alguna visita. */
  trabajan: Set<string>
  /** Los demás: sin acceso, o que pasaron a la oficina. Lo hecho sigue a su nombre y no se les pone nada nuevo. */
  fuera: Set<string>
}

type Marca = typeof hechosVisita.$inferSelect
/** El «terminé» que cuenta: el del último en irse, que dice cómo quedó todo. Lo que se supuso solo vale si nadie dijo nada. */
export function terminoDe(marcas: readonly Marca[]): Marca | undefined {
  const T = marcas.filter((h) => h.que === 'termine'), dichos = T.filter((h) => h.dijo !== 'nadie')
  return (dichos.length ? dichos : T).toSorted((a, b) => b.cuando.getTime() - a.cuando.getTime() || (a.id < b.id ? 1 : -1))[0]
}

/** Todo lo que se sabe ahora. `lluvia`: solo hace falta para enseñar avisos u opciones. */
export async function cargar(ctx: Ctx, { lluvia = false } = {}): Promise<Cargada> {
  const { bd } = ctx, ahora = ctx.ahora(), hoy = diaLocal(ahora, ZONA), desde = new Date(ahora.getTime() - DIAS_ATRAS * 86_400_000)
  const recientes = bd.select({ id: hechosVisita.visitaId }).from(hechosVisita).where(gte(hechosVisita.cuando, desde))
  const leidas = await bd.select(COLUMNAS).from(visitas).where(or(
    inArray(visitas.estado, ['programada', 'en_curso', 'pendiente_validacion']), inArray(visitas.id, recientes), gte(visitas.cancelada, desde),
    // Cancelada, pero lo que la pidió solo está en ella: sigue esperando hasta que alguien vaya o lo descarte.
    and(eq(visitas.estado, 'cancelada'), sql`${visitas.motivos} ? ('visita:' || ${visitas.id})`),
    // Y una que se hizo y no lo resolvió.
    eq(visitas.sinResolver, true),
  ))
  const marcas = leidas.length ? await bd.select().from(hechosVisita).where(inArray(hechosVisita.visitaId, leidas.map((v) => v.id))) : []
  // Si fueron dos y cada uno dijo cuándo terminó, la visita acabó una sola vez.
  const vale = new Map([...Map.groupBy(marcas, (h) => h.visitaId)].map(([id, L]) => [id, terminoDe(L)?.id])), marcados = marcas.filter((h) => h.que !== 'termine' || vale.get(h.visitaId) === h.id)
  const conHechos = new Set(marcados.map((h) => h.visitaId))
  // Una que se deshizo no cuenta, salvo que alguien fuera de todas formas.
  const filas = leidas.filter((v) => !(v.cancelada && v.motivoCancelada === null) || conHechos.has(v.id))
  const abiertas = filas.filter((v) => ['programada', 'en_curso', 'pendiente_validacion'].includes(v.estado))

  const suyos = [...new Set([...filas.flatMap(vanA), ...marcados.map((h) => h.tecnicoId)])]
  const gente = await bd.select({ id: usuarios.id, nombre: usuarios.nombre, rol: usuarios.rol, lat: usuarios.baseLatitud, lon: usuarios.baseLongitud, semana: usuarios.semana, sinAcceso: usuarios.sinAcceso }).from(usuarios)
    .where(or(and(eq(usuarios.rol, 'tecnico'), isNull(usuarios.sinAcceso)), suyos.length ? inArray(usuarios.id, suyos) : undefined)).orderBy(asc(usuarios.nombre), asc(usuarios.id))
  // Sin horario no se le propone nada ni se le buscan huecos.
  const trabajan = new Set(gente.filter((t) => t.rol === 'tecnico' && !t.sinAcceso).map((t) => t.id)), fuera = new Set(gente.filter((t) => !trabajan.has(t.id)).map((t) => t.id))
  const tecnicos = gente.map((t): Tecnico => ({ id: t.id, nombre: t.nombre, base: t.lat === null || t.lon === null ? null : { latitud: t.lat, longitud: t.lon }, semana: trabajan.has(t.id) ? t.semana : DESCANSA }))

  const instalaron = new Map((await bd.selectDistinctOn([visitas.sistemaId], { casa: visitas.sistemaId, tecnico: visitas.tecnicoId }).from(visitas)
    .where(and(eq(visitas.tipo, 'puesta_en_marcha'), eq(visitas.estado, 'cerrada'), isNotNull(visitas.tecnicoId))).orderBy(visitas.sistemaId, asc(visitas.cerrada))).map((x) => [x.casa, x.tecnico]))
  const todos = await bd.select({ id: sistemas.id, nombre: sistemas.nombre, escena: sistemas.escena, latitud: sistemas.latitud, longitud: sistemas.longitud, plantaEmulada: sistemas.plantaEmulada, origen: ultimos.origen })
    .from(sistemas).leftJoin(ultimos, eq(ultimos.sistemaId, sistemas.id)).orderBy(asc(sistemas.id))
  const casas = todos.map((s): Casa => ({ id: s.id, nombre: s.nombre, lugar: { latitud: s.latitud, longitud: s.longitud }, instalo: instalaron.get(s.id) ?? null }))

  const descartados = (await bd.select().from(descartes)).map((x) => ({ id: x.id, casa: x.sistemaId, cuando: x.cuando.getTime(), quien: x.quien, nota: x.nota }))
  const nombrados = new Set(abiertas.flatMap((v) => [...v.motivos, ...(v.deja ?? [])])), sueltas = filas.filter((v) => v.motivos.includes(`visita:${v.id}`))
  const motivos = await leerMotivos(ctx, todos, sueltas, nombrados, descartados)
  const enElTecho = new Set(motivos.filter((m) => m.techo && !m.resuelto).map((m) => m.casa))

  return {
    filas: new Map(filas.map((f) => [f.id, f])), trabajan, fuera,
    agenda: {
      ahora: ahora.getTime(), zona: ZONA, semana: SEMANA, tecnicos, casas, motivos, visitas: filas.map(visitaDe), descartes: descartados,
      ausencias: (await bd.select().from(ausencias).where(gte(ausencias.hasta, sumarDias(hoy, -DIAS_ATRAS)))).map((x) => ({ id: x.id, tecnico: x.tecnicoId, desde: x.desde, hasta: x.hasta, ...(x.nota && { nota: x.nota }) })),
      hechos: marcados.map((h): Hecho => ({ id: h.id, visita: h.visitaId, tecnico: h.tecnicoId, que: h.que, cuando: h.cuando.getTime(), ...(h.resueltos && { resueltos: h.resueltos }), ...(h.nota && { nota: h.nota }) })),
      lluvia: lluvia ? (await lluviaFuerte(ctx, todos.filter((s) => enElTecho.has(s.id)), hoy, 15)).map((x) => ({ casa: x.id, dia: x.dia })) : [],
    },
  }
}

// ── Cambiarla ──

/** Con la agenda tomada: dos a la vez van una detrás de otra, y la segunda ve lo que dejó la primera. */
export const enAgenda = <T>(ctx: Ctx, hacer: (tx: Ctx) => Promise<T>): Promise<T> => ctx.bd.transaction(async (bd) => {
  // De paso se dice quién cambia: lo lee el disparador de las visitas.
  await bd.execute(sql`select pg_advisory_xact_lock(${CANDADO}), set_config('electsun.autor', ${autor.getStore() ?? ''}, true)`)
  return hacer({ ...ctx, bd })
})

export const YA_NO_VA = 'Esa persona ya no sale a visitas. Elige otro técnico.'
const NO: Record<'cambio' | 'empezada' | 'tarde', string> = {
  cambio: 'Alguien lo cambió mientras tanto. Mira cómo quedó.', empezada: 'El técnico ya está allí o ya terminó.', tarde: 'Ese día ya no puede ser.',
}
/** Guarda una decisión sobre la agenda de este momento, o dice por qué no. `ademas`: lo que se anota con ella. */
export async function decidirEn(ctx: Ctx, hacer: (c: Cargada) => Decision | Promise<Decision>, lluvia = false, ademas?: (tx: Ctx, d: Decision) => Promise<void>): Promise<{ deshacer: Decision; agenda: Agenda }> {
  const r = await enAgenda(ctx, async (tx) => {
    const c = await cargar(tx, { lluvia }), d = await hacer(c)
    const casas = new Set(c.agenda.casas.map((x) => x.id)), tecnicos = new Set(c.agenda.tecnicos.map((x) => x.id))
    const nombra = [...d.visitas, ...d.ausencias].flatMap(({ despues: x }) => (!x ? [] : 'casa' in x ? [x.tecnico, ...(x.acompanan ?? [])] : [x.tecnico]))
    if ([...d.visitas, ...d.descartes].some((x) => x.despues && !casas.has(x.despues.casa)) || nombra.some((t) => t && !tecnicos.has(t))) throw new ErrorHttp(400, 'datos_invalidos', 'Esa casa o ese técnico no existen.')
    // Ni deshaciendo vuelve a tener visitas quien ya no sale a ellas. Las que ya eran suyas se pueden seguir tocando.
    for (const { antes, despues } of d.visitas) {
      const iban = antes ? [antes.tecnico, ...(antes.acompanan ?? [])] : []
      if (despues && [despues.tecnico, ...(despues.acompanan ?? [])].some((t) => t && c.fuera.has(t) && !iban.includes(t))) throw new ErrorHttp(409, 'ya_no_va', YA_NO_VA)
    }
    const r = aplicar(c.agenda, d)
    if (!r.ok) throw new ErrorHttp(409, r.porque, NO[r.porque])
    for (const { antes, despues } of d.visitas) await escribirVisita(tx, c, (antes ?? despues)!.id, despues)
    for (const { antes, despues } of d.ausencias) {
      if (antes) await tx.bd.delete(ausencias).where(eq(ausencias.id, antes.id))
      if (despues) await tx.bd.insert(ausencias).values({ id: despues.id, tecnicoId: despues.tecnico, desde: despues.desde, hasta: despues.hasta, nota: (despues as Api.Ausencia).nota ?? null })
    }
    for (const { antes, despues } of d.descartes) {
      if (antes) await tx.bd.delete(descartes).where(eq(descartes.id, antes.id))
      if (despues) await tx.bd.insert(descartes).values({ id: despues.id, sistemaId: despues.casa, cuando: new Date(despues.cuando), quien: despues.quien, nota: despues.nota })
    }
    await ademas?.(tx, d)
    return r
  })
  // Quién ve cada sistema depende de sus visitas.
  await ctx.vivo.revisar()
  return r
}

/** Lo que rellenó el monitoreo un día no vale para otro. Lo que anotó una persona se queda. */
export const SIN_EMPEZAR = { estado: 'programada' as const, lectura: null, lecturasAnteriores: [], delInversor: null, respuestas: {}, respondidas: {}, sistemaInicial: null, empezada: null, terminada: null }

/** Una fila como debe quedar. Sin `despues`, se deshizo una recién creada: no se borra, por si llega algo que marcó el técnico. */
export async function escribirVisita(tx: Ctx, c: Cargada, id: string, despues: Visita | null): Promise<void> {
  const antes = c.filas.get(id)
  if (!despues) {
    await tx.bd.update(visitas).set({ estado: 'cancelada', cancelada: tx.ahora(), motivoCancelada: null, dia: null }).where(eq(visitas.id, id))
    return enlazarSolicitudes(tx, id, [])
  }
  const { cancelada } = despues, origen = await origenes(tx, despues.motivos)
  if (!antes) {
    const [ya] = await tx.bd.select({ cancelada: visitas.cancelada, porque: visitas.motivoCancelada }).from(visitas).where(eq(visitas.id, id))
    if (ya && !(ya.cancelada && ya.porque === null)) throw new ErrorHttp(409, 'cambio', NO.cambio)
    const fila = { ...columnasDe(despues), ...origen, estado: 'programada' as const }
    if (ya) await tx.bd.update(visitas).set(fila).where(eq(visitas.id, id))
    else await tx.bd.insert(visitas).values({ ...fila, id, tipo: tipoDe(despues.motivos), motivo: c.agenda.motivos.filter((m) => despues.motivos.includes(m.id)).map((m) => m.texto).join('. ') || null, plantilla: PLANTILLA })
  } else {
    const seMuda = antes.dia !== despues.dia || antes.tecnicoId !== despues.tecnico
    // Con trabajo anotado no pasa a otro: quedaría a su nombre lo que hizo el primero.
    if (antes.tecnicoId !== despues.tecnico && antes.trabajada && antes.estado === 'en_curso' && !cancelada) throw new ErrorHttp(409, 'empezada', NO.empezada)
    const estado = cancelada ? 'cancelada' : antes.estado !== 'cancelada' ? antes.estado : antes.enviada ? 'pendiente_validacion' : antes.empezada ? 'en_curso' : 'programada'
    const quedan = vanA({ tecnicoId: despues.tecnico, acompanan: despues.acompanan ?? null }), iban = vanA(antes), salen = iban.filter((t) => !quedan.includes(t))
    await tx.bd.update(visitas).set({
      ...columnasDe(despues), ...(despues.motivos.length ? origen : {}), estado,
      ...(estado === 'programada' && antes.tipo !== 'puesta_en_marcha' && despues.motivos.some((m) => !m.startsWith('visita:')) && { tipo: tipoDe(despues.motivos) }),
      ...(seMuda && { programada: null }), tuvieron: [...new Set([...antes.tuvieron, ...iban])].filter((t) => !quedan.includes(t)),
      dejaron: { ...antes.dejaron, ...Object.fromEntries(salen.map((t) => [t, tx.ahora().toISOString()])) },
      // La oficina la pone: deja de ser solo lo que mandó quien ya no la llevaba.
      ...(antes.llego && !cancelada && quedan.length > 0 && (seMuda || quedan.some((t) => !iban.includes(t))) && { llego: { ...antes.llego, dada: true as const } }),
      ...(seMuda && !cancelada && !antes.trabajada && SIN_EMPEZAR),
    }).where(eq(visitas.id, id))
  }
  await enlazarSolicitudes(tx, id, cancelada ? [] : deTipo(despues.motivos.filter((m) => !despues.deja?.includes(m)), 'solicitud'))
}
const tipoDe = (motivos: string[]) => (motivos.some((m) => m.startsWith('mantenimiento:')) ? 'preventiva' as const : 'correctiva' as const)

/** De qué aviso, solicitud y hallazgo viene: lo que enlaza la visita con su historia y propone qué llevar. */
async function origenes(tx: Ctx, motivos: string[]) {
  const [aceptada] = deTipo(motivos, 'cotizacion')
  const [c] = aceptada ? await tx.bd.select({ hallazgoId: cotizaciones.hallazgoId }).from(cotizaciones).where(eq(cotizaciones.id, aceptada)) : []
  return { alertaId: deTipo(motivos, 'alerta')[0] ?? null, solicitudId: deTipo(motivos, 'solicitud')[0] ?? null, hallazgoId: c?.hallazgoId ?? deTipo(motivos, 'hallazgo')[0] ?? null }
}
/** Las solicitudes que se resuelven con ella están en proceso; las que ya no, vuelven a estar por atender. */
export async function enlazarSolicitudes(tx: Ctx, visitaId: string, suyas: string[]): Promise<void> {
  await tx.bd.update(solicitudes).set({ estado: 'enviada', visitaId: null })
    .where(and(eq(solicitudes.visitaId, visitaId), eq(solicitudes.estado, 'en_proceso'), suyas.length ? sql`${solicitudes.id} not in ${suyas}` : undefined))
  if (suyas.length) await tx.bd.update(solicitudes).set({ estado: 'en_proceso', visitaId }).where(and(inArray(solicitudes.id, suyas), inArray(solicitudes.estado, ['enviada', 'en_proceso'])))
}

// ── Lo que pasó ──

/** Repetido no cuenta dos veces. Si el teléfono va adelantado, vale la hora en que llega. */
export async function anotarHecho(tx: Ctx, h: Omit<typeof hechosVisita.$inferInsert, 'recibido'>): Promise<void> {
  const recibido = tx.ahora()
  await tx.bd.insert(hechosVisita).values({ ...h, cuando: h.cuando > recibido ? recibido : h.cuando, recibido }).onConflictDoNothing()
}

/** Cuándo acabó la visita, con lo que se sabe ahora. */
export async function ponerTerminada(tx: Ctx, visitaId: string): Promise<Marca | undefined> {
  const vale = terminoDe(await tx.bd.select().from(hechosVisita).where(and(eq(hechosVisita.visitaId, visitaId), eq(hechosVisita.que, 'termine'), ne(hechosVisita.dijo, 'nadie'))))
  await tx.bd.update(visitas).set({ terminada: vale?.cuando ?? null }).where(eq(visitas.id, visitaId))
  return vale
}

/**
 * El «terminé». Lo que dice una persona sustituye a lo que se supuso, y lo último que dice el mismo técnico a lo anterior,
 * sin importar en qué orden llegue. Si fueron dos, quedan los dos y cuenta el del último en irse. Si la oficina ya cerró sin
 * decidirlo ella, se vuelve a abrir lo que él dejó pendiente.
 */
export async function anotarTermine(tx: Ctx, v: { id: string; sistemaId: string }, h: { id: string; tecnicoId: string; cuando: Date; resueltos: string[]; nota: string | null; dijo: 'tecnico' | 'oficina' }): Promise<void> {
  const previos = await tx.bd.select().from(hechosVisita).where(and(eq(hechosVisita.visitaId, v.id), eq(hechosVisita.que, 'termine')))
  if (previos.some((p) => p.id === h.id)) return
  const [{ estado }] = await tx.bd.select({ estado: visitas.estado }).from(visitas).where(eq(visitas.id, v.id)) as [{ estado: Api.VisitaResumen['estado'] }]
  const cuando = new Date(Math.min(h.cuando.getTime(), tx.ahora().getTime()))
  if (previos.some((p) => (p.dijo === 'oficina' && estado === 'cerrada') || (p.dijo !== 'nadie' && p.tecnicoId === h.tecnicoId && (estado === 'cerrada' || p.cuando > cuando)))) return
  const valia = terminoDe(previos)
  const suyos = new Set((await motivosDeLaCasa(tx, v.sistemaId, h.resueltos)).keys()), resueltos = h.resueltos.filter((m) => suyos.has(m))
  await tx.bd.delete(hechosVisita).where(and(eq(hechosVisita.visitaId, v.id), eq(hechosVisita.que, 'termine'), or(eq(hechosVisita.dijo, 'nadie'), eq(hechosVisita.tecnicoId, h.tecnicoId))))
  await anotarHecho(tx, { ...h, visitaId: v.id, que: 'termine', cuando, resueltos })
  const vale = await ponerTerminada(tx, v.id)
  if (estado === 'cerrada' && vale?.id === h.id) {
    const dichos = new Set(resueltos.map(origenDe))
    await volverAAbrir(tx, v.id, (valia?.resueltos ?? []).filter((m) => !dichos.has(origenDe(m))))
  }
}

/** Los motivos que se dan por hechos si nadie dice otra cosa: aquellos por los que se decidió ir, como estén ahora. */
export function porLosQueIba(a: Agenda, id: string, enlazadas: string[]): string[] {
  const v = a.visitas.find((x) => x.id === id)
  if (!v) return []
  const iba = new Set([...v.motivos.filter((m) => !v.deja?.includes(m)).map(origenDe), ...enlazadas.map((s) => `solicitud:${s}`)])
  return [...new Set([...v.motivos.filter((m) => !v.deja?.includes(m)), ...a.motivos.filter((m) => m.casa === v.casa && !m.resuelto && iba.has(origenDe(m.id))).map((m) => m.id)])]
}

// ── Leerla visita a visita ──

export interface Puesta { dia: string; tecnico: string; parada: Parada; /** La parada de delante. */ antes: Parada | null }
/** Cada visita con día, en su sitio: de quien la lleva, no de quien le acompaña. */
export function puestasDe(a: Agenda): Map<string, Puesta> {
  const terminadas = new Set(a.hechos.filter((h) => h.que === 'termine').map((h) => h.visita)), titular = new Map(a.visitas.map((v) => [v.id, v.tecnico]))
  const dias = new Set([diaDe(a.ahora, a.zona), ...a.visitas.flatMap((v) => (v.dia && !v.cancelada ? [v.dia] : [])), ...a.hechos.filter((h) => h.que === 'llegue' && !terminadas.has(h.visita)).map((h) => diaDe(h.cuando, a.zona))])
  const m = new Map<string, Puesta>()
  for (const dia of dias) for (const { id: tecnico } of a.tecnicos) {
    const { paradas } = jornada(a, tecnico, dia)
    for (const [i, parada] of paradas.entries()) if (!m.has(parada.visita) || titular.get(parada.visita) === tecnico) m.set(parada.visita, { dia, tecnico, parada, antes: paradas[i - 1] ?? null })
  }
  return m
}

const alEmpezar = (dia: string) => new Date(instante(dia, SEMANA[1]!.desde, ZONA))
/** Cuándo fue una visita que ya empezó. */
export const cuandoFue = (v: Pick<typeof visitas.$inferSelect, 'cerrada' | 'enviada' | 'empezada' | 'programada' | 'dia'>): Date => v.cerrada ?? v.enviada ?? v.empezada ?? v.programada ?? alEmpezar(v.dia!)

export type ConHora<T> = T & { programada: Date; tramo: Api.VisitaResumen['tramo'] }
/**
 * Las filas con su hora calculada en `programada`: a la que se llegó, o a la que se llegaría. Una sin día, cuándo empezó a
 * hacer falta. En las de antes de la agenda que ya pasaron, la que tenían. `tramo`: desde la parada anterior de ese día.
 */
export async function conHora<T extends FilaVisita & { cerrada?: Date | null }>(ctx: Ctx, filas: T[], cargada?: Agenda): Promise<ConHora<T>[]> {
  // Sin nada por hacer no hay nada que calcular: es lo que pasa cada vez que se guarda una respuesta.
  const a = cargada ?? (filas.some((v) => v.estado === 'programada') ? (await cargar(ctx)).agenda : null)
  const puestas = a ? puestasDe(a) : new Map<string, Puesta>(), esperan = new Map(a ? porAgendar(a).flatMap((f) => (f.visita ? [[f.visita, f.desde] as const] : [])) : [])
  return filas.map((v) => {
    const p = puestas.get(v.id), pendiente = v.estado === 'programada'
    const pasada = v.programada ?? v.empezada ?? (v.dia ? alEmpezar(v.dia) : v.enviada ?? v.cerrada ?? v.cancelada)
    const programada = pendiente && p ? new Date(instante(p.dia, p.parada.llega, ZONA)) : !pendiente && pasada ? pasada
      : v.dia ? alEmpezar(v.dia) : v.programada ?? new Date(esperan.get(v.id) ?? ctx.ahora())
    return { ...v, programada, tramo: p?.antes && p.parada.km !== null ? { desdeVisitaId: p.antes.visita, km: redondo(p.parada.km, 1), estimado: true as const } : null }
  })
}
