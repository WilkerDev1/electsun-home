import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm'
import { cobradosDe, cobroDelPlan, cuotaApi } from './cuotas.ts'
import type { Api } from '@electsun/contratos'
import { accesosUsados, asignaciones, clientes, fotos, sistemas, usuarios, visitas } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { diaLocal, sumarMeses } from '../dominio/tiempo.ts'
import { equipoApi, inversoresDe } from './equipos.ts'
import { inversoresDelSistema } from './inversores.ts'
import { saludesDelDia } from './salud.ts'
import { monitoreoDe } from './vivo.ts'
import { deAhora, type DeAhora } from './situacion.ts'
import { leToca } from '../alertas.ts'

export type Sistema = typeof sistemas.$inferSelect
export type Cliente = typeof clientes.$inferSelect
export type Quien = {
  id: string; rol: Api.Rol; clienteId: string | null; nombre: string; correo: string
  /** «Ver como»: con ese papel, pero solo este sistema. Lo pone `mirar.ts` y nadie más. */ solo?: string
  /** Un técnico mirando como cliente: lo de dinero no sale de la base. */ sinDinero?: boolean
  /** Pide desde un reloj: solo lee, y lo que lee no cuenta como entregado. */ reloj?: boolean
}
/** Para lo que se calcula según el rol: el dinero, con el papel del que menos ve de los dos. */
export const rolDelDinero = (u: Pick<Quien, 'rol' | 'sinDinero'>): Api.Rol => (u.sinDinero ? 'tecnico' : u.rol)
/** Se le quita al leerlo, antes de que nada lo use: así no hay respuesta que se acuerde de taparlo. */
const comoLoVe = (u: Quien, s: Sistema): Sistema => (u.sinDinero ? { ...s, tarifaKwh: null, tarifaFuente: null, facturaLuz: null, costoInstalacion: null, contrato: null } : s)

/** Una cotización puede ser de quien aún no tiene sistema: esas no cuelgan de ninguno. */
export const conSistema = <T extends { sistemaId: string | null }>(filas: T[]) => filas.filter((f): f is T & { sistemaId: string } => f.sistemaId !== null)

/** Por hacer, en marcha o esperando validación. */
export const VISITA_ABIERTA = ['programada', 'en_curso', 'pendiente_validacion'] as const

/** La que deja ver la casa a quien va: abierta, y no la que volvió a abrirse sola con lo que él mandó. */
export const daLaCasa = () => and(inArray(visitas.estado, [...VISITA_ABIERTA]), sql`(${visitas.llego} is null or ${visitas.llego} ->> 'dada' = 'true')`)

/** Los asignados y, mientras la tenga abierta, el de cualquier visita que le toque, la lleve o acompañe. */
const deTecnico = (ctx: Ctx, tecnicoId: string) => or(
  inArray(sistemas.id, ctx.bd.select({ id: asignaciones.sistemaId }).from(asignaciones).where(eq(asignaciones.tecnicoId, tecnicoId))),
  inArray(sistemas.id, ctx.bd.select({ id: visitas.sistemaId }).from(visitas).where(and(or(eq(visitas.tecnicoId, tecnicoId), sql`${visitas.acompanan} @> ${JSON.stringify([tecnicoId])}::jsonb`), daLaCasa()))),
)

/**
 * Lo mismo que `puedeVer`, para muchos a la vez: quiénes de `gente` ven cada uno de esos sistemas. Tres consultas, sean
 * cuantos sean; una prueba lo compara uno a uno con `puedeVer`.
 */
