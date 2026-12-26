import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { Api, type Perfil } from '@electsun/contratos'
import { detalle, type Detalle, type Dia } from './detalle.ts'
import { TRAMO, type Operacion } from './operacion.ts'
import type { Puerto, Trafico } from './puerto.ts'
import { fechaLocal } from './tiempo.ts'

/** Una planta con todo lo suyo: física, reloj, perfil y puerto. */
export interface Puesto { operacion: Operacion; perfil: Perfil; puerto: Puerto | null; trafico: Set<(t: Trafico) => void> }

export function estadoDe({ operacion: o, perfil }: Puesto): Api.EstadoEmulador {
  const { foto, estado, control } = o.planta
  return Api.EstadoEmulador.parse({
    activo: true, marca: perfil.marca, velocidad: o.velocidad, pausado: o.pausado, horaSimulada: new Date(estado.t * 1000).toISOString(),
    nubes: Number(foto.clima.nubes.toFixed(3)), redPresente: foto.red.presente, fallas: [...control.fallas],
  })
}

const LOCALES = new Set(['127.0.0.1', 'localhost', '[::1]'])

export function crearServidor(puestos: Map<string, Puesto>): Server {
  const verDetalle = (p: Puesto): Detalle => detalle(p.operacion, p.puerto, p.perfil.marca, p.perfil.id)
  const servidor = createServer((req, res) => {
    void atender(req, res).catch((e: Error) => { if (!res.headersSent) json(res, 500, { codigo: 'interno', mensaje: e.message }); else res.end() })
  })

  async function atender(req: IncomingMessage, res: ServerResponse): Promise<void> {
    // Una página web abierta en esta máquina podría apuntar su dominio a 127.0.0.1: solo se acepta el nombre local.
    if (!LOCALES.has((req.headers.host ?? '').replace(/:\d+$/, ''))) return json(res, 403, { codigo: 'prohibido', mensaje: 'Solo local' })
    const [raiz, nombre, vista, ...resto] = new URL(req.url ?? '/', 'http://local').pathname.split('/').filter(Boolean)
    const lee = req.method === 'GET'
    if (raiz === 'estado' && !nombre && lee) {
      return json(res, 200, { memoriaMb: Math.round(process.memoryUsage.rss() / 1048576), plantas: Object.fromEntries([...puestos].map(([n, p]) => [n, p.puerto?.cuentas ?? null])) })
    }
    if (raiz !== 'plantas' || resto.length) return json(res, 404, { codigo: 'no_existe', mensaje: 'Ruta desconocida' })
    if (!nombre) {
      if (!lee) return json(res, 405, { codigo: 'metodo', mensaje: 'Solo GET' })
      return json(res, 200, [...puestos].map(([n, p]) => ({ nombre: n, modelo: p.operacion.planta.config.modelo, perfil: p.perfil.id, puerto: p.puerto?.opciones.ruta ?? null, ...estadoDe(p) })))
    }
    const p = puestos.get(nombre)
    if (!p) return json(res, 404, { codigo: 'no_existe', mensaje: `No hay planta ${nombre}` })
    if (!vista && req.method === 'POST') {
      const entrada = Api.EntradaEmulador.safeParse(await cuerpo(req))
      if (!entrada.success) return json(res, 400, { codigo: 'entrada', mensaje: entrada.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') })
      const { hora, ...ajustes } = entrada.data
      try { p.operacion.ajustar({ ...ajustes, ...(hora === undefined ? {} : { hora: hora === null ? null : Date.parse(hora) / 1000 }) }) }
      catch (e) { if (e instanceof RangeError) return json(res, 400, { codigo: 'entrada', mensaje: e.message }); throw e }
      return json(res, 200, estadoDe(p))
    }
    if (!lee) return json(res, 405, { codigo: 'metodo', mensaje: 'Método no admitido' })
    if (!vista) return json(res, 200, estadoDe(p))
    if (vista === 'detalle') return json(res, 200, verDetalle(p))
    if (vista === 'dia') {
      const { operacion: o } = p
      return json(res, 200, { fecha: fechaLocal(o.planta.estado.t), tramoSegundos: TRAMO, puntos: o.puntos } satisfies Dia)
    }
    if (vista === 'vivo') return vivo(p, req, res)
    json(res, 404, { codigo: 'no_existe', mensaje: 'Ruta desconocida' })
  }

  function vivo(p: Puesto, req: IncomingMessage, res: ServerResponse): void {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' })
    let cola: Trafico[] = []
    const oir = (t: Trafico) => { cola.push(t); if (cola.length > 200) cola.shift() }
    const mandar = () => {
      if (res.writableLength > 1_000_000) return // el navegador no da abasto: se salta este cuadro
      res.write(`event: detalle\ndata: ${JSON.stringify(verDetalle(p))}\n\n`)
      if (cola.length) { res.write(`event: trafico\ndata: ${JSON.stringify(cola)}\n\n`); cola = [] }
    }
    p.trafico.add(oir)
    mandar()
    const reloj = setInterval(mandar, 500)
    const fin = () => { clearInterval(reloj); p.trafico.delete(oir) }
    req.on('close', fin)
    res.on('close', fin)
  }
  return servidor
}

function json(res: ServerResponse, codigo: number, x: unknown): void {
  res.writeHead(codigo, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(x))
}

async function cuerpo(req: IncomingMessage): Promise<unknown> {
  let s = ''
  for await (const d of req) { s += d; if (s.length > 10_000) return null }
  try { return JSON.parse(s) } catch { return null }
}
