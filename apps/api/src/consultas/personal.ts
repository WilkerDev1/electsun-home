/**
 * Las cuentas del equipo (técnicos, oficina y administradores): dar de alta, corregir, mandar el enlace y quitar o devolver el
 * acceso. Eso es solo de administradores; la oficina las ve. No se borra a nadie: su historial, sus visitas y sus firmas siguen
 * con su nombre. Todo cambio va con la agenda tomada, así que dos a la vez van uno detrás de otro y ninguna visita se le asigna a
 * quien se está quitando.
 */
import { randomUUID } from 'node:crypto'
import { and, asc, count, eq, gt, inArray, isNull, ne, sql } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { accesos, asignaciones, clientes, hechosVisita, registro, sesiones, usuarios, visitas } from '../bd/esquema.ts'
import { ErrorHttp, noExiste, type Ctx } from '../contexto.ts'
import { diaLocal, ZONA } from '../dominio/tiempo.ts'
import { sinSesion } from './aparatos.ts'
import { cargar, enAgenda, escribirVisita, puestasDe, vanA, visitaDe, type FilaVisita } from './agenda.ts'
import { nuevoEnlace, sinClave } from './cuentas.ts'

/** La condición de quien puede entrar y a quien se le puede poner una visita. */
export const conAcceso = isNull(usuarios.sinAcceso)

/** Quién lo hace. Sin `id`: la terminal (`pnpm cuenta`). */
export interface Actor { id: string | null; nombre: string }
type Cuenta = typeof usuarios.$inferSelect

/** Quien da y quita accesos: administrador, no de oficina. */
const esAdministrador = and(eq(usuarios.rol, 'administrador'), eq(usuarios.daAccesos, true))

/** Lo mira en la base: lo que valía al entrar puede no valer ya. La terminal no tiene cuenta. */
async function exigirAdministrador(tx: Ctx, actor: Actor): Promise<void> {
  if (!actor.id) return
  const [yo] = await tx.bd.select({ rol: usuarios.rol, daAccesos: usuarios.daAccesos }).from(usuarios).where(and(eq(usuarios.id, actor.id), conAcceso))
  if (yo?.rol !== 'administrador') throw new ErrorHttp(403, 'sin_permiso', 'Tu cuenta ya no puede hacer esto.')
  if (!yo.daAccesos) throw new ErrorHttp(403, 'solo_administrador', 'Dar y quitar accesos es cosa de un administrador.')
}

const apuntar = async (tx: Ctx, a: Actor, que: (typeof registro.$inferInsert)['que'], de: string, antes?: Record<string, unknown>) =>
  void (await tx.bd.insert(registro).values({ que, de, cuando: tx.ahora(), quien: a.nombre, antes: antes ?? null }))

const delCorreo = (correo: string) => sql`lower(${usuarios.correo}) = ${correo}`
const DE_CLIENTE = () => new ErrorHttp(409, 'correo_de_cliente', 'Ese correo es de un cliente. Para una cuenta de Electsun hace falta otro.')

/** Uno por cuenta, sin distinguir mayúsculas, y ninguno de un cliente. */
async function exigirCorreoLibre(tx: Ctx, correo: string, menos?: string): Promise<void> {
  const [otra] = await tx.bd.select().from(usuarios).where(and(delCorreo(correo), menos ? ne(usuarios.id, menos) : undefined)).limit(1)
  if (otra?.rol === 'cliente') throw DE_CLIENTE()
  if (otra) throw new ErrorHttp(409, 'correo_en_uso', otra.sinAcceso ? `Ese correo es de ${otra.nombre}, que no tiene acceso. Devuélveselo en vez de crear otra cuenta.` : `Ese correo ya es de ${otra.nombre}.`)
  const [c] = await tx.bd.select({ id: clientes.id }).from(clientes).where(sql`lower(${clientes.correo}) = ${correo}`).limit(1)
  if (c) throw DE_CLIENTE()
}

export async function cuentasEquipo(ctx: Ctx, id?: string): Promise<Api.CuentaEquipo[]> {
  const filas = await ctx.bd.select({ u: usuarios, vence: accesos.vence }).from(usuarios)
    .leftJoin(accesos, and(eq(accesos.usuarioId, usuarios.id), gt(accesos.vence, ctx.ahora())))
    .where(and(ne(usuarios.rol, 'cliente'), id ? eq(usuarios.id, id) : undefined)).orderBy(asc(usuarios.nombre), asc(usuarios.id))
  const atiende = new Map((await ctx.bd.select({ t: asignaciones.tecnicoId, n: count() }).from(asignaciones).groupBy(asignaciones.tecnicoId)).map((x) => [x.t, Number(x.n)]))
  return filas.map(({ u, vence }) => ({
    id: u.id, nombre: u.nombre, correo: u.correo, telefono: u.telefono, rol: u.rol as Api.RolEquipo, daAccesos: u.daAccesos, provincias: u.provincias,
    sinAccesoDesde: u.sinAcceso?.toISOString() ?? null, clavePuesta: u.clavePuesta?.toISOString() ?? null, ultimaEntrada: u.ultimaEntrada?.toISOString() ?? null,
    enlaceVence: vence?.toISOString() ?? null, sistemas: atiende.get(u.id) ?? 0,
  }))
}
const laCuenta = async (ctx: Ctx, id: string): Promise<Api.CuentaEquipo> => (await cuentasEquipo(ctx, id))[0]!

