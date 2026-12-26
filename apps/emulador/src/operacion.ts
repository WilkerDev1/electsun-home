import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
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

/** Una planta en marcha: lleva su reloj, guarda su estado y permite moverla en el tiempo. */
export class Operacion {
  readonly planta: Planta
  velocidad = 1
  pausado = false
  puntos: PuntoDia[] = []
  private ancla: { real: number; simulado: number } | null = null // nulo = hora real
  private real: { estado: Estado; puntos: PuntoDia[] } | null = null
  private resumen = new Resumen()
  private readonly noches = new Map<number, Estado>()
  private readonly archivo: string | null
  private guardado = ahora()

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

  ajustar(a: Ajustes): void {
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
    if (a.hora === null) this.volver()
    else if (a.hora !== undefined) {
      // Al mover el reloj, lo puesto a mano viaja con él: manda hasta la medianoche del día al que se llega.
      const { nubes, aparatos } = control
      this.saltar(a.hora)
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
  seguir(m: Momento): void {
    const { control } = this.planta
    const { fallas: _, bateria: _b, codigos: _c, modo: _m, ...natural } = controlNatural()
    if (m.hora === null || Math.abs(m.hora - this.planta.estado.t) > 2) Object.assign(control, natural)
    if (m.hora === null) { this.volver(); this.avanzar(ahora()) }
    else {
      if (Math.abs(m.hora - this.planta.estado.t) > 2) this.saltar(m.hora)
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

  private volver(): void {
    this.velocidad = 1
    this.pausado = false
    if (!this.real) return
    const { estado, puntos } = this.real
    this.reponer(estado)
    this.puntos = puntos
    for (const [d, e] of this.noches) if (e.t > estado.t) this.noches.delete(d)
    this.ancla = null
    this.real = null
    this.avanzar(ahora())
  }

  private saltar(t: number): void {
    const origen = this.planta.estado.t
    if (t < this.inicio + 86400 || t > ahora() + ANIO) throw new RangeError('La hora debe estar entre la instalación de la planta y un año más')
    this.salir()
    if (t < origen) {
      const noche = [...this.noches.values()].filter((e) => e.t <= t).sort((a, b) => b.t - a.t)[0]
      this.reponer(noche ?? new Planta(this.planta.config).estado)
      this.puntos = []
      this.resumen = new Resumen()
    }
    this.avanzar(t)
  }

  /** Cambia el estado sin que los totales retrocedan: un contador real nunca lo hace. */
  private reponer(nuevo: Estado): void {
    const viejo = this.planta.estado.total
    this.planta.estado = structuredClone(nuevo)
    delete this.planta.estado.publicado // lo que enseñe, con los totales de ahora
    this.planta.estado.total = mayores(viejo, this.planta.estado.total)
  }

  private get inicio() { return Date.parse(`${this.planta.config.instalada}T04:00:00Z`) / 1000 }

  private avanzar(hasta: number): void {
    const { planta } = this
    let dia = planta.estado.dia
    planta.avanzar(hasta, this.velocidad <= 5 ? 1 : 10, (f, dt) => {
      const e = planta.estado
      if (e.dia !== dia) {
        dia = e.dia
        this.puntos = []
        this.noches.set(dia, structuredClone(e))
        if (this.noches.size > 400) this.noches.delete(this.noches.keys().next().value!)
      }
      const p = this.resumen.sumar(f, dt, e)
      if (p) this.puntos.push(p)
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
