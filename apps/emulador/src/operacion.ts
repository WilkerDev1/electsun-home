import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { setImmediate as dejarSitio } from 'node:timers/promises'
import type { Efecto } from './averias.ts'
import type { ConfigPlanta, Modo } from './config.ts'
import type { Aparato } from './consumo.ts'
import { CONTADORES, controlNatural, Planta, type Achaque, type Contadores, type Control, type Estado, type Falla, type Foto } from './planta.ts'
import { diaLocal } from './tiempo.ts'

/** Medias de cinco minutos, para dibujar el día. Potencias en W y SOC en %. */
export interface PuntoDia { t: number; pv: number; carga: number; red: number; bateria: number | null; soc: number | null }
export const TRAMO = 300

/** Junta pasos en puntos de cinco minutos. */
export class Resumen {
  private suma = { s: 0, pv: 0, carga: 0, red: 0, bateria: 0 }
  /** Devuelve el punto cuando se completa su tramo. */
  sumar(f: Foto, dt: number, e: Estado): PuntoDia | null {
    const s = this.suma
    s.s += dt; s.pv += f.pvW * dt; s.carga += f.cargaW * dt; s.red += f.redW * dt; s.bateria += (f.pila?.p ?? 0) * dt
    if (Math.floor(e.t / TRAMO) === Math.floor((e.t - dt) / TRAMO)) return null
    this.suma = { s: 0, pv: 0, carga: 0, red: 0, bateria: 0 }
    const m = (x: number) => Math.round(x / s.s)
    return { t: Math.floor(e.t / TRAMO) * TRAMO, pv: m(s.pv), carga: m(s.carga), red: m(s.red), bateria: f.pila && m(s.bateria), soc: e.bateria && Math.round(e.bateria.soc * 1000) / 10 }
  }
}

export interface Ajustes { velocidad?: number; pausado?: boolean; /** Segundos Unix, o nulo para volver a la hora real. */ hora?: number | null; /** Nulo: las que tocan ese día. */ nubes?: number | null; redPresente?: boolean; fallas?: Falla[]; /** Lo que le pasa a la batería, entero como `fallas`. */ bateria?: Achaque[]; /** Códigos provocados: se ponen y se quitan de uno en uno. */ codigos?: Map<string, Efecto | null>; /** Nulo: el que trae puesto. */ modo?: Modo | null; /** Nulo: vuelve a su costumbre. Lo que no se nombra queda como estaba. */ aparatos?: Partial<Record<Aparato, boolean | null>> }
/** Lo que es del sitio y no de sus equipos: el reloj, el cielo, la calle y lo que alguien encendió. Pasa de una combinación a otra. */
export interface Momento { /** Nulo: la hora real. */ hora: number | null; velocidad: number; pausado: boolean; control: Omit<Control, DelInversor> }
/** Lo que se le toca al inversor y no al sitio. */
type DelInversor = 'fallas' | 'bateria' | 'codigos' | 'modo'
const ahora = () => Date.now() / 1000
const ANIO = 366 * 86400
/** Lo más que se simula seguido antes de atender a los demás. Un salto de un año son unos cinco segundos de cuentas. */
const SEGUIDO_MS = 8
/** Una planta yendo a otro momento. Va en una copia: hasta que llega, quien lee sigue viendo el momento de siempre y no uno de paso. */
interface Viaje { planta: Planta; puntos: PuntoDia[]; resumen: Resumen; noches: Map<number, Estado> }
const deUnTiron = (g: Generator<void>) => { for (const _ of g); }

/** Una planta en marcha: lleva su reloj, guarda su estado y permite moverla en el tiempo. */
export class Operacion {
  readonly planta: Planta
  velocidad = 1
  pausado = false
  puntos: PuntoDia[] = []
  private ancla: { real: number; simulado: number } | null = null // nulo = hora real
  private real: { estado: Estado; puntos: PuntoDia[] } | null = null
  private resumen = new Resumen()
  private noches = new Map<number, Estado>()
  private readonly archivo: string | null
  private guardado = ahora()
  /** Los cambios que se piden de uno en uno, por orden. */
  private turno: Promise<unknown> = Promise.resolve()
  private dejada = false

  constructor(config: ConfigPlanta, archivo: string | null) {
    this.archivo = archivo
    const previo = archivo ? recuperar(config, archivo) : null
    this.planta = new Planta(config, previo?.estado)
    if (previo?.noche) this.noches.set(previo.noche.dia, previo.noche)
    this.puntos = previo?.puntos ?? []
    this.avanzar(ahora() - 1)
    this.planta.paso(1)
    this.guardar() // la primera vez simula desde la instalación: que no haya que repetirlo
  }

  get enHoraReal() { return this.ancla === null }

  /** Lleva la planta hasta donde diga su reloj. Se llama un par de veces por segundo. */
  tic(): void {
    if (this.pausado) return
    this.avanzar(this.ancla ? this.ancla.simulado + (ahora() - this.ancla.real) * this.velocidad : ahora())
    if (ahora() - this.guardado > 60) this.guardar()
  }

