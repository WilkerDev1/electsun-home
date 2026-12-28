import type { Api } from '@electsun/contratos'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { get, type ClientRequest, type IncomingMessage, type ServerResponse } from 'node:http'
import { connect, createServer, type Server, type Socket } from 'node:net'
import { dirname } from 'node:path'
import { canal } from './canal.ts'
import { TRAMO } from './operacion.ts'
import { fechaLocal } from './tiempo.ts'
import type { Vista } from '../../link/src/ventana.ts'

/** Lo que un Link cuenta de sí mismo, sin las lecturas: de esas ya sabe más la planta. */
export type LinkResumen = Omit<Vista, 'valores' | 'avisos'> & { leidos: number }

/** Mira por la ventana local de un Electsun Link. Solo pregunta. */
export class LinkVisto {
  /** Nulo si no hay ningún Link en esa ventana. */
  vista: LinkResumen | null = null
  private preguntado = 0
  readonly url: string
  constructor(url: string) { this.url = url }

  /** Se llama tantas veces como se quiera: pregunta como mucho una vez por segundo. */
  refrescar(): void {
    if (Date.now() - this.preguntado < 950) return
    this.preguntado = Date.now()
    void fetch(`${this.url}/estado`, { signal: AbortSignal.timeout(2000) }).then(async (r) => {
      if (!r.ok) throw new Error(String(r.status))
      const { valores, avisos: _, ...v } = await r.json() as Vista
      this.vista = { ...v, leidos: Object.keys(valores).length }
    }).catch(() => { this.vista = null })
  }
}

const LOCALES = new Set(['127.0.0.1', 'localhost', '[::1]', '::1'])
const SALUDO = Buffer.from([0, 4, 0x4d, 0x51, 0x54, 0x54]) // «MQTT», con su largo delante
/** Si lo primero que se dice es el CONNECT de MQTT. Nulo mientras falten bytes para saberlo. */
export function saludaMqtt(b: Buffer): boolean | null {
  if (!b.length) return null
  if (b[0] !== 0x10) return false
  let i = 1
  while (i < 4 && b[i]! & 0x80) i++
  const dicho = b.subarray(i + 1, i + 1 + SALUDO.length)
  if (!SALUDO.subarray(0, dicho.length).equals(dicho)) return false
  return dicho.length === SALUDO.length || null
}

/**
 * El router de la casa: el Link sale a internet por aquí y desde la consola se le puede cortar.
 *
 * Es la única conexión cruda del emulador, y no puede servir para llegar a un inversor: solo escucha y solo sale en
 * esta máquina, y no abre el otro lado ni pasa un byte hasta que quien llama saluda en MQTT.
 */
export class Salida {
  cortada = false
  desde: string | null = null
  /** Último envío del Link hacia el servidor. */
  ultimo: string | null = null
  readonly destino: { host: string; port: number }
  private readonly servidor: Server
  /** Los Link que llaman, y lo que se abrió por cada uno que saludó. */
  private readonly idas = new Set<Socket>()
  private readonly vueltas = new Set<Socket>()

  constructor(destino: { host: string; port: number }) {
    if (!LOCALES.has(destino.host)) throw new RangeError(`La salida del Link emulado solo va a un broker de esta máquina, no a ${destino.host}`)
    this.destino = destino
    this.servidor = createServer((ida) => {
      if (this.cortada) return ida.destroy()
      let dicho = Buffer.alloc(0)
      const soltar = () => { ida.destroy(); this.idas.delete(ida) }
      this.idas.add(ida)
      ida.setNoDelay(true).on('error', soltar).on('close', soltar)
      const oir = (b: Buffer) => {
        dicho = Buffer.concat([dicho, b])
        const mqtt = saludaMqtt(dicho)
        if (mqtt === null) return
        ida.off('data', oir)
        if (mqtt) this.unir(ida, dicho); else soltar()
      }
      ida.on('data', oir)
    })
  }
  get conectados() { return this.vueltas.size }
  private colgar() {
    for (const s of [...this.idas, ...this.vueltas]) s.destroy()
    this.idas.clear(); this.vueltas.clear()
  }

  private unir(ida: Socket, saludo: Buffer): void {
    ida.pause()
    ida.unshift(saludo)
    const vuelta = connect(this.destino)
    const cerrar = () => { ida.destroy(); vuelta.destroy(); this.vueltas.delete(vuelta) }
    this.vueltas.add(vuelta)
    vuelta.setNoDelay(true).on('error', cerrar).on('close', cerrar)
    ida.on('close', cerrar).on('data', () => { this.ultimo = new Date().toISOString() })
    ida.pipe(vuelta).pipe(ida)
  }


  abrir(puerto: number): Promise<number> {
    return new Promise((ok, no) => {
      this.servidor.once('error', no)
      this.servidor.listen(puerto, '127.0.0.1', () => { this.servidor.off('error', no); ok((this.servidor.address() as { port: number }).port) })
    })
  }
  cortar(si: boolean): void {
    if (si === this.cortada) return
    this.cortada = si
    this.desde = new Date().toISOString()
    if (si) this.colgar()
  }
  cerrar(): Promise<void> {
    this.colgar()
    return new Promise((ok) => { if (this.servidor.listening) this.servidor.close(() => ok()); else ok() })
  }
}

