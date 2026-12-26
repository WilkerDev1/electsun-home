/**
 * Abre la consola del emulador a los aparatos de la misma red Tailscale. El emulador sigue escuchando solo en esta máquina:
 * esto es un paso aparte, que se enciende y se apaga por su cuenta. Quien entra puede provocar fallas en las casas emuladas, nunca en un inversor.
 *
 *   node scripts/consola-tailscale.ts [puerto]      (EMULADOR_PUERTO, 8091 si no se dice)
 */
import { spawnSync } from 'node:child_process'
import { createServer, request, type IncomingMessage, type ServerResponse } from 'node:http'
import { pathToFileURL } from 'node:url'

export interface Paso { destino: number; nombres: ReadonlySet<string>; deLaRed?: (ip: string) => boolean }

/** Linux contesta en cualquier interfaz por cualquier dirección suya: atarse a la de Tailscale no basta para saber de dónde vienen. */
export const deTailscale = (ip: string) => {
  const [a, b] = ip.replace(/^::ffff:/, '').split('.').map(Number)
  return (a === 100 && b! >= 64 && b! <= 127) || ip.startsWith('fd7a:115c:a1e0:')
}

export function crearPaso({ destino, nombres, deLaRed = deTailscale }: Paso) {
  const local = `127.0.0.1:${destino}`
  const no = (res: ServerResponse, codigo: number, mensaje: string) => { res.writeHead(codigo, { 'content-type': 'application/json' }); res.end(JSON.stringify({ codigo: 'prohibido', mensaje })) }
  return createServer((req: IncomingMessage, res: ServerResponse) => {
    const host = req.headers.host ?? ''
    if (!deLaRed(req.socket.remoteAddress ?? '')) return no(res, 403, 'Solo desde Tailscale')
    // Una web cualquiera podría apuntar su dominio aquí, o mandar órdenes desde su página.
    if (!nombres.has(host.replace(/:\d+$/, '').toLowerCase())) return no(res, 403, 'Nombre desconocido')
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers.origin !== `http://${host}`) return no(res, 403, 'Solo desde la consola')
    const ida = request({
      host: '127.0.0.1', port: destino, method: req.method, path: req.url,
      headers: { ...req.headers, host: local, ...(req.headers.origin && { origin: `http://${local}` }) },
    }, (vuelta) => { res.writeHead(vuelta.statusCode ?? 502, vuelta.headers); vuelta.pipe(res) })
    ida.on('error', () => { if (!res.headersSent) no(res, 502, 'El emulador no está en marcha'); else res.destroy() })
    res.on('close', () => ida.destroy())
    req.pipe(ida)
  })
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const puerto = Number(process.argv[2] || process.env.EMULADOR_PUERTO || 8091)
  const yo = JSON.parse(spawnSync('tailscale', ['status', '--json', '--peers=false'], { encoding: 'utf8' }).stdout || '{}').Self as { TailscaleIPs?: string[]; DNSName?: string } | undefined
  const ip = yo?.TailscaleIPs?.find((x) => x.includes('.'))
  if (!yo || !ip) { console.error('Tailscale no está conectado.'); process.exit(1) }
  const nombre = (yo.DNSName ?? '').replace(/\.$/, '').toLowerCase()
  const servidor = crearPaso({ destino: puerto, nombres: new Set([ip, nombre, nombre.split('.')[0]!].filter(Boolean)) })
  servidor.listen(puerto, ip, () => console.log(`Consola del emulador: http://${ip}:${puerto} (solo Tailscale)`))
  for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { servidor.close(); servidor.closeAllConnections() })
}
