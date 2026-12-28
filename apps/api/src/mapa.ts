/**
 * El mapa con calles: un solo archivo PMTiles, que la pantalla lee por trozos (`docs/mapa.md`). Lo servimos nosotros para que nadie
 * de fuera sepa qué parte del mapa se mira, que es donde vive un cliente.
 */
import { createReadStream } from 'node:fs'
import { lstat, readdir } from 'node:fs/promises'
import type { IncomingHttpHeaders } from 'node:http'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { noExiste } from './contexto.ts'
import { corsDeLaApp } from './movil.ts'

/** Lleva la fecha: con otro contenido, otro nombre. */
const NOMBRE = /^[a-z0-9][a-z0-9-]{0,40}-\d{8}\.pmtiles$/

/** El trozo pedido, los dos extremos incluidos. `null`: entero. `false`: no cae dentro del archivo. */
export function trozoDe(range: string | undefined, bytes: number): { desde: number; hasta: number } | null | false {
  const m = /^bytes=(\d*)-(\d*)$/.exec(range?.trim() ?? '')
  // Lo que no se entiende, y varios trozos a la vez, se contesta entero: es lo que manda la norma.
  if (!m || (!m[1] && !m[2])) return null
  const a = m[1] ? Number(m[1]) : null, b = m[2] ? Number(m[2]) : null
  if (a === null) return b ? { desde: Math.max(0, bytes - b), hasta: bytes - 1 } : false
  if (b !== null && b < a) return null
  return a >= bytes ? false : { desde: a, hasta: Math.min(b ?? bytes - 1, bytes - 1) }
}

/** Para la app de Android: además del origen, lo que hace falta para pedir y leer por trozos. */
const cors = (c: IncomingHttpHeaders): Record<string, string> => {
  const suyo = corsDeLaApp(c)
  return suyo.vary ? { ...suyo, 'access-control-expose-headers': 'content-range, content-length, etag' } : suyo
}
const PREVIO = { 'access-control-allow-methods': 'GET, HEAD', 'access-control-allow-headers': 'range, if-range, if-none-match', 'access-control-max-age': '86400' }

export function mapaRutas(app: FastifyInstance, carpeta: string | undefined) {
  /** El más nuevo de los que hay, o nulo. Sale el nombre y nada más de la carpeta. */
  app.get('/mapa/actual.json', async (req, res) => {
    const hay = carpeta ? await readdir(carpeta, { withFileTypes: true }).catch(() => []) : []
    const archivo = hay.filter((f) => f.isFile() && NOMBRE.test(f.name)).map((f) => f.name).sort((a, b) => a.slice(-16).localeCompare(b.slice(-16))).at(-1) ?? null
    return res.headers(cors(req.headers)).header('cache-control', 'no-cache').send({ archivo })
  })
  app.options('/mapa/:nombre', async (req, res) => {
    const suyo = cors(req.headers)
    if (!suyo.vary || !req.headers['access-control-request-method']) throw noExiste()
    return res.code(204).headers(suyo).headers(PREVIO).send()
  })
  // Fastify atiende `HEAD` con esta misma ruta.
  app.get('/mapa/:nombre', async (req, res) => {
    const nombre = (req.params as { nombre: string }).nombre
    const ruta = carpeta && NOMBRE.test(nombre) ? join(carpeta, nombre) : null
    const datos = ruta ? await lstat(ruta).catch(() => null) : null
    if (!ruta || !datos?.isFile()) throw noExiste()
    const etag = `"${datos.size.toString(36)}-${Math.floor(datos.mtimeMs).toString(36)}"`
    res.headers(cors(req.headers)).headers({ etag, 'accept-ranges': 'bytes', 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' })
    if (req.headers['if-none-match']?.split(',').some((e) => e.trim().replace(/^W\//, '') === etag)) return res.code(304).send()
    res.type('application/octet-stream')
    const si = req.headers['if-range'], t = si && si !== etag ? null : trozoDe(req.headers.range, datos.size)
    if (t === false) return res.code(416).header('content-range', `bytes */${datos.size}`).header('cache-control', 'no-store').send()
    if (!t) return res.header('content-length', datos.size).send(createReadStream(ruta))
    return res.code(206).headers({ 'content-range': `bytes ${t.desde}-${t.hasta}/${datos.size}`, 'content-length': t.hasta - t.desde + 1 }).send(createReadStream(ruta, { start: t.desde, end: t.hasta }))
  })
}
