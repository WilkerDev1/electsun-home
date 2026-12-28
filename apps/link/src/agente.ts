import { existsSync, readFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'
import { setTimeout as dormir } from 'node:timers/promises'
import { type FaseLink, type MsgEstado, type MsgOrden, type MsgTelemetria, type Perfil, SABE_MIRAR } from '@electsun/contratos'
import { adaptadores, bluetoothDe, type Direccion, esDeRed, type Grabador, type Recordado, SIN_RED_V, type TramaVista, type Vuelta } from '@electsun/modbus'
import { type Modelo, presentar } from '@electsun/perfiles'
import type { AjustesBluetooth, InversorBluetooth } from './bluetooth.ts'
import { Cola } from './cola.ts'
import { Enlace } from './enlace.ts'
import { guardarPrivado, type Identidad } from './identidad.ts'
import { Alarmas, type Evento, Inversor, oir, puertoUsb, seCerro, VigiaRed } from './inversor.ts'
import { Maquina } from './maquina.ts'
import { salidaAInternet } from './red.ts'
import { Servidor } from './servidor.ts'
import { Tapador } from './tapar.ts'
import type { Vista } from './ventana.ts'

export const VERSION = '0.1.0'
export interface OpcionesAgente {
  identidad: Identidad
  origen: MsgTelemetria['origen']
  /** Vacío = el primer adaptador USB que aparezca. */
  destino?: string
  perfiles: readonly Perfil[]
  /** Nulo: sin servidor. No se conecta a ninguno ni guarda nada para después. */
  mqtt: string | null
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
  /**
   * Con `destino: 'ble'`. `minimoS`: lo menos que pasa entre el principio de una vuelta y el de la siguiente. Las demás son del modo
   * seguido: cada cuánto pregunta según le vaya, y cuánto aguanta la conexión antes de soltarla `sueltoS`.
   */
  bluetooth?: Omit<AjustesBluetooth, 'nombre'> & { minimoS?: number; espaciosS?: number[]; sesionS?: number; sueltoS?: number }
  /** Por Bluetooth, no soltar entre vueltas: el inversor en tiempo real. */
  seguido?: boolean
  /** Varios inversores en el mismo cable: sus direcciones Modbus. Se leen por turnos. No vale por Bluetooth. */
  ids?: number[]
  /** Con varios, cada cuánto se vuelve a preguntar por uno que calla. */
  sondeoMs?: number
  ahora?: () => Date
  /** Dónde está el inversor, para saber si allí es de noche. La máquina puede tener otra hora puesta: un servidor va en UTC. */
  zona?: string
  grabador?: Grabador
  aviso?: (t: string) => void
  /** Algo cambió en lo que devuelve `vista()`. */
  alCambiar?: () => void
  mirar?: (t: TramaVista) => void
}

const ZONA = 'America/Santo_Domingo'
const horaEn = (zona: string, t: Date) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: zona, hour: '2-digit', hourCycle: 'h23' }).format(t))
const sobre = () => ({ v: 1 as const, ts: new Date().toISOString() })
const ipLocal = () => Object.values(networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address
const leer = <T>(f: string): T | null => { try { return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as T) : null } catch { return null } }
/** La identidad del equipo va en `equipo`; repetir el número de serie en cada lectura no aporta nada. */
const sinIdentidad = (v: Vuelta['valores']) => Object.fromEntries(Object.entries(v).filter(([k]) => !k.startsWith('identidad.')))
/** Los ajustes del inversor se ven en la ventana; al servidor solo van cuando pide la lectura a fondo. */
const sinAjustes = (k: string) => !k.startsWith('config.')

/** Lo que sigue activo, con la hora en que empezó y, si es del inversor, su registro. Va a disco: un reinicio no lo olvida. */
type Activo = Evento & { ts: string; registro?: string }
/** `mapas`: los perfiles que había entonces. Con otros, quizá ahora encaje uno mejor: se reconoce de cero. */
type Recordada = Direccion & { perfil?: string | null; quien?: Recordado | null; mapas?: string }
const mapasDe = (perfiles: readonly Perfil[]) => perfiles.map((p) => `${p.id}@${p.version}`).join()
const claveDe = (e: Evento) => `${e.tipo}.${e.codigo}${e.idModbus ? `@${e.idModbus}` : ''}`
const SIN_RESPUESTA = 'comunicacion.inversor_sin_respuesta'
/** Lo que el lector anota cuando llegan bytes que no se entienden. */
const ILEGIBLE = /no forman una respuesta|eco de la pregunta/
/** Por Bluetooth se lee a ratos y se suelta. Al fallar, se espera cada vez más: 1, 2 y 5 veces esto. */
const MINIMO_BLUETOOTH_S = 60
const ESPERAS = [1, 2, 5]
/**
 * Seguido: una conexión y una vuelta cada 5 s. Si el inversor tarda o falla se le pregunta cada 10, 30 y 60 s, y a los tres fallos seguidos
 * se suelta y se vuelve a la vuelta por minuto.
 */
