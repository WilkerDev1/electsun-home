/**
 * Las capas de las vistas: leer las que tocan a quien pide y guardar la suya sin pisar la de otro. Quién ve qué dato no se
 * decide aquí: eso lo sigue haciendo cada ruta. Aquí, qué se le nombra a cada quien. Diseño en `docs/personalizar.md`.
 */
import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm'
import { tarjetaApagada, type Api } from '@electsun/contratos'
import { conInicio, disponiblesDe, esDeCliente, recorta, type Papel } from '@electsun/vistas'
import { plantillas, plantillasDeSistema, preferencias, usuarios, vistasPersonales, vistasSistema } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { sistemasDe, type Quien, type Sistema } from './sistemas.ts'

export const papelDeRol = (rol: Api.Rol): Papel => (rol === 'administrador' ? 'admin' : rol)
/** Sin las tarjetas de lo que está apagado. Lo guardado de ellas no se toca: vuelve al encenderlo. */
export const sinApagadas = (ctx: Ctx, D: Set<string>) => new Set([...D].filter((id) => !tarjetaApagada(id, ctx.funciones.apagadas)))
export const SIN_CAPA: Api.CapaGuardada = { cambios: {}, version: 0, quien: null, cuando: null }

/** La plantilla del sistema y lo que la oficina ajustó, en esa vista. Solo las vistas de cliente las tienen. */
export async function deLaOficina(ctx: Ctx, vista: Api.NombreVista, sistemaId: string | null): Promise<{ plantilla: Api.VistaGuardada['plantilla']; sistema: Api.CapaGuardada | null }> {
  if (!sistemaId || !esDeCliente(vista)) return { plantilla: null, sistema: null }
  const [[p], [s]] = await Promise.all([
    ctx.bd.select({ id: plantillas.id, nombre: plantillas.nombre, vistas: plantillas.vistas, version: plantillas.version, quien: plantillas.quien, cuando: plantillas.cuando }).from(plantillasDeSistema)
      .innerJoin(plantillas, eq(plantillasDeSistema.plantillaId, plantillas.id)).where(eq(plantillasDeSistema.sistemaId, sistemaId)),
    ctx.bd.select().from(vistasSistema).where(and(eq(vistasSistema.sistemaId, sistemaId), eq(vistasSistema.vista, vista))),
  ])
  return {
    plantilla: p ? { id: p.id, nombre: p.nombre, cambios: p.vistas[vista as keyof Api.VistasDePlantilla] ?? {}, version: p.version, quien: p.quien, cuando: p.cuando.toISOString() } : null,
    sistema: s ? { cambios: s.cambios, version: s.version, quien: s.quien, cuando: s.cuando.toISOString() } : SIN_CAPA,
  }
}

/**
 * Lo de una persona: para todos los sistemas y, con `sistemaId`, para ese. El inicio que ordenó con la app de antes
 * (`inicio-<papel>` en sus preferencias) se le pasa a la forma nueva al leer, mientras sea lo último que hizo.
 */
export async function deLaPersona(ctx: Ctx, usuario: Pick<Quien, 'id' | 'rol'>, vista: Api.NombreVista, sistemaId: string | null): Promise<{ todos: Api.CapaGuardada; mio: Api.CapaGuardada | null }> {
  const filas = await ctx.bd.select().from(vistasPersonales).where(and(eq(vistasPersonales.usuarioId, usuario.id), eq(vistasPersonales.vista, vista),
    sistemaId ? or(isNull(vistasPersonales.sistemaId), eq(vistasPersonales.sistemaId, sistemaId)) : isNull(vistasPersonales.sistemaId)))
  const capa = (f: (typeof filas)[number] | undefined): Api.CapaGuardada => (f ? { cambios: f.cambios, version: f.version, quien: null, cuando: f.cuando.toISOString() } : SIN_CAPA)
  const fila = filas.find((f) => f.sistemaId === null), papel = papelDeRol(usuario.rol)
  let todos = capa(fila)
  if (vista === `inicio-${papel}`) {
    const [antes] = await ctx.bd.select().from(preferencias).where(and(eq(preferencias.usuarioId, usuario.id), eq(preferencias.clave, `inicio-${papel}`)))
    if (antes && 'orden' in antes.valor && (!fila || antes.puesta > fila.cuando)) todos = { ...todos, cambios: conInicio(todos.cambios, papel, antes.valor['orden']) }
  }
  return { todos, mio: sistemaId ? capa(filas.find((f) => f.sistemaId === sistemaId)) : null }
}