async function delEquipo(tx: Ctx, id: string): Promise<Cuenta> {
  const [u] = await tx.bd.select().from(usuarios).where(and(eq(usuarios.id, id), ne(usuarios.rol, 'cliente')))
  if (!u) throw noExiste()
  return u
}

/** Con la agenda tomada se vuelve a mirar quién lo pide: pudieron quitarle el acceso o bajarle a oficina mientras esperaba su turno. */
async function cambiando<T>(ctx: Ctx, actor: Actor, hacer: (tx: Ctx) => Promise<T>): Promise<T> {
  return enAgenda(ctx, async (tx) => {
    await exigirAdministrador(tx, actor)
    return hacer(tx)
  })
}

async function exigirOtroAdministrador(tx: Ctx, menos: string): Promise<void> {
  const [x] = await tx.bd.select({ n: count() }).from(usuarios).where(and(esAdministrador, conAcceso, ne(usuarios.id, menos)))
  if (!Number(x!.n)) throw new ErrorHttp(409, 'ultimo_administrador', 'Es el único administrador con acceso. Nombra otro antes.')
}

/** Quien deja de dar accesos no se queda con los que hizo para otros de Electsun: con uno entraría como esa persona. */
async function anularLosQueHizo(tx: Ctx, id: string): Promise<void> {
  const delEquipoMenosEl = tx.bd.select({ id: usuarios.id }).from(usuarios).where(and(ne(usuarios.rol, 'cliente'), ne(usuarios.id, id)))
  await tx.bd.delete(accesos).where(and(eq(accesos.creadoPor, id), inArray(accesos.usuarioId, delEquipoMenosEl)))
}

export async function crearCuenta(ctx: Ctx, actor: Actor, d: Api.NuevaCuenta): Promise<Api.CuentaEquipo> {
  const correo = d.correo.toLowerCase()
  return cambiando(ctx, actor, async (tx) => {
    await exigirCorreoLibre(tx, correo)
    const [u] = await tx.bd.insert(usuarios).values({
      nombre: d.nombre, correo, rol: d.rol, telefono: d.telefono ?? null, claveHash: await sinClave(),
      daAccesos: d.rol === 'administrador' && d.daAccesos === true,
      provincias: d.rol === 'tecnico' ? [...new Set(d.provincias ?? [])] : [],
    }).returning({ id: usuarios.id, daAccesos: usuarios.daAccesos })
    await apuntar(tx, actor, 'cuenta_creada', u!.id, { rol: d.rol, daAccesos: u!.daAccesos })
    return laCuenta(tx, u!.id)
  })
}

/** Lo suyo sin cerrar: lo que puede pasar a «por agendar» y lo que ya empezó, que no se toca. */
async function susVisitas(tx: Ctx, id: string) {
  const c = await cargar(tx), puestas = puestasDe(c.agenda), libres: FilaVisita[] = [], empezadas: FilaVisita[] = []
  for (const f of c.filas.values()) {
    if (!vanA(f).includes(id) || (f.estado !== 'programada' && f.estado !== 'en_curso')) continue
    const empezada = f.estado === 'en_curso' || ['en_curso', 'terminada'].includes(puestas.get(f.id)?.parada.estado ?? '')
    ;(empezada ? empezadas : libres).push(f)
  }
  return { c, libres, empezadas, suyas: libres.filter((f) => f.tecnicoId === id) }
}

/** Como cuando un técnico suelta una: vuelve a «por agendar» con su porqué. Donde solo acompañaba, sigue sin él. */
async function soltarLoSuyo(tx: Ctx, u: Cuenta, motivo: string): Promise<{ soltadas: number; enCurso: number }> {
  const { c, libres, empezadas, suyas } = await susVisitas(tx, u.id), ahora = tx.ahora()
  for (const f of libres) {
    const v = visitaDe(f), acompanan = v.acompanan?.filter((t) => t !== u.id)
    if (f.tecnicoId !== u.id) { await escribirVisita(tx, c, f.id, { ...v, ...(acompanan && { acompanan }) }); continue }
    await escribirVisita(tx, c, f.id, { ...v, tecnico: null, dia: null, orden: 0, dicho: null, confirmada: null, ...(acompanan && { acompanan }) })
    await tx.bd.update(visitas).set({ soltada: { id: randomUUID(), quien: u.nombre, motivo, dia: f.dia ?? diaLocal(ahora, ZONA), fecha: ahora.toISOString() } }).where(eq(visitas.id, f.id))
    // Iba de camino y ya no.
    await tx.bd.delete(hechosVisita).where(and(eq(hechosVisita.visitaId, f.id), eq(hechosVisita.tecnicoId, u.id), eq(hechosVisita.que, 'salgo')))
  }
  return { soltadas: suyas.length, enCurso: empezadas.length }
}

