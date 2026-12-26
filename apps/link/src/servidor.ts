import { once } from 'node:events'
import { MsgOrden, tema } from '@electsun/contratos'
import mqtt, { type MqttClient } from 'mqtt'
import { Cola, type Pendiente } from './cola.ts'
import type { Identidad } from './identidad.ts'

export interface OpcionesServidor { url: string; identidad: Identidad; cola: Cola; estado: () => object; alOrdenar: (o: MsgOrden) => void; alConectar: () => void; aviso: (t: string) => void }

/** Con QoS 0 no hay acuse: si la red muere en silencio, lo de este rato pudo perderse y se vuelve a mandar. */
const DUDA_MS = 25_000

/** La mitad del Link que habla con el servidor. Lo que no se puede entregar va al disco. */
export class Servidor {
  readonly #o: OpcionesServidor
  readonly #cliente: MqttClient
  #recientes: { t: number; carga: string }[] = []
  #vaciando = false
  #vistas = new Set<string>()
  #cerrando = false

  constructor(o: OpcionesServidor) {
    this.#o = o
    const { linkId, clave } = o.identidad
    this.#cliente = mqtt.connect(o.url, {
      clientId: linkId, username: linkId, password: clave, clean: true, keepalive: 15, reconnectPeriod: 3000, connectTimeout: 10_000, queueQoSZero: false,
      // El primer intento suele llegar antes que el alta: que lo rechacen no es motivo para rendirse.
      reconnectOnConnackError: true, will: this.#voluntad(),
    })
    this.#cliente.on('connect', () => {
      this.#cliente.subscribe(tema(linkId, 'orden'), { qos: 1 }, (e) => { if (e) o.aviso(`No pude suscribirme a las órdenes: ${e.message}`) })
      this.anunciarEstado()
      o.alConectar()
      void this.#vaciar()
    })
    this.#cliente.on('close', () => {
      this.#cliente.options.will = this.#voluntad()
      if (!this.#cerrando) for (const r of this.#recientes.splice(0)) if (Date.now() - r.t < DUDA_MS) o.cola.meter({ canal: 'telemetria', carga: r.carga })
    })
    let ultimo = ''
    this.#cliente.on('error', (e) => { if (e.message !== ultimo) o.aviso(`MQTT: ${(ultimo = e.message)}`) })
    this.#cliente.on('message', (_, carga) => this.#orden(carga.toString()))
  }
  get conectado() { return this.#cliente.connected }
  #voluntad() {
    return { topic: tema(this.#o.identidad.linkId, 'estado'), payload: Buffer.from(JSON.stringify({ v: 1, ts: new Date().toISOString(), enLinea: false })), qos: 1 as const, retain: true }
  }

  #orden(texto: string) {
    let orden: MsgOrden
    try { orden = MsgOrden.parse(JSON.parse(texto)) } catch { return this.#o.aviso('Llegó una orden que no entiendo. La ignoro.') }
    // Con QoS 1 una orden puede llegar dos veces.
    if (this.#vistas.has(orden.id)) return
    this.#vistas.add(orden.id)
    if (this.#vistas.size > 200) this.#vistas.delete(this.#vistas.values().next().value!)
    this.#o.alOrdenar(orden)
  }

  async #publicar(canal: Parameters<typeof tema>[1], carga: string, qos: 0 | 1, retain = false): Promise<boolean> {
    if (!this.conectado) return false
    let reloj: NodeJS.Timeout | undefined
    let caido: (() => void) | undefined
    try {
      return await Promise.race([
        this.#cliente.publishAsync(tema(this.#o.identidad.linkId, canal), carga, { qos, retain }).then(() => true, () => false),
        new Promise<boolean>((ok) => { reloj = setTimeout(() => ok(false), 15_000); this.#cliente.once('close', (caido = () => ok(false))) }),
      ])
    } finally { clearTimeout(reloj); if (caido) this.#cliente.off('close', caido) }
  }

  anunciarEstado() { void this.#publicar('estado', JSON.stringify(this.#o.estado()), 1, true) }
  anunciarEquipo(m: object) { void this.#publicar('equipo', JSON.stringify(m), 1, true) }

  /** En vivo va sin acuse; si no hay servidor, al disco. */
  async telemetria(m: object) {
    const carga = JSON.stringify(m)
    if (!(await this.#publicar('telemetria', carga, 0))) return this.#o.cola.meter({ canal: 'telemetria', carga })
    this.#recientes.push({ t: Date.now(), carga })
    this.#recientes = this.#recientes.filter((r) => Date.now() - r.t < DUDA_MS)
  }
  async importante(canal: 'evento' | 'respuesta', m: object) {
    const carga = JSON.stringify(m)
    // Si aún hay atrasados, se pone a la cola para no adelantarlos.
    if (this.#o.cola.largo || !(await this.#publicar(canal, carga, 1))) this.#o.cola.meter({ canal, carga })
    void this.#vaciar()
  }
  async #vaciar() {
    if (this.#vaciando || !this.conectado || !this.#o.cola.largo) return
    this.#vaciando = true
    try {
      const n = this.#o.cola.largo
      if (await this.#o.cola.vaciar((p: Pendiente) => this.#publicar(p.canal, p.carga, 1))) { this.#o.aviso(`Reenviados ${n} mensajes guardados.`); this.anunciarEstado() }
    } finally { this.#vaciando = false }
  }

  async cerrar() {
    this.#cerrando = true
    if (this.conectado) await this.#publicar('estado', JSON.stringify({ v: 1, ts: new Date().toISOString(), enLinea: false }), 1, true)
    this.#cliente.end(true)
    if (this.#cliente.connected) await once(this.#cliente, 'close').catch(() => {})
  }
}
