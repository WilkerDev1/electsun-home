/**
 * MQTT por WebSocket en la misma dirección que la app (`wss://…/mqtt`). Un Link instalado en una casa llega por donde llega el
 * navegador, con el mismo candado: el puerto de MQTT sigue cerrado hacia fuera.
 */
import type { IncomingMessage, Server } from 'node:http'
import type { Duplex } from 'node:stream'
import { createWebSocketStream, WebSocketServer } from 'ws'

export const RUTA_MQTT = '/mqtt'
/** Más que esto a la vez no son Links: es alguien abriendo conexiones por abrir. */
const TOPE = 5000

const local = (ip: string) => /^(::1|(::ffff:)?127\.)/.test(ip)
/** De quién viene, con la misma confianza que `trustProxy: 'loopback'`: lo que anota el paso de esta máquina, y de nadie más. */
export function ipDe(req: Pick<IncomingMessage, 'headers' | 'socket'>): string {
  const directa = req.socket.remoteAddress ?? ''
  if (!local(directa)) return directa
  const cadena = String(req.headers['x-forwarded-for'] ?? '').split(',').map((x) => x.trim()).filter(Boolean)
  return cadena.reverse().find((x) => !local(x)) ?? cadena.at(-1) ?? directa
}

/** `atender`: el broker, que ya pide usuario y clave. */
export function abrirMqttWeb(servidor: Server, atender: (flujo: Duplex, req: IncomingMessage) => unknown, tope = TOPE) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 512 * 1024, handleProtocols: (p) => (p.has('mqtt') ? 'mqtt' : false) })
  servidor.on('upgrade', (req, enchufe, cabeza) => {
    const no = (estado: string) => enchufe.end(`HTTP/1.1 ${estado}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
    // Sin esto, un corte a mitad del saludo tumbaría el proceso.
    enchufe.on('error', () => enchufe.destroy())
    if (req.url?.split('?')[0] !== RUTA_MQTT) return void no('404 Not Found')
    if (wss.clients.size >= tope) return void no('503 Service Unavailable')
    wss.handleUpgrade(req, enchufe, cabeza, (ws) => {
      const flujo = createWebSocketStream(ws)
      flujo.on('error', () => ws.terminate())
      atender(flujo, req)
    })
  })
  /** Lo que sigue abierto no deja cerrar el servidor. */
  return { cerrar() { for (const ws of wss.clients) ws.terminate(); wss.close() } }
}
