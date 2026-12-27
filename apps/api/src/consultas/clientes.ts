/** Los clientes de la oficina: con quién se habla, si entran a la app y qué deben. Cada cosa se lee de una vez para todos. */
import { and, asc, desc, eq, inArray, isNull, max } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { accesos, contactos, facturas, usuarios, visitas } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { redondo } from '../dominio/dato.ts'
import { diaLocal, ZONA } from '../dominio/tiempo.ts'
import { cobros } from './cobros.ts'
import { flota } from './flota.ts'
import { listaClientes, listaCotizacionesTodas, listaFacturas, listaSolicitudes, listaVisitas } from './listas.ts'
import { sistemasDe, type Cliente, type Quien, type Sistema } from './sistemas.ts'

/** Cuántas filas de cada cosa van en la ficha. */
const EN_FICHA = 100

export const principalDe = (c: Cliente): Api.ContactoCliente =>
  ({ id: c.id, nombre: c.contacto ?? c.nombre, que: c.contactoQue, telefono: c.telefono, correo: c.correo, sistemaId: null, principal: true })

const contactoApi = (x: typeof contactos.$inferSelect): Api.ContactoCliente =>
  ({ id: x.id, nombre: x.nombre, que: x.que, telefono: x.telefono, correo: x.correo, sistemaId: x.sistemaId, principal: false })

export async function contactosDe(ctx: Ctx, clientes: string[]): Promise<Map<string, Api.ContactoCliente[]>> {
  const filas = clientes.length ? await ctx.bd.select().from(contactos).where(inArray(contactos.clienteId, clientes)).orderBy(asc(contactos.orden), asc(contactos.nombre)) : []
  const de = new Map<string, Api.ContactoCliente[]>()
  for (const x of filas) de.set(x.clienteId, [...(de.get(x.clienteId) ?? []), contactoApi(x)])
  return de
}

/** Si cada uno usa la app. Sin cuenta, `sin`. */
export async function accesosDe(ctx: Ctx, clientes: string[]): Promise<(id: string) => Api.AccesoCliente> {
  const filas = !clientes.length ? [] : await ctx.bd.select({ u: usuarios, a: accesos }).from(usuarios).leftJoin(accesos, eq(accesos.usuarioId, usuarios.id))
    .where(and(eq(usuarios.rol, 'cliente'), inArray(usuarios.clienteId, clientes))).orderBy(desc(usuarios.correo))
  const de = new Map(filas.map((f) => [f.u.clienteId!, f])), ahora = ctx.ahora()
  return (id) => {
    const f = de.get(id)
    return {
      estado: f?.u.clavePuesta ? 'entra' : f?.a ? 'invitado' : 'sin',
      correo: f?.u.correo ?? null,
      ultimaEntrada: f?.u.ultimaEntrada?.toISOString() ?? null,
      enlace: f?.a ? { creado: f.a.creado?.toISOString() ?? null, vence: f.a.vence.toISOString(), vencido: f.a.vence <= ahora } : null,
    }
  }
}

/** Lo que falta por cobrar de unas facturas, por moneda. */
const debeDe = (F: { moneda: 'DOP' | 'USD'; total: number; emitida: string }[]): Api.Debe[] => (['DOP', 'USD'] as const).flatMap((moneda) => {
  const suyas = F.filter((f) => f.moneda === moneda)
  return suyas.length ? [{ moneda, total: redondo(suyas.reduce((a, f) => a + f.total, 0)), facturas: suyas.length, desde: suyas.map((f) => f.emitida).sort()[0]! }] : []
})

const menor = (dias: (string | null)[]) => dias.filter((d) => d !== null).sort()[0] ?? null