export async function quienesVen(ctx: Ctx, sistemaIds: string[], gente: Pick<Quien, 'id' | 'rol' | 'clienteId'>[]): Promise<Map<string, Set<string>>> {
  if (!sistemaIds.length) return new Map()
  const duenos = await ctx.bd.select({ id: sistemas.id, clienteId: sistemas.clienteId }).from(sistemas).where(inArray(sistemas.id, sistemaIds))
  const hayTecnicos = gente.some((u) => u.rol === 'tecnico')
  const suyos = hayTecnicos ? await ctx.bd.select().from(asignaciones).where(inArray(asignaciones.sistemaId, sistemaIds)) : []
  const van = hayTecnicos ? await ctx.bd.select({ sistemaId: visitas.sistemaId, tecnicoId: visitas.tecnicoId, acompanan: visitas.acompanan }).from(visitas)
    .where(and(inArray(visitas.sistemaId, sistemaIds), daLaCasa())) : []
  const tecnicos = Map.groupBy([...suyos, ...van.flatMap((v) => [v.tecnicoId, ...(v.acompanan ?? [])].flatMap((t) => (t ? [{ sistemaId: v.sistemaId, tecnicoId: t }] : [])))], (x) => x.sistemaId)
  const de = (rol: Api.Rol) => gente.filter((u) => u.rol === rol)
  const oficina = de('administrador').map((u) => u.id), clientesDe = Map.groupBy(de('cliente'), (u) => u.clienteId), deCampo = new Set(de('tecnico').map((u) => u.id))
  return new Map(duenos.map((s) => [s.id, new Set([...oficina, ...(clientesDe.get(s.clienteId) ?? []).map((u) => u.id), ...(tecnicos.get(s.id) ?? []).flatMap((x) => (deCampo.has(x.tecnicoId) ? [x.tecnicoId] : []))])]))
}

/** Quién atiende el sistema. */
export async function tecnicoDe(ctx: Ctx, sistemaId: string): Promise<{ id: string; nombre: string } | null> {
  const [t] = await ctx.bd.select({ id: usuarios.id, nombre: usuarios.nombre }).from(asignaciones)
    .innerJoin(usuarios, eq(asignaciones.tecnicoId, usuarios.id)).where(eq(asignaciones.sistemaId, sistemaId)).orderBy(asc(usuarios.nombre)).limit(1)
  return t ?? null
}

/** La cuenta con la que entra el cliente y, para el administrador, el último enlace que se usó para ponerle clave. */
async function cuentaDe(ctx: Ctx, clienteId: string, rol: Api.Rol): Promise<NonNullable<Api.Sistema['cuenta']> | null> {
  const [u] = await ctx.bd.select().from(usuarios).where(and(eq(usuarios.clienteId, clienteId), eq(usuarios.rol, 'cliente'))).limit(1)
  if (!u) return null
  const [a] = rol !== 'administrador' ? [] : await ctx.bd.select().from(accesosUsados).where(eq(accesosUsados.usuarioId, u.id)).orderBy(desc(accesosUsados.usado)).limit(1)
  const [quien] = a?.creadoPor ? await ctx.bd.select({ nombre: usuarios.nombre }).from(usuarios).where(eq(usuarios.id, a.creadoPor)) : []
  return {
    correo: u.correo, clavePuesta: !!u.clavePuesta,
    enlace: a ? { creadoPor: quien?.nombre ?? null, creado: a.creado?.toISOString() ?? null, usado: a.usado.toISOString() } : null,
  }
}

/** El cliente ve los suyos; el técnico, los que atiende; el administrador, todos. Con `clienteId`, solo los de ese cliente. */
export async function sistemasDe(ctx: Ctx, u: Quien, clienteId?: string): Promise<Sistema[]> {
  if (u.rol === 'cliente' && !u.clienteId) return []
  const filas = await ctx.bd.select().from(sistemas).where(and(
    u.solo ? eq(sistemas.id, u.solo) : u.rol === 'administrador' ? undefined : u.rol === 'cliente' ? eq(sistemas.clienteId, u.clienteId!) : deTecnico(ctx, u.id),
    clienteId ? eq(sistemas.clienteId, clienteId) : undefined,
  )).orderBy(sistemas.nombre)
  return filas.map((s) => comoLoVe(u, s))
}