  ajustar(a: Ajustes): void { deUnTiron(this.cambiar(a)) }
  /** Lo mismo sin parar el programa: mover la hora puede costar segundos, y las demás plantas y quien pregunta no esperan. */
  ajustarSinParar(a: Ajustes): Promise<void> { return this.poco(() => this.cambiar(a)) }
  private poco(que: () => Generator<void>): Promise<void> {
    const vez = this.turno.then(async () => {
      let desde = performance.now()
      for (const _ of que()) if (performance.now() - desde > SEGUIDO_MS) {
        await dejarSitio()
        if (this.dejada) return
        desde = performance.now()
      }
    })
    this.turno = vez.catch(() => {})
    return vez
  }
  /** Cuando acabe lo que se le haya pedido. */
  async quieta(): Promise<void> { await this.turno }
  /** Se cierra el programa: un salto a medias no se termina. */
  dejar(): void { this.dejada = true }

  private *cambiar(a: Ajustes): Generator<void> {
    const { control } = this.planta
    if (a.fallas) control.fallas = new Set(a.fallas)
    if (a.bateria) control.bateria = new Set(a.bateria)
    for (const [k, x] of a.codigos ?? []) if (x) control.codigos.set(k, x); else control.codigos.delete(k)
    if (a.modo !== undefined) control.modo = a.modo
    if (a.nubes !== undefined) { control.nubes = a.nubes; control.diaNubes = diaLocal(this.planta.estado.t) }
    if (a.aparatos) {
      for (const [k, x] of Object.entries(a.aparatos) as [Aparato, boolean | null][]) if (x === null) delete control.aparatos[k]; else control.aparatos[k] = x
      control.diaAparatos = diaLocal(this.planta.estado.t)
    }
    if (a.redPresente !== undefined) {
      control.redCortada = !a.redPresente
      // Devolver la luz también termina el apagón natural que hubiera en curso.
      control.redForzadaHasta = a.redPresente ? this.planta.apagonNatural(this.planta.estado.t + 1) ?? 0 : 0
    }
    if (a.hora === null) yield* this.volver()
    else if (a.hora !== undefined) {
      // Al mover el reloj, lo puesto a mano viaja con él: manda hasta la medianoche del día al que se llega.
      const { nubes, aparatos } = control
      yield* this.saltar(a.hora)
      Object.assign(control, { nubes, aparatos, diaNubes: this.planta.estado.dia, diaAparatos: this.planta.estado.dia })
    }
    if (a.velocidad !== undefined && a.velocidad !== this.velocidad) { this.salir(); this.velocidad = a.velocidad }
    if (a.pausado !== undefined && a.pausado !== this.pausado) { this.salir(); this.pausado = a.pausado }
    if (this.ancla) this.ancla = { real: ahora(), simulado: this.planta.estado.t }
    this.planta.paso(1) // el cambio se ve en la siguiente lectura, aun en pausa
  }

  get momento(): Momento {
    const { fallas: _, bateria: _b, codigos: _c, modo: _m, ...control } = this.planta.control
    return { hora: this.ancla && this.planta.estado.t, velocidad: this.velocidad, pausado: this.pausado, control: structuredClone(control) }
  }

  /** Se pone en el momento de otra combinación del mismo sitio. Lo que pasó mientras no estaba se vive sin nada puesto a mano. */
  seguir(m: Momento): void { deUnTiron(this.ponerse(m)) }
  seguirSinParar(m: Momento): Promise<void> { return this.poco(() => this.ponerse(m)) }
  private *ponerse(m: Momento): Generator<void> {
    const { control } = this.planta
    const { fallas: _, bateria: _b, codigos: _c, modo: _m, ...natural } = controlNatural()
    if (m.hora === null || Math.abs(m.hora - this.planta.estado.t) > 2) Object.assign(control, natural)
    if (m.hora === null) { yield* this.volver(); this.avanzar(ahora()) }
    else {
      if (Math.abs(m.hora - this.planta.estado.t) > 2) yield* this.saltar(m.hora)
      this.salir()
      this.velocidad = m.velocidad
      this.pausado = m.pausado
      this.ancla = { real: ahora(), simulado: this.planta.estado.t }
    }
    Object.assign(control, structuredClone(m.control))
    this.planta.paso(1)
  }

  /** Deja la hora real y guarda dónde estaba la planta, para poder volver. */
  private salir(): void {
    if (this.ancla) return
    this.real = { estado: structuredClone(this.planta.estado), puntos: [...this.puntos] }
    this.ancla = { real: ahora(), simulado: this.planta.estado.t }
  }

  private *volver(): Generator<void> {
    if (this.real) {
      const { estado, puntos } = this.real
      const viaje = this.salida(estado, puntos, this.resumen, new Map([...this.noches].filter(([, e]) => e.t <= estado.t)))
      yield* this.adelantar(viaje, ahora(), 1)
      this.ancla = null
      this.real = null
      this.llegar(viaje)
    }
    this.velocidad = 1
    this.pausado = false
    if (!this.ancla) this.avanzar(ahora())
  }

