/** Reúne lo que `situacion` necesita de un sistema. */
import { eq } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { posicionSol } from '@electsun/sol'
import { sistemas } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { alertasActivas, sinVer, type Momento } from '../alertas.ts'
import { ALTURA_DESPIERTO, situacion } from '../dominio/situacion.ts'
import { enlaceDe, type Link } from './enlaces.ts'
import { gruposDe, perfilDe, reservaDe, type Perfil } from './equipos.ts'
import { lecturaDe, perfilDeRegistros } from './vivo.ts'

type Sistema = typeof sistemas.$inferSelect

/**
 * El inversor calla porque es de noche. Lo dice el Link; y si su perfil (o, sin saberlo, no tener batería) dice que sin
 * sol se apaga, con el sol bajo el horizonte no hay nada que esperar aunque el Link recién arrancado no lo sepa decir.
 */
function duerme(ctx: Ctx, s: Sistema, link: Link | undefined, conBateria: boolean): boolean {
  if (!link?.enLinea) return false
  const dice = link.estado?.inversorDormido
  if (dice) return true
  if (!(perfilDeRegistros(link.equipo?.perfil)?.comunicacion.duermeSinSol ?? !conBateria)) return false
  // Si el Link no opina (versión anterior), vale también el amanecer y el atardecer.
  return posicionSol(ctx.ahora().getTime(), s.latitud, s.longitud).altura < (dice === undefined ? ALTURA_DESPIERTO : 0)
}

export async function duermeAhora(ctx: Ctx, sistemaId: string, link: Link): Promise<boolean> {
  const s = await sistemaDe(ctx, sistemaId)
  return duerme(ctx, s, link, (await perfilDe(ctx, sistemaId)).conBateria)
}

/** Cómo está un sistema ahora mismo. Se lee una vez y lo comparten su resumen, su salud y su ficha. */
export interface DeAhora {
  perfil: Perfil; link: Link | undefined; lectura: Api.Lectura | null
  /** Todas las abiertas: falta quitar las que no le tocan a quien mira. */ activas: Awaited<ReturnType<typeof alertasActivas>>
  situacion: Api.Situacion
}
export async function deAhora(ctx: Ctx, s: Sistema): Promise<DeAhora> {
  const perfil = await perfilDe(ctx, s.id), link = await enlaceDe(ctx, s.id), lectura = await lecturaDe(ctx, s.id), activas = await alertasActivas(ctx, s.id)
  return { perfil, link, lectura, activas, situacion: armarSituacion(ctx, s, perfil, link, lectura, activas) }
}
export const situacionDe = async (ctx: Ctx, s: Sistema): Promise<Api.Situacion> => (await deAhora(ctx, s)).situacion

/** La misma cuenta con todo ya leído: para quien mira muchos sistemas a la vez. */
export function armarSituacion(
  ctx: Ctx, s: Sistema, p: Perfil, link: Link | undefined, l: Api.Lectura | null, activas: Awaited<ReturnType<typeof alertasActivas>>,
): Api.Situacion {
  const soh = l?.valores['bateria.soh'], apagado = l?.valores['config.bateria.socApagado']
  return situacion({
    tipo: s.tipo, escena: s.escena, zona: s.zonaHoraria, ahora: ctx.ahora(),
    bateria: p.conBateria ? { kwh: p.almacenamientoKwh, soh: typeof soh === 'number' ? soh : null } : null,
    monitoreo: link ? { enLinea: link.enLinea } : null,
    lectura: l ? { ts: new Date(l.ts), valores: { ...Object.fromEntries(Object.entries(l.ausentes ?? {}).flatMap(([k, x]) => (x.van ? [[k, x.van.valor]] : []))), ...l.valores }, antigua: l.antigua, ...(l.inversores && l.inversores.leidos < l.inversores.de && { parcial: true }) } : null,
    dormido: duerme(ctx, s, link, p.conBateria),
    alertas: activas,
    averiado: !!s.averia,
    cielo: { latitud: s.latitud, longitud: s.longitud, paneles: gruposDe(p, sinVer(activas)), inversorKw: p.inversorKw },
    socBajo: ctx.config.socBajo,
    reserva: reservaDe(ctx, s),
    // Donde el equipo diga que corta, manda lo suyo para saber si se agotó. La reserva no se saca de ahí.
    socMinimo: typeof apagado === 'number' && apagado >= 5 && apagado <= 50 ? apagado : ctx.config.socMinimo,
  })
}

const sistemaDe = async (ctx: Ctx, id: string) => (await ctx.bd.select().from(sistemas).where(eq(sistemas.id, id)))[0]!

export async function momentoDe(ctx: Ctx, sistemaId: string): Promise<Momento> {
  const s = await sistemaDe(ctx, sistemaId)
  return { s: await situacionDe(ctx, s), zona: s.zonaHoraria, momento: ctx.ahora(), escena: s.escena }
}

export async function emitirSituacion(ctx: Ctx, sistemaId: string): Promise<void> {
  if (ctx.vivo.escuchado(sistemaId)) ctx.vivo.emitir(sistemaId, { event: 'situacion', data: await situacionDe(ctx, await sistemaDe(ctx, sistemaId)) })
}
