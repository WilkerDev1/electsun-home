/**
 * De lo que cambió a los avisos de cada quien. Lee los sucesos, apunta las filas y los borra, todo en una transacción: un corte
 * a mitad lo repite entero y la llave de cada aviso impide que salga dos veces. Se hace por lotes, con las mismas consultas
 * para uno que para cientos.
 */
import { and, eq, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { episodiosDe, leToca } from '../alertas.ts'
import { alertas, avisos, avisosLeidos, cotizaciones, sistemas, solicitudes, sucesos, visitas } from '../bd/esquema.ts'
import type { Aparato } from '../consultas/aparatos.ts'
import { vanA } from '../consultas/agenda.ts'
import { daLaCasa, quienesVen } from '../consultas/sistemas.ts'
import type { Ctx } from '../contexto.ts'
import { esta } from '../funciones.ts'
import { diaLocal, horaDelDia, sumarDias, ZONA } from '../dominio/tiempo.ts'
import { decisor, type Decisor } from './ajustes.ts'
import { APAGON_GENERAL, finDelDia, HASTA_DE_MANANA, HORA_DE_MANANA, modoDeAviso, numeroDe, queDeAlerta, REGLAS, type DatosAviso, type SuVisita } from './reglas.ts'

/** Los que se procesan de una vez; lo que quede, en la vuelta siguiente. */
const LOTE = 1000
/** Filas por sentencia. */
const TROZO = 500

export type Persona = Pick<Aparato, 'rol' | 'clienteId'> & { id: string }
type Fila = typeof avisos.$inferInsert
export interface Nuevo {
  usuarioId: string; que: Api.QueAviso; llave: string
  sistemaId?: string | null; ref?: string | null; datos?: DatosAviso
  /** Desde cuándo pasa, si la espera cuenta desde ahí. */
  desde?: Date
  caduca?: Date
}

function filaDe(ctx: Ctx, n: Nuevo): Fila {
  const r = REGLAS[n.que], ahora = ctx.ahora(), desde = n.desde ?? ahora
  return {
    usuarioId: n.usuarioId, llave: n.llave, numero: numeroDe(n.usuarioId, n.llave), que: n.que,
    sistemaId: n.sistemaId ?? null, ref: n.ref ?? null, datos: n.datos ?? {}, creado: ahora,
    para: new Date(Math.max(ahora.getTime(), desde.getTime() + r.espera * 60_000)),
    caduca: n.caduca ?? new Date(desde.getTime() + r.vale * 3_600_000),
  }
}

/** Lo que ha elegido la gente, cargado la primera vez que hace falta. */
type Reglas = () => Promise<Decisor>

/**
 * La llave repetida no hace otro. Con `reglas`, lo que cada quien no quiere no se apunta. `revivir`: cuándo sí vuelve a valer una que ya estaba: `sinSalir`, si nunca se le llegó a
 * decir; `retirada`, también la que se vio o se quitó (una visita que vuelve a donde estuvo).
 */
export async function apuntarAvisos(ctx: Ctx, nuevos: Nuevo[], revivir?: 'sinSalir' | 'retirada', reglas?: Reglas): Promise<void> {
  const d = nuevos.length ? await reglas?.() : undefined
  // El que ahora no tiene teléfono puesto (la vuelta de la luz de quien salió) se apunta y se decide al liberarlo.
  const quieren = d ? nuevos.filter((n) => !d.conoce(n.usuarioId) || modoDeAviso(n.que, d.de(n.usuarioId, n.sistemaId ?? null)) !== 'no') : nuevos
  const filas = [...new Map(quieren.map((n) => [`${n.usuarioId}|${n.llave}`, filaDe(ctx, n)])).values()]
  const set = {
    creado: sql`excluded.creado`, para: sql`excluded.para`, caduca: sql`excluded.caduca`, datos: sql`excluded.datos`, ref: sql`excluded.ref`,
    liberado: null, empujado: null, visto: null, descartado: null, intentos: 0,
  }
  for (let i = 0; i < filas.length; i += TROZO) {
    const q = ctx.bd.insert(avisos).values(filas.slice(i, i + TROZO))
    if (!revivir) await q.onConflictDoNothing()
    else await q.onConflictDoUpdate({
      target: [avisos.usuarioId, avisos.llave], set,
      setWhere: revivir === 'sinSalir' ? sql`${avisos.liberado} is null and ${avisos.descartado} is not null` : sql`${avisos.descartado} is not null or ${avisos.visto} is not null`,
    })
  }
}

/**
 * No es un aviso: es el recado de «vuelve a mirar», para que el teléfono quite lo que ya no está. No se enseña ni suena.
 * `menos`: la sesión a la que no hace falta decírselo.
 */
export async function repasar(ctx: Ctx, usuarios: string[], menos?: string): Promise<void> {
  if (!usuarios.length) return
  const ahora = ctx.ahora()
  const filas = [...new Set(usuarios)].map((usuarioId): Fila => ({
    usuarioId, llave: 'repasar', numero: numeroDe(usuarioId, 'repasar'), que: 'repasar', datos: menos ? { menos } : {},
    creado: ahora, para: ahora, caduca: new Date(ahora.getTime() + 86_400_000), liberado: ahora, empujado: null, intentos: 0,
  }))
  await ctx.bd.insert(avisos).values(filas).onConflictDoUpdate({
    target: [avisos.usuarioId, avisos.llave],
    set: { datos: sql`excluded.datos`, creado: sql`excluded.creado`, para: sql`excluded.para`, caduca: sql`excluded.caduca`, liberado: sql`excluded.liberado`, empujado: null, intentos: 0 },
  })
}

export async function anotar(ctx: Ctx, gente: Persona[]): Promise<void> {
  // Sin ningún teléfono apuntado no hay a quién: no se guardan.
  if (!gente.length) return void (await ctx.bd.delete(sucesos))
  await ctx.bd.transaction(async (bd) => {
    const tx = { ...ctx, bd }
    await bd.execute(sql`select pg_advisory_xact_lock(7003)`)
    const lote = await bd.select().from(sucesos).orderBy(sucesos.id).limit(LOTE)
    let cargadas: Promise<Decisor> | undefined
    const reglas: Reglas = () => (cargadas ??= decisor(tx, gente))
    const de = (tabla: (typeof lote)[number]['tabla']) => lote.filter((x) => x.tabla === tabla)
    if (de('alertas').length) await deAlertas(tx, gente, de('alertas'), reglas)
    if (de('visitas').length) await deVisitas(tx, gente, de('visitas'), reglas)
    if (de('solicitudes').length) await deSolicitudes(tx, gente, de('solicitudes'), reglas)
    if (de('cotizaciones').length && esta(tx, 'cotizaciones')) await deCotizaciones(tx, gente, de('cotizaciones'), reglas)
    if (lote.length) await bd.delete(sucesos).where(inArray(sucesos.id, lote.map((x) => x.id)))
    await deManana(tx, gente, reglas)
  })
}

async function deAlertas(ctx: Ctx, gente: Persona[], lote: (typeof sucesos.$inferSelect)[], reglas: Reglas): Promise<void> {
  const ahora = ctx.ahora(), ids = [...new Set(lote.map((x) => x.fila))]
  // La que llevaba días de aviso y se puso grave es noticia desde ahora, no desde que empezó.
  const empeoro = new Set(lote.filter((x) => x.antes && x.antes.gravedad !== 'critica').map((x) => x.fila))
  const filas = await ctx.bd.select({ a: alertas, zona: sistemas.zonaHoraria }).from(alertas).innerJoin(sistemas, eq(alertas.sistemaId, sistemas.id)).where(inArray(alertas.id, ids))
  const ven = await quienesVen(ctx, [...new Set(filas.map((x) => x.a.sistemaId))], gente)
  // Quien ya la leyó en la campana no necesita que le suene.
  const leidas = new Map((await ctx.bd.select().from(avisosLeidos).where(inArray(avisosLeidos.alertaId, ids))).map((x) => [`${x.usuarioId}|${x.alertaId}`, x.leido]))
  const nuevos: Nuevo[] = [], acabados: string[] = [], siguen: string[] = []
  /** De cada alerta, de qué avisa ahora. */
  const dice = new Map<string, Api.QueAviso | null>()
  let hayApagon = false
  for (const { a, zona } of filas) {
    const dia = diaLocal(a.desde, zona), ref = a.id, sistemaId = a.sistemaId, que = a.hasta ? null : queDeAlerta(a)
    dice.set(a.id, que)
    if (a.asunto === 'apagon' && a.hasta) acabados.push(`apagon:${sistemaId}:${dia}`)
    if (!que) continue
    // Lo que se va y vuelve el mismo día es la misma alerta: la espera cuenta desde la última vez.
    const desde = a.asunto === 'apagon' ? episodiosDe(a).at(-1)!.desde : a.reabierta || (empeoro.has(a.id) && que === 'falla') ? ahora : a.desde
    // Lo que llega de la cola de un Link días después ya no es noticia.
    if (ahora.getTime() - desde.getTime() >= REGLAS[que].vale * 3_600_000) continue
    // Un aviso por causa y día. La batería, el apagón y el ir suelto son una sola causa, los diga quien los diga.
    const llave = que === 'apagon' || que === 'suelto' || que === 'bateria' ? `${que}:${sistemaId}:${dia}` : `${que}:${sistemaId}:${a.codigo}:${dia}`
    if (que === 'apagon') { siguen.push(`${sistemaId}:${dia}`); hayApagon = true }
    nuevos.push(...gente.filter((u) => REGLAS[que].a.includes(u.rol) && ven.get(sistemaId)?.has(u.id) && leToca(a, u.rol, ctx.funciones.apagadas) && !((leidas.get(`${u.id}|${a.id}`) ?? 0) >= desde))
      .map((u): Nuevo => ({ usuarioId: u.id, que, llave, sistemaId, ref, desde })))
  }

  // Lo que se avisó y ya no es así se quita del teléfono. Solo la luz avisa además de su vuelta.
  const puestos = await ctx.bd.select({ u: avisos.usuarioId, que: avisos.que, ref: avisos.ref, datos: avisos.datos }).from(avisos).where(and(
    isNotNull(avisos.liberado), isNull(avisos.visto), isNull(avisos.descartado), inArray(avisos.que, ['falla', 'suelto', 'bateria', 'conexion', 'aviso']),
    or(inArray(avisos.ref, ids), sql`${avisos.datos} -> 'refs' ?| array[${sql.join(ids.map((i) => sql`${i}`), sql`, `)}]`),
  ))
  const paraQuitar = puestos.filter((x) => (x.datos.varias ? x.datos.refs!.some((r) => dice.has(r) && dice.get(r) !== 'falla') : dice.get(x.ref!) !== x.que)).map((x) => x.u)

  // Volvió a irse: la vuelta que aún no se había dicho ya no es verdad, y el aviso del corte sigue en pie.
  if (siguen.length) {
    const quitadas = await ctx.bd.delete(avisos).where(and(inArray(avisos.llave, siguen.map((x) => `luz:${x}`)), isNull(avisos.liberado), isNull(avisos.descartado))).returning({ llave: avisos.llave })
    if (quitadas.length) {
      await ctx.bd.update(avisos).set({ descartado: null })
        .where(and(inArray(avisos.llave, quitadas.map((x) => x.llave.replace('luz:', 'apagon:'))), isNotNull(avisos.liberado)))
    }
  }
  // El que se quitó sin llegar a decirse, porque acabó enseguida, vuelve a valer si la cosa vuelve.
  await apuntarAvisos(ctx, nuevos, 'sinSalir', reglas)

  // La vuelta solo se le dice a quien se le avisó del corte.
  if (acabados.length) {
    const suyos = await ctx.bd.update(avisos).set({ descartado: ahora }).where(and(inArray(avisos.llave, acabados), isNull(avisos.descartado))).returning()
    const dichos = suyos.filter((x) => x.liberado)
    await apuntarAvisos(ctx, dichos.map((x): Nuevo => ({ usuarioId: x.usuarioId, que: 'luz', llave: x.llave.replace('apagon:', 'luz:'), sistemaId: x.sistemaId, ref: x.ref })), 'sinSalir', reglas)
    // El del corte se quita ya, aunque la vuelta espere a la mañana.
    paraQuitar.push(...dichos.filter((x) => !x.visto).map((x) => x.usuarioId))
  }
  await repasar(ctx, paraQuitar)

  if (!hayApagon) return
  const [n] = await ctx.bd.select({ n: sql<number>`count(distinct ${alertas.sistemaId})::int` }).from(alertas).where(and(eq(alertas.asunto, 'apagon'), isNull(alertas.hasta)))
  if (n!.n < APAGON_GENERAL) return
  const llave = `apagon_general:${diaLocal(ahora, ZONA)}`
  await apuntarAvisos(ctx, gente.filter((u) => REGLAS.apagon_general.a.includes(u.rol)).map((u): Nuevo => ({ usuarioId: u.id, que: 'apagon_general', llave })), undefined, reglas)
}

/** Cómo estaba o está una visita, si cuenta para alguien: por hacer, con día y sin cancelar. */
interface Foto extends SuVisita { quienes: string[] }
const igual = (a: SuVisita | null, b: SuVisita | null) => (a && b ? a.dia === b.dia && a.desde === b.desde && a.hasta === b.hasta : !a && !b)
const escrita = (v: SuVisita | null) => (v ? `${v.dia}/${v.desde ?? ''}-${v.hasta ?? ''}` : '-')
const suVisita = ({ dia, desde, hasta }: Foto): SuVisita => ({ dia, desde, hasta })

async function deVisitas(ctx: Ctx, gente: Persona[], lote: (typeof sucesos.$inferSelect)[], reglas: Reglas): Promise<void> {
  const porVisita = Map.groupBy(lote, (x) => x.fila), ids = [...porVisita.keys()]
  const filas = await ctx.bd.select({
    id: visitas.id, sistemaId: visitas.sistemaId, estado: visitas.estado, dia: visitas.dia, desde: visitas.dichoDesde, hasta: visitas.dichoHasta,
    tecnicoId: visitas.tecnicoId, acompanan: visitas.acompanan, cancelada: visitas.cancelada, aparteDe: visitas.aparteDe, llego: visitas.llego,
  }).from(visitas).where(inArray(visitas.id, ids))
  const ven = await quienesVen(ctx, [...new Set(filas.map((v) => v.sistemaId))], gente.filter((u) => u.rol === 'cliente'))
  const previos = await ctx.bd.select().from(avisos).where(and(inArray(avisos.ref, ids), isNull(avisos.descartado)))
  const suyos = Map.groupBy(previos.filter((x) => x.que.startsWith('visita_')), (x) => `${x.ref}|${x.usuarioId}`)
  const hoy = diaLocal(ctx.ahora(), ZONA)
  const nuevos: Nuevo[] = [], fuera: number[] = []

  for (const v of filas) {
    const cambios = porVisita.get(v.id)!
    // La copia de lo que hizo quien ya no la llevaba es cosa de la oficina. Y empezada o hecha, ya no hay nada que anunciar.
    if (v.aparteDe || (v.llego && !v.llego.dada) || (!v.cancelada && v.estado !== 'programada')) continue
    // Sin técnico está por agendar, como en la agenda: aún no hay visita que anunciar.
    const ahora: Foto | null = !v.cancelada && v.dia && v.tecnicoId ? { dia: v.dia, desde: v.desde, hasta: v.hasta, quienes: vanA(v) } : null
    const a = cambios[0]!.antes as { estado: string; dia: string | null; desde: number | null; hasta: number | null; tecnico: string | null; acompanan: string[] | null; cancelada: boolean } | null
    const antes: Foto | null = a && a.estado === 'programada' && !a.cancelada && a.dia && a.tecnico ? { dia: a.dia, desde: a.desde, hasta: a.hasta, quienes: vanA({ tecnicoId: a.tecnico, acompanan: a.acompanan }) } : null
    const autor = cambios.at(-1)!.autor
    for (const u of gente) {
      const cliente = u.rol === 'cliente'
      if (u.rol === 'administrador' || (cliente && !ven.get(v.sistemaId)?.has(u.id))) continue
      const mia = (f: Foto | null) => (f && (cliente || f.quienes.includes(u.id)) ? suVisita(f) : null)
      const los = suyos.get(`${v.id}|${u.id}`) ?? [], pendiente = los.find((x) => !x.liberado)
      // Lo que sabe: lo del aviso que aún no salió o, sin él, como estaba.
      const sabia = pendiente ? pendiente.datos.sabia ?? null : mia(antes), dice = mia(ahora)
      if (!pendiente && igual(sabia, dice)) continue
      // La misma visita, un solo aviso: lo anterior se quita.
      fuera.push(...los.map((x) => x.numero))
      // De lo que él mismo cambió no se le avisa, ni de lo ya pasado, ni de lo que vuelve a estar como él sabe.
      const dia = dice?.dia ?? sabia?.dia
      if (autor === u.id || igual(sabia, dice) || !dia || dia < hoy) continue
      const que: Api.QueAviso = !sabia ? (cliente ? 'visita_puesta' : 'visita_asignada') : !dice && !cliente ? 'visita_quitada' : 'visita_cambiada'
      nuevos.push({ usuarioId: u.id, que, llave: `visita:${v.id}:${escrita(sabia)}>${escrita(dice)}`, sistemaId: v.sistemaId, ref: v.id, datos: { sabia, dice }, caduca: finDelDia(dia) })
    }
  }
  if (fuera.length) await ctx.bd.update(avisos).set({ descartado: ctx.ahora() }).where(inArray(avisos.numero, fuera))
  await apuntarAvisos(ctx, nuevos, 'retirada', reglas)
}

async function deSolicitudes(ctx: Ctx, gente: Persona[], lote: (typeof sucesos.$inferSelect)[], reglas: Reglas): Promise<void> {
  const autores = new Map(lote.map((x) => [x.fila, x.autor]))
  const filas = await ctx.bd.select().from(solicitudes).where(inArray(solicitudes.id, [...autores.keys()]))
  const oficina = gente.filter((u) => REGLAS.solicitud.a.includes(u.rol))
  // A quien la apunta en la oficina no se le cuenta lo que acaba de escribir.
  await apuntarAvisos(ctx, filas.filter((s) => s.estado !== 'cerrada')
    .flatMap((s) => oficina.filter((u) => u.id !== autores.get(s.id)).map((u): Nuevo => ({ usuarioId: u.id, que: 'solicitud', llave: `solicitud:${s.id}`, sistemaId: s.sistemaId, ref: s.id, desde: s.creada }))), undefined, reglas)
}

async function deCotizaciones(ctx: Ctx, gente: Persona[], lote: (typeof sucesos.$inferSelect)[], reglas: Reglas): Promise<void> {
  const porCotizacion = Map.groupBy(lote, (x) => x.fila)
  const filas = await ctx.bd.select().from(cotizaciones).where(inArray(cotizaciones.id, [...porCotizacion.keys()]))
  const ven = await quienesVen(ctx, filas.flatMap((c) => c.sistemaId ?? []), gente.filter((u) => u.rol === 'cliente'))
  const nuevos: Nuevo[] = []
  for (const c of filas) {
    const base = { sistemaId: c.sistemaId, ref: c.id }
    if (c.estado === 'enviada' && c.sistemaId) {
      // La de quien aún no tiene sistema no la ve en la app. Con otro plazo es otro aviso.
      for (const u of gente) {
        if (u.rol === 'cliente' && ven.get(c.sistemaId)?.has(u.id)) nuevos.push({ ...base, usuarioId: u.id, que: 'cotizacion', llave: `cotizacion:${c.id}:${c.vence}`, caduca: finDelDia(c.vence) })
      }
    } else if ((c.estado === 'aceptada' || c.estado === 'rechazada') && !c.anotada && porCotizacion.get(c.id)!.some((x) => x.antes?.estado === 'enviada')) {
      // La que anotó la oficina ya la sabe la oficina.
      for (const u of gente) if (REGLAS.respuesta.a.includes(u.rol)) nuevos.push({ ...base, usuarioId: u.id, que: 'respuesta', llave: `respuesta:${c.id}:${c.estado}` })
    }
  }
  await apuntarAvisos(ctx, nuevos, 'sinSalir', reglas)
}

/** Lo de mañana, por la tarde: al técnico uno con todas, al cliente el de su visita. */
async function deManana(ctx: Ctx, gente: Persona[], reglas: Reglas): Promise<void> {
  const ahora = ctx.ahora(), hora = horaDelDia(ahora, ZONA)
  if (hora < HORA_DE_MANANA || hora >= HASTA_DE_MANANA) return
  const hoy = diaLocal(ahora, ZONA), manana = sumarDias(hoy, 1)
  const filas = await ctx.bd.select({ id: visitas.id, sistemaId: visitas.sistemaId, clienteId: sistemas.clienteId, tecnicoId: visitas.tecnicoId, acompanan: visitas.acompanan })
    .from(visitas).innerJoin(sistemas, eq(visitas.sistemaId, sistemas.id))
    .where(and(eq(visitas.dia, manana), isNotNull(visitas.tecnicoId), eq(visitas.estado, 'programada'), isNull(visitas.cancelada), isNull(visitas.aparteDe), daLaCasa()))
  if (!filas.length) return
  const caduca = finDelDia(hoy), datos = { dice: { dia: manana, desde: null, hasta: null } }
  await apuntarAvisos(ctx, gente.flatMap((u): Nuevo[] => {
    if (u.rol === 'cliente') return filas.filter((v) => v.clienteId === u.clienteId).map((v) => ({ usuarioId: u.id, que: 'manana', llave: `manana:${v.id}:${manana}`, sistemaId: v.sistemaId, ref: v.id, datos, caduca }))
    return u.rol === 'tecnico' && filas.some((v) => vanA(v).includes(u.id)) ? [{ usuarioId: u.id, que: 'manana', llave: `manana:${manana}`, datos, caduca }] : []
  }), undefined, reglas)
}
