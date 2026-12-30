/**
 * Los relojes. No tienen teclado: enseñan un código y su dueño lo confirma desde el teléfono, donde ya tiene sesión
 * (el «device authorization grant», RFC 8628, a medida). Su sesión es una fila más de `sesiones`, solo lee y dura mientras
 * se use.
 *
 * El token no se guarda ni se sortea al recoger: es `HMAC(sal de la base, secreto del reloj)`. Así, si la respuesta se pierde,
 * el reloj repite con su secreto y recibe el mismo (una sola sesión, también con dos peticiones a la vez), y ni la base ni el
 * secreto sueltos bastan para calcularlo. La fila con la sal se borra al primer uso de la sesión, o a los 10 minutos.
 */
import { createHmac, randomBytes, randomInt, randomUUID } from 'node:crypto'
import { and, eq, gt, isNotNull, isNull, lte, sql } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { relojesPedidos, sesiones, usuarios } from '../bd/esquema.ts'
import { huella } from '../claves.ts'
import { ErrorHttp, type Ctx } from '../contexto.ts'

/** Así empieza el token de un reloj. No se puede quitar ni poner: la huella guardada es la del token entero. */
const DE_RELOJ = 'reloj.'
export const esDeReloj = (token: string | null): boolean => !!token?.startsWith(DE_RELOJ)

const CADUCA = 10 * 60_000, HORA = 3_600_000, DIA = 24 * HORA
/** Confirmado en el último segundo, aún le da tiempo a recogerlo. */
const GRACIA = 60_000
/** Desde el último uso. */
const VIDA = 90 * DIA
/** Por cuenta: al vincular otro, sale el que lleva más sin usar. */
const RELOJES = 5

const VENCIDO = () => new ErrorHttp(410, 'codigo_vencido', 'Ese código ya no sirve. Pide otro en el reloj.')
const seisCifras = () => String(randomInt(1_000_000)).padStart(6, '0')

export async function pedirReloj(ctx: Ctx, nombre: string): Promise<Api.RelojPedido> {
  const ahora = ctx.ahora(), vence = new Date(ahora.getTime() + CADUCA)
  // Los caducados sueltan su código.
  await ctx.bd.delete(relojesPedidos).where(lte(relojesPedidos.vence, ahora))
  const secreto = randomBytes(32).toString('base64url'), sal = randomBytes(32).toString('base64url')
  for (let intento = 0; intento < 20; intento++) {
    const codigo = seisCifras()
    const [puesto] = await ctx.bd.insert(relojesPedidos).values({ secretoHuella: huella(secreto), codigoHuella: huella(codigo), sal, nombre, vence })
      .onConflictDoNothing().returning({ s: relojesPedidos.secretoHuella })
    if (puesto) return { codigo, secreto, vence: vence.toISOString() }
  }
  throw new Error('no queda un código libre para un reloj')
}

/** La sesión que lo confirmó sigue abierta y su cuenta con acceso: cambiar la clave o quitar el acceso lo deja sin recoger. */
const confirmante = (ctx: Ctx) => and(
  eq(sesiones.tokenHash, relojesPedidos.conSesion), eq(sesiones.usuarioId, relojesPedidos.usuarioId), gt(sesiones.vence, ctx.ahora()),
)

/** Nulo: nadie lo ha confirmado. La primera vez que hay dueño abre la sesión; las siguientes devuelven la misma. */
export async function recogerReloj(ctx: Ctx, secreto: string): Promise<{ token: string; vence: Date; usuario: typeof usuarios.$inferSelect } | null> {
  const r = await ctx.bd.transaction(async (tx) => {
    // Con la fila tomada: quitar el reloj a la vez va antes o después, no en medio.
    const [p] = await tx.select().from(relojesPedidos).where(and(eq(relojesPedidos.secretoHuella, huella(secreto)), gt(relojesPedidos.vence, ctx.ahora()))).for('update')
    if (!p) return 'vencido' as const
    if (!p.usuarioId) return null
    const [suyo] = await tx.select({ usuario: usuarios }).from(relojesPedidos)
      .innerJoin(sesiones, confirmante(ctx)).innerJoin(usuarios, and(eq(usuarios.id, sesiones.usuarioId), isNull(usuarios.sinAcceso)))
      .where(eq(relojesPedidos.secretoHuella, p.secretoHuella))
    if (!suyo) return 'vencido' as const
    const token = DE_RELOJ + createHmac('sha256', p.sal).update(secreto).digest('base64url'), tokenHash = huella(token)
    await tx.insert(sesiones).values({ tokenHash, usuarioId: p.usuarioId, vence: new Date(ctx.ahora().getTime() + VIDA), reloj: p.relojId, relojNombre: p.nombre, relojDesde: p.desde })
      .onConflictDoNothing()
    const [s] = await tx.select({ vence: sesiones.vence }).from(sesiones).where(eq(sesiones.tokenHash, tokenHash))
    return { token, vence: s!.vence, usuario: suyo.usuario }
  })
  if (r === 'vencido') throw VENCIDO()
  return r
}

