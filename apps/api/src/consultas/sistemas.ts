import { and, eq, inArray } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { asignaciones, clientes, sistemas } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { diaLocal } from '../dominio/tiempo.ts'
import { equipoApi, perfilDe } from './equipos.ts'
import { calcularSalud } from './salud.ts'
import { monitoreoDe } from './vivo.ts'
import { situacionDe } from './situacion.ts'
import { alertasActivas } from '../alertas.ts'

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

/** A quién llamar y adónde ir. Solo para quien va a ir: al cliente le llega nulo. */
export async function contactoDe(ctx: Ctx, s: Sistema, rol: Api.Rol): Promise<Api.Sistema['contacto']> {
  if (rol === 'cliente') return null
  const [c] = await ctx.bd.select().from(clientes).where(eq(clientes.id, s.clienteId))
  return c ? { nombre: c.nombre, telefono: c.telefono, direccion: s.direccion, latitud: s.latitud, longitud: s.longitud } : null
}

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
    situacion: await situacionDe(ctx, s, perfil),
    averiado: s.averia,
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
    contacto: await contactoDe(ctx, s, rol),
    tarifaKwh: rol === 'tecnico' ? null : s.tarifaKwh,
    instalado: s.instalado,
  }
}
