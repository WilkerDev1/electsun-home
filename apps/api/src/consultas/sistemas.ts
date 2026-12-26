import { and, eq, inArray, isNull, desc } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { alertas, asignaciones, clientes, sistemas } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { diaLocal } from '../dominio/tiempo.ts'
import { equipoApi, perfilDe } from './equipos.ts'
import { calcularSalud } from './salud.ts'
import { frase, lecturaDe, monitoreoDe } from './vivo.ts'

export type Sistema = typeof sistemas.$inferSelect
export type Quien = { id: string; rol: Api.Rol; clienteId: string | null; nombre: string; correo: string }

/** El cliente ve los suyos; el técnico, los asignados; el administrador, todos. */
export async function sistemasDe(ctx: Ctx, u: Quien): Promise<Sistema[]> {
  if (u.rol === 'administrador') return ctx.bd.select().from(sistemas).orderBy(sistemas.nombre)
  if (u.rol === 'cliente') return u.clienteId ? ctx.bd.select().from(sistemas).where(eq(sistemas.clienteId, u.clienteId)).orderBy(sistemas.nombre) : []
  const ids = ctx.bd.select({ id: asignaciones.sistemaId }).from(asignaciones).where(eq(asignaciones.tecnicoId, u.id))
  return ctx.bd.select().from(sistemas).where(inArray(sistemas.id, ids)).orderBy(sistemas.nombre)
}

export async function puedeVer(ctx: Ctx, u: Quien, sistemaId: string): Promise<Sistema | null> {
  const [s] = await ctx.bd.select().from(sistemas).where(eq(sistemas.id, sistemaId))
  if (!s) return null
  if (u.rol === 'administrador') return s
  if (u.rol === 'cliente') return s.clienteId === u.clienteId ? s : null
  const [a] = await ctx.bd.select().from(asignaciones).where(and(eq(asignaciones.sistemaId, sistemaId), eq(asignaciones.tecnicoId, u.id)))
  return a ? s : null
}

export const alertasActivas = (ctx: Ctx, sistemaId: string) =>
  ctx.bd.select().from(alertas).where(and(eq(alertas.sistemaId, sistemaId), isNull(alertas.hasta))).orderBy(desc(alertas.desde))

export async function resumenSistema(ctx: Ctx, s: Sistema, rol: Api.Rol): Promise<Api.SistemaResumen> {
  const perfil = await perfilDe(ctx, s.id)
  const activas = await alertasActivas(ctx, s.id)
  const monitoreo = await monitoreoDe(ctx, s.id)
  const [cliente] = rol === 'cliente' ? [] : await ctx.bd.select({ n: clientes.nombre }).from(clientes).where(eq(clientes.id, s.clienteId))
  return {
    id: s.id, nombre: s.nombre, tipo: s.tipo, escena: s.escena, sector: s.sector,
    potenciaKwp: perfil.potenciaKwp,
    salud: (await calcularSalud(ctx, s)).puntaje,
    alertasActivas: activas.length,
    frase: frase({ monitoreo, lectura: await lecturaDe(ctx, s.id), activas, conBateria: perfil.conBateria, zona: s.zonaHoraria, ahora: ctx.ahora() }),
    monitoreo,
    cliente: cliente?.n ?? null,
  }
}

export async function detalleSistema(ctx: Ctx, s: Sistema, rol: Api.Rol): Promise<Api.Sistema> {
  const p = await perfilDe(ctx, s.id)
  const hoy = diaLocal(ctx.ahora(), s.zonaHoraria)
  return {
    ...(await resumenSistema(ctx, s, rol)),
    zonaHoraria: s.zonaHoraria, latitud: s.latitud, longitud: s.longitud,
    almacenamientoKwh: p.almacenamientoKwh, potenciaInversorKw: p.inversorKw,
    equipos: p.equipos.map((e) => equipoApi(e, rol, hoy)),
    strings: p.strings.map((x) => ({ id: x.id, mppt: x.mppt, nombre: x.nombre, panelId: x.panelId, enSerie: x.enSerie, azimut: x.azimut, inclinacion: x.inclinacion })),
    contrato: s.contrato,
    tarifaKwh: s.tarifaKwh,
    instalado: s.instalado,
  }
}
