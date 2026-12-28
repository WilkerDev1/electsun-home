import { Duplex } from 'node:stream'
import { setTimeout as dormir } from 'node:timers/promises'
import { Message, type MessageBus, systemBus, Variant } from '@jellybrick/dbus-next'
import { EscrituraBloqueada, exigirLectura } from './bloqueo.ts'
import { hex } from './trama.ts'
import { cablear, type OpcionesCable, type Transporte } from './transporte.ts'

/**
 * Bluetooth de bajo consumo por BlueZ, para inversores que se anuncian solos (WeCo XTS y sus gemelos de Senergy).
 * Nunca empareja. Va aparte del índice del paquete: solo lo carga quien lo pide.
 */

const norma = (x: string) => `0000${x}-0000-1000-8000-00805f9b34fb`
/**
 * Por donde se habla: se pregunta en FF11 y se contesta en FF12, dentro de FF10, con la trama Modbus RTU de siempre. Siempre
 * el UUID entero: el inversor tiene otro servicio (02f00000-…-fe00, por la forma el que cambia el firmware del chip) cuyas
 * características también acaban en FF00-FF05 y también se dejan escribir. Ahí no se escribe ni se suscribe nunca.
 */
export const SERVICIO = norma('ff10'), PREGUNTAR = norma('ff11'), CONTESTAR = norma('ff12')
/** Cómo se anuncia el propio inversor. Su módulo Wi-Fi y su batería también se anuncian, con otro nombre: a esos no se va si no se piden. */
export const NOMBRE_INVERSOR = /^BLE[0-9A-Z]{6}$/

/** `radio`: el Bluetooth de esta máquina. `no_se_oye`: lejos, apagado u ocupado con otro. `ocupado`: ya hay una conexión desde aquí. */
export type FalloBluetooth = 'radio' | 'no_se_oye' | 'varios' | 'ocupado' | 'no_conecta' | 'servicios' | 'otro'
export class ErrorBluetooth extends Error {
  override name = 'ErrorBluetooth'
  readonly fallo: FalloBluetooth
  constructor(mensaje: string, fallo: FalloBluetooth = 'otro') { super(mensaje); this.fallo = fallo }
}

export interface Cercano { ruta: string; nombre: string; rssi: number }
export interface Caracteristica { uuid: string; permisos: string[]; descriptores: string[] }
export interface Servicio { uuid: string; caracteristicas: Caracteristica[] }
export interface Mirada { nombre: string; servicios: Servicio[]; emparejado: boolean }

export type Propiedades = Record<string, Variant>
export type Objetos = Record<string, Record<string, Propiedades>>
const APARATO = 'org.bluez.Device1', RADIO = 'org.bluez.Adapter1', GATT = 'org.bluez.Gatt'

/** `0000ff10-0000-1000-8000-00805f9b34fb` → `FF10`, para enseñarlo. Los que no son de la norma se dejan enteros. */
export const uuidCorto = (u: string) => /^0000([0-9a-f]{4})-0000-1000-8000-00805f9b34fb$/i.exec(u)?.[1]?.toUpperCase() ?? u.toLowerCase()

/** La única característica con ese UUID entero, dentro del FF10 de ese aparato y que admite lo que se le va a pedir. Si no, no hay. */
export function puntoDe(objetos: Objetos, aparato: string, uuid: string, permisos: readonly string[]): string | null {
  const suyos = Object.entries(objetos).filter(([, i]) => {
    const c = i[GATT + 'Characteristic1'], s = objetos[valor<string>(c, 'Service') ?? '']?.[GATT + 'Service1']
    return valor<string>(c, 'UUID') === uuid && valor<string>(s, 'UUID') === SERVICIO && valor<string>(s, 'Device') === aparato
  })
  const [ruta, i] = suyos.length === 1 ? suyos[0]! : []
  return ruta && permisos.some((p) => valor<string[]>(i![GATT + 'Characteristic1'], 'Flags')?.includes(p)) ? ruta : null
}

export interface OpcionesBluetooth {
  /** Nombre exacto. Sin él, solo vale un inversor, y solo si hay uno. */
  nombre?: string
  senal?: AbortSignal
  buscarMs?: number
  conectarMs?: number
  /** Lo que se le deja respirar tras conectar. */
  reposoMs?: number
  alPaso?: (t: string) => void
  /** Se le ha oído, con esta señal. BlueZ solo la da de los anuncios: una vez conectado no hay otra. */
  alOir?: (dbm: number) => void
  /** Desde este momento está ocupado. */
  alConectar?: () => void
  /** Ya está suelto: cuánto ha estado conectado y cuánto se esperó antes, con el inversor todavía libre. Si no llegó a conectar, no se llama. */
  alSoltar?: (conectadoMs: number, esperaMs: number) => void
}