/** El suyo; el técnico, los de los sistemas que atiende; el administrador, todos. */
export async function puedeVerCliente(ctx: Ctx, u: Quien, clienteId: string): Promise<Cliente | null> {
  const [c] = await ctx.bd.select().from(clientes).where(eq(clientes.id, clienteId))
  if (!c || (u.rol === 'cliente' && u.clienteId !== c.id)) return null
  return u.rol !== 'tecnico' || (await sistemasDe(ctx, u, c.id)).length ? c : null
}

export async function puedeVer(ctx: Ctx, u: Quien, sistemaId: string): Promise<Sistema | null> {
  const [s] = await ctx.bd.select().from(sistemas).where(eq(sistemas.id, sistemaId))
  if (!s) return null
  if (u.solo) return s.id === u.solo ? comoLoVe(u, s) : null
  if (u.rol === 'administrador') return s
  if (u.rol === 'cliente') return s.clienteId === u.clienteId ? s : null
  const [suyo] = await ctx.bd.select({ id: sistemas.id }).from(sistemas).where(and(eq(sistemas.id, sistemaId), deTecnico(ctx, u.id)))
  return suyo ? s : null
}

/** A quién llamar y adónde ir. Solo para quien va a ir: al cliente le llega nulo. */
async function contactoDe(ctx: Ctx, s: Sistema, rol: Api.Rol): Promise<Api.Sistema['contacto']> {
  if (rol === 'cliente') return null
  const [c] = await ctx.bd.select().from(clientes).where(eq(clientes.id, s.clienteId))
  return c ? contactoCon(s, c) : null
}
export const contactoCon = (s: Sistema, c: Cliente): NonNullable<Api.Sistema['contacto']> => ({ nombre: c.nombre, telefono: c.telefono, direccion: s.direccion, latitud: s.latitud, longitud: s.longitud })

/** De más a menos parecido a «una foto de la instalación». Ni pantallas, ni etiquetas, ni daños. */
const PARA_MINIATURA = ['despues_paneles', 'antes_paneles', 'despues_equipos', 'antes_inversor']

/** De la última visita cerrada que tenga una: las de una visita cerrada las puede ver cualquiera que vea el sistema. */
export async function fotosDeSistemas(ctx: Ctx, sistemaIds: string[]): Promise<Map<string, string>> {
  if (!sistemaIds.length) return new Map()
  const filas = await ctx.bd.select({ id: fotos.id, campo: fotos.campo, visita: visitas.id, sistemaId: visitas.sistemaId }).from(fotos)
    .innerJoin(visitas, eq(fotos.visitaId, visitas.id))
    .where(and(inArray(visitas.sistemaId, sistemaIds), eq(visitas.estado, 'cerrada'), inArray(fotos.campo, PARA_MINIATURA))).orderBy(desc(visitas.cerrada), desc(fotos.tomada))
  const orden = (campo: string | null) => PARA_MINIATURA.indexOf(campo!)
  const elegidas = new Map<string, (typeof filas)[number]>()
  for (const f of filas) {
    const antes = elegidas.get(f.sistemaId)
    if (!antes || (antes.visita === f.visita && orden(f.campo) < orden(antes.campo))) elegidas.set(f.sistemaId, f)
  }
  return new Map([...elegidas].map(([sistema, f]) => [sistema, `/api/fotos/${f.id}`]))
}

const fotoDeSistema = async (ctx: Ctx, sistemaId: string): Promise<string | null> => (await fotosDeSistemas(ctx, [sistemaId])).get(sistemaId) ?? null

/** `detalle`: con lo que ha llegado del Link en el mes. */
export async function resumenSistema(ctx: Ctx, s: Sistema, rol: Api.Rol, detalle = false, ahora?: DeAhora): Promise<Api.SistemaResumen> {
  const a = ahora ?? await deAhora(ctx, s)
  const monitoreo = await monitoreoDe(ctx, s.id, detalle)
  const [cliente] = rol === 'cliente' ? [] : await ctx.bd.select({ n: clientes.nombre }).from(clientes).where(eq(clientes.id, s.clienteId))
  return {
    id: s.id, nombre: s.nombre, tipo: s.tipo, escena: s.escena, sector: s.sector, provincia: s.provincia,
    potenciaKwp: a.perfil.potenciaKwp,
    salud: (await saludesDelDia(ctx, [s], a)).get(s.id)!,
    alertasActivas: a.activas.filter((x) => leToca(x, rol, ctx.funciones.apagadas)).length,
    situacion: a.situacion,
    averiado: s.averia,
    monitoreo,
    cliente: cliente?.n ?? null,
    foto: await fotoDeSistema(ctx, s.id),
  }
}