/** En cada petición de un reloj: se alarga (una escritura al día) y se anota que se vio (una por hora). */
export async function usoDelReloj(ctx: Ctx, s: typeof sesiones.$inferSelect): Promise<void> {
  const ahora = ctx.ahora()
  const visto = !s.relojVisto || ahora.getTime() - s.relojVisto.getTime() >= HORA
  const alargar = s.vence.getTime() - ahora.getTime() <= VIDA - DIA
  if (!visto && !alargar) return
  // Ya tiene su token: el secreto no sirve para volver a pedirlo.
  if (!s.relojVisto) await ctx.bd.delete(relojesPedidos).where(eq(relojesPedidos.relojId, s.reloj!))
  await ctx.bd.update(sesiones).set({ ...(visto && { relojVisto: ahora }), ...(alargar && { vence: new Date(ahora.getTime() + VIDA) }) })
    .where(eq(sesiones.tokenHash, s.tokenHash))
}

/** Los de una cuenta, el más nuevo primero: los que tienen sesión y los confirmados que aún no la han recogido. */
export async function relojesDe(ctx: Ctx, usuarioId: string): Promise<Api.Reloj[]> {
  const conSesion = await ctx.bd.select().from(sesiones).where(and(eq(sesiones.usuarioId, usuarioId), isNotNull(sesiones.reloj), gt(sesiones.vence, ctx.ahora())))
  const porRecoger = await ctx.bd.select({ p: relojesPedidos }).from(relojesPedidos).innerJoin(sesiones, confirmante(ctx))
    .where(and(eq(relojesPedidos.usuarioId, usuarioId), gt(relojesPedidos.vence, ctx.ahora())))
  const recogidos = new Set(conSesion.map((s) => s.reloj))
  return [
    ...conSesion.map((s) => ({ id: s.reloj!, nombre: s.relojNombre!, desde: s.relojDesde!.toISOString(), visto: s.relojVisto?.toISOString() ?? null })),
    ...porRecoger.filter(({ p }) => !recogidos.has(p.relojId)).map(({ p }) => ({ id: p.relojId!, nombre: p.nombre, desde: p.desde!.toISOString(), visto: null })),
  ].sort((a, b) => b.desde.localeCompare(a.desde) || a.id.localeCompare(b.id))
}

/** Falso: no es un reloj suyo. */
export const quitarReloj = (ctx: Ctx, usuarioId: string, reloj: string): Promise<boolean> => ctx.bd.transaction(async (tx) => {
  // Primero el pedido, que es lo que `recogerReloj` toma: así no vuelve a abrir la sesión que se está cerrando.
  const pedidos = await tx.delete(relojesPedidos).where(and(eq(relojesPedidos.relojId, reloj), eq(relojesPedidos.usuarioId, usuarioId))).returning({ r: relojesPedidos.relojId })
  const abiertas = await tx.delete(sesiones).where(and(eq(sesiones.reloj, reloj), eq(sesiones.usuarioId, usuarioId))).returning({ r: sesiones.reloj })
  return pedidos.length + abiertas.length > 0
})

const porConfirmar = (ctx: Ctx, codigo: string) =>
  and(eq(relojesPedidos.codigoHuella, huella(codigo)), isNull(relojesPedidos.usuarioId), gt(relojesPedidos.vence, ctx.ahora()))

export async function mirarReloj(ctx: Ctx, codigo: string): Promise<Api.RelojPorVincular> {
  const [p] = await ctx.bd.select({ nombre: relojesPedidos.nombre }).from(relojesPedidos).where(porConfirmar(ctx, codigo))
  if (!p) throw VENCIDO()
  return p
}

export async function vincularReloj(ctx: Ctx, usuarioId: string, token: string, codigo: string): Promise<Api.Reloj> {
  const desde = ctx.ahora(), relojId = randomUUID()
  // De dos a la vez con el mismo código, pasa uno.
  const [p] = await ctx.bd.update(relojesPedidos).set({
    usuarioId, conSesion: huella(token), relojId, desde,
    vence: sql`greatest(${relojesPedidos.vence}, ${new Date(desde.getTime() + GRACIA).toISOString()}::timestamptz)`,
  }).where(porConfirmar(ctx, codigo)).returning({ nombre: relojesPedidos.nombre })
  if (!p) throw VENCIDO()
  const usado = (r: Api.Reloj) => r.visto ?? r.desde
  const otros = (await relojesDe(ctx, usuarioId)).filter((r) => r.id !== relojId).sort((a, b) => usado(b).localeCompare(usado(a)))
  for (const sobra of otros.slice(RELOJES - 1)) await quitarReloj(ctx, usuarioId, sobra.id)
  return { id: relojId, nombre: p.nombre, desde: desde.toISOString(), visto: null }
}
