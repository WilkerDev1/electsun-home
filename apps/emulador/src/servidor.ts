import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { gzipSync } from 'node:zlib'
import { Api } from '@electsun/contratos'
import { z } from 'zod'
import { canal } from './canal.ts'
import { acepta, servirConsola } from './consola.ts'
import { MODOS } from './config.ts'
import { TODOS } from './consumo.ts'
import { detalle, type Detalle, type Dia } from './detalle.ts'
import type { Real, RealVisto } from './enlace.ts'
import { ACHAQUES } from './planta.ts'
import { TRAMO } from './operacion.ts'
import type { Trafico } from './puerto.ts'
import type { Combinacion, Puesto } from './puesto.ts'
import { fechaLocal } from './tiempo.ts'

/** GET /lugares: dónde se puede mirar y con qué equipos. */
export interface Lugares { lugares: { nombre: string; escena: Api.Escena; elegida: string; combinaciones: Combinacion[] }[]; /** El inversor de verdad, si hay una ventana de su Link que mirar. */ real: RealVisto | null }

export function estadoDe({ operacion: o, perfil, elegida, combinaciones, cambiandoA }: Puesto): Api.EstadoEmulador {
  const { foto, estado, control } = o.planta
  return Api.EstadoEmulador.parse({
    activo: true, marca: perfil.marca, velocidad: o.velocidad, pausado: o.pausado, horaSimulada: new Date(estado.t * 1000).toISOString(),
    nubes: Number(foto.clima.nubes.toFixed(3)), redPresente: foto.red.presente, fallas: [...control.fallas],
    combinacion: elegida, combinaciones: combinaciones.map((c) => c.combinacion), cambiandoA,
  })
}

/** Lo del contrato, que también usa la API, más lo que solo se toca desde la consola. */
const Entrada = Api.EntradaEmulador.extend({
  /** Nulo: vuelven las nubes que tocan ese día. */
  nubes: z.number().min(0).max(1).nullable().optional(),
  /** Encender o apagar a mano; nulo devuelve el aparato a su costumbre. */
  aparatos: z.partialRecord(z.enum(TODOS), z.boolean().nullable()).optional(),
  /** Deja al Electsun Link sin salida, si sale por el emulador. */
  internet: z.boolean().optional(),
  /** Avisos del inversor por el código del fabricante, los del XTS: `{"C8": true}`. Lo que no se nombra queda como estaba. */
  codigos: z.record(z.string().max(12), z.boolean()).optional(),
  /** Lo que le pasa a la batería, todo junto: `[]` la cura. */
  bateria: z.array(z.enum(ACHAQUES)).optional(),
  /** Cómo reparte la energía un híbrido; nulo, como viene puesto. */
  modo: z.enum(MODOS).nullable().optional(),
  /** El Bluetooth simulado. `senal` en dBm; `cortar` lo tira ahora mismo. */
  radio: z.strictObject({ activa: z.boolean().optional(), senal: z.number().min(-120).max(0).optional(), cortar: z.literal(true).optional() }).optional(),
})
export type Entrada = z.infer<typeof Entrada>
const Preguntar = z.strictObject({ activo: z.boolean() })
/** Si los equipos nuevos aún no tienen historia hay que simularla: se contesta antes y se avisa al terminar. */
const PACIENCIA = 3000
/** Lo que se espera a juntar tramas antes de mandarlas: se ven al momento y no una por una. */
const JUNTAR = 40
/** Sin nadie mirando, el lector de prueba calla solo. */
const GRACIA = 8000

/** Verdadero si la ruta era suya y ya contestó. */
export type Rutas = (camino: readonly string[], req: IncomingMessage, res: ServerResponse) => boolean | Promise<boolean>

const LOCALES = new Set(['127.0.0.1', 'localhost', '[::1]'])

