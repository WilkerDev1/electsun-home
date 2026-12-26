/** Los clientes de la oficina, tengan o no sistema. */
import { and, eq, inArray, notInArray } from 'drizzle-orm'
import { importesDe, type Api } from '@electsun/contratos'
import { clientes, contactos, cotizaciones, sistemas, usuarios } from '../bd/esquema.ts'
import { fichaCliente } from '../consultas/clientes.ts'
import { cuentaDeCliente, duenoDelCorreo, invitar, ponerCorreo } from '../consultas/cuentas.ts'
import { numerar } from '../consultas/numerar.ts'
import type { Cliente } from '../consultas/sistemas.ts'
import { ErrorHttp, type Ctx } from '../contexto.ts'
import { diaLocal, sumarDias, ZONA } from '../dominio/tiempo.ts'
import { cotizacionApi, facturar } from './servicios.ts'
import type { Manejadores } from './tipos.ts'

const releer = async (ctx: Ctx, id: string) => (await ctx.bd.select().from(clientes).where(eq(clientes.id, id)))[0]!

/** La lista entera. El primero es el principal y va en la fila del cliente: quien lo era y sigue en la lista pasa a ser uno más. */
async function ponerContactos(tx: Ctx, c: Cliente, lista: NonNullable<Api.EntradaCliente['contactos']>): Promise<void> {
  const mal = (texto: string) => new ErrorHttp(400, 'datos_invalidos', texto)
  const [primero, ...demas] = lista as [(typeof lista)[number], ...typeof lista]
  if (primero.sistemaId) throw mal('El principal es de todos sus sistemas: no va a uno.')
  const ids = lista.flatMap((x) => x.id ?? []), hay = await tx.bd.select().from(contactos).where(eq(contactos.clienteId, c.id))
  if (new Set(ids).size !== ids.length) throw mal('Un contacto está dos veces.')
  if (ids.some((i) => i !== c.id && !hay.some((x) => x.id === i))) throw new ErrorHttp(400, 'contacto_ajeno', 'Ese contacto no es de este cliente.')
  const casas = [...new Set(demas.flatMap((x) => x.sistemaId ?? []))]
  if (casas.length && (await tx.bd.select({ id: sistemas.id }).from(sistemas).where(and(inArray(sistemas.id, casas), eq(sistemas.clienteId, c.id)))).length !== casas.length) {
    throw new ErrorHttp(400, 'sistema_ajeno', 'Ese sistema no es de este cliente.')
  }

  const correo = primero.correo?.toLowerCase() ?? null, cuenta = await cuentaDeCliente(tx, c.id)
  if (correo && correo !== c.correo?.toLowerCase()) {
    const dueno = await duenoDelCorreo(tx, correo, c.id)
    if (dueno) throw new ErrorHttp(409, 'correo_de_otro_cliente', `Ese correo ya es de ${(await releer(tx, dueno)).nombre}.`)
    // Con otra persona, la clave de la de antes no puede abrir su cuenta.
    await ponerCorreo(tx, c, correo, primero.nombre, primero.id !== c.id)
  } else if (!correo && cuenta) {
    if (cuenta.clavePuesta) throw new ErrorHttp(409, 'correo_de_cuenta', 'Con ese correo entra a la app: cámbialo por otro, no lo quites.')
    await tx.bd.delete(usuarios).where(eq(usuarios.id, cuenta.id))
  }
  // El nombre propio solo se guarda si no es el del cliente: así lo sigue si se corrige.
  await tx.bd.update(clientes).set({ contacto: primero.nombre === c.nombre ? null : primero.nombre, contactoQue: primero.que || null, telefono: primero.telefono || null, correo }).where(eq(clientes.id, c.id))
  await tx.bd.update(usuarios).set({ nombre: primero.nombre }).where(and(eq(usuarios.clienteId, c.id), eq(usuarios.rol, 'cliente')))

  const quedan = demas.flatMap((x) => (x.id && x.id !== c.id ? [x.id] : []))
  await tx.bd.delete(contactos).where(and(eq(contactos.clienteId, c.id), quedan.length ? notInArray(contactos.id, quedan) : undefined))
  for (const [orden, { id, ...x }] of demas.entries()) {
    const fila = { ...x, que: x.que || null, telefono: x.telefono || null, correo: x.correo?.toLowerCase() ?? null, clienteId: c.id, orden }
    if (id && id !== c.id) await tx.bd.update(contactos).set(fila).where(eq(contactos.id, id))
    else await tx.bd.insert(contactos).values(fila)
  }
}