/**
 * Lo que un cliente puede poner «para todos sus sistemas»: lo que se le deja ver en alguno. Lo que la oficina ofrece solo en una
 * casa se guarda, y cada casa enseña luego lo que tiene permitido.
 */
export async function disponiblesEnAlguno(ctx: Ctx, u: Quien, vista: Api.NombreVista): Promise<Set<string>> {
  const suyos = (await sistemasDe(ctx, u)).map((s) => s.id)
  if (!suyos.length) return disponiblesDe(vista, 'cliente')
  const [conPlantilla, ajustados] = await Promise.all([
    ctx.bd.select({ id: plantillasDeSistema.sistemaId, vistas: plantillas.vistas }).from(plantillasDeSistema).innerJoin(plantillas, eq(plantillasDeSistema.plantillaId, plantillas.id)).where(inArray(plantillasDeSistema.sistemaId, suyos)),
    ctx.bd.select({ id: vistasSistema.sistemaId, cambios: vistasSistema.cambios }).from(vistasSistema).where(and(inArray(vistasSistema.sistemaId, suyos), eq(vistasSistema.vista, vista))),
  ])
  const P = new Map(conPlantilla.map((x) => [x.id, x.vistas[vista as keyof Api.VistasDePlantilla]])), S = new Map(ajustados.map((x) => [x.id, x.cambios]))
  return new Set(suyos.flatMap((id) => [...disponiblesDe(vista, 'cliente', [P.get(id), S.get(id)])]))
}

/** Lo que las cuentas de ese cliente cambiaron en esa vista: la oficina lo tiene que saber antes de tocarla. */
async function delCliente(ctx: Ctx, vista: Api.NombreVista, s: Sistema): Promise<Api.DelCliente[]> {
  const cuentas = await ctx.bd.select({ id: usuarios.id, rol: usuarios.rol, nombre: usuarios.nombre }).from(usuarios).where(and(eq(usuarios.clienteId, s.clienteId), eq(usuarios.rol, 'cliente')))
  const suyas = await Promise.all(cuentas.map(async (u) => { const x = await deLaPersona(ctx, u, vista, s.id); return { quien: u.nombre, todos: x.todos.cambios, mio: x.mio!.cambios } }))
  // Haber visto una tarjeta no es haber cambiado nada.
  const toca = (c: Api.Cambios) => Object.keys(c).some((k) => k !== 'conocidas')
  return suyas.filter((x) => toca(x.todos) || toca(x.mio))
}

