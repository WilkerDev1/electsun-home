import { MsgOrden, tema } from '@electsun/contratos'
import mqtt, { type MqttClient } from 'mqtt'
import { Cola, type Pendiente } from './cola.ts'
import type { Identidad } from './identidad.ts'

export interface OpcionesServidor {
  /** Nulo: este Link no tiene servidor. Nada sale y nada se guarda. */
  url: string | null; identidad: Identidad; cola: Cola; estado: () => object; alOrdenar: (o: MsgOrden) => void; aviso: (t: string) => void
  alConectar: () => void
  /** Conectado y con lo atrasado ya entregado. */
  alDia: () => void
}

/**
 * La mitad del Link que habla con el servidor. Nada se da por entregado sin su acuse (QoS 1): lo que no
 * llegue a confirmarse va al disco. Puede llegar repetido, y el servidor ya descarta repetidos.
 */
export class Servidor {
  readonly #o: OpcionesServidor
  readonly #cliente: MqttClient | null
  /** Publicaciones sin acuse todavía; al cortarse la conexión se dan por no entregadas. */
  readonly #pendientes = new Set<(ok: boolean) => void>()
  readonly #enviando = new Set<Promise<void>>()
  #vaciando = false
  #discoMal = false
  #vistas = new Set<string>()

  constructor(o: OpcionesServidor) {
    this.#o = o
    const { linkId, clave } = o.identidad
    if (o.url === null) { this.#cliente = null; return }
    const cliente = this.#cliente = mqtt.connect(o.url, {
      clientId: linkId, username: linkId, password: clave, clean: true, keepalive: 15, reconnectPeriod: 3000, connectTimeout: 10_000, queueQoSZero: false,
      // El primer intento suele llegar antes que el alta: que lo rechacen no es motivo para rendirse.
      reconnectOnConnackError: true, will: this.#voluntad(),
    })
    cliente.on('connect', () => {
      // Hasta que el servidor acusa la suscripción, una orden se perdería: antes de eso no se dice «en línea».
      cliente.subscribe(tema(linkId, 'orden'), { qos: 1 }, (e) => {
        if (!cliente.connected) return
        if (e) o.aviso(`No pude suscribirme a las órdenes: ${e.message}`)
        this.anunciarEstado()
        o.alConectar()
        void this.#vaciar().then(() => o.alDia())
      })
    })
    cliente.on('close', () => {
      cliente.options.will = this.#voluntad()
      this.#soltar()
    })
    let ultimo = ''
    cliente.on('error', (e) => { if (e.message !== ultimo) o.aviso(`MQTT: ${(ultimo = e.message)}`) })
    cliente.on('message', (_, carga) => this.#orden(carga.toString()))
  }
  get conectado() { return this.#cliente?.connected ?? false }
  #soltar() { for (const f of this.#pendientes) f(false) }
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

  /** Verdadero solo si el servidor lo confirmó. */
  #publicar(canal: Parameters<typeof tema>[1], carga: string, retain = false): Promise<boolean> {
    const cliente = this.#cliente
    if (!cliente?.connected) return Promise.resolve(false)
    return new Promise((ok) => {
      const fin = (entregado: boolean) => { clearTimeout(reloj); this.#pendientes.delete(fin); ok(entregado) }
      const reloj = setTimeout(fin, 15_000, false)
      this.#pendientes.add(fin)
      cliente.publish(tema(this.#o.identidad.linkId, canal), carga, { qos: 1, retain }, (e) => fin(!e))
    })
  }

  anunciarEstado() { void this.#publicar('estado', JSON.stringify(this.#o.estado()), true) }
  anunciarEquipo(m: object) { void this.#publicar('equipo', JSON.stringify(m), true) }
  /** Se vuelve a contar algo ya contado: si no sale ahora, no se guarda. */
  repetir(canal: 'evento', m: object) { if (this.conectado && !this.#o.cola.largo) void this.#publicar(canal, JSON.stringify(m)) }

  /** No se espera el acuse: el inversor no para por el servidor. */
  telemetria(m: object) {
    const carga = JSON.stringify(m)
    const envio = this.#publicar('telemetria', carga).then((ok) => { if (ok) void this.#vaciar(); else this.#guardar({ canal: 'telemetria', carga }) })
    this.#enviando.add(envio)
    void envio.then(() => this.#enviando.delete(envio))
  }
  async importante(canal: 'evento' | 'respuesta', m: object) {
    const carga = JSON.stringify(m)
    // Si aún hay atrasados, se pone a la cola para no adelantarlos.
    if (this.#o.cola.largo || !(await this.#publicar(canal, carga))) this.#guardar({ canal, carga })
    void this.#vaciar()
  }
  /** Un disco lleno o roto no puede tumbar al Link: se dice una vez, se pierde ese mensaje y se sigue leyendo. */
  #guardar(p: Pendiente) {
    if (!this.#cliente) return
    try { this.#o.cola.meter(p); this.#discoMal = false } catch (e) {
      if (!this.#discoMal) this.#o.aviso(`No puedo guardar en el disco: ${(e as Error).message}. Lo que no llegue al servidor se pierde.`)
      this.#discoMal = true
    }
  }
  async #vaciar() {
    if (this.#vaciando || !this.conectado || !this.#o.cola.largo) return
    this.#vaciando = true
    try {
      const n = this.#o.cola.largo
      if (await this.#o.cola.vaciar((p: Pendiente) => this.#publicar(p.canal, p.carga))) { this.#o.aviso(`Reenviados ${n} mensajes guardados.`); this.anunciarEstado() }
    } catch (e) { this.#o.aviso(`No puedo leer lo guardado: ${(e as Error).message}`) } finally { this.#vaciando = false }
  }

  async cerrar() {
    if (this.conectado) await this.#publicar('estado', JSON.stringify({ v: 1, ts: new Date().toISOString(), enLinea: false }), true)
    this.#cliente?.end(true)
    this.#soltar()
    await Promise.all(this.#enviando)
  }
}
