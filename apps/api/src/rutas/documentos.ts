/** Los documentos de un sistema: quién los ve, subirlos y quitarlos. Bajarlos está en `servidor.ts`, junto a las fotos. */
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { and, count, desc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { Api } from '@electsun/contratos'
import { documentos, usuarios } from '../bd/esquema.ts'
import type { Quien } from '../consultas/sistemas.ts'
import { ErrorHttp, noExiste, type Ctx } from '../contexto.ts'
import { guardarDocumento, leerSubida } from '../fotos.ts'
import type { Manejadores } from './tipos.ts'

type Fila = typeof documentos.$inferSelect
const VE: Record<Api.Rol, readonly Api.QuienVe[]> = {
  cliente: ['todos', 'con_importes'], tecnico: ['todos', 'equipo'], administrador: ['todos', 'equipo', 'con_importes', 'oficina'],
}
/** Un técnico mirando como cliente ve los que verían los dos. */
export const loVe = (u: Pick<Quien, 'rol' | 'sinDinero'>, d: { ve: Api.QuienVe }) => VE[u.rol].includes(d.ve) && (!u.sinDinero || VE.tecnico.includes(d.ve))
const MAX = 200

/** La oficina, todos; el técnico, los que subió él mientras los siga viendo. */
const loCambia = (u: Quien, d: Fila) => u.rol === 'administrador' || (u.rol === 'tecnico' && d.subidoPor === u.id && loVe(u, d))

const documentoApi = (d: Fila, quien: string | null, u: Quien): Api.Documento => ({
  id: d.id, nombre: d.nombre, tipo: d.tipo, ve: d.ve, formato: d.formato, bytes: d.bytes, subido: d.subido.toISOString(), subidoPor: quien,
  editable: loCambia(u, d), url: `/api/documentos/${d.id}`,
})

async function buscar(ctx: Ctx, donde: ReturnType<typeof eq>) {
  return ctx.bd.select({ d: documentos, quien: usuarios.nombre }).from(documentos).leftJoin(usuarios, eq(documentos.subidoPor, usuarios.id)).where(donde).orderBy(desc(documentos.subido), desc(documentos.id))
}
/** El que esa cuenta puede cambiar. Uno que ni ve no existe. */
async function suyo(ctx: Ctx, u: Quien, id: string) {
  const [f] = await buscar(ctx, eq(documentos.id, id))
  if (!f || !loVe(u, f.d)) throw noExiste()
  if (!loCambia(u, f.d)) throw new ErrorHttp(403, 'de_otro', 'Lo cambia quien lo subió o la oficina.')
  return f
}
/** Nadie deja un documento donde luego no lo encuentra. */
function exigirVisible(u: Quien, ve: Api.QuienVe) {
  if (!loVe(u, { ve })) throw new ErrorHttp(403, 'solo_oficina', 'Eso solo lo guarda la oficina.')
}

const Datos = z.object({
  nombre: z.string().trim().min(1).max(120), tipo: Api.TipoDocumento.default('otro'), ve: Api.QuienVe, clienteId: z.uuid().optional(),
})

export const documentosRutas: Manejadores<'documentos' | 'subirDocumento' | 'editarDocumento' | 'quitarDocumento'> = {
  async documentos({ ctx, u, s }) {
    return (await buscar(ctx, eq(documentos.sistemaId, s.id))).filter((f) => loVe(u, f.d)).map((f) => documentoApi(f.d, f.quien, u))
  },
  async subirDocumento({ ctx, u, s, req }) {
    const { datos, textos } = await leerSubida(req)
    // Quién lo ve hay que decirlo: por defecto se acabaría enseñando de más, o de menos.
    const leido = Datos.safeParse(textos)
    if (!leido.success) throw new ErrorHttp(400, 'datos_invalidos', leido.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '))
    const { nombre, tipo, ve, clienteId = null } = leido.data
    exigirVisible(u, ve)
    const repetido = async () => (clienteId ? (await buscar(ctx, and(eq(documentos.sistemaId, s.id), eq(documentos.clienteId, clienteId))!))[0] : undefined)
    const previo = await repetido()
    if (previo) { exigirVisible(u, previo.d.ve); return documentoApi(previo.d, previo.quien, u) }
    const [{ n }] = (await ctx.bd.select({ n: count() }).from(documentos).where(eq(documentos.sistemaId, s.id))) as [{ n: number }]
    if (n >= MAX) throw new ErrorHttp(409, 'demasiados', `Este sistema ya tiene ${MAX} documentos.`)
    const guardado = await guardarDocumento(ctx.config.datos, datos)
    const [d] = await ctx.bd.insert(documentos).values({ sistemaId: s.id, nombre, tipo, ve, clienteId, subido: ctx.ahora(), subidoPor: u.id, ...guardado }).onConflictDoNothing().returning()
    if (d) return documentoApi(d, u.nombre, u)
    // Dos a la vez: gana el primero y el archivo de sobra se borra.
    await rm(join(ctx.config.datos, 'documentos', guardado.archivo), { force: true })
    const otro = (await repetido())!
    return documentoApi(otro.d, otro.quien, u)
  },
  async editarDocumento({ ctx, u, id, entrada }) {
    const { quien } = await suyo(ctx, u, id)
    if (entrada.ve) exigirVisible(u, entrada.ve)
    const [d] = await ctx.bd.update(documentos).set(entrada).where(eq(documentos.id, id)).returning()
    if (!d) throw noExiste()
    return documentoApi(d, quien, u)
  },
  async quitarDocumento({ ctx, u, id }) {
    const { d } = await suyo(ctx, u, id)
    await ctx.bd.delete(documentos).where(eq(documentos.id, id))
    await rm(join(ctx.config.datos, 'documentos', d.archivo), { force: true })
    return null
  },
}