export function crearServidor(puestos: Map<string, Puesto>, real: Real | null = null, listo: () => boolean = () => true, rutas?: Rutas): Server {
  /** Quien esté mirando una planta ve cada cambio al momento, sin esperar al siguiente envío. */
  const miradas = new Map<Puesto, Set<() => void>>()
  const avisar = (p: Puesto) => { for (const f of miradas.get(p) ?? []) f() }
  /** Cuenta desde ahora: si al acabar no hay nadie mirando, el lector calla. */
  const plazos = new Map<Puesto, NodeJS.Timeout>()
  const vigilar = (p: Puesto) => { clearTimeout(plazos.get(p)); plazos.set(p, setTimeout(() => { if (!p.trafico.size) void p.lector.parar() }, GRACIA).unref()) }
  const verDetalle = (p: Puesto): Detalle => { p.link?.refrescar(); return detalle(p) }
  const servidor = createServer((req, res) => {
    void atender(req, res).catch((e: Error) => { if (!res.headersSent) json(res, 500, { codigo: 'interno', mensaje: e.message }); else res.end() })
  })

  async function atender(req: IncomingMessage, res: ServerResponse): Promise<void> {
    // Una página web abierta en esta máquina podría apuntar su dominio a 127.0.0.1: solo se acepta el nombre local.
    if (!LOCALES.has((req.headers.host ?? '').replace(/:\d+$/, ''))) return json(res, 403, { codigo: 'prohibido', mensaje: 'Solo local' })
    // Ni desde otra página: el navegador dice de dónde sale cada cambio.
    if (req.method !== 'GET' && req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) return json(res, 403, { codigo: 'prohibido', mensaje: 'Solo desde la consola' })
    if (!listo()) return json(res, 503, { codigo: 'arrancando', mensaje: 'El emulador está arrancando' })
    const { pathname } = new URL(req.url ?? '/', 'http://local')
    const [raiz, nombre, vista, ...resto] = pathname.split('/').filter(Boolean)
    const lee = req.method === 'GET'
    if (await rutas?.(pathname.split('/').filter(Boolean), req, res)) return
    if (raiz === 'estado' && !nombre && lee) {
      return json(res, 200, { memoriaMb: Math.round(process.memoryUsage.rss() / 1048576), plantas: Object.fromEntries([...puestos].map(([n, p]) => [n, p.puerto?.cuentas ?? null])) })
    }
    if (raiz === 'lugares' && !nombre && lee) {
      return json(res, 200, { lugares: [...puestos].map(([n, p]) => ({ nombre: n, escena: p.config.escena, elegida: p.elegida, combinaciones: p.opciones() })), real: real && await real.visto() } satisfies Lugares)
    }
    if (raiz !== 'plantas' && lee && await servirConsola(pathname, req, res)) return
    if (raiz !== 'plantas' || resto.length) return json(res, 404, { codigo: 'no_existe', mensaje: 'Ruta desconocida' })
    if (!nombre) {
      if (!lee) return json(res, 405, { codigo: 'metodo', mensaje: 'Solo GET' })
      return json(res, 200, [...puestos].map(([n, p]) => ({ nombre: n, modelo: p.operacion.planta.config.modelo, perfil: p.perfil.id, puerto: p.puerto?.opciones.ruta ?? null, ...estadoDe(p) })))
    }
    if (nombre === 'real' && real) return delReal(real, vista, req, res)
    const p = puestos.get(nombre)
    if (!p) return json(res, 404, { codigo: 'no_existe', mensaje: `No hay planta ${nombre}` })
    if (!vista && req.method === 'POST') {
      const entrada = Entrada.safeParse(await cuerpo(req))
      if (!entrada.success) return json(res, 400, { codigo: 'entrada', mensaje: entrada.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') })
      const { hora, combinacion, cable, internet, codigos, radio, ...ajustes } = entrada.data
      if (internet !== undefined && !p.salida) return json(res, 409, { codigo: 'sin_salida', mensaje: 'El Link de esta planta no sale a internet por el emulador' })
      try {
        if (combinacion !== undefined) {
          const cambio = p.elegir(combinacion)
          avisar(p)
          await Promise.race([cambio, new Promise((ok) => setTimeout(ok, PACIENCIA).unref())])
          void cambio.then(() => avisar(p), () => avisar(p))
        }
        if (cable) await p.ajustarCable(cable)
        if (codigos) p.provocar(codigos)
        if (radio) await p.ajustarRadio(radio)
        if (ajustes.modo && !p.config.inversor.gemelo) throw new RangeError('A este inversor no se le cambia el modo')
        if (internet !== undefined) p.salida!.cortar(!internet)
        await p.operacion.ajustarSinParar({ ...ajustes, ...(hora === undefined ? {} : { hora: hora === null ? null : Date.parse(hora) / 1000 }) })
      } catch (e) { if (e instanceof RangeError) return json(res, 400, { codigo: 'entrada', mensaje: e.message }); throw e }
      json(res, 200, estadoDe(p))
      return avisar(p)
    }
    if (vista === 'lector' && req.method === 'POST') {
      const entrada = Preguntar.safeParse(await cuerpo(req))
      if (!entrada.success || !p.puerto) return json(res, 400, { codigo: 'entrada', mensaje: 'Falta «activo»' })
      const fallo = entrada.data.activo ? await p.preguntar() : await p.lector.parar()
      if (entrada.data.activo) vigilar(p)
      avisar(p)
      return fallo ? json(res, 409, { codigo: 'ocupado', mensaje: fallo }) : json(res, 200, { activo: p.lector.activo })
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

  /** El inversor de verdad se mira por la ventana de su Link. Aquí no hay forma de mandarle nada ni de abrir su puerto. */
  async function delReal(r: Real, vista: string | undefined, req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.method !== 'GET') return json(res, 405, { codigo: 'solo_lectura', mensaje: 'El inversor real solo se mira' })
    if (vista === 'vivo') return r.vivo(req, res)
    if (vista === 'dia') return json(res, 200, r.diario.dia())
    if (vista !== undefined && vista !== 'perfil') return json(res, 404, { codigo: 'no_existe', mensaje: 'Ruta desconocida' })
    const x = await r.pedir(vista ? '/perfil' : '/estado')
    return x ? json(res, 200, x) : json(res, 404, { codigo: 'sin_link', mensaje: vista ? 'Aún no se ha reconocido ningún inversor' : 'No hay ningún Link leyendo un inversor real' })
  }

  function vivo(p: Puesto, req: IncomingMessage, res: ServerResponse): void {
    const c = canal(req, res)
    let cola: Trafico[] = []
    let pronto: NodeJS.Timeout | undefined
    const soltar = () => { pronto = undefined; if (cola.length && !c.lleno()) { c.manda('trafico', cola); cola = [] } }
    const oir = (t: Trafico) => { cola.push(t); if (cola.length > 200) cola.shift(); pronto ??= setTimeout(soltar, JUNTAR) }
    const mandar = () => {
      if (c.lleno()) return
      dicho = Date.now()
      p.operacion.tic() // con el tiempo acelerado, medio segundo de retraso son muchos minutos
      c.manda('detalle', verDetalle(p))
    }
    let dicho = 0
    p.trafico.add(oir)
    let grupo = miradas.get(p)
    if (!grupo) miradas.set(p, grupo = new Set())
    grupo.add(mandar)
    p.alCambiar = () => avisar(p)
    mandar()
    // A velocidad normal casi nada cambia de un segundo al siguiente.
    const reloj = setInterval(() => { if (p.operacion.velocidad > 60 || Date.now() - dicho > 950) mandar() }, 500)
    const fin = () => {
      clearInterval(reloj); clearTimeout(pronto); p.trafico.delete(oir); grupo.delete(mandar)
      if (!p.trafico.size) vigilar(p)
    }
    req.on('close', fin)
    res.on('close', fin)
  }
  return servidor
}

export function json(res: ServerResponse, codigo: number, x: unknown): void {
  const texto = JSON.stringify(x), cabeza = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
  // Un perfil son 50 KB; comprimido, seis.
  if (texto.length > 2000 && acepta(res.req)) res.writeHead(codigo, { ...cabeza, 'content-encoding': 'gzip' }).end(gzipSync(texto, { level: 3 }))
  else res.writeHead(codigo, cabeza).end(texto)
}

export async function cuerpo(req: IncomingMessage): Promise<unknown> {
  let s = ''
  for await (const d of req) { s += d; if (s.length > 10_000) return null }
  try { return JSON.parse(s) } catch { return null }
}