async function dejarDeSerTecnico(tx: Ctx, u: Cuenta, motivo: string) {
  const r = await soltarLoSuyo(tx, u, motivo)
  const sistemas = (await tx.bd.delete(asignaciones).where(eq(asignaciones.tecnicoId, u.id)).returning({ id: asignaciones.sistemaId })).map((x) => x.id)
  return { ...r, sistemas }
}

export async function pendienteDeCuenta(ctx: Ctx, actor: Actor, id: string): Promise<Api.PendienteDeCuenta> {
  await exigirAdministrador(ctx, actor)
  await delEquipo(ctx, id)
  const { empezadas, suyas } = await susVisitas(ctx, id)
  const [s] = await ctx.bd.select({ n: count() }).from(asignaciones).where(eq(asignaciones.tecnicoId, id))
  return { porSoltar: suyas.length, confirmadas: suyas.filter((f) => f.confirmada).length, enCurso: empezadas.length, sistemas: Number(s!.n) }
}

/** Lo que cambió de una cuenta, como estaba y como queda. El papel son dos columnas: si cambia, van las dos. */
export async function apuntarCambios(tx: Ctx, actor: Actor, antes: Cuenta, despues: Partial<Cuenta>): Promise<void> {
  const cambia = (Object.keys(despues) as (keyof Cuenta)[]).filter((k) => JSON.stringify(antes[k]) !== JSON.stringify(despues[k]))
  if (!cambia.length) return
  if (cambia.includes('rol') || cambia.includes('daAccesos')) for (const k of ['rol', 'daAccesos'] as const) if (!cambia.includes(k)) cambia.push(k)
  const de = (c: Partial<Cuenta>) => Object.fromEntries(cambia.map((k) => [k, c[k] === undefined ? antes[k] : c[k]]))
  await apuntar(tx, actor, 'cuenta_corregida', antes.id, { ...de(antes), despues: de(despues) })
}

export async function editarCuenta(ctx: Ctx, actor: Actor, id: string, d: Api.EditarCuenta): Promise<Api.CambioDeCuenta> {
  const r = await cambiando(ctx, actor, async (tx) => {
    const u = await delEquipo(tx, id), rol = d.rol ?? (u.rol as Api.RolEquipo), correo = d.correo?.toLowerCase()
    const daAccesos = rol === 'administrador' && (d.daAccesos ?? u.daAccesos)
    const otroRol = rol !== u.rol, otroPapel = otroRol || daAccesos !== u.daAccesos, otroCorreo = correo !== undefined && correo !== u.correo.toLowerCase()
    if (otroPapel && u.id === actor.id) throw new ErrorHttp(409, 'tu_cuenta', 'No puedes cambiar tu propio papel. Pídeselo a otro administrador.')
    if (u.daAccesos && !daAccesos && u.rol === 'administrador' && !u.sinAcceso) await exigirOtroAdministrador(tx, u.id)
    if (u.daAccesos && !daAccesos) await anularLosQueHizo(tx, u.id)
    if (otroCorreo) {
      await exigirCorreoLibre(tx, correo, u.id)
      // El enlace que hubiera salió para las señas de antes.
      await tx.bd.delete(accesos).where(eq(accesos.usuarioId, u.id))
    }
    const nuevo = {
      nombre: d.nombre ?? u.nombre, correo: correo ?? u.correo, rol, daAccesos, telefono: d.telefono === undefined ? u.telefono : d.telefono,
      provincias: rol === 'tecnico' ? [...new Set(d.provincias ?? u.provincias)] : [],
    }
    await tx.bd.update(usuarios).set(nuevo).where(eq(usuarios.id, u.id))
    let hecho = { soltadas: 0, enCurso: 0 }
    if (otroRol) {
      // La app guarda con qué rol entró: que vuelva a entrar.
      await tx.bd.delete(sesiones).where(eq(sesiones.usuarioId, u.id))
      await sinSesion(tx)
      if (u.rol === 'tecnico') hecho = await dejarDeSerTecnico(tx, u, 'Pasó a la oficina')
    }
    await apuntarCambios(tx, actor, u, nuevo)
    return { cuenta: await laCuenta(tx, u.id), soltadas: hecho.soltadas, enCurso: hecho.enCurso }
  })
  await ctx.vivo.revisar()
  return r
}

