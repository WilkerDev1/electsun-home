import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { Api, type Perfil } from '@electsun/contratos'
import { z } from 'zod'
import { servirConsola } from './consola.ts'
import { TODOS } from './consumo.ts'
import { detalle, type Detalle, type Dia } from './detalle.ts'
import type { Imagen } from './imagen.ts'
import { Lector } from './lector.ts'
import { TRAMO, type Operacion } from './operacion.ts'
import type { Puerto, Trafico } from './puerto.ts'
import { fechaLocal } from './tiempo.ts'

/** Una planta con todo lo suyo: física, reloj, perfil y puerto. */
export interface Puesto { operacion: Operacion; perfil: Perfil; imagen: Imagen; puerto: Puerto | null; trafico: Set<(t: Trafico) => void> }

export function estadoDe({ operacion: o, perfil }: Puesto): Api.EstadoEmulador {
  const { foto, estado, control } = o.planta
  return Api.EstadoEmulador.parse({
    activo: true, marca: perfil.marca, velocidad: o.velocidad, pausado: o.pausado, horaSimulada: new Date(estado.t * 1000).toISOString(),
    nubes: Number(foto.clima.nubes.toFixed(3)), redPresente: foto.red.presente, fallas: [...control.fallas],
  })
}

/** Lo del contrato, que también usa la API, más lo que solo se toca desde la consola. */
const Entrada = Api.EntradaEmulador.extend({
  /** Nulo: vuelven las nubes que tocan ese día. */
  nubes: z.number().min(0).max(1).nullable().optional(),
  /** Encender o apagar a mano; nulo devuelve el aparato a su costumbre. */
  aparatos: z.partialRecord(z.enum(TODOS), z.boolean().nullable()).optional(),
})
export type Entrada = z.infer<typeof Entrada>
const Preguntar = z.strictObject({ activo: z.boolean() })
/** Lo que se espera a juntar tramas antes de mandarlas: se ven al momento y no una por una. */
const JUNTAR = 40
/** Sin nadie mirando, el lector de prueba calla solo. */
const GRACIA = 8000

const LOCALES = new Set(['127.0.0.1', 'localhost', '[::1]'])