export async function vistaGuardada(ctx: Ctx, u: Quien, vista: Api.NombreVista, s: Sistema | null): Promise<Api.VistaGuardada> {
  const oficina = await deLaOficina(ctx, vista, s?.id ?? null), persona = await deLaPersona(ctx, u, vista, s?.id ?? null)
  // En una vista de cliente, lo que puede ver su cliente; en las demás, lo de quien pide.
  const T = u.rol === 'cliente' ? sinApagadas(ctx, await disponiblesEnAlguno(ctx, u, vista)) : null
  const D = !s && T ? T : sinApagadas(ctx, disponiblesDe(vista, esDeCliente(vista) ? 'cliente' : papelDeRol(u.rol), [oficina.plantilla?.cambios, oficina.sistema?.cambios]))
  const comun = { vista, sistemaId: s?.id ?? null, disponibles: [...D] }
  if (u.rol !== 'cliente') return { ...comun, ...oficina, ...persona, delCliente: u.rol === 'administrador' && s && esDeCliente(vista) ? await delCliente(ctx, vista, s) : null }
  // Al cliente no se le nombra lo que no puede ver, ni la plantilla, ni quién la tocó.
  const tapada = (c: Api.CapaGuardada, de: Set<string>): Api.CapaGuardada => ({ cambios: recorta(c.cambios, de), version: c.version, quien: null, cuando: c.cuando })
  const deOficina = (c: Api.CapaGuardada): Api.CapaGuardada => ({ cambios: recorta(c.cambios, D), version: 0, quien: null, cuando: null })
  return {
    ...comun,
    plantilla: oficina.plantilla && { ...deOficina(oficina.plantilla), id: null, nombre: null },
    sistema: oficina.sistema && deOficina(oficina.sistema),
    // Lo de todas sus casas va entero: si aquí faltara lo que solo ve en otra, al guardarlo desde esta se perdería.
    todos: tapada(persona.todos, T!), mio: persona.mio && tapada(persona.mio, D), delCliente: null,
  }
}

/** Guarda lo de una persona si nadie lo cambió desde la `version` que tenía. Nulo: guardado; si no, lo que hay. */
export async function guardaPersonal(ctx: Ctx, usuarioId: string, vista: Api.NombreVista, sistemaId: string | null, cambios: Api.Cambios, version: number): Promise<{ capa: Api.CapaGuardada } | { hay: Api.CapaGuardada }> {
  const donde = and(eq(vistasPersonales.usuarioId, usuarioId), eq(vistasPersonales.vista, vista), sistemaId ? eq(vistasPersonales.sistemaId, sistemaId) : isNull(vistasPersonales.sistemaId))
  const cuando = ctx.ahora()
  const [puesta] = version === 0
    ? await ctx.bd.insert(vistasPersonales).values({ usuarioId, vista, sistemaId, cambios, version: 1, cuando }).onConflictDoNothing().returning()
    : await ctx.bd.update(vistasPersonales).set({ cambios, version: sql`${vistasPersonales.version} + 1`, cuando }).where(and(donde, eq(vistasPersonales.version, version))).returning()
  if (puesta) return { capa: { cambios: puesta.cambios, version: puesta.version, quien: null, cuando: cuando.toISOString() } }
  const [f] = await ctx.bd.select().from(vistasPersonales).where(donde)
  return { hay: f ? { cambios: f.cambios, version: f.version, quien: null, cuando: f.cuando.toISOString() } : SIN_CAPA }
}

/** Lo mismo, con lo que la oficina ajusta a un sistema. */
export async function guardaDeSistema(ctx: Ctx, u: Quien, sistemaId: string, vista: Api.NombreVista, cambios: Api.Cambios, version: number): Promise<{ capa: Api.CapaGuardada } | { hay: Api.CapaGuardada }> {
  const donde = and(eq(vistasSistema.sistemaId, sistemaId), eq(vistasSistema.vista, vista))
  const cuando = ctx.ahora(), de = { usuarioId: u.id, quien: u.nombre, cuando }
  const [puesta] = version === 0
    ? await ctx.bd.insert(vistasSistema).values({ sistemaId, vista, cambios, version: 1, ...de }).onConflictDoNothing().returning()
    : await ctx.bd.update(vistasSistema).set({ cambios, version: sql`${vistasSistema.version} + 1`, ...de }).where(and(donde, eq(vistasSistema.version, version))).returning()
  const sale = (f: typeof vistasSistema.$inferSelect): Api.CapaGuardada => ({ cambios: f.cambios, version: f.version, quien: f.quien, cuando: f.cuando.toISOString() })
  if (puesta) return { capa: sale(puesta) }
  const [f] = await ctx.bd.select().from(vistasSistema).where(donde)
  return { hay: f ? sale(f) : SIN_CAPA }
}
