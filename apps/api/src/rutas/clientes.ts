/** Los clientes de la oficina, tengan o no sistema. */
import { and, eq, gte, inArray, isNull, ne, notInArray } from 'drizzle-orm'
import { importesDe, type Api } from '@electsun/contratos'
import { clientes, contactos, cotizaciones, hallazgos, sistemas, usuarios } from '../bd/esquema.ts'
import { fichaCliente } from '../consultas/clientes.ts'
import { cuentaDeCliente, duenoDelCorreo, invitar, ponerCorreo } from '../consultas/cuentas.ts'
import { apuntar, deshacer, seguimientoDe } from '../consultas/deshacer.ts'
import { numerar } from '../consultas/numerar.ts'
import type { Cliente } from '../consultas/sistemas.ts'
import { ErrorHttp, noExiste, type Ctx } from '../contexto.ts'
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

export const clientesRutas: Manejadores<'crearCliente' | 'fichaCliente' | 'editarCliente' | 'invitarCliente' | 'cotizarCliente' | 'anotarRespuesta' | 'asignarCotizacion' | 'enviarCotizacion' | 'deshacerEnvio' | 'cotizacionVista'> = {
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
  async cotizarCliente({ ctx, u, c, entrada }) {
    const { sistemaId, motivo, vence, moneda, lineas, duracionMin } = entrada
    const [s] = sistemaId ? await ctx.bd.select().from(sistemas).where(and(eq(sistemas.id, sistemaId), eq(sistemas.clienteId, c.id))) : []
    if (sistemaId && !s) throw new ErrorHttp(400, 'sistema_ajeno', 'Ese sistema no es de este cliente.')
    const hoy = diaLocal(ctx.ahora(), s?.zonaHoraria ?? ZONA)
    if (vence && vence < hoy) throw new ErrorHttp(400, 'fecha_pasada', 'Esa fecha ya pasó.')
    const nueva = await ctx.bd.transaction(async (tx) => {
      const [x] = await tx.insert(cotizaciones).values({
        numero: await numerar({ ...ctx, bd: tx }, cotizaciones, 'COT'), sistemaId: s?.id ?? null, clienteId: s ? null : c.id,
        moneda, lineas, ...importesDe(lineas, false), motivo, estado: 'enviada', seguida: true, enviada: ctx.ahora(), vence: vence ?? sumarDias(hoy, 30), duracionMin: duracionMin ?? null,
      }).returning()
      await apuntar({ ...ctx, bd: tx }, u, 'enviada', x!.id)
      return x!
    })
    return { ...cotizacionApi(nueva, hoy), clienteId: c.id, seguimiento: seguimientoDe(nueva) }
  },
  async enviarCotizacion({ ctx, u, c, s, id, entrada }) {
    const hoy = diaLocal(ctx.ahora(), s?.zonaHoraria ?? ZONA)
    if (entrada.vence < hoy) throw new ErrorHttp(400, 'fecha_pasada', 'Esa fecha ya pasó.')
    const x = await ctx.bd.transaction(async (tx) => {
      const [x] = await tx.select().from(cotizaciones).where(eq(cotizaciones.id, id)).for('update')
      const estado = cotizacionApi(x!, hoy).estado
      if (estado !== 'borrador' && estado !== 'vencida') throw new ErrorHttp(409, 'no_se_envia', 'Solo se envía un borrador o una vencida.')
      let hallazgo: Api.Hallazgo['estado'] | null = null
      if (x!.hallazgoId) {
        const [h] = await tx.select().from(hallazgos).where(eq(hallazgos.id, x!.hallazgoId)).for('update')
        const otras = await tx.select({ id: cotizaciones.id }).from(cotizaciones)
          .where(and(eq(cotizaciones.hallazgoId, h!.id), ne(cotizaciones.id, id), inArray(cotizaciones.estado, ['enviada', 'aceptada']), gte(cotizaciones.vence, hoy)))
        if (otras.length || (h!.estado !== 'abierto' && h!.estado !== 'en_cotizacion')) throw new ErrorHttp(409, 'ya_cotizado', 'El hallazgo ya está cotizado o resuelto.')
        hallazgo = h!.estado
        await tx.update(hallazgos).set({ estado: 'en_cotizacion' }).where(eq(hallazgos.id, h!.id))
      }
      await apuntar({ ...ctx, bd: tx }, u, 'enviada', id, { estado: x!.estado, vence: x!.vence, enviada: x!.enviada?.toISOString() ?? null, seguida: x!.seguida, entregada: x!.entregada?.toISOString() ?? null, vista: x!.vista?.toISOString() ?? null, hallazgo })
      return (await tx.update(cotizaciones).set({ estado: 'enviada', enviada: ctx.ahora(), vence: entrada.vence, seguida: true, entregada: null, vista: null }).where(eq(cotizaciones.id, id)).returning())[0]!
    })
    return { ...cotizacionApi(x, hoy), clienteId: s?.clienteId ?? c.id, seguimiento: seguimientoDe(x) }
  },
  async deshacerEnvio({ ctx, u, c, s, id }) {
    const hoy = diaLocal(ctx.ahora(), s?.zonaHoraria ?? ZONA)
    const x = await ctx.bd.transaction(async (tx) => {
      const [x] = await tx.select().from(cotizaciones).where(eq(cotizaciones.id, id)).for('update')
      if (x!.estado !== 'enviada') throw new ErrorHttp(409, x!.estado === 'borrador' ? 'sin_enviar' : 'respondida', x!.estado === 'borrador' ? 'Esta cotización no se ha enviado.' : 'El cliente ya contestó.')
      if (x!.vista) throw new ErrorHttp(409, 'ya_vista', 'El cliente ya la abrió.')
      // Una recién hecha se envió al crearla: vuelve a ser un borrador.
      const antes = await deshacer({ ...ctx, bd: tx }, u, 'enviada', id, { entregada: x!.entregada?.toISOString() ?? null }) as { estado?: 'borrador' | 'enviada'; vence?: string; enviada?: string | null; seguida?: boolean; entregada?: string | null; vista?: string | null; hallazgo?: Api.Hallazgo['estado'] | null }
      if (x!.hallazgoId) await tx.update(hallazgos).set({ estado: antes.hallazgo ?? 'abierto' }).where(and(eq(hallazgos.id, x!.hallazgoId), eq(hallazgos.estado, 'en_cotizacion')))
      return (await tx.update(cotizaciones).set({
        estado: antes.estado ?? 'borrador', vence: antes.vence, enviada: antes.enviada ? new Date(antes.enviada) : null,
        seguida: antes.seguida ?? false, entregada: antes.entregada ? new Date(antes.entregada) : null, vista: antes.vista ? new Date(antes.vista) : null,
      }).where(eq(cotizaciones.id, id)).returning())[0]!
    })
    return { ...cotizacionApi(x, hoy), clienteId: s?.clienteId ?? c.id, seguimiento: seguimientoDe(x) }
  },
  async cotizacionVista({ ctx, id }) {
    const suya = and(eq(cotizaciones.id, id), ne(cotizaciones.estado, 'borrador'))
    const [x] = await ctx.bd.select({ vista: cotizaciones.vista }).from(cotizaciones).where(suya)
    // Un borrador, o la que se acaba de retirar, para el cliente no existe.
    if (!x) throw noExiste()
    if (!x.vista) await ctx.bd.update(cotizaciones).set({ vista: ctx.ahora() }).where(and(suya, isNull(cotizaciones.vista)))
    return null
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