/** Las que entran en el plan y las preventivas ya hechas en su periodo; sin periodo anotado, el año que termina al vencer. */
export function visitasDelPlan(s: Sistema, suyas: { tipo: string; estado: string; cerrada: Date | null }[]): { incluidas: number; usadas: number } | null {
  const c = s.contrato
  if (!c || c.visitasIncluidas === null || c.visitasIncluidas === undefined) return null
  const desde = c.desde ?? sumarMeses(c.vence, -12)
  const usadas = suyas.filter((v) => {
    if (v.estado !== 'cerrada' || v.tipo !== 'preventiva' || !v.cerrada) return false
    const d = diaLocal(v.cerrada, s.zonaHoraria)
    return d > desde && d <= c.vence
  }).length
  return { incluidas: c.visitasIncluidas, usadas }
}

export async function detalleSistema(ctx: Ctx, s: Sistema, rol: Api.Rol, ahora?: DeAhora): Promise<Api.Sistema> {
  const a = ahora ?? await deAhora(ctx, s), p = a.perfil, varios = inversoresDe(p).length > 1
  const hoy = diaLocal(ctx.ahora(), s.zonaHoraria), inversores = varios ? await inversoresDelSistema(ctx, s, p, rol) : null
  return {
    ...(await resumenSistema(ctx, s, rol, true, a)), ...(inversores && { inversores }),
    zonaHoraria: s.zonaHoraria, latitud: s.latitud, longitud: s.longitud,
    almacenamientoKwh: p.almacenamientoKwh, reservaPct: s.reservaPct, ...(s.usoBateria && { usoBateria: s.usoBateria }), potenciaInversorKw: p.inversorKw,
    equipos: p.equipos.map((e) => equipoApi(e, rol, hoy)),
    strings: p.strings.map((x) => {
      const e = p.equipos.find((y) => y.id === x.panelId)
      return {
        id: x.id, mppt: x.mppt, nombre: x.nombre, panelId: x.panelId, enSerie: x.enSerie, azimut: x.azimut, inclinacion: x.inclinacion,
        ...(varios && { inversorId: inversoresDe(p).some((i) => i.id === x.inversorId) ? x.inversorId : null }),
        panel: e ? { marca: e.marca, modelo: e.modelo, potenciaW: e.ficha?.powerW ?? null } : null,
      }
    }),
    contrato: s.contrato && {
      ...s.contrato, cuota: rol === 'tecnico' ? null : cuotaApi(s.contrato.cuota),
      visitas: visitasDelPlan(s, await ctx.bd.select({ tipo: visitas.tipo, estado: visitas.estado, cerrada: visitas.cerrada }).from(visitas).where(eq(visitas.sistemaId, s.id))),
    },
    ...(rol !== 'tecnico' && s.contrato?.cuota && { cobroDelPlan: cobroDelPlan(s.contrato, rol === 'administrador' ? await cobradosDe(ctx, s.id) : null, hoy) }),
    contacto: await contactoDe(ctx, s, rol),
    tarifaKwh: rol === 'tecnico' ? null : s.tarifaKwh,
    instalado: s.instalado,
    costoInstalacion: rol === 'tecnico' ? null : s.costoInstalacion,
    tecnico: rol === 'cliente' ? null : await tecnicoDe(ctx, s.id),
    cuenta: rol === 'cliente' ? null : await cuentaDe(ctx, s.clienteId, rol),
  }
}
