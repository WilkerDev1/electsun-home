import type { IncomingMessage, ServerResponse } from 'node:http'
import { constants, createGzip } from 'node:zlib'

/**
 * Eventos en vivo para el navegador. Van comprimidos con la memoria de todo lo anterior: como cada estado se parece al de antes,
 * por la red del teléfono viaja una décima parte.
 */
export function canal(req: IncomingMessage, res: ServerResponse) {
  const junta = /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? '')) ? createGzip({ flush: constants.Z_SYNC_FLUSH, level: 5 }) : null
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive', ...(junta && { 'content-encoding': 'gzip' }) })
  junta?.on('error', () => res.destroy()).pipe(res)
  res.on('close', () => junta?.destroy())
  const crudo = (x: string) => { if (!res.destroyed) (junta ?? res).write(x) }
  return {
    crudo,
    manda: (evento: string, dato: unknown) => crudo(`event: ${evento}\ndata: ${JSON.stringify(dato)}\n\n`),
    /** El navegador no da abasto: mejor saltarse un envío que hacer cola. */
    lleno: () => res.writableLength + (junta?.writableLength ?? 0) > 1_000_000,
  }
}