  private *saltar(t: number): Generator<void> {
    const { estado } = this.planta, atras = t < estado.t
    if (t < this.inicio + 86400 || t > ahora() + ANIO) throw new RangeError('La hora debe estar entre la instalación de la planta y un año más')
    const noche = atras && [...this.noches.values()].filter((e) => e.t <= t).sort((a, b) => b.t - a.t)[0]
    const viaje = atras ? this.salida(noche || new Planta(this.planta.config).estado, [], new Resumen(), this.noches) : this.salida(null, this.puntos, this.resumen, this.noches)
    yield* this.adelantar(viaje, t, this.fino)
    this.salir()
    this.llegar(viaje)
  }

  /** `desde`: el estado del que parte; nulo, el de ahora mismo. */
  private salida(desde: Estado | null, puntos: PuntoDia[], resumen: Resumen, noches: Map<number, Estado>): Viaje {
    const { estado, control, config } = this.planta, suyo = structuredClone(desde ?? estado)
    if (desde) { delete suyo.publicado; suyo.total = mayores(estado.total, suyo.total) } // lo que enseñe, con los totales de ahora
    const planta = new Planta(config, suyo)
    Object.assign(planta.control, control)
    return { planta, puntos: [...puntos], resumen: Object.assign(new Resumen(), structuredClone(resumen)), noches: new Map(noches) }
  }

  /** Cambia el estado sin que los totales retrocedan, tampoco lo que avanzaron durante el viaje: un contador real nunca lo hace. */
  private llegar({ planta: p, puntos, resumen, noches }: Viaje): void {
    const { planta } = this, { nubes, aparatos, diaNubes, diaAparatos } = p.control
    p.estado.total = mayores(planta.estado.total, p.estado.total)
    planta.estado = p.estado
    if (p.foto) planta.foto = p.foto
    Object.assign(planta.control, { nubes, aparatos, diaNubes, diaAparatos })
    Object.assign(this, { puntos, resumen, noches })
  }

  private get inicio() { return Date.parse(`${this.planta.config.instalada}T04:00:00Z`) / 1000 }
  private get fino() { return this.velocidad <= 5 ? 1 : 10 }

  private avanzar(hasta: number): void {
    const { planta, puntos, resumen, noches } = this, v: Viaje = { planta, puntos, resumen, noches }
    deUnTiron(this.adelantar(v, hasta, this.fino))
    this.puntos = v.puntos
  }

  private *adelantar(v: Viaje, hasta: number, fino: number): Generator<void> {
    const { planta, noches } = v
    let dia = planta.estado.dia
    yield* planta.avanzando(hasta, fino, (f, dt) => {
      const e = planta.estado
      if (e.dia !== dia) {
        dia = e.dia
        v.puntos = []
        noches.set(dia, structuredClone(e))
        if (noches.size > 400) noches.delete(noches.keys().next().value!)
      }
      const p = v.resumen.sumar(f, dt, e)
      if (p) v.puntos.push(p)
    })
  }

  /** En disco solo queda la planta de la hora real; los paseos por el tiempo no se guardan, salvo los totales. */
  guardar(): void {
    this.guardado = ahora()
    if (!this.archivo) return
    const base = this.real ?? { estado: this.planta.estado, puntos: this.puntos }
    const estado = { ...base.estado, total: mayores(this.planta.estado.total, base.estado.total) }
    mkdirSync(dirname(this.archivo), { recursive: true })
    // Con la última medianoche, volver a una hora de hoy no obliga a simular desde la instalación.
    writeFileSync(`${this.archivo}.tmp`, JSON.stringify({ config: huella(this.planta.config), estado, puntos: base.puntos, noche: this.noches.get(estado.dia) }))
    renameSync(`${this.archivo}.tmp`, this.archivo)
  }
}

/** Lo guardado de una planta, o nulo si no hay o ya no corresponde a su configuración. Cada cambio a mano la adelanta un segundo: puede ir algo por delante del reloj. */
export function recuperar(config: ConfigPlanta, archivo: string): { estado: Estado; puntos: PuntoDia[]; noche?: Estado } | null {
  if (!existsSync(archivo)) return null
  try {
    const x = JSON.parse(readFileSync(archivo, 'utf8'))
    if (huella(JSON.parse(x.config)) === huella(config) && x.estado.t <= ahora() + 300) return x
    console.warn(`${config.nombre}: cambió la configuración, la planta empieza de nuevo`)
  } catch (e) { console.warn(`${config.nombre}: estado guardado ilegible (${(e as Error).message}), la planta empieza de nuevo`) }
  return null
}

/** Lo que define la física de la planta: si cambia, el estado guardado ya no sirve. */
const huella = ({ semilla, instalada, inversor: { notas: _, ...inversor }, mppts, bateria, casa }: ConfigPlanta) => JSON.stringify({ semilla, instalada, inversor, mppts, bateria, casa })
function mayores(a: Contadores, b: Contadores): Contadores {
  const m = { ...b, strings: b.strings.map((x, i) => Math.max(x, a.strings[i] ?? 0)) }
  for (const x of CONTADORES) m[x] = Math.max(a[x], b[x])
  return m
}