export const clientesRutas: Manejadores<'crearCliente' | 'fichaCliente' | 'editarCliente' | 'invitarCliente' | 'cotizarCliente' | 'anotarRespuesta' | 'asignarCotizacion'> = {
  async crearCliente({ ctx, u, entrada }) {
    const c = await ctx.bd.transaction(async (tx) => {
      const enTx = { ...ctx, bd: tx }
      const [c] = await tx.insert(clientes).values({ nombre: entrada.nombre, desde: entrada.desde ?? diaLocal(ctx.ahora(), ZONA) }).returning()
      if (entrada.contactos) await ponerContactos(enTx, c!, entrada.contactos)
      return releer(enTx, c!.id)
    })
    return fichaCliente(ctx, u, c)
  },
  async fichaCliente({ ctx, u, c }) {
    return fichaCliente(ctx, u, c)
  },
  async editarCliente({ ctx, u, c, entrada }) {
    const nuevo = await ctx.bd.transaction(async (tx) => {
      const enTx = { ...ctx, bd: tx }
      // La fila queda tomada: dos cambios a la vez no se mezclan a medias.
      const [antes] = await tx.select().from(clientes).where(eq(clientes.id, c.id)).for('update')
      const { nombre, desde, contactos: lista } = entrada
      if (nombre !== undefined || desde !== undefined) await tx.update(clientes).set({ nombre, desde }).where(eq(clientes.id, c.id))
      const como = { ...antes!, nombre: nombre ?? antes!.nombre }
      if (lista) await ponerContactos(enTx, como, lista)
      else if (nombre && !antes!.contacto) await tx.update(usuarios).set({ nombre }).where(and(eq(usuarios.clienteId, c.id), eq(usuarios.rol, 'cliente')))
      return releer(enTx, c.id)
    })
    return fichaCliente(ctx, u, nuevo)
  },
  async invitarCliente({ ctx, u, c }) {
    return invitar(ctx, u, c.id)
  },
  async cotizarCliente({ ctx, c, entrada }) {
    const { sistemaId, motivo, vence, moneda, lineas, duracionMin } = entrada
    const [s] = sistemaId ? await ctx.bd.select().from(sistemas).where(and(eq(sistemas.id, sistemaId), eq(sistemas.clienteId, c.id))) : []
    if (sistemaId && !s) throw new ErrorHttp(400, 'sistema_ajeno', 'Ese sistema no es de este cliente.')
    const hoy = diaLocal(ctx.ahora(), s?.zonaHoraria ?? ZONA)
    if (vence && vence < hoy) throw new ErrorHttp(400, 'fecha_pasada', 'Esa fecha ya pasó.')
    const nueva = await ctx.bd.transaction(async (tx) => (await tx.insert(cotizaciones).values({
      numero: await numerar({ ...ctx, bd: tx }, cotizaciones, 'COT'), sistemaId: s?.id ?? null, clienteId: s ? null : c.id,
      moneda, lineas, ...importesDe(lineas, false), motivo, estado: 'enviada', enviada: ctx.ahora(), vence: vence ?? sumarDias(hoy, 30), duracionMin: duracionMin ?? null,
    }).returning())[0]!)
    return { ...cotizacionApi(nueva, hoy), clienteId: c.id }
  },
  async anotarRespuesta({ ctx, c, s, id, entrada }) {
    if (s) throw new ErrorHttp(409, 'con_sistema', 'Esta es de un sistema: la responde su dueño.')
    const hoy = diaLocal(ctx.ahora(), ZONA)
    const [antes] = await ctx.bd.select().from(cotizaciones).where(eq(cotizaciones.id, id))
    if (cotizacionApi(antes!, hoy).estado !== 'enviada') throw new ErrorHttp(409, 'no_pendiente', 'Esta cotización ya no se puede responder.')
    // Sin sistema no hay de qué cobrar: el cobro nace al decir de cuál es.
    const [x] = await ctx.bd.update(cotizaciones).set({ estado: entrada.acepta ? 'aceptada' : 'rechazada' }).where(and(eq(cotizaciones.id, id), eq(cotizaciones.estado, 'enviada'))).returning()
    if (!x) throw new ErrorHttp(409, 'no_pendiente', 'Esta cotización ya no se puede responder.')
    return { ...cotizacionApi(x, hoy), clienteId: c.id }
  },
  async asignarCotizacion({ ctx, c, s, id, entrada }) {
    const suyo = s?.clienteId ?? c.id
    const [a] = await ctx.bd.select().from(sistemas).where(and(eq(sistemas.id, entrada.sistemaId), eq(sistemas.clienteId, suyo)))
    if (!a) throw new ErrorHttp(400, 'sistema_ajeno', 'Ese sistema no es de este cliente.')
    const hoy = diaLocal(ctx.ahora(), a.zonaHoraria)
    const x = await ctx.bd.transaction(async (tx) => {
      const [x] = await tx.select().from(cotizaciones).where(eq(cotizaciones.id, id)).for('update')
      // Repetirlo no cobra dos veces.
      if (x!.sistemaId === a.id) return x!
      if (x!.sistemaId) throw new ErrorHttp(409, 'con_sistema', 'Ya es de otro sistema.')
      const [suya] = await tx.update(cotizaciones).set({ sistemaId: a.id, clienteId: null }).where(eq(cotizaciones.id, id)).returning()
      if (suya!.estado === 'aceptada') await facturar({ ...ctx, bd: tx }, { ...suya!, sistemaId: a.id }, hoy)
      return suya!
    })
    return { ...cotizacionApi(x, hoy), clienteId: suyo }
  },
}
