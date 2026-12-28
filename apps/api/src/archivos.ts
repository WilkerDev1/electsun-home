/** Las fotos y los documentos, uno a uno y solo a quien le tocan. */
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import type { FastifyInstance } from 'fastify'
import { documentos, fotos, hallazgos, problemas, visitas } from './bd/esquema.ts'
import { type Ctx, noExiste } from './contexto.ts'
import { soloEscribe } from './consultas/quien-va.ts'
import { veFoto } from './consultas/para-cliente.ts'
import { loVe } from './rutas/documentos.ts'
import { exigirAcceso, pide, tokenDe } from './acceso.ts'

export function archivosRutas(app: FastifyInstance, ctx: Ctx) {
  /** Está anotado pero falta en el disco (una copia sin su carpeta, por ejemplo): no existe, y queda dicho para quien lo mantiene. */
  const elArchivo = async (carpeta: string, nombre: string) => {
    const ruta = join(ctx.config.datos, carpeta, nombre)
    if (!(await stat(ruta).catch(() => null))?.isFile()) { console.error(`falta el archivo ${carpeta}/${nombre}`); throw noExiste() }
    return ruta
  }
  app.get('/api/fotos/:id', async (req, res) => {
    const u = await pide(ctx, req, tokenDe(req))
    const id = (req.params as { id: string }).id
    const [f] = z.uuid().safeParse(id).success
      ? await ctx.bd.select().from(fotos).leftJoin(visitas, eq(fotos.visitaId, visitas.id)).where(eq(fotos.id, id))
      : []
    // El cliente no ve las de una visita sin publicar, ni las de una placa (enseñan la serie), ni las que su informe no lleva.
    if (!f || (u.rol === 'cliente' && (f.visitas ? f.visitas.estado !== 'cerrada' : f.fotos.que === 'placa'))) throw noExiste()
    if (u.rol === 'cliente' && f.visitas && !veFoto(f.visitas.plantilla.id, f.fotos, await ctx.bd.select().from(hallazgos).where(eq(hallazgos.visitaId, f.visitas.id)))) throw noExiste()
    if (!(f.visitas && u.rol === 'tecnico' && soloEscribe(f.visitas, u.id))) await exigirAcceso(ctx, u, f.visitas?.sistemaId ?? f.fotos.sistemaId!)
    const archivo = await elArchivo('fotos', f.fotos.archivo)
    return res.type('image/jpeg').header('cache-control', 'private, max-age=3600').header('x-content-type-options', 'nosniff')
      .send(createReadStream(archivo))
  })

  app.get('/api/problemas/:id/foto', async (req, res) => {
    const u = await pide(ctx, req, tokenDe(req))
    const id = (req.params as { id: string }).id
    const [p] = u.rol === 'administrador' && z.uuid().safeParse(id).success ? await ctx.bd.select({ archivo: problemas.archivo }).from(problemas).where(eq(problemas.id, id)) : []
    if (!p?.archivo) throw noExiste()
    const archivo = await elArchivo('problemas', p.archivo)
    return res.type('image/jpeg').header('cache-control', 'private, max-age=3600').header('x-content-type-options', 'nosniff').send(createReadStream(archivo))
  })

  app.get('/api/documentos/:id', async (req, res) => {
    const u = await pide(ctx, req, tokenDe(req))
    const id = (req.params as { id: string }).id
    const [d] = z.uuid().safeParse(id).success ? await ctx.bd.select().from(documentos).where(eq(documentos.id, id)) : []
    if (!d || !loVe(u, d)) throw noExiste()
    await exigirAcceso(ctx, u, d.sistemaId)
    const archivo = await elArchivo('documentos', d.archivo)
    const extension = d.formato === 'pdf' ? 'pdf' : 'jpg', nombre = `${d.nombre.replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').replace(/\s+/g, ' ').trim().replace(/\.(pdf|jpe?g|png|webp)$/i, '').trim() || 'documento'}.${extension}`
    const modo = (req.query as { ver?: string }).ver === '1' ? 'inline' : 'attachment'
    // Sin guardarlo en el camino: quitarle el permiso a alguien vale desde ya.
    return res.type(d.formato === 'pdf' ? 'application/pdf' : 'image/jpeg').header('cache-control', 'private, no-store').header('x-content-type-options', 'nosniff')
      .header('content-length', d.bytes)
      .header('content-disposition', `${modo}; filename="documento.${extension}"; filename*=UTF-8''${encodeURIComponent(nombre).replace(/['()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`)
      .send(createReadStream(archivo))
  })
}
