/** Quién pide y a qué llega: la sesión, el «ver como» y lo que hay detrás del `:id` de cada ruta. */
import { and, eq, sql } from 'drizzle-orm'
import type { FastifyRequest } from 'fastify'
import { z } from 'zod'
import type { NombreApi } from '@electsun/contratos'
import { avisosGrupos, cambiosInstalacion, cotizaciones, documentos, equipos, escaneos, facturas, fotos, hallazgos, sesiones, sistemas, solicitudes, usuarios, visitas } from './bd/esquema.ts'
import { huella } from './claves.ts'
import { type Ctx, ErrorHttp, noExiste } from './contexto.ts'
import { estuvo } from './consultas/instalacion.ts'
import { dondeLee, puedeMandar, soloEscribe } from './consultas/quien-va.ts'
import { esDeReloj, usoDelReloj } from './consultas/relojes.ts'
import { type Cliente, puedeVer, puedeVerCliente, type Quien, type Sistema } from './consultas/sistemas.ts'
import { visitaDelCambio } from './rutas/visitas.ts'
import { mirandoComo, pedidoDe } from './mirar.ts'

export const COOKIE = 'sesion'
/** La cabecera con la que el teléfono dice que lo que pide es para su reloj (`apps/movil/nucleo/src/reloj.rs`). */
export const PARA_RELOJ = 'para-reloj'

export function tokenDe(req: FastifyRequest): string | null {
  const cabecera = req.headers.authorization
  if (cabecera?.startsWith('Bearer ')) return cabecera.slice(7)
  return req.headers.cookie?.split(';').map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) || null
}

export async function quien(ctx: Ctx, token: string | null): Promise<Quien> {
  if (token) {
    const [f] = await ctx.bd.select().from(sesiones).innerJoin(usuarios, eq(sesiones.usuarioId, usuarios.id)).where(eq(sesiones.tokenHash, huella(token)))
    // Sin acceso no vale ni la sesión que se abriera mientras se le quitaba.
    if (f && f.sesiones.vence > ctx.ahora() && !f.usuarios.sinAcceso) {
      // Una sesión dura un mes: la última vez que la usó, no cuándo la abrió. Una escritura por hora como mucho.
      const vista = f.usuarios.ultimaEntrada, ahora = ctx.ahora()
      if (!vista || ahora.getTime() - vista.getTime() >= 3_600_000) await ctx.bd.update(usuarios).set({ ultimaEntrada: ahora }).where(eq(usuarios.id, f.usuarios.id))
      if (!f.sesiones.reloj) return f.usuarios
      await usoDelReloj(ctx, f.sesiones)
      return { ...f.usuarios, reloj: true } as Quien
    }
  }
  throw new ErrorHttp(401, 'sin_sesion', 'Inicia sesión.')
}

/** Quién pide: el de la sesión o, si pide mirar como otro, alguien con ese papel y ese único sistema. */
export async function pide(ctx: Ctx, req: FastifyRequest, token: string | null): Promise<Quien> {
  const u = await quien(ctx, token), pedido = pedidoDe(req.headers, req.query)
  // El teléfono le trae algo a su reloj con la sesión de siempre: como si lo pidiera el reloj.
  if (pedido === undefined) return req.headers[PARA_RELOJ] ? { ...u, reloj: true } : u
  // Un reloj enseña lo suyo: desde él no se mira como nadie.
  if (esDeReloj(token)) throw new ErrorHttp(403, 'no_puedes_ver_asi', 'No puedes verlo así.')
  return mirandoComo(ctx, u, pedido)
}

/** De qué visita es, si es de una. Lo que se quitó sigue siendo de la suya: quitarlo dos veces no es un error. */
async function visitaDeId(ctx: Ctx, ruta: string, id: string): Promise<string | undefined> {
  const de = ruta.split('/')[1]!
  if (de === 'visitas') return id
  if (de !== 'hallazgos' && de !== 'fotos' && de !== 'cambios') return undefined
  const tabla = de === 'fotos' ? fotos : hallazgos
  const suya = de === 'cambios' ? (await visitaDelCambio(ctx, id))?.id : (await ctx.bd.select({ v: tabla.visitaId }).from(tabla).where(eq(tabla.id, id)))[0]?.v
  return suya ?? (await ctx.bd.select({ v: visitas.id }).from(visitas).where(sql`${visitas.quitados} ? ${id}`).limit(1))[0]?.v
}

/** A qué sistema pertenece el `:id` de una ruta, según su primer tramo. */
async function sistemaDeId(ctx: Ctx, ruta: string, id: string): Promise<string | undefined> {
  if (ruta.startsWith('/sistemas/')) return id
  const visita = await visitaDeId(ctx, ruta, id)
  if (visita) return (await ctx.bd.select({ s: visitas.sistemaId }).from(visitas).where(eq(visitas.id, visita)))[0]?.s
  // La de una pieza no cuelga de una visita. La que se quitó sigue siendo de su casa.
  if (ruta.startsWith('/fotos/')) return (await ctx.bd.select({ s: fotos.sistemaId }).from(fotos).where(eq(fotos.id, id)))[0]?.s ?? (await ctx.bd.select({ s: cambiosInstalacion.sistemaId }).from(cambiosInstalacion).where(and(eq(cambiosInstalacion.id, id), sql`${cambiosInstalacion.cambio} ->> 'que' = 'foto_quitada'`)))[0]?.s
  const tabla = { documentos, cotizaciones, escaneos, equipos, facturas, solicitudes }[ruta.split('/')[1]!]
  if (!tabla) return undefined
  const [f] = await ctx.bd.select({ s: tabla.sistemaId }).from(tabla).where(eq(tabla.id, id))
  return f?.s ?? undefined
}