/** Todo lo que se le pide a BlueZ pasa por aquí. Cada llamada tiene su plazo: ninguna se queda esperando para siempre. */
class Bluez {
  readonly #bus: MessageBus
  #caido: Error | null = null
  readonly #cambios = new Set<(ruta: string, interfaz: string, p: Propiedades) => void>()
  constructor() {
    this.#bus = systemBus()
    this.#bus.on('error', (e: Error) => { this.#caido = e })
    this.#bus.on('message', (m: Message) => {
      if (m.member === 'PropertiesChanged' && m.path) for (const f of this.#cambios) f(m.path, m.body[0] as string, m.body[1] as Propiedades)
    })
  }
  async pedir(path: string, iface: string, member: string, signature = '', body: unknown[] = [], ms = 5000, destination = 'org.bluez'): Promise<unknown[]> {
    if (this.#caido) throw new ErrorBluetooth(`No hay Bluetooth en esta máquina: ${this.#caido.message}`, 'radio')
    const plazo = new AbortController()
    try {
      const r = await Promise.race([
        this.#bus.call(new Message({ destination, path, interface: iface, member, signature, body })),
        dormir(ms, null, { signal: plazo.signal }).then(() => { throw new ErrorBluetooth(`${member}: sin respuesta en ${Math.round(ms / 1000)} s`) }),
      ])
      return (r?.body ?? []) as unknown[]
    } catch (e) {
      if (e instanceof ErrorBluetooth) throw e
      throw new ErrorBluetooth(`${member}: ${(e as Error).message || (e as { type?: string }).type || 'falló'}`)
    } finally { plazo.abort() }
  }
  async objetos(): Promise<Objetos> { return (await this.pedir('/', 'org.freedesktop.DBus.ObjectManager', 'GetManagedObjects'))[0] as Objetos }
  async leer(ruta: string, interfaz: string, nombre: string): Promise<unknown> {
    return ((await this.pedir(ruta, 'org.freedesktop.DBus.Properties', 'Get', 'ss', [interfaz, nombre]))[0] as Variant).value
  }
  async oirCambios(ruta: string, f: (interfaz: string, p: Propiedades, de: string) => void): Promise<() => void> {
    const regla = `type='signal',sender='org.bluez',interface='org.freedesktop.DBus.Properties',member='PropertiesChanged',path_namespace='${ruta}'`
    await this.pedir('/org/freedesktop/DBus', 'org.freedesktop.DBus', 'AddMatch', 's', [regla], 5000, 'org.freedesktop.DBus')
    const oyente = (de: string, interfaz: string, p: Propiedades) => { if (de === ruta || de.startsWith(ruta + '/')) f(interfaz, p, de) }
    this.#cambios.add(oyente)
    return () => { this.#cambios.delete(oyente) }
  }
  cerrar() { this.#bus.disconnect() }
}

const valor = <T>(p: Propiedades | undefined, k: string) => p?.[k]?.value as T | undefined

async function esperarA(ms: number, senal: AbortSignal | undefined, cumple: () => Promise<boolean> | boolean): Promise<boolean> {
  for (const fin = Date.now() + ms; ;) {
    senal?.throwIfAborted()
    if (await cumple()) return true
    if (Date.now() >= fin) return false
    await dormir(200)
  }
}

/** Escucha los anuncios y devuelve los que se oyen AHORA. BlueZ recuerda aparatos viejos: sin señal no cuentan. */
async function cercanos(b: Bluez, o: OpcionesBluetooth): Promise<Cercano[]> {
  const radio = Object.entries(await b.objetos()).find(([, i]) => i[RADIO])
  if (!radio) throw new ErrorBluetooth('Esta máquina no tiene Bluetooth.', 'radio')
  if (!valor<boolean>(radio[1][RADIO], 'Powered')) throw new ErrorBluetooth('El Bluetooth está apagado. Enciéndelo y repite.', 'radio')
  const vistos = new Map<string, Cercano>()
  const mirar = async () => {
    for (const [ruta, i] of Object.entries(await b.objetos())) {
      const p = i[APARATO], nombre = valor<string>(p, 'Name'), rssi = valor<number>(p, 'RSSI')
      if (nombre && rssi !== undefined && ruta.startsWith(radio[0] + '/')) vistos.set(ruta, { ruta, nombre, rssi })
    }
  }
  await b.pedir(radio[0], RADIO, 'SetDiscoveryFilter', 'a{sv}', [{ Transport: new Variant('s', 'le') }])
  await b.pedir(radio[0], RADIO, 'StartDiscovery')
  try {
    // Con nombre se para al verlo. Sin él se le da un rato más, por si hay otro inversor.
    let desde = 0
    await esperarA(o.buscarMs ?? 15_000, o.senal, async () => {
      await mirar()
      const nombres = [...vistos.values()].map((x) => x.nombre)
      if (o.nombre !== undefined) return nombres.includes(o.nombre)
      if (nombres.some((x) => NOMBRE_INVERSOR.test(x))) desde ||= Date.now()
      return desde > 0 && Date.now() - desde >= 3000
    })
  } finally { await b.pedir(radio[0], RADIO, 'StopDiscovery').catch(() => {}) }
  return [...vistos.values()].sort((x, y) => y.rssi - x.rssi)
}

export function elegir(vistos: readonly Cercano[], nombre?: string): Cercano {
  const suyos = vistos.filter((x) => (nombre === undefined ? NOMBRE_INVERSOR.test(x.nombre) : x.nombre === nombre))
  if (!suyos.length) throw new ErrorBluetooth(nombre === undefined ? 'No se oye ningún inversor (nombre «BLE» y seis más). Acércate y repite.' : 'No se oye ningún aparato con ese nombre. Acércate y repite.', 'no_se_oye')
  if (suyos.length > 1) throw new ErrorBluetooth(`Se oyen ${suyos.length} inversores. Di cuál, con su nombre: ${suyos.map((x) => x.nombre).join(', ')}`, 'varios')
  return suyos[0]!
}

interface Conectado { b: Bluez; ruta: string; nombre: string; servicios: Servicio[]; objetos: Objetos }

/** Conecta, hace lo suyo y suelta SIEMPRE: la conexión es de BlueZ y no se cierra sola aunque el programa acabe. */
async function conConexion<T>(o: OpcionesBluetooth, hacer: (x: Conectado) => Promise<T>): Promise<T> {
  const b = new Bluez()
  try {
    o.alPaso?.('Buscando el inversor por Bluetooth')
    const { ruta, nombre, rssi } = elegir(await cercanos(b, o), o.nombre)
    o.alOir?.(rssi)
    if (await b.leer(ruta, APARATO, 'Connected')) throw new ErrorBluetooth('Ya hay una conexión con él desde esta máquina. Ciérrala y repite: solo una a la vez.', 'ocupado')
    const emparejado = await b.leer(ruta, APARATO, 'Paired')
    o.senal?.throwIfAborted()
    const soltar = async () => {
      await b.pedir(ruta, APARATO, 'Disconnect').catch(() => {})
      if (!(await esperarA(5000, undefined, async () => !(await b.leer(ruta, APARATO, 'Connected').catch(() => false))))) throw new ErrorBluetooth('No se pudo cerrar la conexión. Apaga y enciende el Bluetooth de esta máquina.')
    }
    // Desde que se pide conectar hasta que conecta pueden pasar muchos segundos, y en ellos el inversor sigue libre: no cuentan como ocupado.
    const t0 = Date.now()
    let desde = 0, conectado = 0, espera = 0
    const sube = () => { if (!desde) { desde = Date.now(); espera = desde - t0 - conectado; o.alConectar?.() } }
    const baja = () => { if (desde) { conectado += Date.now() - desde; desde = 0 } }
    const quitar = await b.oirCambios(ruta, (interfaz, p, de) => { if (de === ruta && interfaz === APARATO && p.Connected) (p.Connected.value ? sube : baja)() })
    try {
      o.alPaso?.('Conectando')
      const conectar = () => b.pedir(ruta, APARATO, 'Connect', '', [], o.conectarMs ?? 20_000).then(sube)
      await conectar().catch(async (e: Error) => {
        // Un segundo intento y ya: a veces el primero se cancela solo.
        await b.pedir(ruta, APARATO, 'Disconnect').catch(() => {})
        await dormir(o.reposoMs ?? 1000)
        o.senal?.throwIfAborted()
        o.alPaso?.(`${e.message}. Otra vez`)
        await conectar().catch((x: Error) => { throw new ErrorBluetooth(x.message, 'no_conecta') })
      })
      if (!(await esperarA(o.conectarMs ?? 20_000, o.senal, async () => Boolean(await b.leer(ruta, APARATO, 'ServicesResolved'))))) throw new ErrorBluetooth('Conecta, pero no enseña sus servicios.', 'servicios')
      const objetos = await b.objetos()
      return await hacer({ b, ruta, nombre, objetos, servicios: serviciosDe(objetos, ruta) })
    } finally {
      const ahora = await b.leer(ruta, APARATO, 'Paired').catch(() => emparejado)
      await soltar()
      baja()
      quitar()
      if (conectado) o.alSoltar?.(conectado, espera)
      if (ahora && !emparejado) o.alPaso?.('OJO: el inversor pidió emparejarse y esta máquina lo aceptó.')
    }
  } finally { b.cerrar() }
}

function serviciosDe(objetos: Objetos, aparato: string): Servicio[] {
  const de = (tipo: string, clave: string, padre: string) => Object.entries(objetos).filter(([, i]) => valor<string>(i[GATT + tipo], clave) === padre).sort(([a], [b]) => a.localeCompare(b))
  const uuid = (i: Record<string, Propiedades>, tipo: string) => uuidCorto(valor<string>(i[GATT + tipo], 'UUID') ?? '')
  return de('Service1', 'Device', aparato).map(([s, i]) => ({
    uuid: uuid(i, 'Service1'),
    caracteristicas: de('Characteristic1', 'Service', s).map(([c, j]) => ({
      uuid: uuid(j, 'Characteristic1'), permisos: valor<string[]>(j[GATT + 'Characteristic1'], 'Flags') ?? [],
      descriptores: de('Descriptor1', 'Characteristic', c).map(([, k]) => uuid(k, 'Descriptor1')),
    })),
  }))
}

/** Conecta, apunta qué servicios y características hay, y suelta. No lee, no escribe y no activa avisos en ninguna. */
export const mirarBluetooth = (o: OpcionesBluetooth = {}): Promise<Mirada> =>
  conConexion(o, async ({ nombre, servicios, b, ruta }) => ({ nombre, servicios, emparejado: Boolean(await b.leer(ruta, APARATO, 'Paired')) }))

/** Lo único que puede salir al aire: una lectura con función 03, entera y con su CRC. Es el bloqueo del cable, y uno más estrecho encima. */
export function exigirLecturaBluetooth(trama: Uint8Array): void {
  // Por aquí solo hablan los de Senergy: valen también las zonas vedadas de su familia.
  exigirLectura(trama, ['rtu'], { id: 'senergy' })
  if (trama[1] !== 3) throw new EscrituraBloqueada(`Bloqueado: por Bluetooth solo se lee con la función 03. Trama: ${hex(trama)}`)
}

/** Abre el paso de preguntas y respuestas, y lo cierra todo al terminar, también si algo falla. */
export function conBluetooth<T>(o: OpcionesBluetooth & OpcionesCable, usar: (t: Transporte, nombre: string) => Promise<T>): Promise<T> {
  return conConexion(o, async ({ b, ruta, nombre, servicios, objetos }) => {
    const preguntar = puntoDe(objetos, ruta, PREGUNTAR, ['write', 'write-without-response']), contestar = puntoDe(objetos, ruta, CONTESTAR, ['notify', 'indicate'])
    if (!preguntar || !contestar) throw new ErrorBluetooth(`No tiene FF11 y FF12 dentro de FF10, como sus gemelos. No pruebo a ciegas en otro sitio. Tiene: ${servicios.map((s) => s.uuid).join(', ') || 'nada'}.`, 'servicios')
    const type = valor<string[]>(objetos[preguntar]![GATT + 'Characteristic1'], 'Flags')!.includes('write') ? 'request' : 'command'
    const flujo = new Duplex({
      read() {},
      write(trozo: Buffer, _, listo) {
        const trama = Buffer.from(trozo)
        try { exigirLecturaBluetooth(trama) } catch (e) { listo(e as Error); return }
        b.pedir(preguntar, GATT + 'Characteristic1', 'WriteValue', 'aya{sv}', [trama, { type: new Variant('s', type) }]).then(() => listo(), listo)
      },
    })
    const quitar = await b.oirCambios(ruta, (interfaz, p, de) => {
      if (de === contestar && interfaz === GATT + 'Characteristic1' && p.Value && !flujo.destroyed) flujo.push(Buffer.from(p.Value.value as Uint8Array))
      if (de === ruta && interfaz === APARATO && p.Connected?.value === false) flujo.destroy()
    })
    const t = cablear('bluetooth', flujo, null, ['rtu'], { ...(o.grabador && { grabador: o.grabador }), ...(o.mirar && { mirar: o.mirar }) })
    // Al cortar no se espera a la respuesta que falta: se cierra el paso y se suelta.
    const cortar = () => { flujo.destroy() }
    o.senal?.addEventListener('abort', cortar, { once: true })
    try {
      await b.pedir(contestar, GATT + 'Characteristic1', 'StartNotify')
      await dormir(o.reposoMs ?? 2500, null, o.senal && { signal: o.senal })
      const r = await usar(t, nombre)
      o.senal?.throwIfAborted()
      return r
    } finally {
      o.senal?.removeEventListener('abort', cortar)
      await b.pedir(contestar, GATT + 'Characteristic1', 'StopNotify').catch(() => {})
      quitar()
      await t.cerrar()
    }
  })
}