const ESPACIOS_S = [5, 10, 30, 60]
const AIRE_MS = 300
const FALLOS_MAX = 3
/** Media por pregunta, con su aire, a partir de la cual va ahogado. Lo normal en el equipo real son 380. */
const TARDA_MS = 800
/** Vueltas buenas seguidas para volver a apretar. */
const APRETAR = 6
/** Vueltas de un minuto que tienen que salir bien antes de volver a seguirlo, si fue él quien dejó de contestar. */
const REPONERSE = 10
/** Con mala señal hay vueltas buenas entre corte y corte: tres en este rato también son motivo para volver a la vuelta por minuto. */
const CORTES_EN_MS = 10 * 60_000
const MAQUINA_S = 15
/** De varios en el cable, a uno que calla se le pregunta poco: cada pregunta sin respuesta es tiempo que esperan los demás. */
const SONDEO_MS = 30_000
/** Se suelta antes de la media hora, por si otro quiere entrar. */
const SESION_S = 29 * 60, SUELTO_S = 15
const OTRO_PREGUNTA = 'Otro equipo pregunta por el mismo cable'
/** Direcciones que se prueban cuando en las de fábrica no contesta nadie. */
const OTRAS_DIRECCIONES = Array.from({ length: 10 }, (_, i) => i + 1)

/** Uno de los inversores del cable, cuando son varios. */
interface Canal {
  id: number
  inversor: Inversor | null
  alarmas: Alarmas
  /** El último reconocido en esta dirección, para volver rápido de un corte. */
  recordado: Recordado | null
  /** Vueltas seguidas sin contestar, y lecturas que no parecen de él. */
  mudas: number
  dudas: number
  comprobado: number
  lenta: number
  /** Antes de esta hora no se le vuelve a preguntar. */
  proxima: number
}

/** Lee el inversor y lo cuenta. Aguanta que falte cualquiera de los dos extremos, en cualquier orden. */
export class Agente {
  readonly #o: OpcionesAgente
  readonly #fin = new AbortController()
  readonly #servidor: Servidor
  readonly #cola: Cola
  readonly #activos: Map<string, Activo>
  readonly #alarmas: Alarmas
  readonly #tapador: Tapador
  readonly #red: VigiaRed
  /** Vacío con un solo inversor. */
  readonly #canales: Canal[]
  /** Con varios: tramas de otro equipo ya contadas, cuántas vueltas estropearon, y cuándo contestó alguno. */
  #ajenas = 0
  #mezcladas = 0
  #limpias = 0
  #contestaron = 0
  readonly #archivo: (n: string) => string
  #inversor: Inversor | null = null
  /** Solo con `--puerto ble`: entonces no hay `#inversor`. */
  readonly #ble: { nombre?: string } | null
  #porBluetooth: InversorBluetooth | null = null
  readonly #espacios: number[]
  #siguiendo = false
  /** Por cuál de los espacios va. */
  #nivel = 0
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
  /** Lo pidió un técnico: esta vez no se da por bueno el de la última. */
  #deCero = false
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
  readonly #enlace: Enlace
  #maquina: Vista['maquina']
  #cadaMaquina: NodeJS.Timeout | undefined