export async function enlaceDeCuenta(ctx: Ctx, actor: Actor, id: string): Promise<Api.Acceso> {
  return cambiando(ctx, actor, async (tx) => {
    const u = await delEquipo(tx, id)
    if (u.sinAcceso) throw new ErrorHttp(409, 'sin_acceso', 'Esa cuenta no tiene acceso. Devuélveselo antes de mandarle un enlace.')
    const enlace = await nuevoEnlace(tx, u.id, actor.id)
    await apuntar(tx, actor, 'cuenta_enlace', u.id)
    return enlace
  })
}

/** Quitar o devolver el acceso. Repetirlo no cambia nada. */
export async function activarCuenta(ctx: Ctx, actor: Actor, id: string, activo: boolean): Promise<Api.CambioDeCuenta> {
  const r = await cambiando(ctx, actor, async (tx) => {
    const u = await delEquipo(tx, id)
    let hecho = { soltadas: 0, enCurso: 0 }
    if (!activo && u.id === actor.id) throw new ErrorHttp(409, 'tu_cuenta', 'No puedes quitarte el acceso. Pídeselo a otro administrador.')
    if (!activo && !u.sinAcceso) {
      if (u.rol === 'administrador' && u.daAccesos) await exigirOtroAdministrador(tx, u.id)
      await tx.bd.update(usuarios).set({ sinAcceso: tx.ahora() }).where(eq(usuarios.id, u.id))
      await tx.bd.delete(sesiones).where(eq(sesiones.usuarioId, u.id))
      await sinSesion(tx)
      await tx.bd.delete(accesos).where(eq(accesos.usuarioId, u.id))
      await anularLosQueHizo(tx, u.id)
      const suyo = await dejarDeSerTecnico(tx, u, 'Ya no tiene acceso')
      hecho = suyo
      await apuntar(tx, actor, 'acceso_quitado', u.id, { ...suyo })
    } else if (activo && u.sinAcceso) {
      // Su clave sigue siendo la que tenía. Los sistemas y las visitas que se soltaron no vuelven solos.
      await tx.bd.update(usuarios).set({ sinAcceso: null }).where(eq(usuarios.id, u.id))
      await apuntar(tx, actor, 'acceso_devuelto', u.id, { desde: u.sinAcceso.toISOString() })
    }
    return { cuenta: await laCuenta(tx, u.id), soltadas: hecho.soltadas, enCurso: hecho.enCurso }
  })
  await ctx.vivo.revisar()
  return r
}

/**
 * La puerta de la terminal: un administrador nuevo, o un enlace nuevo para una cuenta de administrador o de oficina que ya
 * existe, que así se recupera y sigue siendo lo que era. A una de técnico o de cliente no la toca.
 */
export async function cuentaDeAdministrador(ctx: Ctx, nombre: string, correo: string): Promise<{ acceso: Api.Acceso; nombre: string; que: 'creada' | 'enlace' | 'devuelta'; daAccesos: boolean }> {
  const terminal: Actor = { id: null, nombre: 'Terminal' }
  return enAgenda(ctx, async (tx) => {
    const [u] = await tx.bd.select().from(usuarios).where(delCorreo(correo.toLowerCase()))
    if (u && u.rol !== 'administrador') {
      throw new ErrorHttp(409, 'no_es_de_oficina', `${u.correo} es de ${u.rol === 'tecnico' ? `un técnico (${u.nombre})` : `un cliente (${u.nombre})`}. No se toca: usa otro correo para el administrador.`)
    }
    let id = u?.id
    if (!id) {
      await exigirCorreoLibre(tx, correo.toLowerCase())
      const [nueva] = await tx.bd.insert(usuarios).values({ nombre, correo: correo.toLowerCase(), rol: 'administrador', daAccesos: true, claveHash: await sinClave() }).returning({ id: usuarios.id })
      id = nueva!.id
      await apuntar(tx, terminal, 'cuenta_creada', id, { rol: 'administrador', daAccesos: true })
    } else if (u!.sinAcceso) {
      await tx.bd.update(usuarios).set({ sinAcceso: null }).where(eq(usuarios.id, id))
      await apuntar(tx, terminal, 'acceso_devuelto', id, { desde: u!.sinAcceso.toISOString() })
    }
    const acceso = await nuevoEnlace(tx, id, null)
    await apuntar(tx, terminal, 'cuenta_enlace', id)
    return { acceso, nombre: u?.nombre ?? nombre, que: !u ? 'creada' as const : u.sinAcceso ? 'devuelta' as const : 'enlace' as const, daAccesos: u?.daAccesos ?? true }
  })
}
