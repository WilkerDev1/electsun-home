/** La cuenta con la que entra un cliente: su correo, su clave y el enlace para ponerla. */
import { randomBytes, randomUUID } from 'node:crypto'
import { and, eq, ne } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { accesos, clientes, sesiones, usuarios } from '../bd/esquema.ts'
import { cifrar, huella } from '../claves.ts'
import { ErrorHttp, type Ctx } from '../contexto.ts'
import { sinSesion } from './aparatos.ts'
import type { Cliente, Quien } from './sistemas.ts'

export const CORREO_DE_EQUIPO = () => new ErrorHttp(409, 'correo_de_equipo', 'Ese correo es de una cuenta de Electsun. Usa el del cliente.')
/** Con solo saber un correo, un técnico no se asigna el cliente de otro ni ve sus datos. */
export const CORREO_CON_CUENTA = () => new ErrorHttp(409, 'correo_con_cuenta', 'Ese correo ya tiene cuenta. Pide a la oficina que te lo asigne.')

/** Una clave que nadie sabe: la cuenta no se puede usar hasta que se use un enlace de acceso. */
export const sinClave = () => cifrar(randomUUID())
export const cuentaNueva = async (tx: Ctx, nombre: string, correo: string, clienteId: string) =>
  tx.bd.insert(usuarios).values({ nombre, correo, rol: 'cliente', clienteId, claveHash: await sinClave() })

/** La del cliente: nunca una de técnico o de oficina que tenga su correo. */
export async function cuentaDeCliente(ctx: Ctx, clienteId: string) {
  const [u] = await ctx.bd.select().from(usuarios).where(and(eq(usuarios.clienteId, clienteId), eq(usuarios.rol, 'cliente'))).orderBy(usuarios.correo).limit(1)
  return u
}

/** De quién es ya ese correo, si no es de este cliente. */
export async function duenoDelCorreo(tx: Ctx, correo: string, clienteId: string | null): Promise<string | null> {
  const [cuenta] = await tx.bd.select().from(usuarios).where(eq(usuarios.correo, correo))
  if (cuenta && cuenta.rol !== 'cliente') throw CORREO_DE_EQUIPO()
  const [otro] = await tx.bd.select().from(clientes).where(and(eq(clientes.correo, correo), clienteId ? ne(clientes.id, clienteId) : undefined)).limit(1)
  return otro?.id ?? (cuenta && cuenta.clienteId !== clienteId ? cuenta.clienteId : null)
}

/** Pone el correo, que es con el que entra. `otraPersona`: la clave de quien estaba antes deja de valer. */
export async function ponerCorreo(tx: Ctx, c: Cliente, correo: string, nombre: string, otraPersona = false): Promise<void> {
  await tx.bd.update(clientes).set({ correo }).where(eq(clientes.id, c.id))
  const suya = await cuentaDeCliente(tx, c.id)
  if (!suya) return void (await cuentaNueva(tx, nombre, correo, c.id))
  await tx.bd.update(usuarios).set({ correo, ...(otraPersona && { claveHash: await sinClave(), clavePuesta: null, ultimaEntrada: null }) }).where(eq(usuarios.id, suya.id))
  if (otraPersona) {
    await tx.bd.delete(sesiones).where(eq(sesiones.usuarioId, suya.id))
    await sinSesion(tx)
  }
  // El enlace que hubiera salió para las señas de antes.
  await tx.bd.delete(accesos).where(eq(accesos.usuarioId, suya.id))
}

/** Enlace de un solo uso para que el cliente ponga su clave. Anula el anterior. */
export async function invitar(ctx: Ctx, u: Quien, clienteId: string): Promise<Api.Acceso> {
  const cuenta = await cuentaDeCliente(ctx, clienteId)
  if (!cuenta) throw new ErrorHttp(409, 'sin_cuenta', 'Este cliente no tiene cuenta: le falta un correo propio.')
  // Quien va a la casa no puede quedarse con una cuenta que ya es de alguien.
  if (u.rol === 'tecnico' && cuenta.clavePuesta) throw new ErrorHttp(409, 'clave_ya_puesta', 'Este cliente ya puso su clave. Pide el enlace nuevo a la oficina.')
  return nuevoEnlace(ctx, cuenta.id, u.id)
}

/** El enlace de una cuenta, de un solo uso y por 72 h: anula el que hubiera. `creadoPor` nulo: se hizo desde la terminal. */
export async function nuevoEnlace(ctx: Ctx, usuarioId: string, creadoPor: string | null): Promise<Api.Acceso> {
  const codigo = randomBytes(24).toString('base64url')
  const vence = new Date(ctx.ahora().getTime() + 72 * 3_600_000)
  const fila = { usuarioId, huella: huella(codigo), vence, creadoPor, creado: ctx.ahora() }
  await ctx.bd.insert(accesos).values(fila).onConflictDoUpdate({ target: accesos.usuarioId, set: fila })
  return { enlace: `${ctx.config.urlApp}/acceso?c=${codigo}`, vence: vence.toISOString() }
}