  constructor(o: OpcionesAgente) {
    this.#o = o
    this.#archivo = (n) => join(o.datos, n)
    this.#ble = bluetoothDe(o.destino)
    this.#enlace = new Enlace(this.#ble ? 'bluetooth' : o.destino && esDeRed(o.destino) ? 'red' : 'cable')
    // Sin decirlo al arrancar, vale el último que se le puso desde el servidor: un reinicio no lo deshace.
    const puesto = leer<{ ritmoS?: number }>(this.#archivo('ajustes.json'))?.ritmoS
    this.#ritmoS = o.ritmoS ?? (puesto && puesto >= 2 && puesto <= 300 ? puesto : 5)
    this.#espacios = o.bluetooth?.espaciosS ?? ESPACIOS_S
    this.#siguiendo = Boolean(this.#ble && o.seguido)
    this.#cola = new Cola(this.#archivo('cola'))
    this.#tapador = new Tapador(o.perfiles)
    const previos = leer<Activo[]>(this.#archivo('activos.json')) ?? []
    this.#activos = new Map(previos.map((a) => [claveDe(a), a]))
    const alarmasDe = (idModbus?: number) => new Alarmas(previos.flatMap(({ ts: _, registro, ...e }) => (registro && e.idModbus === idModbus ? [{ ...e, registro }] : [])))
    this.#alarmas = alarmasDe()
    this.#canales = !this.#ble && o.ids && o.ids.length > 1
      ? o.ids.map((id) => ({ id, inversor: null, alarmas: alarmasDe(id), recordado: null, mudas: 0, dudas: 0, comprobado: 0, lenta: 0, proxima: 0 }))
      : []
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
  /** Cada cuánto lee de verdad: lo pedido, sin bajar de lo que admite el modo en que está. */
  get #cadaS() { return this.#ble ? Math.max(this.#ritmoS, this.#siguiendo ? this.#espacios[this.#nivel]! : this.#minimoS) : this.#ritmoS }
  /** Cómo está el propio Link. Va en `estado`, retenido: el último que se mandó es lo que el servidor enseña. */
  #estado(): MsgEstado {
    const ip = ipLocal(), v = this.#vueltas
    const puerto = this.#ruta
    return {
      ...sobre(), enLinea: true, firmware: VERSION, plataforma: 'linux', ...(ip && { ip }), inversorDormido: this.#dormido, enCola: this.#cola.largo,
      ...(this.#o.red ?? salidaAInternet)(),
      fase: this.#fase, ritmoS: this.#cadaS, arrancado: this.#arrancado, otroEquipo: this.#otroEquipo,
      ...(this.#canales.length && { inversores: this.#canales.map((c) => c.id) }),
      lecturas: { buenas: v.buenas, fallidas: v.mudas - this.#ruidosas, ilegibles: this.#ruidosas + v.mezcladas },
      ...(this.#ultima && { respuestaMs: Math.round(this.#ultima.ms) }),
      via: this.#ble ? 'bluetooth' : this.#o.destino && esDeRed(this.#o.destino) ? 'red' : 'rs485',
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
      v: 1, ts: new Date().toISOString(), reloj: { enHora: true }, sabe: [...SABE_MIRAR], origen: this.#o.origen, link: this.#o.identidad.linkId, version: VERSION,
      fase: this.#fase, desde: this.#desde, dice: this.#dice,
      adaptador: this.#ruta ? { ruta: this.#ruta, chip: adaptadores().find((a) => a.ruta === this.#ruta)?.chip ?? null } : null,
      equipo: this.#equipo, ...this.#modelo(), busqueda: this.#busqueda,
      ritmoS: this.#cadaS, servidor: { conectado: this.#servidor.conectado, enCola: this.#cola.largo },
      vueltas: { ...this.#vueltas }, ultima: this.#ultima, valores: this.#valores,
      avisos: [...this.#activos.values()].map(({ registro: _, ...a }) => a),
      enlace: this.#enlace.vista(), ...(this.#maquina && { maquina: this.#maquina }),
    }
  }
  /** Cuál de su familia es. `null`: no consta, y no se dice ninguno. */
  #modelo(): Pick<Vista, 'modelo'> {
    const m = this.#inversor?.modelo ?? (this.#porBluetooth?.equipo ? this.#porBluetooth.modelo : null)
    return m?.deFamilia ? { modelo: { exacto: m.modelo, texto: presentar(m, this.#equipo?.modelo) } } : {}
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
    // Solo hay a quién enseñársela si alguien mira.
    if (this.#o.alCambiar) {
      const maquina = new Maquina(this.#o.datos), mirar = () => { this.#maquina = maquina.mirar() ?? undefined; this.#o.alCambiar?.() }
      mirar()
      this.#cadaMaquina = setInterval(mirar, MAQUINA_S * 1000)
    }
    void this.#cerrarSobrantes()
    this.#bucle = this.#ble ? this.#correrBluetooth(this.#ble) : this.#correr()
  }
  async parar() {
    clearInterval(this.#repeticion)
    clearInterval(this.#cadaTanto)
    clearInterval(this.#cadaMaquina)
    this.#fin.abort()
    this.#despertar.abort()
    await this.#bucle
    await this.#inversor?.cerrar().catch(() => {})
    await this.#servidor.cerrar()
  }

  #anunciarEquipo() {
    if (this.#canales.length) {
      for (const c of this.#canales) if (c.inversor) this.#anunciarUno(c)
      return
    }
    const e = this.#inversor?.equipo ?? this.#porBluetooth?.equipo
    if (e) this.#servidor.anunciarEquipo({ ...sobre(), origen: this.#o.origen, ...e })
  }
  #anunciarUno(c: Canal) { this.#servidor.anunciarEquipo({ ...sobre(), idModbus: c.id, origen: this.#o.origen, ...c.inversor!.equipo }) }
  /** Se arrancó leyendo otros: lo que quedó abierto de los de antes no lo va a cerrar nadie. */
  async #cerrarSobrantes() {
    const ids = new Set(this.#canales.map((c) => c.id))
    for (const { ts: _, registro: __, ...e } of [...this.#activos.values()]) {
      const sobra = e.idModbus === undefined ? ids.size > 0 && e.tipo !== 'red' && e.tipo !== 'comunicacion' : !ids.has(e.idModbus)
      if (sobra) await this.#evento({ ...e, activo: false })
    }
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

  /** `idModbus`: es de ese inversor, de los varios del cable. Sin él, de todos. */
  async #comunicacion(bien: boolean, texto = 'Sin comunicación con el inversor', idModbus?: number) {
    const antes = this.#activos.get(idModbus === undefined ? SIN_RESPUESTA : `${SIN_RESPUESTA}@${idModbus}`)
    if (bien === !antes) return
    // Recién arrancado, el inversor (o su emulador) puede tardar en estar.
    if (!bien && !this.#respondio && Date.now() - this.#nacio < (this.#o.graciaS ?? 30) * 1000) return
    await this.#evento({ ...(idModbus !== undefined && { idModbus }), tipo: 'comunicacion', codigo: 'inversor_sin_respuesta', texto: antes?.texto ?? texto, gravedad: 'aviso', clase: 'comunicacion', asunto: 'otro', activo: !bien })
  }
  /** El inversor calla. De noche, y si su perfil dice que sin sol se apaga, está dormido: no es una avería. */
  async #callado() {
    const hora = horaEn(this.#o.zona ?? ZONA, this.#o.ahora?.() ?? new Date())
    const dormido = Boolean(this.#perfil?.comunicacion.duermeSinSol) && (hora >= 17 || hora < 8) && this.#sol < 200 && !this.#activos.has(SIN_RESPUESTA)
    this.#dormir(dormido)
    this.#enlace.baja(!dormido)
    this.#pasar(dormido ? 'dormido' : 'no_contesta')
    if (!dormido) await this.#comunicacion(false)
  }
  #dormir(si: boolean) {
    if (si === this.#dormido) return
    this.#dormido = si
    this.#di(si ? 'Sin sol: el inversor está apagado hasta que amanezca.' : 'Se acabó la noche del inversor.')
    this.#servidor.anunciarEstado()
  }
  async #pausa(ms: number, corte?: AbortSignal) {
    this.#despertar = new AbortController()
    if (!this.#fin.signal.aborted) await dormir(ms, undefined, { signal: AbortSignal.any([this.#despertar.signal, this.#fin.signal, ...(corte ? [corte] : [])]) }).catch(() => {})
  }
  /** Hasta la hora que diga `hora`. Una orden puede cambiarla a mitad, pero no saltársela. */
  async #hasta(hora: () => number, corte?: AbortSignal) {
    for (let falta; !this.#fin.signal.aborted && !corte?.aborted && (falta = hora() - Date.now()) > 0;) await this.#pausa(falta, corte)
  }

  async #correr() {
    let espera = this.#o.reintentoMs ?? 3000
    while (!this.#fin.signal.aborted) {
      try {
        if (!(await this.#conectar())) { await this.#pausa(espera); espera = Math.min(espera * 1.5, 30_000); continue }
        espera = this.#o.reintentoMs ?? 3000
        await (this.#canales.length ? this.#leerPorTurnos() : this.#leerSinParar())
      } catch (e) {
        if (this.#fin.signal.aborted) break
        this.#enlace.baja(seCerro(e))
        this.#di(seCerro(e) ? 'El adaptador se desconectó. Espero a que vuelva.' : `Algo falló: ${(e as Error).message}`)
        await this.#comunicacion(false, 'Adaptador RS485 desconectado')
      }
      await this.#inversor?.cerrar().catch(() => {})
      this.#inversor = null
      // Comparten el puerto que se acaba de cerrar.
      for (const c of this.#canales) Object.assign(c, { inversor: null, mudas: 0, dudas: 0, proxima: 0 })
      this.#enlace.baja()
      if (!this.#reidentificar) await this.#pausa(espera)
      this.#reidentificar = false
    }
  }

  /** Por Bluetooth: una vuelta corta cada minuto como mucho, y entre una y otra el inversor queda libre. O seguido, si se pide y lo aguanta. */
  async #correrBluetooth({ nombre }: { nombre?: string }) {
    // Solo quien lo usa carga la librería de Bluetooth.
    const { CALLA, claseDe, InversorBluetooth, textoFallo } = await import('./bluetooth.ts')
    const { minimoS: _, espaciosS: _e, sesionS: _s, sueltoS: _l, ...ajustes } = this.#o.bluetooth ?? {}
    const inversor = this.#porBluetooth = new InversorBluetooth(this.#o.perfiles, { ...ajustes, ...(nombre && { nombre }) })
    this.#ruta = 'bluetooth'
    let fallos = 0, vueltas = 0, faltan = 0
    while (!this.#fin.signal.aborted) {
      if (this.#siguiendo) {
        faltan = await this.#seguir(inversor, { CALLA, claseDe, textoFallo })
        this.#siguiendo = false
        if (this.#fin.signal.aborted) break
        this.#di(`${this.#dice}. Lo suelto y vuelvo a una lectura por minuto`)
        this.#servidor.anunciarEstado()
        const suelto = Date.now()
        await this.#hasta(() => suelto + this.#cadaS * 1000)
        continue
      }
      const t0 = Date.now(), nuevo = !inversor.equipo
      if (nuevo && !fallos) this.#pasar('buscando')
      let mal: string | null = null
      try {
        this.#enlace.empieza()
        const { vuelta: v, ms, ajenas } = await inversor.ronda(this.#fin.signal, this.#oyentes())
        this.#enlace.acaba(ms)
        if (ajenas) { this.#vueltas.mezcladas++; mal = `${OTRO_PREGUNTA}: descarto esta lectura` }
        else if (!v.huboRespuesta) { this.#vueltas.mudas++; mal = CALLA }
        else {
          fallos = 0
          await this.#buena(v, ms, inversor, nuevo)
          const c = inversor.conectado, media = c.reduce((a, b) => a + b, 0) / c.length / 1000
          if (++vueltas === 1 || vueltas === 5 || vueltas % 60 === 0) this.#di(`Vuelta ${vueltas}: ${(c.at(-1)! / 1000).toFixed(1)} s conectado (media ${media.toFixed(1)} s) de cada ${this.#cadaS}; tardó ${(inversor.esperaMs / 1000).toFixed(1)} s en conectar`)
          if (this.#o.seguido && --faltan <= 0) {
            this.#siguiendo = true
            this.#nivel = Math.min(1, this.#espacios.length - 1)
            this.#di('Contesta bien: vuelvo a seguirlo')
          }
        }
      } catch (e) {
        if (this.#fin.signal.aborted) break
        this.#vueltas.mudas++
        if (claseDe(e) === 'corte') this.#enlace.corte()
        this.#enlace.acaba()
        mal = textoFallo(e)
      }
      if (mal) {
        this.#contesta = false
        if (mal !== this.#dice) this.#di(mal)
        // Una vuelta perdida no es una avería: la siguiente suele salir.
        if (++fallos === 3) { this.#pasar('no_contesta'); await this.#comunicacion(false, mal) }
      }
      const espera = Math.max(this.#cadaS, mal ? this.#minimoS * ESPERAS[Math.min(fallos, ESPERAS.length) - 1]! : 0) * 1000
      // Una orden puede despertarlo antes, pero nunca por debajo del mínimo.
      await this.#pausa(Math.max(0, espera - (Date.now() - t0)))
      await this.#hasta(() => t0 + this.#minimoS * 1000)
    }
  }
  async #buena(v: Vuelta, ms: number, inversor: InversorBluetooth, nuevo: boolean) {
    if (nuevo) this.#presentar(inversor.equipo!, inversor.modelo)
    this.#respondio = this.#contesta = true
    this.#anotar(v, ms)
    this.#pasar('leyendo')
    await this.#comunicacion(true)
    await this.#contar(v, inversor.perfil)
  }

  /** El único sitio por donde salen las tramas, por cable y por Bluetooth: aquí se les tapa la serie. */
  #mirar(t: TramaVista) {
    // Con varios en el cable pueden ser de marcas distintas: vale lo de todos los perfiles.
    this.#o.mirar?.(this.#tapador.tapar(t, this.#canales.length ? null : this.perfil))
  }

  #oyentes() {
    return {
      ...(this.#o.grabador && { grabador: this.#o.grabador }), mirar: (t: TramaVista) => this.#mirar(t), contar: (t: TramaVista, deVuelta: boolean) => this.#enlace.trama(t, deVuelta),
      alOir: (dbm: number) => this.#enlace.oida(dbm), alConectar: () => { this.#enlace.sube(); this.#o.alCambiar?.() }, alSoltar: () => { this.#enlace.baja(); this.#o.alCambiar?.() },
    }
  }

  /**
   * Una conexión y muchas vueltas. Solo vuelve al parar o a los tres fallos seguidos, siempre con el inversor ya suelto, y dice cuántas
   * vueltas de un minuto tienen que salir bien antes de intentarlo otra vez.
   */
  async #seguir(inversor: InversorBluetooth, { CALLA, claseDe, textoFallo }: Pick<typeof import('./bluetooth.ts'), 'CALLA' | 'claseDe' | 'textoFallo'>): Promise<number> {
    const { sesionS = SESION_S, sueltoS = SUELTO_S } = this.#o.bluetooth ?? {}
    let fallos = 0, buenas = 0, suyo = false, cortes: number[] = []
    const espaciar = (n: number) => {
      const antes = this.#cadaS
      buenas = 0
      this.#nivel = Math.min(Math.max(this.#nivel + n, 0), this.#espacios.length - 1)
      if (this.#cadaS !== antes) { this.#di(`Pregunto cada ${this.#cadaS} s`); this.#servidor.anunciarEstado() }
    }
    const falla = (que: string, cual: 'mudas' | 'mezcladas' = 'mudas') => { this.#vueltas[cual]++; this.#contesta = false; fallos++; espaciar(1); this.#di(que) }
    while (!this.#fin.signal.aborted) {
      let nuevo = !inversor.equipo, desde = 0, cayo = false
      this.#enlace.empieza()
      if (nuevo && !fallos) this.#pasar('buscando')
      try {
        await inversor.seguir(this.#fin.signal, {
          ...this.#oyentes(), aireMs: AIRE_MS, lentaMs: (this.#o.lentaS ?? 60) * 1000,
          tras: async (r, t0, corte) => {
            desde ||= t0
            this.#enlace.acaba(r?.ms)
            if (!r || r.ajenas) suyo = true
            if (!r) falla(CALLA)
            else if (r.ajenas) falla(`${OTRO_PREGUNTA}: descarto esta lectura`, 'mezcladas')
            else {
              fallos = 0
              suyo = false
              await this.#buena(r.vuelta, r.ms, inversor, nuevo)
              nuevo = false
              if (r.ms > r.preguntas * TARDA_MS) espaciar(1)
              else if (++buenas >= APRETAR) espaciar(-1)
            }
            if (fallos >= FALLOS_MAX || t0 - desde >= sesionS * 1000) return false
            await this.#hasta(() => t0 + this.#cadaS * 1000, corte)
            return !this.#fin.signal.aborted
          },
        })
      } catch (e) {
        if (this.#fin.signal.aborted) break
        cayo = true
        const clase = claseDe(e)
        if (clase === 'corte' && this.#enlace.corte()) { suyo = true; cortes = [...cortes.filter((t) => Date.now() - t < CORTES_EN_MS), Date.now()] }
        if (clase === 'calla') suyo = true
        this.#enlace.acaba()
        falla(textoFallo(e))
      }
      if (this.#fin.signal.aborted) break
      if (fallos >= FALLOS_MAX) {
        this.#pasar('no_contesta')
        await this.#comunicacion(false, this.#dice!)
        // Si no se llegó a conectar (lejos, o con un teléfono), en cuanto se le oiga. Si calló o se cortaba, se le da un rato.
        return suyo ? REPONERSE : 1
      }
      if (cortes.length >= FALLOS_MAX) return REPONERSE
      const suelto = Date.now()
      if (!cayo) this.#di(`Suelto el Bluetooth ${sueltoS} s por si otro quiere entrar`)
      await this.#hasta(() => suelto + (cayo ? this.#cadaS : sueltoS) * 1000)
    }
    return 0
  }
  #presentar(e: Inversor['equipo'], m: Modelo) {
    this.#equipo = { ...e, serie: e.serie && `…${e.serie.slice(-4)}`, visto: new Date().toISOString() }
    this.#di(`Reconocido: ${presentar(m, e.modelo)} (${e.perfil})`)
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
    // Con las direcciones dichas, la de la última vez solo vale si es una de ellas.
    const recordada = leer<Recordada>(this.#archivo('ultimo-puerto.json'))
    const conocida = this.#o.ids && recordada && !this.#o.ids.includes(recordada.id) ? null : recordada
    const quien = !this.#deCero && conocida?.mapas === mapasDe(this.#o.perfiles) ? conocida.quien : null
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
      // Con varios, todos hablan el mismo Modbus: la trama propia de un fabricante no sabe a cuál pregunta.
      const perfiles = this.#canales.length ? this.#o.perfiles.map((p) => ({ ...p, comunicacion: { ...p.comunicacion, tramaPropia: undefined } })) : this.#o.perfiles
      const ids = this.#o.ids
      this.#inversor = await Inversor.conectar(destino, perfiles, conocida, this.#fin.signal, { ...(this.#o.grabador && { grabador: this.#o.grabador }), mirar: (t) => { if (this.#inversor) this.#enlace.trama(t); this.#mirar(t) } }, {
        // Lo probable va solo la primera vez: las direcciones raras, en la segunda y una de cada tres desde ahí.
        ...(!ids && this.#sinHallar % 3 === 1 && { otrosIds: OTRAS_DIRECCIONES }),
        ...(ids && { ids }), ...(quien && { recordado: quien }),
        alListar: (l) => { this.#busqueda = { van: 0, lista: l.map((d) => ({ baudios: d.ajustes.baudios, id: d.dialecto === 'lux' ? null : d.id })) } },
        alProbar: (_, van) => { if (this.#busqueda) this.#busqueda = { ...this.#busqueda, van }; this.#o.alCambiar?.() },
      })
    } finally { this.#busqueda = null; this.#o.alCambiar?.() }
    if (!this.#inversor) { this.#sinHallar++; this.#di('No contesta ningún inversor. Sigo probando.'); await this.#callado(); return false }
    this.#sinHallar = 0
    this.#deCero = false
    const e = this.#inversor.equipo
    // Lo del equipo anterior no se enseña con el nombre del nuevo.
    if (this.#perfil?.id !== this.#inversor.perfil?.id || (this.#serie && e.serie && this.#serie !== e.serie)) this.#valores = {}
    this.#serie = e.serie
    this.#equipo = { ...e, serie: e.serie && `…${e.serie.slice(-4)}`, visto: new Date().toISOString() }
    this.#perfil = this.#inversor.perfil
    this.#recordar('ultimo-puerto.json', { ...this.#inversor.direccion, perfil: e.perfil, quien: this.#inversor.recordado, mapas: mapasDe(this.#o.perfiles) } satisfies Recordada)
    this.#contesta = true
    this.#di(this.#inversor.modelo ? `Reconocido: ${presentar(this.#inversor.modelo, e.modelo)} (${e.perfil})` : 'Contesta un equipo que no conozco. No invento valores: usa el laboratorio.')
    const principal = this.#canales.find((c) => c.id === this.#inversor!.direccion.id)
    if (principal) { principal.inversor = this.#inversor; principal.recordado = this.#inversor.recordado; this.#contestaron = Date.now() }
    this.#anunciarEquipo()
    this.#pasar(e.perfil ? 'leyendo' : 'desconocido')
    // Con varios, los demás pueden ser conocidos aunque este no lo sea.
    if (e.perfil || principal) return true
    // Sin perfil no hay nada que leer; se suelta el puerto para que el laboratorio pueda usarlo.
    await this.#inversor.cerrar()
    this.#inversor = null
    await this.#pausa(60_000)
    return false
  }

  /**
   * Varios inversores en el mismo cable: una vuelta es preguntar a cada uno, por orden. Uno que calla deja de estar en la vuelta
   * y solo se le pregunta de vez en cuando, y nunca más de uno así por vuelta: los demás siguen a su ritmo.
   */
  async #leerPorTurnos() {
    const sondeoMs = this.#o.sondeoMs ?? SONDEO_MS
    while (!this.#fin.signal.aborted && !this.#reidentificar) {
      const t0 = Date.now()
      let sondeado = false
      for (const c of this.#canales) {
        if (this.#fin.signal.aborted || this.#reidentificar) break
        const callado = !c.inversor?.perfil || c.mudas >= 3
        if (callado) {
          if (sondeado || Date.now() < c.proxima) continue
          sondeado = true
          c.proxima = Date.now() + sondeoMs
        }
        if (!c.inversor?.perfil) {
          const de = this.#canales.find((x) => x.inversor?.perfil)?.inversor ?? this.#inversor!
          c.inversor = await Inversor.enElMismoCable(de, c.id, this.#o.perfiles, this.#fin.signal, c.recordado)
          if (!c.inversor) { await this.#comunicacion(false, undefined, c.id); continue }
          c.mudas = c.dudas = 0
          c.recordado = c.inversor.recordado
          this.#di(c.inversor.modelo ? `Reconocido en la dirección ${c.id}: ${presentar(c.inversor.modelo, c.inversor.equipo.modelo)}` : `En la dirección ${c.id} contesta un equipo que no conozco`)
          this.#anunciarUno(c)
          if (!c.inversor.perfil) continue
        }
        if ((await this.#turno(c, t0)) === 'ocupado') return
      }
      const todos = this.#canales.every((c) => !c.inversor?.perfil || c.mudas >= 3)
      if (todos) {
        this.#contesta = false
        await this.#callado()
        // Un rato sin ninguno: quizá cambiaron los ajustes. Se vuelve a buscar.
        if (!this.#dormido && Date.now() - this.#contestaron >= (this.#o.silencioS ?? 30) * 1000) return
      }
      await this.#pausa(Math.max(100, this.#ritmoS * 1000 - (Date.now() - t0)))
    }
  }

  async #turno(c: Canal, t0: number): Promise<'ocupado' | undefined> {
    const inversor = c.inversor!, lentaMs = (this.#o.lentaS ?? 60) * 1000, tocaLenta = t0 - c.lenta >= lentaMs
    inversor.turno(c.mudas > 0)
    const antes = Date.now()
    this.#enlace.empieza()
    const v = await inversor.leer('rapida', ...(tocaLenta ? ['lenta' as const] : []))
    const ms = Date.now() - antes
    this.#enlace.acaba(ms)
    if (v.huboRespuesta) this.#enlace.sube()
    let dudoso = false
    if (v.huboRespuesta && (c.mudas || c.dudas || t0 - c.comprobado >= lentaMs || this.#novedad(v, c.alarmas))) {
      const mismo = await inversor.esElMismo()
      if (mismo) { c.dudas = 0; c.comprobado = Date.now() }
      else if (mismo === false || c.dudas) {
        if (++c.dudas >= 2) {
          this.#di(`En la dirección ${c.id} contesta otro equipo. Lo identifico de nuevo.`)
          Object.assign(c, { inversor: null, dudas: 0, proxima: 0 })
          return
        }
        dudoso = true
      }
    }
    await dormir(60)
    if (inversor.ajenas > this.#ajenas) {
      this.#ajenas = inversor.ajenas
      this.#limpias = 0
      this.#vueltas.mezcladas++
      this.#otroEquipo = true
      if (++this.#mezcladas === 1) this.#di(`${OTRO_PREGUNTA}: descarto esta lectura.`)
      if (this.#mezcladas >= 3 && !this.#o.compartido) { this.#mezcladas = 0; this.#pasar('cable_ocupado'); await this.#comunicacion(false, OTRO_PREGUNTA); return 'ocupado' }
    } else if (dudoso) {
      return
    } else if (v.huboRespuesta) {
      if (++this.#limpias >= 20) { this.#mezcladas = 0; this.#otroEquipo = false }
      c.mudas = 0
      if (tocaLenta) c.lenta = t0
      this.#respondio = this.#contesta = true
      this.#contestaron = Date.now()
      this.#dormir(false)
      // La ventana del Link enseña uno: el primero que se encontró. Los demás solo suman en la cuenta.
      if (c.id === this.#inversor!.direccion.id) this.#anotar(v, ms)
      else this.#vueltas.buenas++
      this.#pasar('leyendo')
      await this.#comunicacion(true)
      await this.#comunicacion(true, undefined, c.id)
      await this.#contar(v, inversor.perfil!, c)
    } else {
      this.#vueltas.mudas++
      if (Object.values(v.motivos).some((m) => ILEGIBLE.test(m))) this.#ruidosas++
      if (++c.mudas === 3) {
        c.proxima = Date.now() + (this.#o.sondeoMs ?? SONDEO_MS)
        // Si callan todos, se cuenta una vez y por todos.
        if (this.#canales.some((x) => x.inversor?.perfil && x.mudas < 3)) await this.#comunicacion(false, undefined, c.id)
      }
    }
  }

  /** Lo que cambiaría lo que se cuenta: un aviso que no estaba o la calle que se va. */
  #novedad(v: Vuelta, alarmas = this.#alarmas) {
    const red = v.valores['red.tension']
    return v.avisos.some((a) => alarmas.registro(a.codigo) === undefined) || (typeof red === 'number' && red <= SIN_RED_V && !this.#activos.has('red.sin_red'))
  }

  async #leerSinParar() {
    const inversor = this.#inversor!
    let lenta = 0, mudas = 0, ajenas = 0, mezcladas = 0, limpias = 0
    let callaDesde = 0, comprobado = Date.now(), dudas = 0
    while (!this.#fin.signal.aborted && !this.#reidentificar) {
      const t0 = Date.now()
      const tocaLenta = t0 - lenta >= (this.#o.lentaS ?? 60) * 1000
      this.#enlace.empieza()
      const v = await inversor.leer('rapida', ...(tocaLenta ? ['lenta' as const] : []))
      const ms = Date.now() - t0
      this.#enlace.acaba(ms)
      if (v.huboRespuesta) this.#enlace.sube()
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

  async #contar(v: Vuelta, perfil: Perfil, c?: Canal) {
    const ts = new Date().toISOString(), deCual = c && { idModbus: c.id }, alarmas = c?.alarmas ?? this.#alarmas
    const sol = v.valores['pv.potencia']
    if (typeof sol === 'number') this.#sol = sol
    this.#servidor.telemetria({ v: 1, ts, ...deCual, seq: this.#seq++, origen: this.#o.origen, valores: Object.fromEntries(Object.entries(sinIdentidad(v.valores)).filter(([k]) => sinAjustes(k))), fallidas: v.fallidas.filter(sinAjustes) })
    for (const e of alarmas.revisar(v, perfil)) await this.#evento({ ...e, ...deCual }, alarmas.registro(e.codigo))
    const red = this.#red.revisar(v.valores['red.tension'])
    if (red) await this.#evento(red)
  }

  async #orden(o: MsgOrden) {
    const t0 = Date.now()
    const deCual = o.orden === 'escaneo_profundo' && this.#canales.length ? { idModbus: (this.#canales.find((c) => c.id === o.idModbus) ?? this.#canales[0]!).id } : {}
    const responder = (r: { ok: boolean; error?: string; valores?: Vuelta['valores']; fallidas?: string[] }) =>
      this.#servidor.importante('respuesta', { ...sobre(), ...deCual, id: o.id, ...r, duracionMs: Date.now() - t0 })
    this.#di(`Orden: ${o.orden}`)
    try {
      if (o.orden === 'ritmo') {
        this.#ritmoS = o.segundos
        this.#recordar('ajustes.json', { ritmoS: o.segundos })
        this.#despertar.abort()
        this.#servidor.anunciarEstado()
        return await responder({ ok: true })
      }
      if (this.#ble) {
        // Aquí no se conecta por encargo: se lee cuando toca y se suelta.
        this.#anunciarEquipo()
        this.#repetir()
        return await responder(o.orden === 'identificar' && this.#contesta ? { ok: true } : { ok: false, error: this.#contesta ? 'Por Bluetooth solo se lee a su ritmo' : 'El inversor no contesta por Bluetooth' })
      }
      if (o.orden === 'identificar') {
        // Buscar deja un buen rato sin datos: solo se empieza de cero si lo que había dejó de contestar, o si alguien lo pide.
        if (o.forzar) { this.#deCero = true; for (const c of this.#canales) c.recordado = null }
        if (this.#inversor && (o.forzar || !this.#contesta)) this.#reidentificar = true
        this.#despertar.abort()
        for (let i = 0; i < 1200 && !this.#fin.signal.aborted && (this.#reidentificar || !this.#inversor); i++) await dormir(100)
        const e = this.#inversor?.equipo ?? this.#canales.find((c) => c.inversor)?.inversor!.equipo
        this.#anunciarEquipo()
        this.#repetir()
        return await responder(e ? { ok: true } : { ok: false, error: 'No contesta ningún inversor conocido' })
      }
      const canal = this.#canales.find((c) => c.id === o.idModbus) ?? this.#canales[0]
      const inversor = canal ? canal.inversor : this.#inversor
      if (!inversor?.perfil) return await responder({ ok: false, error: canal ? `El inversor de la dirección ${canal.id} no contesta` : 'No hay inversor conectado' })
      if (canal) inversor.turno(false)
      const ajenas = inversor.ajenas
      const v = await inversor.leer('rapida', 'lenta', 'unica', 'profunda')
      await dormir(60)
      if (inversor.ajenas > ajenas) return await responder({ ok: false, error: OTRO_PREGUNTA })
      if (v.huboRespuesta && (await inversor.esElMismo()) === false) {
        if (canal) { Object.assign(canal, { inversor: null, proxima: 0 }) } else this.#reidentificar = true
        this.#despertar.abort()
        return await responder({ ok: false, error: 'Contesta otro equipo: lo estoy identificando' })
      }
      await responder(v.huboRespuesta ? { ok: true, valores: v.valores, fallidas: v.fallidas } : { ok: false, error: 'El inversor no contesta' })
    } catch (e) { await responder({ ok: false, error: (e as Error).message }) }
  }
}