const MIDE = { pv: 'pv.potencia', carga: 'carga.potencia', red: 'red.potencia', bateria: 'bateria.potencia', soc: 'bateria.soc' } as const
type Medida = keyof typeof MIDE
/** Media de cinco minutos de lo leído. Lo que no se leyó en ese rato es nulo: ni cero ni lo de antes. */
export type PuntoReal = { t: number } & Record<Medida, number | null>
export interface DiaReal { fecha: string; tramoSegundos: number; puntos: PuntoReal[]; /** Lo más que se ha visto dar a los paneles, para saber cuánto es mucho. */ mayor: number | null; /** Las entradas de paneles que alguna vez dieron algo: de noche no se distinguen de las vacías. */ entradas: number[] }
type Tramo = { t: number } & Partial<Record<Medida, [suma: number, veces: number]>>
interface Guardado { fecha: string; equipo: string | null; tramos: Tramo[]; mayor: number | null; entradas: number[] }

/** Lo que ha ido leyendo el Link hoy, en medias de cinco minutos. Vive en la carpeta de datos, fuera de git: recargar o reiniciar no lo borra. */
export class Diario {
  private x: Guardado = { fecha: '', equipo: null, tramos: [], mayor: null, entradas: [] }
  /** De cuándo es lo último apuntado de cada medida: la misma lectura no cuenta dos veces. */
  private readonly visto: Partial<Record<Medida, number>> = {}
  private readonly archivo: string | null
  private guardado = 0
  constructor(archivo: string | null) {
    this.archivo = archivo
    if (archivo) try { const g = JSON.parse(readFileSync(archivo, 'utf8')) as Guardado; if (Array.isArray(g.tramos)) this.x = { ...this.x, ...g } } catch { /* aún no hay */ }
  }

  apuntar(v: Vista): void {
    const { equipo: q, valores } = v, { x } = this, suyo = q && [q.perfil, q.modelo].join('/')
    if (suyo && x.equipo && suyo !== x.equipo) { x.tramos = []; x.mayor = null; x.entradas = [] } // la curva de otro inversor no es la de este
    if (suyo) x.equipo = suyo
    let nuevo = false
    for (const [k, clave] of Object.entries(MIDE) as [Medida, string][]) {
      const l = valores[clave], ts = l ? Date.parse(l.ts) / 1000 : NaN
      if (typeof l?.valor !== 'number' || !Number.isFinite(l.valor) || !Number.isFinite(ts) || ts <= (this.visto[k] ?? 0)) continue
      this.visto[k] = ts
      const fecha = fechaLocal(ts), t = Math.floor(ts / TRAMO) * TRAMO
      if (fecha < x.fecha) continue
      if (fecha > x.fecha) { x.fecha = fecha; x.tramos = [] }
      let p = x.tramos.find((y) => y.t === t)
      if (!p) { x.tramos.push(p = { t }); x.tramos.sort((a, b) => a.t - b.t) }
      const [suma, veces] = p[k] ?? [0, 0]
      p[k] = [suma + l.valor, veces + 1]
      if (k === 'pv') x.mayor = Math.max(x.mayor ?? 0, l.valor)
      nuevo = true
    }
    // Vatios sin voltios no son paneles: un XTS los dice de vez en cuando en una boca vacía.
    for (let k = 1; k <= 8; k++) if (Number(valores[`pv.${k}.potencia`]?.valor) > 5 && Number(valores[`pv.${k}.tension`]?.valor ?? 99) > 5 && !x.entradas.includes(k)) x.entradas.push(k)
    if (nuevo && Date.now() - this.guardado > 60_000) this.guardar()
  }

  /** De un día que ya pasó no se dice nada. */
  dia(ahora = Date.now() / 1000): DiaReal {
    const fecha = fechaLocal(ahora), { x } = this
    const media = (p: Tramo, k: Medida) => { const m = p[k]; return m ? Math.round((m[0] / m[1]) * 10) / 10 : null }
    return { fecha, tramoSegundos: TRAMO, mayor: x.mayor, entradas: x.entradas, puntos: x.fecha !== fecha ? [] : x.tramos.map((p) => ({ t: p.t, pv: media(p, 'pv'), carga: media(p, 'carga'), red: media(p, 'red'), bateria: media(p, 'bateria'), soc: media(p, 'soc') })) }
  }
  guardar(): void {
    this.guardado = Date.now()
    if (!this.archivo || !this.x.tramos.length) return
    try { mkdirSync(dirname(this.archivo), { recursive: true }); writeFileSync(`${this.archivo}.tmp`, JSON.stringify(this.x)); renameSync(`${this.archivo}.tmp`, this.archivo) } catch (e) { console.error(`No se pudo guardar el día del inversor real: ${(e as Error).message}`) }
  }
}