/** De qué cliente es, si no cuelga de un sistema: él mismo, o lo cotizado a quien aún no tiene. */
async function clienteDeId(ctx: Ctx, ruta: string, id: string): Promise<string | undefined> {
  if (ruta.startsWith('/clientes/')) return id
  if (!ruta.startsWith('/cotizaciones/')) return undefined
  return (await ctx.bd.select({ c: cotizaciones.clienteId }).from(cotizaciones).where(eq(cotizaciones.id, id)))[0]?.c ?? undefined
}
/** Las que atienden una cotización sin sistema. */
const SIN_SISTEMA: readonly NombreApi[] = ['anotarRespuesta', 'deshacerRespuesta', 'asignarCotizacion', 'enviarCotizacion', 'deshacerEnvio', 'cotizacionVista', 'editarCotizacion', 'borrarCotizacion']

/** Quien soltó una visita puede dejar de ver el sistema. Si el teléfono no supo que llegó y lo repite, se le contesta igual. */
const laTuvo = async (ctx: Ctx, u: Quien, visita: string) =>
  (await ctx.bd.select({ id: visitas.id }).from(visitas).where(and(eq(visitas.id, visita), sql`${visitas.tuvieron} ? ${u.id}`))).length > 0

/** Lo que anota quien va a una visita. Si la llevó, entra aunque la oficina la cancelara o se la pasara a otro sin que él tuviera señal. */
const DE_LA_VISITA: readonly NombreApi[] = [
  'empezarVisita', 'releerVisita', 'prepararVisita', 'responder', 'guardarCampo', 'subirFoto', 'borrarFoto', 'anotarHallazgo', 'editarHallazgo', 'quitarHallazgo',
  'agregarCambio', 'quitarCambio', 'guardarCambios', 'enviarVisita',
]
/** Lo que manda en una que ya no es suya, y lo que lee de ella: solo lo que él puso. */
const LA_SUYA: readonly NombreApi[] = ['visita', 'campoVisita']
/** Las que contestan con la visita entera. */
export const CON_LA_VISITA: readonly NombreApi[] = ['visita', 'empezarVisita', 'releerVisita', 'prepararVisita', 'responder', 'agregarCambio', 'quitarCambio', 'guardarCambios', 'enviarVisita']
/** Lo que se anota en una casa sin ser de la visita: quien estuvo esta semana entra con lo de aquel día. */
const DE_LA_CASA: readonly NombreApi[] = ['cambiarInstalacion', 'subirFotoPieza', 'anotarLectura']
async function porHaberla(ctx: Ctx, u: Quien, nombre: NombreApi, ruta: string, id: string): Promise<Sistema | undefined> {
  if (DE_LA_CASA.includes(nombre)) return (await estuvo(ctx, u, id)) ? (await ctx.bd.select().from(sistemas).where(eq(sistemas.id, id)))[0] : undefined
  if (u.rol !== 'tecnico' || !(DE_LA_VISITA.includes(nombre) || LA_SUYA.includes(nombre))) return undefined
  const visita = await visitaDeId(ctx, ruta, id), [v] = visita ? await ctx.bd.select().from(visitas).where(eq(visitas.id, visita)) : []
  if (!v || !(LA_SUYA.includes(nombre) ? soloEscribe(await dondeLee(ctx, v.id, u), u.id) : await puedeMandar(ctx, v, u))) return undefined
  return (await ctx.bd.select().from(sistemas).where(eq(sistemas.id, v.sistemaId)))[0]
}

export const exigirAcceso = async (ctx: Ctx, u: Quien, sistemaId: string | undefined): Promise<Sistema> => {
  const s = sistemaId && z.uuid().safeParse(sistemaId).success ? await puedeVer(ctx, u, sistemaId) : null
  // Lo ajeno se contesta igual que lo que no existe.
  if (!s) throw noExiste()
  return s
}

/** Lo que hay detrás del `:id` de una ruta, si quien pide llega a ello: su sistema, o el cliente cuando no cuelga de ninguno. */
export async function detrasDe(ctx: Ctx, u: Quien | undefined, nombre: NombreApi, ruta: string, id: string | undefined): Promise<{ s?: Sistema; c?: Cliente }> {
  if (id === undefined) return {}
  const valido = z.uuid().safeParse(id).success ? id : undefined
  // Lo de cada uno: un grupo ajeno no existe.
  if (ruta.startsWith('/yo/avisos/grupos/')) {
    const [g] = valido ? await ctx.bd.select({ id: avisosGrupos.id }).from(avisosGrupos).where(and(eq(avisosGrupos.id, valido), eq(avisosGrupos.usuarioId, u!.id))) : []
    if (!g) throw noExiste()
    return {}
  }
  const deCliente = valido && await clienteDeId(ctx, ruta, valido)
  if (deCliente) {
    const c = await puedeVerCliente(ctx, u!, deCliente)
    if (!c) throw noExiste()
    if (ruta.startsWith('/cotizaciones/') && !SIN_SISTEMA.includes(nombre)) throw new ErrorHttp(409, 'sin_sistema', 'Esta cotización todavía no es de un sistema.')
    return { c }
  }
  if (nombre === 'soltarVisita' && valido && await laTuvo(ctx, u!, valido)) return {}
  return { s: (valido && await porHaberla(ctx, u!, nombre, ruta, valido)) || await exigirAcceso(ctx, u!, valido && await sistemaDeId(ctx, ruta, valido)) }
}