export function crearServidor(puestos: Map<string, Puesto>): Server {
  const lectores = new Map<Puesto, Lector>()
  /** Quien esté mirando una planta ve cada cambio al momento, sin esperar al siguiente envío. */
  const miradas = new Map<Puesto, Set<() => void>>()
  const avisar = (p: Puesto) => { for (const f of miradas.get(p) ?? []) f() }
  /** Cuenta desde ahora: si al acabar no hay nadie mirando, el lector calla. */
  const plazos = new Map<Puesto, NodeJS.Timeout>()
  const vigilar = (p: Puesto) => { clearTimeout(plazos.get(p)); plazos.set(p, setTimeout(() => { if (!p.trafico.size) void lectores.get(p)?.parar() }, GRACIA).unref()) }
  const lectorDe = (p: Puesto) => { let l = lectores.get(p); if (!l) lectores.set(p, l = new Lector()); return l }
  const verDetalle = (p: Puesto): Detalle => ({ ...detalle(p.operacion, p.imagen, p.puerto), lector: lectores.get(p)?.activo ?? false })
  const servidor = createServer((req, res) => {
    void atender(req, res).catch((e: Error) => { if (!res.headersSent) json(res, 500, { codigo: 'interno', mensaje: e.message }); else res.end() })
  })

  servidor.on('close', () => { for (const l of lectores.values()) void l.parar() })

  async function atender(req: IncomingMessage, res: ServerResponse): Promise<void> {
    // Una página web abierta en esta máquina podría apuntar su dominio a 127.0.0.1: solo se acepta el nombre local.
    if (!LOCALES.has((req.headers.host ?? '').replace(/:\d+$/, ''))) return json(res, 403, { codigo: 'prohibido', mensaje: 'Solo local' })
    // Ni desde otra página: el navegador dice de dónde sale cada cambio.
    if (req.method !== 'GET' && req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) return json(res, 403, { codigo: 'prohibido', mensaje: 'Solo desde la consola' })
    const { pathname } = new URL(req.url ?? '/', 'http://local')
    const [raiz, nombre, vista, ...resto] = pathname.split('/').filter(Boolean)
    const lee = req.method === 'GET'
    if (raiz === 'estado' && !nombre && lee) {
      return json(res, 200, { memoriaMb: Math.round(process.memoryUsage.rss() / 1048576), plantas: Object.fromEntries([...puestos].map(([n, p]) => [n, p.puerto?.cuentas ?? null])) })
    }
    if (raiz !== 'plantas' && lee && await servirConsola(pathname, res)) return
    if (raiz !== 'plantas' || resto.length) return json(res, 404, { codigo: 'no_existe', mensaje: 'Ruta desconocida' })
    if (!nombre) {
      if (!lee) return json(res, 405, { codigo: 'metodo', mensaje: 'Solo GET' })
      return json(res, 200, [...puestos].map(([n, p]) => ({ nombre: n, modelo: p.operacion.planta.config.modelo, perfil: p.perfil.id, puerto: p.puerto?.opciones.ruta ?? null, ...estadoDe(p) })))
    }
    const p = puestos.get(nombre)
    if (!p) return json(res, 404, { codigo: 'no_existe', mensaje: `No hay planta ${nombre}` })
    if (!vista && req.method === 'POST') {
      const entrada = Entrada.safeParse(await cuerpo(req))
      if (!entrada.success) return json(res, 400, { codigo: 'entrada', mensaje: entrada.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') })
      const { hora, ...ajustes } = entrada.data
      try { p.operacion.ajustar({ ...ajustes, ...(hora === undefined ? {} : { hora: hora === null ? null : Date.parse(hora) / 1000 }) }) }
      catch (e) { if (e instanceof RangeError) return json(res, 400, { codigo: 'entrada', mensaje: e.message }); throw e }
      json(res, 200, estadoDe(p))
      return avisar(p)
    }
    if (vista === 'lector' && req.method === 'POST') {
      const entrada = Preguntar.safeParse(await cuerpo(req))
      if (!entrada.success || !p.puerto) return json(res, 400, { codigo: 'entrada', mensaje: 'Falta «activo»' })
      const fallo = entrada.data.activo ? await lectorDe(p).empezar(p.puerto, p.perfil.id) : await lectorDe(p).parar()
      if (entrada.data.activo) vigilar(p)
      avisar(p)
      return fallo ? json(res, 409, { codigo: 'ocupado', mensaje: fallo }) : json(res, 200, { activo: lectorDe(p).activo })
    }
    if (!lee) return json(res, 405, { codigo: 'metodo', mensaje: 'Método no admitido' })
    if (!vista) return json(res, 200, estadoDe(p))
    if (vista === 'detalle') return json(res, 200, verDetalle(p))
    if (vista === 'perfil') return json(res, 200, p.perfil)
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
    let pronto: NodeJS.Timeout | undefined
    const lleno = () => res.writableLength > 1_000_000 // el navegador no da abasto: se salta este cuadro
    const soltar = () => { pronto = undefined; if (cola.length && !lleno()) { res.write(`event: trafico\ndata: ${JSON.stringify(cola)}\n\n`); cola = [] } }
    const oir = (t: Trafico) => { cola.push(t); if (cola.length > 200) cola.shift(); pronto ??= setTimeout(soltar, JUNTAR) }
    const mandar = () => {
      if (lleno()) return
      p.operacion.tic() // con el tiempo acelerado, medio segundo de retraso son muchos minutos
      res.write(`event: detalle\ndata: ${JSON.stringify(verDetalle(p))}\n\n`)
    }
    p.trafico.add(oir)
    let grupo = miradas.get(p)
    if (!grupo) miradas.set(p, grupo = new Set())
    grupo.add(mandar)
    mandar()
    const reloj = setInterval(mandar, 500)
    const fin = () => {
      clearInterval(reloj); clearTimeout(pronto); p.trafico.delete(oir); grupo.delete(mandar)
      if (!p.trafico.size) vigilar(p)
    }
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
