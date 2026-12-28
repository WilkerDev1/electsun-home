/** El alta de un Link recién salido de fábrica. */
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { LinkId } from '@electsun/contratos'
import type { FastifyInstance } from 'fastify'
import { links } from './bd/esquema.ts'
import { cifrar, comprobar, iguales, limitador } from './claves.ts'
import { type Ctx, entrada, ErrorHttp } from './contexto.ts'
import { huellaCodigo } from './rutas/monitoreo.ts'
import { quien, tokenDe } from './acceso.ts'

// Registro de un Link nuevo: quien conoce CLAVE_ALTA puede dar de alta equipos.
export function altaRutas(app: FastifyInstance, ctx: Ctx) {
  const Alta = z.strictObject({ linkId: LinkId, clave: z.string().min(8).max(200), codigo: z.string().regex(/^[0-9]{6}$/), claveAlta: z.string().optional() })
  const altasFallidas = limitador(10, 15 * 60_000, ctx.ahora)
  app.post('/api/links/alta', async (req) => {
    if (altasFallidas.agotado(req.ip)) throw new ErrorHttp(429, 'demasiados_intentos', 'Demasiados intentos.')
    const datos = entrada(Alta, req.body)
    const presentada = datos.claveAlta ?? (req.headers['x-clave-alta'] as string | undefined) ?? tokenDe(req)
    const negar = () => {
      altasFallidas.anotar(req.ip)
      return new ErrorHttp(403, 'alta_no_permitida', 'Alta no permitida.')
    }
    if (!ctx.config.claveAlta || !presentada || !iguales(presentada, ctx.config.claveAlta)) throw negar()
    // Un Link ya registrado no cambia de manos con la clave de alta: hace falta la suya, o un administrador.
    const [previo] = await ctx.bd.select({ claveHash: links.claveHash }).from(links).where(eq(links.linkId, datos.linkId))
    if (previo && !(await comprobar(datos.clave, previo.claveHash))) {
      const admin = await quien(ctx, tokenDe(req)).then((u) => u.rol === 'administrador', () => false)
      if (!admin) throw negar()
    }
    const fila = { claveHash: await cifrar(datos.clave), codigoHash: huellaCodigo(datos.linkId, datos.codigo) }
    await ctx.bd.insert(links).values({ linkId: datos.linkId, ...fila }).onConflictDoUpdate({ target: links.linkId, set: fila })
    return { linkId: datos.linkId }
  })
}
