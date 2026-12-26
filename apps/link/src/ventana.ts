/**
 * Una ventana para mirar el Link desde esta misma máquina: qué hace, qué lee y cada trama que pasa. La usa la consola del emulador
 * para enseñar un inversor real igual que uno emulado. Solo contesta preguntas: aquí no hay nada que cambie el Link ni el inversor.
 */
import type { FaseLink, MsgEvento, MsgTelemetria, Perfil } from '@electsun/contratos'
import type { TramaVista } from '@electsun/modbus'
import { createServer, type Server, type ServerResponse } from 'node:http'
import type { VistaEnlace } from './enlace.ts'
import type { EquipoLeido } from './inversor.ts'
import type { VistaMaquina } from './maquina.ts'

export type Fase = FaseLink

export interface Vista {
  v: 1
  ts: string
  origen: MsgTelemetria['origen']
  link: string
  version: string
  fase: Fase
  /** Desde cuándo está en esa fase. */
  desde: string
  /** Lo último que dijo del inversor o del cable, en palabras. */
  dice: string | null
  adaptador: { ruta: string; chip: string | null } | null
  /**
   * El último que contestó, también mientras se vuelve a buscar: `visto` dice de cuándo es lo suyo y `fase`, si sigue ahí.
   * La serie, solo con sus cuatro últimas cifras.
   */
  equipo: (EquipoLeido & { visto: string }) | null
  /** Solo en familias que comparten mapa: el modelo exacto, o `null` si no consta, y cómo contarlo («WeCo, modelo sin confirmar»). */
  modelo?: { exacto: string | null; texto: string }
  /** Mientras busca: lo que va a probar, por orden, y por cuál va (`lista[van]`). `id` null: la trama de Luxpower, que no necesita dirección. */
  busqueda?: { van: number; lista: { baudios: number; id: number | null }[] } | null
  ritmoS: number
  servidor: { conectado: boolean; enCola: number }
  /** Vueltas de lectura desde que arrancó. */
  vueltas: { buenas: number; mudas: number; mezcladas: number }
  ultima: { ts: string; ms: number; fallidas: string[]; ausentes: string[] } | null
  /** Lo último que se sabe de cada métrica, con su hora. Lo que no se ha leído no está. */
  valores: Record<string, { valor: MsgTelemetria['valores'][string]; ts: string }>
  /** Lo que sigue activo. */
  avisos: Omit<MsgEvento, 'v'>[]
  /** Cómo va la conversación con el inversor. */
  enlace?: VistaEnlace
  /** La máquina donde corre el Link. */
  maquina?: VistaMaquina
}

const LOCALES = new Set(['127.0.0.1', 'localhost', '[::1]'])
/** Lo que se espera a juntar tramas antes de mandarlas. */
const JUNTAR = 40
const LLENO = 1_000_000

export class Ventana {
  readonly #servidor: Server
  readonly #miran = new Set<ServerResponse>()
  #tramas: TramaVista[] = []
  #pronto: NodeJS.Timeout | undefined
  #cambio = false
  readonly #vista: () => Vista

  constructor(o: { vista: () => Vista; perfil: () => Perfil | null }) {
    this.#vista = o.vista
    const json = (res: ServerResponse, estado: number, x: unknown) => { res.writeHead(estado, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(x)) }
    this.#servidor = createServer((req, res) => {
      // Una web podría apuntar su dominio a esta máquina: solo se acepta el nombre local.
      if (!LOCALES.has((req.headers.host ?? '').replace(/:\d+$/, ''))) return json(res, 403, { codigo: 'prohibido', mensaje: 'Solo local' })
      if (req.method !== 'GET') return json(res, 405, { codigo: 'metodo', mensaje: 'Aquí solo se mira' })
      if (req.url === '/estado') return json(res, 200, o.vista())
      if (req.url === '/perfil') { const p = o.perfil(); return p ? json(res, 200, p) : json(res, 404, { codigo: 'no_existe', mensaje: 'Aún no se ha reconocido ningún inversor' }) }
      if (req.url !== '/vivo') return json(res, 404, { codigo: 'no_existe', mensaje: 'Ruta desconocida' })
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' })
      this.#miran.add(res)
      res.on('close', () => this.#miran.delete(res))
      res.write(`event: estado\ndata: ${JSON.stringify(o.vista())}\n\n`)
    })
  }

  /** `0`: el que haya libre. Devuelve el puerto. */
  abrir(puerto: number): Promise<number> {
    return new Promise((ok, no) => {
      this.#servidor.once('error', no)
      this.#servidor.listen(puerto, '127.0.0.1', () => { this.#servidor.off('error', no); ok((this.#servidor.address() as { port: number }).port) })
    })
  }
  /** Sin nadie mirando no se arma nada. */
  trama(t: TramaVista) { if (this.#miran.size) { this.#tramas.push(t); this.#luego() } }
  cambio() { if (this.#miran.size) { this.#cambio = true; this.#luego() } }
  #luego() { this.#pronto ??= setTimeout(() => this.#soltar(), JUNTAR) }
  #soltar() {
    this.#pronto = undefined
    const texto = (this.#tramas.length ? `event: trafico\ndata: ${JSON.stringify(this.#tramas)}\n\n` : '')
      + (this.#cambio ? `event: estado\ndata: ${JSON.stringify(this.#vista())}\n\n` : '')
    this.#tramas = []
    this.#cambio = false
    // Quien no da abasto se salta este envío; el siguiente trae el estado entero.
    for (const r of this.#miran) if (r.writableLength < LLENO) r.write(texto)
  }
  cerrar(): Promise<void> {
    clearTimeout(this.#pronto)
    return new Promise((ok) => { this.#servidor.close(() => ok()); this.#servidor.closeAllConnections() })
  }
}
