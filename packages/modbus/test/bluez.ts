import { type ChildProcess, spawn } from 'node:child_process'
import { once } from 'node:events'
import { duplexPair } from 'node:stream'
import { Message, type MessageBus, MessageType, sessionBus, Variant } from '@jellybrick/dbus-next'
import type { Esclavo } from './esclavo.ts'

/**
 * Un BlueZ de mentira en un D-Bus privado: esta máquina no puede anunciar un inversor falso por el aire sin permisos de
 * administrador. Prueba todo lo nuestro hasta la llamada a BlueZ; la radio, no.
 */
export interface AparatoFalso {
  nombre: string; rssi?: number
  /** servicio → característica → permisos */
  servicios?: Record<string, Record<string, string[]>>
  inversor?: Esclavo
  falla?: 'conectar' | 'una vez' | 'servicios' | 'cuelga'
  /** Corta la conexión al recibir la pregunta número N. */
  cortaEn?: number
  yaConectado?: boolean
  /** Lo que tarda en conectar y en soltar, como el de verdad. */
  tarda?: { conectar: number; soltar: number }
  /** Bytes por aviso. */
  trozo?: number
  /** Cambia lo que contesta. */
  estropea?: (r: Buffer) => Buffer
}
/** Los servicios que enseñó el equipo de verdad. El último es el que no se toca. */
export const OTRO = '02f00000-0000-0000-0000-00000000fe00'
const de = (x: string) => `02f00000-0000-0000-0000-00000000${x}`
export const REAL: Record<string, Record<string, string[]>> = {
  '1800': { '2A00': ['read', 'write'], '2A01': ['read', 'write'] },
  '1801': { '2A05': ['read', 'indicate'] },
  FF10: { FF12: ['read', 'notify'], FF11: ['read', 'write-without-response', 'write'] },
  [OTRO]: { [de('ff03')]: ['read'], [de('ff02')]: ['read', 'notify'], [de('ff00')]: ['read'], [de('ff01')]: ['write-without-response', 'write'], [de('ff04')]: ['read', 'write-without-response', 'write', 'notify'], [de('ff05')]: ['read', 'write-without-response', 'write'] },
}

const largo = (u: string) => (u.length === 4 ? `0000${u.toLowerCase()}-0000-1000-8000-00805f9b34fb` : u)
const HCI = '/org/bluez/hci0'

export class BluezFalso {
  readonly direccion: string
  /** Cada llamada que recibe, por orden: `Connect BLE000000`, `WriteValue BLE000000 FF10/FF11 0103…`. */
  llamadas: string[] = []
  encendido = true
  /**
   * Cada pregunta, como la ve el inversor: cuándo llega, cuánto hace de su última respuesta (`null` si aún no ha dado ninguna en esta
   * conexión) y si la anterior seguía sin contestar.
   */
  preguntas: { t: number; aire: number | null; pisa: boolean }[] = []
  /** La conexión que hay no es nuestra: tiene que seguir ahí. */
  ajeno = false
  readonly #demonio: ChildProcess
  readonly #bus: MessageBus
  readonly #aparatos: (AparatoFalso & { ruta: string; conectado: boolean; resuelto: boolean; avisa: boolean; escritas: number; hablo: number | null; debe: boolean; entrada: ((b: Buffer) => void) | null })[]
  buscando = false

