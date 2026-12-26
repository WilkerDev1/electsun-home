import { existsSync, readFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'
import { setTimeout as dormir } from 'node:timers/promises'
import type { FaseLink, MsgEstado, MsgOrden, MsgTelemetria, Perfil } from '@electsun/contratos'
import { adaptadores, bluetoothDe, type Direccion, type Grabador, SIN_RED_V, type TramaVista, type Vuelta } from '@electsun/modbus'
import type { AjustesBluetooth, InversorBluetooth } from './bluetooth.ts'
import { Cola } from './cola.ts'
import { guardarPrivado, type Identidad } from './identidad.ts'
import { Alarmas, type Evento, Inversor, oir, puertoUsb, seCerro, VigiaRed } from './inversor.ts'
import { salidaAInternet } from './red.ts'
import { Servidor } from './servidor.ts'
import type { Vista } from './ventana.ts'

export const VERSION = '0.1.0'
export interface OpcionesAgente {
  identidad: Identidad
  origen: MsgTelemetria['origen']
  /** Vacío = el primer adaptador USB que aparezca. */
  destino?: string
  perfiles: readonly Perfil[]
  mqtt: string
  datos: string
  ritmoS?: number
  lentaS?: number
  reintentoMs?: number
  /** Cada cuánto se vuelve a contar lo que sigue activo: así llega aunque el cliente se vincule después. */
  repetirS?: number
  /** Cada cuánto cuenta cómo está él (red, ritmo, lecturas…). */
  estadoS?: number
  /** De dónde sale por dónde va a internet. */
  red?: typeof salidaAInternet
  /** Al arrancar, cuánto se espera al inversor antes de dar por perdida la comunicación. */
  graciaS?: number
  /** Cuánto se le aguanta callado antes de volver a buscarlo. */
  silencioS?: number
  /** Cuánto se oye el cable antes de la primera pregunta. 5 s con un inversor real; 0 = no se oye. */
  escuchaS?: number
  /** Preguntar aunque se oiga a otro. Las lecturas mezcladas se siguen descartando. */
  compartido?: boolean
  /** Con `destino: 'ble'`. `minimoS`: lo menos que pasa entre el principio de una vuelta y el de la siguiente. */
  bluetooth?: Omit<AjustesBluetooth, 'nombre'> & { minimoS?: number }
  ahora?: () => Date
  grabador?: Grabador
  aviso?: (t: string) => void
  /** Algo cambió en lo que devuelve `vista()`. */
  alCambiar?: () => void
  mirar?: (t: TramaVista) => void
}

const sobre = () => ({ v: 1 as const, ts: new Date().toISOString() })
const ipLocal = () => Object.values(networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address
const leer = <T>(f: string): T | null => { try { return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as T) : null } catch { return null } }
/** La identidad del equipo va en `equipo`; repetir el número de serie en cada lectura no aporta nada. */
const sinIdentidad = (v: Vuelta['valores']) => Object.fromEntries(Object.entries(v).filter(([k]) => !k.startsWith('identidad.')))

/** Lo que sigue activo, con la hora en que empezó y, si es del inversor, su registro. Va a disco: un reinicio no lo olvida. */
type Activo = Evento & { ts: string; registro?: string }
type Recordada = Direccion & { perfil?: string | null }
const claveDe = (e: Evento) => `${e.tipo}.${e.codigo}`
const SIN_RESPUESTA = 'comunicacion.inversor_sin_respuesta'
/** Lo que el lector anota cuando llegan bytes que no se entienden. */
const ILEGIBLE = /no forman una respuesta|eco de la pregunta/
/** Por Bluetooth se lee a ratos y se suelta. Al fallar, se espera cada vez más: 1, 2 y 5 veces esto. */
const MINIMO_BLUETOOTH_S = 60
const ESPERAS = [1, 2, 5]
const OTRO_PREGUNTA = 'Otro equipo pregunta por el mismo cable'
/** Direcciones que se prueban cuando en las de fábrica no contesta nadie. */
const OTRAS_DIRECCIONES = Array.from({ length: 10 }, (_, i) => i + 1)

/** Lee el inversor y lo cuenta. Aguanta que falte cualquiera de los dos extremos, en cualquier orden. */
export class Agente {
  readonly #o: OpcionesAgente
  readonly #fin = new AbortController()
  readonly #servidor: Servidor
  readonly #cola: Cola
  readonly #activos: Map<string, Activo>
  readonly #alarmas: Alarmas
  readonly #red: VigiaRed
  readonly #archivo: (n: string) => string
  #inversor: Inversor | null = null
  /** Solo con `--puerto ble`: entonces no hay `#inversor`. */
  readonly #ble: { nombre?: string } | null
  #porBluetooth: InversorBluetooth | null = null
  /** El del último inversor reconocido, también tras un reinicio: de noche hay que saberlo sin hablar con él. */
  #perfil: Perfil | null
  #ritmoS: number
  #seq = 0
  #sol = 0
  #dormido = false
  #respondio = false
  #nacio = 0
  #repeticion: NodeJS.Timeout | undefined
  #reidentificar = false
  /** El último que contestó, para quien mira mientras se busca otra vez. */
  #equipo: Vista['equipo'] = null
  #serie: string | null = null
  #busqueda: Vista['busqueda'] = null
  /** Búsquedas seguidas sin encontrar a nadie. */
  #sinHallar = 0
  /** La última lectura tuvo respuesta. */
  #contesta = false
  #despertar = new AbortController()
  #bucle: Promise<void> | null = null
  /** Lo que se enseña en la ventana local. Cada valor lleva su hora: al callar el inversor se ve viejo, no inventado. */
  #fase: FaseLink = 'arrancando'
  #desde = new Date().toISOString()
  #dice: string | null = null
  #ruta: string | null = null
  #valores: Vista['valores'] = {}
  #ultima: Vista['ultima'] = null
  #vueltas = { buenas: 0, mudas: 0, mezcladas: 0 }
  /** De las que no contestaron, las que trajeron bytes sin sentido. */
  #ruidosas = 0
  #otroEquipo = false
  readonly #arrancado = new Date().toISOString()
  #cadaTanto: NodeJS.Timeout | undefined

  constructor(o: OpcionesAgente) {
    this.#o = o
    this.#archivo = (n) => join(o.datos, n)
    this.#ble = bluetoothDe(o.destino)
    // Sin decirlo al arrancar, vale el último que se le puso desde el servidor: un reinicio no lo deshace.
    const puesto = leer<{ ritmoS?: number }>(this.#archivo('ajustes.json'))?.ritmoS
    this.#ritmoS = o.ritmoS ?? (puesto && puesto >= 2 && puesto <= 300 ? puesto : 5)
    if (this.#ble) this.#ritmoS = Math.max(this.#ritmoS, this.#minimoS)
    this.#cola = new Cola(this.#archivo('cola'))
    const previos = leer<Activo[]>(this.#archivo('activos.json')) ?? []
    this.#activos = new Map(previos.map((a) => [claveDe(a), a]))
    this.#alarmas = new Alarmas(previos.flatMap(({ ts: _, registro, ...e }) => (registro ? [{ ...e, registro }] : [])))
    this.#red = new VigiaRed(this.#activos.has('red.sin_red') ? false : null)
    this.#perfil = o.perfiles.find((p) => p.id === leer<Recordada>(this.#archivo('ultimo-puerto.json'))?.perfil) ?? null
    this.#servidor = new Servidor({
      url: o.mqtt, identidad: o.identidad, cola: this.#cola, aviso: (t) => o.aviso?.(t), alOrdenar: (x) => void this.#orden(x),
      estado: () => this.#estado(),
      alConectar: () => { o.aviso?.('Conectado al servidor.'); o.alCambiar?.(); this.#anunciarEquipo() },
      alDia: () => this.#repetir(),
    })
  }
  get #minimoS() { return this.#o.bluetooth?.minimoS ?? MINIMO_BLUETOOTH_S }
  /** Cómo está el propio Link. Va en `estado`, retenido: el último que se mandó es lo que el servidor enseña. */
  #estado(): MsgEstado {
    const ip = ipLocal(), v = this.#vueltas
    const puerto = this.#ruta
    return {
      ...sobre(), enLinea: true, firmware: VERSION, plataforma: 'linux', ...(ip && { ip }), inversorDormido: this.#dormido, enCola: this.#cola.largo,
      ...(this.#o.red ?? salidaAInternet)(),
      fase: this.#fase, ritmoS: this.#ritmoS, arrancado: this.#arrancado, otroEquipo: this.#otroEquipo,
      lecturas: { buenas: v.buenas, fallidas: v.mudas - this.#ruidosas, ilegibles: this.#ruidosas + v.mezcladas },
      ...(this.#ultima && { respuestaMs: Math.round(this.#ultima.ms) }),
      ...(puerto && { adaptador: { puerto, chip: adaptadores().find((a) => a.ruta === puerto)?.chip ?? null } }),
    }
  }
  #di(t: string) { this.#dice = t; this.#o.aviso?.(t); this.#o.alCambiar?.() }
  #pasar(f: FaseLink) {
    if (f === this.#fase) return
    this.#fase = f
    this.#desde = new Date().toISOString()
    this.#o.alCambiar?.()
    this.#servidor.anunciarEstado()
  }

  vista(): Vista {
    return {
      v: 1, ts: new Date().toISOString(), origen: this.#o.origen, link: this.#o.identidad.linkId, version: VERSION,
      fase: this.#fase, desde: this.#desde, dice: this.#dice,
      adaptador: this.#ruta ? { ruta: this.#ruta, chip: adaptadores().find((a) => a.ruta === this.#ruta)?.chip ?? null } : null,
      equipo: this.#equipo, busqueda: this.#busqueda,
      ritmoS: this.#ritmoS, servidor: { conectado: this.#servidor.conectado, enCola: this.#cola.largo },
      vueltas: { ...this.#vueltas }, ultima: this.#ultima, valores: this.#valores,
      avisos: [...this.#activos.values()].map(({ registro: _, ...a }) => a),
    }
  }
  /** Con el que se está leyendo, para descifrar las tramas. */
  get perfil() { return this.#inversor?.perfil ?? (this.#porBluetooth?.equipo ? this.#porBluetooth.perfil : null) }
  /** Memoria para el próximo arranque. Si el disco falla se pierde el recuerdo, no la lectura. */
  #recordar(archivo: string, datos: unknown) {
    try { guardarPrivado(this.#archivo(archivo), datos) } catch (e) { this.#di(`No puedo guardar ${archivo}: ${(e as Error).message}`) }
  }

  arrancar() {
    if (this.#bucle) return
    this.#nacio = Date.now()
    this.#repeticion = setInterval(() => this.#repetir(), (this.#o.repetirS ?? 60) * 1000)
    this.#cadaTanto = setInterval(() => this.#servidor.anunciarEstado(), (this.#o.estadoS ?? 60) * 1000)
    this.#bucle = this.#ble ? this.#correrBluetooth(this.#ble) : this.#correr()
  }
  async parar() {
    clearInterval(this.#repeticion)
    clearInterval(this.#cadaTanto)
    this.#fin.abort()
    this.#despertar.abort()
    await this.#bucle
    await this.#inversor?.cerrar().catch(() => {})
    await this.#servidor.cerrar()
  }

  #anunciarEquipo() {
    const e = this.#inversor?.equipo ?? this.#porBluetooth?.equipo
    if (e) this.#servidor.anunciarEquipo({ ...sobre(), origen: this.#o.origen, ...e })
  }
  async #evento(e: Evento, registro?: string) {
    const ts = new Date().toISOString()
    if (e.activo) this.#activos.set(claveDe(e), { ...e, ts, ...(registro && { registro }) })
    else this.#activos.delete(claveDe(e))
    this.#recordar('activos.json', [...this.#activos.values()])
    this.#di(`${e.activo ? 'Empieza' : 'Termina'}: ${e.texto}`)
    await this.#servidor.importante('evento', { v: 1, ts, ...e })
  }
  #repetir() { for (const { registro: _, ...a } of this.#activos.values()) this.#servidor.repetir('evento', { v: 1, ...a, repetido: true }) }

  async #comunicacion(bien: boolean, texto = 'Sin comunicación con el inversor') {
    const antes = this.#activos.get(SIN_RESPUESTA)
    if (bien === !antes) return
    // Recién arrancado, el inversor (o su emulador) puede tardar en estar.
    if (!bien && !this.#respondio && Date.now() - this.#nacio < (this.#o.graciaS ?? 30) * 1000) return
    await this.#evento({ tipo: 'comunicacion', codigo: 'inversor_sin_respuesta', texto: antes?.texto ?? texto, gravedad: 'aviso', clase: 'comunicacion', asunto: 'otro', activo: !bien })
  }
  /** El inversor calla. De noche, y si su perfil dice que sin sol se apaga, está dormido: no es una avería. */
  async #callado() {
    const hora = (this.#o.ahora?.() ?? new Date()).getHours()
    const dormido = Boolean(this.#perfil?.comunicacion.duermeSinSol) && (hora >= 17 || hora < 8) && this.#sol < 200 && !this.#activos.has(SIN_RESPUESTA)
    this.#dormir(dormido)
    this.#pasar(dormido ? 'dormido' : 'no_contesta')
    if (!dormido) await this.#comunicacion(false)
  }
  #dormir(si: boolean) {
    if (si === this.#dormido) return
    this.#dormido = si
    this.#di(si ? 'Sin sol: el inversor está apagado hasta que amanezca.' : 'Se acabó la noche del inversor.')
    this.#servidor.anunciarEstado()
  }
  async #pausa(ms: number) {
    this.#despertar = new AbortController()
    if (!this.#fin.signal.aborted) await dormir(ms, undefined, { signal: AbortSignal.any([this.#despertar.signal, this.#fin.signal]) }).catch(() => {})
  }

  async #correr() {
    let espera = this.#o.reintentoMs ?? 3000
    while (!this.#fin.signal.aborted) {
      try {
        if (!(await this.#conectar())) { await this.#pausa(espera); espera = Math.min(espera * 1.5, 30_000); continue }
        espera = this.#o.reintentoMs ?? 3000
        await this.#leerSinParar()
      } catch (e) {
        if (this.#fin.signal.aborted) break
        this.#di(seCerro(e) ? 'El adaptador se desconectó. Espero a que vuelva.' : `Algo falló: ${(e as Error).message}`)
        await this.#comunicacion(false, 'Adaptador RS485 desconectado')
      }
      await this.#inversor?.cerrar().catch(() => {})
      this.#inversor = null
      if (!this.#reidentificar) await this.#pausa(espera)
      this.#reidentificar = false
    }
  }

  /** Por Bluetooth: una vuelta corta cada minuto como mucho, y entre una y otra el inversor queda libre. */
  async #correrBluetooth({ nombre }: { nombre?: string }) {
    // Solo quien lo usa carga la librería de Bluetooth.
    const { InversorBluetooth, textoFallo } = await import('./bluetooth.ts')
    const { minimoS: _, ...ajustes } = this.#o.bluetooth ?? {}
    const inversor = this.#porBluetooth = new InversorBluetooth(this.#o.perfiles, { ...ajustes, ...(nombre && { nombre }) })
    this.#ruta = 'bluetooth'
    let fallos = 0, vueltas = 0
    while (!this.#fin.signal.aborted) {
      const t0 = Date.now(), nuevo = !inversor.equipo
      if (nuevo && !fallos) this.#pasar('buscando')
      let mal: string | null = null
      try {
        const { vuelta: v, ms, ajenas } = await inversor.ronda(this.#fin.signal, { ...(this.#o.grabador && { grabador: this.#o.grabador }), ...(this.#o.mirar && { mirar: this.#o.mirar }) })
        if (ajenas) { this.#vueltas.mezcladas++; mal = `${OTRO_PREGUNTA}: descarto esta lectura` }
        else if (!v.huboRespuesta) { this.#vueltas.mudas++; mal = 'El inversor conecta por Bluetooth, pero no contesta' }
        else {
          fallos = 0
          if (nuevo) this.#presentar(inversor.equipo!)
          this.#respondio = this.#contesta = true
          this.#anotar(v, ms)
          this.#pasar('leyendo')
          await this.#comunicacion(true)
          await this.#contar(v, inversor.perfil)
          const c = inversor.conectado, media = c.reduce((a, b) => a + b, 0) / c.length / 1000
          if (++vueltas === 1 || vueltas === 5 || vueltas % 60 === 0) this.#di(`Vuelta ${vueltas}: ${(c.at(-1)! / 1000).toFixed(1)} s conectado (media ${media.toFixed(1)} s) de cada ${this.#ritmoS}`)
        }
      } catch (e) {
        if (this.#fin.signal.aborted) break
        this.#vueltas.mudas++
        mal = textoFallo(e)
      }
      if (mal) {
        this.#contesta = false
        if (mal !== this.#dice) this.#di(mal)
        // Una vuelta perdida no es una avería: la siguiente suele salir.
        if (++fallos === 3) { this.#pasar('no_contesta'); await this.#comunicacion(false, mal) }
      }
      const espera = Math.max(this.#ritmoS, mal ? this.#minimoS * ESPERAS[Math.min(fallos, ESPERAS.length) - 1]! : 0) * 1000
      // Una orden puede despertarlo antes, pero nunca por debajo del mínimo.
      await this.#pausa(Math.max(0, espera - (Date.now() - t0)))
      while (!this.#fin.signal.aborted && Date.now() - t0 < this.#minimoS * 1000) await this.#pausa(this.#minimoS * 1000 - (Date.now() - t0))
    }
  }
  #presentar(e: Inversor['equipo']) {
    this.#equipo = { ...e, serie: e.serie && `…${e.serie.slice(-4)}`, visto: new Date().toISOString() }
    this.#di(`Reconocido: ${e.marca} (${e.perfil})`)
    this.#anunciarEquipo()
  }

  async #conectar(): Promise<boolean> {
    const usb = this.#o.destino ? { ruta: this.#o.destino } : puertoUsb()
    const destino = usb.ruta
    this.#ruta = destino ?? null
    if (!destino) {
      this.#pasar('sin_adaptador')
      this.#di('dudoso' in usb && usb.dudoso ? `${usb.dudoso} no parece un adaptador RS485 y no lo toco. Si lo es, dímelo con --puerto.` : 'No hay adaptador USB-RS485 enchufado. Espero.')
      await this.#comunicacion(false, 'Adaptador RS485 desconectado')
      return false
    }
    const conocida = leer<Recordada>(this.#archivo('ultimo-puerto.json'))
    const escuchaS = this.#o.escuchaS ?? (this.#o.origen === 'real' ? 5 : 0)
    if (escuchaS) this.#pasar('oyendo')
    const oido = await oir(destino, conocida, escuchaS * 1000, this.#fin.signal)
    if (this.#fin.signal.aborted) return false
    this.#otroEquipo = oido === 'otro_equipo'
    if (oido !== 'silencio' && !this.#o.compartido) {
      this.#pasar('cable_ocupado')
      const que = oido === 'otro_equipo' ? OTRO_PREGUNTA : 'Hay actividad en el cable que no entiendo'
      this.#di(`${que}. No pregunto para no estorbar. ${oido === 'otro_equipo' ? 'Quita el otro equipo (¿el dongle?)' : 'Revisa A, B y la tierra'}, o usa --compartido.`)
      await this.#comunicacion(false, que)
      return false
    }
    this.#pasar('buscando')
    this.#di(`Buscando el inversor en ${destino}…`)
    try {
      this.#inversor = await Inversor.conectar(destino, this.#o.perfiles, conocida, this.#fin.signal, { ...(this.#o.grabador && { grabador: this.#o.grabador }), ...(this.#o.mirar && { mirar: this.#o.mirar }) }, {
        // Lo probable va solo la primera vez: las direcciones raras, en la segunda y una de cada tres desde ahí.
        ...(this.#sinHallar % 3 === 1 && { otrosIds: OTRAS_DIRECCIONES }),
        alListar: (l) => { this.#busqueda = { van: 0, lista: l.map((d) => ({ baudios: d.ajustes.baudios, id: d.dialecto === 'lux' ? null : d.id })) } },
        alProbar: (_, van) => { if (this.#busqueda) this.#busqueda = { ...this.#busqueda, van }; this.#o.alCambiar?.() },
      })
    } finally { this.#busqueda = null; this.#o.alCambiar?.() }
    if (!this.#inversor) { this.#sinHallar++; this.#di('No contesta ningún inversor. Sigo probando.'); await this.#callado(); return false }
    this.#sinHallar = 0
    const e = this.#inversor.equipo
    // Lo del equipo anterior no se enseña con el nombre del nuevo.
    if (this.#perfil?.id !== this.#inversor.perfil?.id || (this.#serie && e.serie && this.#serie !== e.serie)) this.#valores = {}
    this.#serie = e.serie
    this.#equipo = { ...e, serie: e.serie && `…${e.serie.slice(-4)}`, visto: new Date().toISOString() }
    this.#perfil = this.#inversor.perfil
    this.#recordar('ultimo-puerto.json', { ...this.#inversor.direccion, perfil: e.perfil })
    this.#contesta = true
    this.#di(e.perfil ? `Reconocido: ${e.marca} (${e.perfil})` : 'Contesta un equipo que no conozco. No invento valores: usa el laboratorio.')
    this.#anunciarEquipo()
    this.#pasar(e.perfil ? 'leyendo' : 'desconocido')
    if (e.perfil) return true
    // Sin perfil no hay nada que leer; se suelta el puerto para que el laboratorio pueda usarlo.
    await this.#inversor.cerrar()
    this.#inversor = null
    await this.#pausa(60_000)
    return false
  }

  /** Lo que cambiaría lo que se cuenta: un aviso que no estaba o la calle que se va. */
  #novedad(v: Vuelta) {
    const red = v.valores['red.tension']
    return v.avisos.some((a) => this.#alarmas.registro(a.codigo) === undefined) || (typeof red === 'number' && red <= SIN_RED_V && !this.#activos.has('red.sin_red'))
  }

  async #leerSinParar() {
    const inversor = this.#inversor!
    let lenta = 0, mudas = 0, ajenas = 0, mezcladas = 0, limpias = 0
    let callaDesde = 0, comprobado = Date.now(), dudas = 0
    while (!this.#fin.signal.aborted && !this.#reidentificar) {
      const t0 = Date.now()
      const tocaLenta = t0 - lenta >= (this.#o.lentaS ?? 60) * 1000
      const v = await inversor.leer('rapida', ...(tocaLenta ? ['lenta' as const] : []))
      const ms = Date.now() - t0
      this.#contesta = v.huboRespuesta
      // Tras un silencio, cada minuto y antes de dar una novedad: que no sea otro equipo leído con el mapa del anterior.
      let dudoso = false
      if (v.huboRespuesta && (mudas || dudas || t0 - comprobado >= (this.#o.lentaS ?? 60) * 1000 || this.#novedad(v))) {
        const mismo = await inversor.esElMismo()
        if (mismo) { dudas = 0; comprobado = Date.now() }
        else if (mismo === false || dudas) {
          // Dos seguidas, para no rehacerlo todo por una lectura torcida.
          if (++dudas >= 2) { this.#di('Contesta otro equipo. Lo identifico de nuevo.'); this.#reidentificar = true; return }
          dudoso = true
        }
      }
      // La respuesta buena puede llegar justo detrás de la que se tomó por ella.
      await dormir(60)
      if (inversor.ajenas > ajenas) {
        ajenas = inversor.ajenas
        limpias = 0
        this.#vueltas.mezcladas++
        this.#otroEquipo = true
        if (++mezcladas === 1) this.#di(`${OTRO_PREGUNTA}: descarto esta lectura.`)
        // Se suelta el cable; al volver se oye antes de preguntar.
        if (mezcladas >= 3 && !this.#o.compartido) { this.#pasar('cable_ocupado'); return await this.#comunicacion(false, OTRO_PREGUNTA) }
      } else if (dudoso) {
        // Hasta saber quién es, no se anota ni se cuenta.
      } else if (v.huboRespuesta) {
        if (++limpias >= 20) { mezcladas = 0; this.#otroEquipo = false }
        mudas = 0
        if (tocaLenta) lenta = t0
        this.#respondio = true
        this.#dormir(false)
        this.#anotar(v, ms)
        this.#pasar('leyendo')
        await this.#comunicacion(true)
        await this.#contar(v, inversor.perfil!)
      } else {
        this.#vueltas.mudas++
        if (Object.values(v.motivos).some((m) => ILEGIBLE.test(m))) this.#ruidosas++
        if (!mudas) callaDesde = t0
        if (++mudas === 3) await this.#callado()
        // Un rato mudo: quizá cambiaron el equipo o sus ajustes. Se vuelve a buscar, empezando por donde estaba.
        else if (mudas >= 20 || (mudas > 3 && !this.#dormido && Date.now() - callaDesde >= (this.#o.silencioS ?? 30) * 1000)) return
      }
      await this.#pausa(Math.max(100, this.#ritmoS * 1000 - (Date.now() - t0)))
    }
  }

  #anotar(v: Vuelta, ms: number) {
    const ts = new Date().toISOString()
    this.#vueltas.buenas++
    this.#ultima = { ts, ms, fallidas: v.fallidas, ausentes: v.ausentes }
    if (this.#equipo) this.#equipo = { ...this.#equipo, visto: ts }
    this.#valores = { ...this.#valores, ...Object.fromEntries(Object.entries(sinIdentidad(v.valores)).map(([k, valor]) => [k, { valor, ts }])) }
    // El equipo dice que ahora no tiene ese dato: el anterior ya no vale.
    for (const k of v.ausentes) delete this.#valores[k]
    this.#o.alCambiar?.()
  }

  async #contar(v: Vuelta, perfil: Perfil) {
    const ts = new Date().toISOString()
    const sol = v.valores['pv.potencia']
    if (typeof sol === 'number') this.#sol = sol
    this.#servidor.telemetria({ v: 1, ts, seq: this.#seq++, origen: this.#o.origen, valores: sinIdentidad(v.valores), fallidas: v.fallidas })
    for (const e of this.#alarmas.revisar(v, perfil)) await this.#evento(e, this.#alarmas.registro(e.codigo))
    const red = this.#red.revisar(v.valores['red.tension'])
    if (red) await this.#evento(red)
  }

  async #orden(o: MsgOrden) {
    const t0 = Date.now()
    const responder = (r: { ok: boolean; error?: string; valores?: Vuelta['valores']; fallidas?: string[] }) =>
      this.#servidor.importante('respuesta', { ...sobre(), id: o.id, ...r, duracionMs: Date.now() - t0 })
    this.#di(`Orden: ${o.orden}`)
    try {
      if (o.orden === 'ritmo') {
        this.#ritmoS = this.#ble ? Math.max(o.segundos, this.#minimoS) : o.segundos
        this.#recordar('ajustes.json', { ritmoS: o.segundos })
        this.#despertar.abort()
        this.#servidor.anunciarEstado()
        return await responder({ ok: true })
      }
      if (this.#ble) {
        // Aquí no se conecta por encargo: se lee cuando toca y se suelta.
        this.#anunciarEquipo()
        this.#repetir()
        return await responder(o.orden === 'identificar' && this.#contesta ? { ok: true } : { ok: false, error: this.#contesta ? 'Por Bluetooth solo se lee cada minuto' : 'El inversor no contesta por Bluetooth' })
      }
      if (o.orden === 'identificar') {
        // Buscar deja un buen rato sin datos: solo se empieza de cero si lo que había dejó de contestar, o si alguien lo pide.
        if (this.#inversor && (o.forzar || !this.#contesta)) this.#reidentificar = true
        this.#despertar.abort()
        for (let i = 0; i < 1200 && !this.#fin.signal.aborted && (this.#reidentificar || !this.#inversor); i++) await dormir(100)
        const e = this.#inversor?.equipo
        this.#anunciarEquipo()
        this.#repetir()
        return await responder(e ? { ok: true } : { ok: false, error: 'No contesta ningún inversor conocido' })
      }
      if (!this.#inversor) return await responder({ ok: false, error: 'No hay inversor conectado' })
      const inversor = this.#inversor, ajenas = inversor.ajenas
      const v = await inversor.leer('rapida', 'lenta', 'unica', 'profunda')
      await dormir(60)
      if (inversor.ajenas > ajenas) return await responder({ ok: false, error: OTRO_PREGUNTA })
      if (v.huboRespuesta && (await inversor.esElMismo()) === false) {
        this.#reidentificar = true
        this.#despertar.abort()
        return await responder({ ok: false, error: 'Contesta otro equipo: lo estoy identificando' })
      }
      await responder(v.huboRespuesta ? { ok: true, valores: v.valores, fallidas: v.fallidas } : { ok: false, error: 'El inversor no contesta' })
    } catch (e) { await responder({ ok: false, error: (e as Error).message }) }
  }
}