/** La reserva escrita en el `.env`: vacía, o algo que no es un porcentaje, es que no se sabe. */
export const reservaDe = (x: string | undefined): number | null => { const n = x?.trim() ? Number(x) : NaN; return n >= 0 && n < 100 ? n : null }
/** Cómo se presenta en la consola. `leyendo`: hay un Link y ha oído a su inversor hace poco. */
export interface RealVisto { nombre: string | null; escena: Api.Escena; leyendo: boolean; /** Lo que le cabe a su batería, si alguien lo dijo en el `.env`. */ bateriaKwh: number | null; /** Hasta qué % baja en un apagón, si alguien lo dijo. */ bateriaReserva: number | null }
export interface AjustesReal { nombre?: string | null; escena?: Api.Escena; bateriaKwh?: number | null; bateriaReserva?: number | null; /** Cuánto se le aguanta callado, en ms. */ calladoMs?: number; /** Dónde se guarda el día; nulo, solo en memoria. */ archivo?: string | null }

const REINTENTO = 2500, SEGUIDO = 5000, HACE_POCO = 3_600_000
/** El Link cuenta algo al menos cada 15 s, aunque sea cómo está su máquina. Tres veces eso sin una palabra es que se quedó colgado. */
const CALLADO = 45_000
/** La ventana del Link que lee el inversor real, reenviada a la consola. De aquí no sale ninguna orden: solo GET a tres rutas fijas. */
export class Real {
  readonly url: string
  readonly diario: Diario
  private readonly o: AjustesReal
  private ultima: Vista | null = null
  private mirado = 0
  private mirando: Promise<void> | null = null
  private reloj: NodeJS.Timeout | undefined
  constructor(url: string, o: AjustesReal = {}) { this.url = url.replace(/\/+$/, ''); this.o = o; this.diario = new Diario(o.archivo ?? null) }

  /** Lleva el día aunque nadie tenga la consola abierta. */
  seguir(): void {
    const mirar = async () => { await this.mirar(); if (this.reloj) this.reloj = setTimeout(() => void mirar(), SEGUIDO).unref() }
    this.reloj = setTimeout(() => void mirar(), 0).unref()
  }
  parar(): void { clearTimeout(this.reloj); this.reloj = undefined; this.diario.guardar() }
  private mirar(): Promise<void> {
    return this.mirando ??= this.pedir<Vista>('/estado').then((v) => { this.ultima = v; this.mirado = Date.now(); if (v) this.diario.apuntar(v) }).finally(() => { this.mirando = null })
  }
  async visto(): Promise<RealVisto> {
    if (!this.ultima || Date.now() - this.mirado > 2 * SEGUIDO) await this.mirar()
    const v = this.ultima
    return { nombre: this.o.nombre || null, escena: this.o.escena ?? 'casa', bateriaKwh: this.o.bateriaKwh ?? null, bateriaReserva: this.o.bateriaReserva ?? null, leyendo: !!v && (v.fase === 'leyendo' || v.fase === 'dormido' || (!!v.equipo && Date.now() - Date.parse(v.equipo.visto) < HACE_POCO)) }
  }

  /** Nulo si el Link no está en marcha. */
  async pedir<T>(ruta: '/estado' | '/perfil'): Promise<T | null> {
    try { const r = await fetch(this.url + ruta, { signal: AbortSignal.timeout(2500) }); return r.ok ? await r.json() as T : null } catch { return null }
  }

  /** Lo que emite el Link, tal cual. Si el Link no está, se dice con un `estado` nulo y se sigue probando. */
  vivo(req: IncomingMessage, res: ServerResponse): void {
    const c = canal(req, res)
    let pide: ClientRequest | undefined, otra: NodeJS.Timeout | undefined, fin = false, dicho = false
    // Para que el teléfono distinga una espera de una conexión muerta.
    const latido = setInterval(() => c.manda('latido', 0), 10_000)
    const sinLink = () => {
      if (fin) return
      if (!dicho) { dicho = true; c.manda('estado', null) }
      clearTimeout(otra)
      otra = setTimeout(empezar, REINTENTO)
    }
    const empezar = () => {
      pide = get(`${this.url}/vivo`, (r: IncomingMessage) => {
        if (r.statusCode !== 200) { r.resume(); return sinLink() }
        dicho = false
        let resto = ''
        r.setEncoding('utf8')
        r.on('data', (d: string) => {
          resto += d
          const corte = resto.lastIndexOf('\n\n')
          if (corte < 0) { if (resto.length > 2_000_000) r.destroy(); return }
          if (!c.lleno()) c.crudo(resto.slice(0, corte + 2))
          resto = resto.slice(corte + 2)
        })
        r.on('close', sinLink)
      }).on('error', sinLink)
      pide.setTimeout(this.o.calladoMs ?? CALLADO, () => pide?.destroy(new Error('El Link se quedó callado')))
    }
    empezar()
    res.on('close', () => { fin = true; clearInterval(latido); clearTimeout(otra); pide?.destroy() })
  }
}