  private constructor(direccion: string, demonio: ChildProcess, bus: MessageBus, aparatos: AparatoFalso[]) {
    this.direccion = direccion; this.#demonio = demonio; this.#bus = bus
    this.#aparatos = aparatos.map((a, i) => ({ ...a, ruta: `${HCI}/dev_00_00_00_00_00_0${i}`, conectado: a.yaConectado ?? false, resuelto: false, avisa: false, escritas: 0, hablo: null, debe: false, entrada: null }))
    for (const a of this.#aparatos) if (a.inversor) {
      const [aqui, alli] = duplexPair()
      a.inversor.atender(alli)
      a.entrada = (b) => { aqui.write(b) }
      // Un aviso lleva como mucho 20 bytes con el tamaño de fábrica: las respuestas llegan a trozos.
      aqui.on('data', (x: Buffer) => { a.hablo = Date.now(); a.debe = false; const d = a.estropea?.(x) ?? x; for (let i = 0; i < d.length; i += a.trozo ?? 20) if (a.avisa) this.#cambia(this.#ruta(a, 'FF12'), 'org.bluez.GattCharacteristic1', { Value: new Variant('ay', d.subarray(i, i + (a.trozo ?? 20))) }) })
    }
    bus.addMethodHandler((m: Message) => this.#atender(m))
  }

  static async montar(aparatos: AparatoFalso[]): Promise<BluezFalso> {
    const demonio = spawn('dbus-daemon', ['--session', '--nofork', '--nopidfile', '--print-address=1'], { stdio: ['ignore', 'pipe', 'ignore'] })
    const [primera] = await once(demonio.stdout!, 'data') as [Buffer]
    const direccion = primera.toString().trim()
    const bus = sessionBus({ busAddress: direccion })
    await bus.requestName('org.bluez')
    return new BluezFalso(direccion, demonio, bus, aparatos)
  }
  async desmontar() { this.#bus.disconnect(); this.#demonio.kill(); await once(this.#demonio, 'exit') }
  /** Se aleja, o lo tiene ocupado un teléfono: deja de anunciarse. Con un número, vuelve. */
  senal(nombre: string, rssi?: number) { const a = this.#aparatos.find((x) => x.nombre === nombre)!; if (rssi === undefined) delete a.rssi; else a.rssi = rssi }
  /** Se cae el enlace, sin que nadie lo haya soltado. */
  cae(nombre: string) { this.#cortar(this.#aparatos.find((x) => x.nombre === nombre)!) }
  comoSiEstuvieraConectado() { this.#aparatos.forEach((a) => { a.resuelto = true }); return this.#objetos() }
  conectados() { return this.#aparatos.filter((a) => a.conectado).length }

  #ruta(a: { ruta: string; servicios?: AparatoFalso['servicios'] }, c: string) {
    const s = Object.entries(a.servicios ?? {}).findIndex(([, x]) => c in x)
    return `${a.ruta}/service${s}/char${c}`
  }
  #cambia(ruta: string, interfaz: string, p: Record<string, Variant>) {
    this.#bus.send(Message.newSignal(ruta, 'org.freedesktop.DBus.Properties', 'PropertiesChanged', 'sa{sv}as', [interfaz, p, []]))
  }
  #objetos() {
    const o: Record<string, Record<string, Record<string, Variant>>> = { [HCI]: { 'org.bluez.Adapter1': { Powered: new Variant('b', this.encendido) } } }
    for (const a of this.#aparatos) {
      o[a.ruta] = { 'org.bluez.Device1': { Name: new Variant('s', a.nombre), Connected: new Variant('b', a.conectado), ...(this.buscando && a.rssi !== undefined && { RSSI: new Variant('n', a.rssi) }) } }
      if (a.resuelto) Object.entries(a.servicios ?? {}).forEach(([s, cs], i) => {
        const rs = `${a.ruta}/service${i}`
        o[rs] = { 'org.bluez.GattService1': { UUID: new Variant('s', largo(s)), Device: new Variant('o', a.ruta) } }
        for (const [c, permisos] of Object.entries(cs)) {
          const rc = `${rs}/char${c.replaceAll('-', '_')}`
          o[rc] = { 'org.bluez.GattCharacteristic1': { UUID: new Variant('s', largo(c)), Service: new Variant('o', rs), Flags: new Variant('as', permisos) } }
          if (permisos.includes('notify')) o[`${rc}/desc0`] = { 'org.bluez.GattDescriptor1': { UUID: new Variant('s', largo('2902')), Characteristic: new Variant('o', rc) } }
        }
      })
    }
    return o
  }
  #atender(m: Message): boolean {
    if (m.type !== MessageType.METHOD_CALL || !m.path) return false
    const bien = (firma = '', cuerpo: unknown[] = []) => { this.#bus.send(Message.newMethodReturn(m, firma, cuerpo)); return true }
    const mal = (texto: string) => { this.#bus.send(Message.newError(m, 'org.bluez.Error.Failed', texto)); return true }
    const a = this.#aparatos.find((x) => m.path === x.ruta || m.path!.startsWith(x.ruta + '/'))
    const [, n, x] = /service(\d+)\/char([0-9A-Za-z_]+)/.exec(m.path) ?? []
    const c = x ? `${Object.keys(a!.servicios!)[Number(n)]}/${x.replaceAll('_', '-')}` : ''
    if (m.member === 'GetManagedObjects') return bien('a{oa{sa{sv}}}', [this.#objetos()])
    if (m.member === 'Get') {
      const p = m.body[1] as string
      return bien('v', [new Variant('b', p === 'Connected' ? a!.conectado : p === 'ServicesResolved' ? a!.resuelto : false)])
    }
    this.llamadas.push([m.member, a?.nombre, c, ...(m.member === 'WriteValue' ? [Buffer.from(m.body[0] as Uint8Array).toString('hex')] : [])].filter(Boolean).join(' '))
    switch (m.member) {
      case 'SetDiscoveryFilter': return bien()
      case 'StartDiscovery': this.buscando = true; return bien()
      case 'StopDiscovery': this.buscando = false; return bien()
      case 'Connect':
        if (a!.falla === 'cuelga') return true
        if (a!.falla === 'conectar') return mal('le-connection-abort-by-local')
        if (a!.falla === 'una vez') { delete a!.falla; return mal('le-connection-abort-by-local') }
        setTimeout(() => {
          a!.conectado = true
          this.#cambia(a!.ruta, 'org.bluez.Device1', { Connected: new Variant('b', true) })
          if (a!.falla !== 'servicios') setTimeout(() => { a!.resuelto = a!.conectado }, 100)
          bien()
        }, a!.tarda?.conectar ?? 0)
        return true
      case 'Disconnect': setTimeout(() => { this.#cortar(a!); bien() }, a!.tarda?.soltar ?? 0); return true
      case 'StartNotify': a!.avisa = true; return bien()
      case 'StopNotify': a!.avisa = false; return bien()
      case 'WriteValue':
        this.preguntas.push({ t: Date.now(), aire: a!.hablo === null ? null : Date.now() - a!.hablo, pisa: a!.debe })
        a!.debe = true
        if (++a!.escritas === a!.cortaEn) { this.#cortar(a!); return mal('Not connected') }
        a!.entrada?.(Buffer.from(m.body[0] as Uint8Array))
        return bien()
      default: return mal(`no sé ${m.member}`)
    }
  }
  #cortar(a: { ruta: string; conectado: boolean; resuelto: boolean; avisa: boolean; debe: boolean; hablo: number | null }) {
    a.conectado = a.resuelto = a.avisa = a.debe = false
    a.hablo = null
    this.#cambia(a.ruta, 'org.bluez.Device1', { Connected: new Variant('b', false) })
  }
}