/** Lo que se dice de cada cliente mirando todos sus sistemas a la vez. */
export async function resumenDe(ctx: Ctx, u: Quien, lista: Sistema[]) {
  const ids = lista.map((s) => s.id), hoy = diaLocal(ctx.ahora(), ZONA)
  const [cerradas, pendientes] = !ids.length ? [[], []] : await Promise.all([
    ctx.bd.select({ s: visitas.sistemaId, cerrada: max(visitas.cerrada) }).from(visitas).where(and(inArray(visitas.sistemaId, ids), eq(visitas.estado, 'cerrada'))).groupBy(visitas.sistemaId),
    // Al técnico no le llega ningún importe.
    u.rol === 'tecnico' ? [] : ctx.bd.select({ s: facturas.sistemaId, moneda: facturas.moneda, total: facturas.total, emitida: facturas.emitida }).from(facturas)
      .where(and(inArray(facturas.sistemaId, ids), eq(facturas.estado, 'pendiente'), isNull(facturas.anulada))),
  ])
  const ultima = new Map(cerradas.map((c) => [c.s, c.cerrada]))
  const debe = (suyos: Set<string>) => (u.rol === 'tecnico' ? null : debeDe(pendientes.filter((f) => suyos.has(f.s))))
  return {
    /** Por sistema, para la ficha. */
    ultimaDe: (id: string) => ultima.get(id)?.toISOString() ?? null,
    debeDe: (id: string) => debe(new Set([id])),
    deCliente: (c: Cliente, sus: Sistema[]) => {
      const cerradasSuyas = sus.flatMap((s) => ultima.get(s.id) ?? []).sort((a, b) => b.getTime() - a.getTime())
      return {
        ultimaVisita: cerradasSuyas[0]?.toISOString() ?? null,
        esperaDesde: menor(sus.map((s) => { const v = ultima.get(s.id); return v ? diaLocal(v, s.zonaHoraria) : s.instalado })),
        debe: debe(new Set(sus.map((s) => s.id))),
        planes: { vigentes: sus.filter((s) => s.contrato && s.contrato.vence >= hoy).length, de: sus.length },
        desde: menor([c.desde, ...sus.map((s) => s.instalado)]),
      }
    },
  }
}

const TODO = { q: undefined, orden: undefined, pagina: 1, porPagina: EN_FICHA, formato: 'json' } as const

/** Todo lo de un cliente. Las mismas consultas tenga un sistema o cuarenta. */
export async function fichaCliente(ctx: Ctx, u: Quien, c: Cliente): Promise<Api.FichaCliente> {
  const lista = await sistemasDe(ctx, u, c.id), importes = u.rol === 'administrador'
  const [f, tabla, visitas, cotizadas, cobradas, pedidas, dinero, demas, resumen] = await Promise.all([
    flota(ctx, u, c.id),
    listaClientes(ctx, u, TODO, c.id),
    listaVisitas(ctx, u, { ...TODO, cliente: c.id }),
    importes ? listaCotizacionesTodas(ctx, u, { ...TODO, cliente: c.id }) : null,
    importes ? listaFacturas(ctx, u, { ...TODO, cliente: c.id, porPagina: Number.MAX_SAFE_INTEGER }) : null,
    listaSolicitudes(ctx, u, { ...TODO, cliente: c.id }),
    importes ? cobros(ctx, u, c.id) : null,
    contactosDe(ctx, [c.id]),
    resumenDe(ctx, u, lista),
  ])
  const fila = tabla.filas[0]!, porId = new Map(lista.map((s) => [s.id, s]))
  let otras = 0
  return {
    ts: f.ts, id: c.id, nombre: c.nombre, desde: fila.desde ?? null,
    contactos: [principalDe(c), ...(demas.get(c.id) ?? [])],
    acceso: fila.acceso!,
    sistemas: f.sistemas.map((s) => {
      // Una sin día está por agendar: su hora es la de cuando toca, no una cita.
      const v = f.agenda.find((x) => x.sistemaId === s.id && x.estado !== 'pendiente_validacion' && (x.estado !== 'programada' || x.dia !== null))
      return {
        ...s, instalado: porId.get(s.id)!.instalado, ultimaVisita: resumen.ultimaDe(s.id), debe: resumen.debeDe(s.id),
        proximaVisita: v ? { id: v.id, programada: v.programada, tecnico: v.tecnico } : null,
      }
    }),
    potenciaKwp: fila.potenciaKwp,
    alertas: f.alertas,
    vencimientos: f.vencimientos,
    visitas: visitas.filas,
    cotizaciones: cotizadas?.filas ?? null,
    facturas: cobradas?.filas.filter((x) => x.estado === 'pendiente' || otras++ < EN_FICHA) ?? null,
    solicitudes: pedidas.filas,
    cobros: dinero,
    debe: fila.debe ?? null,
    totales: { visitas: visitas.totalFilas, cotizaciones: cotizadas?.totalFilas ?? null, facturas: cobradas?.totalFilas ?? null, solicitudes: pedidas.totalFilas },
  }
}
