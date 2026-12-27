import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { VER_COMO } from '@electsun/contratos'
import { clientes } from './bd/esquema.ts'
import { ErrorHttp, type Ctx } from './contexto.ts'
import { puedeVer, type Quien } from './consultas/sistemas.ts'

/** Con quién se contesta al mirar como otro. No es de nadie: no hay avisos leídos, preferencias, agenda ni sesión a su nombre. */
const NADIE = '00000000-0000-0000-0000-000000000000'
const PEDIDO = /^(cliente|tecnico):(.+)$/
/** Quién puede mirar como quién. */
const PUEDE = { administrador: ['cliente', 'tecnico'], tecnico: ['cliente'], cliente: [] } as const satisfies Record<Quien['rol'], readonly string[]>

/**
 * «Ver como»: quien pide pasa a ser alguien con ese papel y ese único sistema. No se suplanta a ninguna persona: del cliente
 * solo se toma el nombre de su ficha, tenga cuenta o no (ni su correo: un técnico no lo ve). Lo que no cuadra es un 403, nunca la respuesta normal.
 */
export async function mirandoComo(ctx: Ctx, u: Quien, pedido: unknown): Promise<Quien> {
  const [, como, id] = (typeof pedido === 'string' && PEDIDO.exec(pedido)) || []
  const rol = (PUEDE[u.rol] as readonly string[]).find((r) => r === como) as 'cliente' | 'tecnico' | undefined
  const s = rol && z.uuid().safeParse(id).success ? await puedeVer(ctx, u, id!) : null
  if (!s) throw new ErrorHttp(403, 'no_puedes_ver_asi', 'No puedes verlo así.')
  if (rol === 'tecnico') return { id: NADIE, rol, nombre: 'Técnico', correo: '', clienteId: null, solo: s.id }
  const [c] = await ctx.bd.select({ nombre: clientes.nombre }).from(clientes).where(eq(clientes.id, s.clienteId))
  return { id: NADIE, rol: 'cliente', nombre: c!.nombre, correo: '', clienteId: s.clienteId, solo: s.id, ...(u.rol === 'tecnico' && { sinDinero: true }) }
}

/** Lo que se pide ver: por cabecera, o en la dirección para lo que un `<img>` o un enlace piden sin cabeceras. */
export const pedidoDe = (cabeceras: Record<string, unknown>, consulta: unknown): unknown => cabeceras[VER_COMO] ?? (consulta as Record<string, unknown> | undefined)?.[VER_COMO]

/** El camino desde la parada anterior de ese día nombra una visita de otro sitio: mirando como otro, no sale. */
export function soloDeAqui(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(soloDeAqui)
  if (!x || typeof x !== 'object') return x
  return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, k === 'tramo' && v && typeof v === 'object' && 'desdeVisitaId' in v ? null : soloDeAqui(v)]))
}
