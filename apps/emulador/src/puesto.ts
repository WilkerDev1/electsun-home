import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { equipo } from '@electsun/catalogo'
import type { Perfil } from '@electsun/contratos'
import { porCodigo } from './averias.ts'
import type { ConfigPlanta } from './config.ts'
import type { LinkVisto, Salida } from './enlace.ts'
import { Esclavo } from './esclavo.ts'
import { Imagen } from './imagen.ts'
import { Lector } from './lector.ts'
import { Operacion } from './operacion.ts'
import { Puerto, type Trafico } from './puerto.ts'
import { Radio, SENAL } from './radio.ts'
import { sembrar } from './sembrar.ts'

export function elegirPerfil(c: ConfigPlanta, perfiles: Perfil[]): Perfil {
  const p = c.perfil.map((id) => perfiles.find((x) => x.id === id)).find(Boolean)
  if (!p) throw new Error(`${c.nombre}: no existe ninguno de estos perfiles: ${c.perfil.join(', ')}. Hay: ${perfiles.map((x) => x.id).join(', ') || 'ninguno'}`)
  return p
}

/** Lo que se puede tocar del cable. `baudios` e `id` son ajustes del inversor; lo demás le pasa al cable. */
export interface AjustesCable { baudios?: number | undefined; id?: number | undefined; ruido?: number | undefined; perdidas?: number | undefined; suelto?: boolean | undefined }
/** `senal`, en dBm. `cortar`: se cae ahora, y el Link lo vuelve a buscar. */
export interface AjustesRadio { activa?: boolean | undefined; senal?: number | undefined; cortar?: true | undefined }
/** `tipo` y `categoria`, los del catálogo: dicen qué imagen le toca. */
export interface EquipoVisto { id: string; tipo: 'panel' | 'inverter' | 'battery'; categoria: string; marca: string; nombre: string; datos: Record<string, number | string> }
export interface EquiposPuestos { inversor: EquipoVisto; bateria: (EquipoVisto & { cantidad: number }) | null; /** El de cada string. */ paneles: EquipoVisto[] }
/** Unos equipos posibles para el sitio, con lo que hace falta para enseñarlos y cómo quedaron la última vez. */
export interface Combinacion {
  id: string; marca: string; perfil: string; kwp: number; paneles: number; panel: EquipoVisto
  inversor: EquipoVisto; bateria: (EquipoVisto & { cantidad: number; kwh: number }) | null
  soc: number | null; producido: number | null
}

const DATOS = ['powerKW', 'maxAcPowerKW', 'maxPvPowerKW', 'mpptCount', 'voltageMPPT', 'maxEfficiencyPct', 'capacityKWh', 'capacityAh', 'voltageV', 'maxChargeCurrentA', 'maxDischargeCurrentA', 'cycles', 'dodPct', 'powerW', 'voc', 'vmp', 'isc', 'imp', 'efficiencyPct', 'weightKg', 'dimensions'] as const
function visto(id: string): EquipoVisto {
  const e = equipo(id)
  if (!e) throw new Error(`No está en el catálogo: ${id}`)
  return { id, tipo: e.type, categoria: e.category ?? '', marca: e.brand.replace(/Tek$/, ''), nombre: e.modelSeries, datos: Object.fromEntries(DATOS.flatMap((k) => (e[k] === undefined || e[k] === 0 ? [] : [[k, e[k] as number | string]]))) }
}

export interface OpcionesPuesto { combinaciones: ConfigPlanta[]; perfiles: Perfil[]; datos: string; elegida?: string | undefined; link?: LinkVisto | null; salida?: Salida | null; alElegir?: (id: string) => void }

/** Un sitio con todo lo suyo: física, reloj, perfil y puerto. Admite varias combinaciones de equipos; cada una conserva su estado. */
export class Puesto {
  operacion!: Operacion
  perfil!: Perfil
  imagen!: Imagen
  puerto: Puerto | null = null
  readonly trafico = new Set<(t: Trafico) => void>()
  readonly combinaciones: ConfigPlanta[]
  readonly lector = new Lector()
  readonly link: LinkVisto | null
  readonly salida: Salida | null
  cambiandoA: string | null = null
  /** El Bluetooth del inversor, si es de los que lo tienen. Nadie pregunta por él hasta que se enciende. */
  radio: Radio | null = null
  private readonly o: OpcionesPuesto
  private readonly vividas = new Map<string, Operacion>()
  private readonly sembradas = new Map<string, Promise<void>>()
  /** Velocidad y dirección cambiadas a mano: son de cada inversor. */
  private readonly ajustes = new Map<string, { baudios?: number; id?: number }>()
  private readonly fichas = new Map<string, EquiposPuestos>()
  private turno: Promise<unknown> = Promise.resolve()
  private readonly fin = new AbortController()

  constructor(o: OpcionesPuesto) {
    this.o = o
    this.combinaciones = o.combinaciones
    this.link = o.link ?? null
    this.salida = o.salida ?? null
  }

  get config() { return this.operacion.planta.config }
  get nombre() { return this.combinaciones[0]!.nombre }
  get elegida() { return this.operacion ? this.config.combinacion : this.inicial.combinacion }
  private get inicial() { return this.combinaciones.find((c) => c.combinacion === this.o.elegida) ?? this.combinaciones[0]! }
  /** La de fábrica sigue en el archivo de siempre. */
  private archivo = (c: ConfigPlanta) => resolve(this.o.datos, 'emulador', c === this.combinaciones[0] ? `${c.nombre}.json` : `${c.nombre}.${c.combinacion}.json`)

  /** Vive su historia desde la instalación, si aún no la tiene. */
  sembrar(c = this.inicial): Promise<void> {
    let p = this.sembradas.get(c.combinacion)
    if (!p) this.sembradas.set(c.combinacion, p = sembrar(c, this.archivo(c), this.fin.signal).catch((e) => { this.sembradas.delete(c.combinacion); throw e }))
    return p
  }

  async montar(): Promise<void> {
    await this.sembrar()
    this.vestir(this.inicial)
    const { ruido, perdidas, retrasoMs, eco } = this.config.modbus.imperfecciones
    this.puerto = new Puerto({
      ...this.enchufe(), ruta: resolve(this.o.datos, 'puertos', this.nombre), imperfecciones: { ruido, perdidas, retrasoMs, eco },
      encendido: () => this.operacion.planta.foto.encendido, alTrafico: (t) => { if (!this.radio?.activa) this.contar(t) }, hayQuienMire: () => this.trafico.size > 0,
    })
    await this.puerto.abrir()
  }

  private contar = (t: Trafico) => { for (const f of this.trafico) f(t) }

  private vivida(c: ConfigPlanta): Operacion {
    let o = this.vividas.get(c.combinacion)
    if (!o) this.vividas.set(c.combinacion, o = new Operacion(c, this.archivo(c)))
    return o
  }
  private vestir(c: ConfigPlanta): void {
    const o = this.operacion = this.vivida(c)
    this.perfil = elegirPerfil(c, this.o.perfiles)
    this.imagen = new Imagen(this.perfil, o.planta)
    this.radio = c.inversor.gemelo === 'weco-xts' ? new Radio({
      perfil: this.perfil, encendido: () => this.operacion.planta.foto.encendido, alTrafico: (t) => { if (this.trafico.size) this.contar(t) },
      esclavo: () => new Esclavo(this.ajustes.get(c.combinacion)?.id ?? c.modbus.id ?? this.perfil.comunicacion.ids[0]!, this.imagen, c.serie), alCambiar: () => this.alCambiar?.(),
    }) : null
  }
  /** Algo cambió sin que nadie lo pidiera: que lo vea quien esté mirando. */
  alCambiar: (() => void) | null = null

  /** Conecta, suelta, aleja o corta el Bluetooth simulado. */
  async ajustarRadio({ activa, senal, cortar }: AjustesRadio): Promise<void> {
    const r = this.radio
    if (!r) throw new RangeError('A este inversor no se le puede hablar por Bluetooth')
    if (senal !== undefined) r.senal = Math.min(SENAL.mejor, Math.max(SENAL.peor, senal))
    if (activa) { await this.lector.parar(); r.encender() } else if (activa === false) await r.apagar()
    if (cortar) await r.cortar()
  }

  /** Enciende o apaga avisos por el código del fabricante: `{"C8": true}`. */
  provocar(pedidos: Record<string, boolean>): void {
    if (!this.config.inversor.gemelo) throw new RangeError('A este inversor no se le provocan los avisos por código')
    this.operacion.ajustar(porCodigo(this.perfil, this.operacion.planta, pedidos))
  }

  /** Cómo habla por el cable el inversor que está puesto. */
  private enchufe() {
    const { comunicacion: k } = this.perfil, { modbus, serie, combinacion } = this.config, a = this.ajustes.get(combinacion)
    const id = a?.id ?? modbus.id ?? k.ids[0]!
    this.imagen.direccion = id
    // Iguales y con el mismo sol: miden lo mismo que el primero. Se distinguen por la dirección y la serie.
    const otros = modbus.otros.filter((x) => x !== id).map((x) => {
      const suya = `${serie.slice(0, -2)}${String(x).padStart(2, '0')}`, imagen = new Imagen(this.perfil, this.operacion.planta)
      Object.assign(imagen, { direccion: x, serie: suya })
      return new Esclavo(x, imagen, suya)
    })
    return { baudios: a?.baudios ?? modbus.baudios ?? k.baudios[0]!, paridad: k.paridad, exigirVelocidad: modbus.exigirVelocidad, ritmoMs: k.pausaMs, esclavo: new Esclavo(id, this.imagen, serie), otros }
  }

  /** Cambia de equipos. El sitio sigue en el mismo momento; en el cable es desenchufar un inversor y enchufar otro. */
  elegir(id: string): Promise<void> {
    const c = this.combinaciones.find((x) => x.combinacion === id)
    if (!c) throw new RangeError(`No hay equipos «${id}» para ${this.nombre}`)
    const vez = this.turno.then(async () => {
      if (id === this.elegida || this.fin.signal.aborted) return
      this.cambiandoA = id
      try {
        await this.sembrar(c)
        if (this.fin.signal.aborted) return
        const preguntaba = this.lector.activo
        await this.lector.parar()
        await this.radio?.apagar()
        const antes = this.operacion
        await antes.quieta()
        antes.guardar()
        // Llegar puede costar segundos: va antes de ponerla. Luego solo falta lo que pasó mientras.
        await this.vivida(c).seguirSinParar(antes.momento)
        if (this.fin.signal.aborted) return
        this.vestir(c)
        this.operacion.seguir(antes.momento)
        this.operacion.guardar()
        await this.puerto?.cambiar(this.enchufe())
        this.o.alElegir?.(id)
        if (preguntaba) await this.preguntar()
      } finally { this.cambiandoA = null }
    })
    this.turno = vez.catch(() => {})
    return vez
  }

  /** Nulo si quedó alguien preguntando; si no, por qué no pudo. */
  async preguntar(): Promise<string | null> { await this.radio?.apagar(); return this.puerto ? this.lector.empezar(this.puerto, this.perfil.id) : 'Esta planta no tiene puerto' }

  async ajustarCable({ baudios, id, ruido, perdidas, suelto }: AjustesCable): Promise<void> {
    const p = this.puerto
    if (!p) return
    if (baudios !== undefined && !this.perfil.comunicacion.baudios.includes(baudios)) throw new RangeError(`Este inversor habla a ${this.perfil.comunicacion.baudios.join(' o ')} baudios`)
    if (ruido !== undefined) p.opciones.imperfecciones.ruido = ruido
    if (perdidas !== undefined) p.opciones.imperfecciones.perdidas = perdidas
    if (suelto !== undefined) p.opciones.suelto = suelto
    if (baudios === undefined && id === undefined) return
    const { combinacion } = this.config
    this.ajustes.set(combinacion, { ...this.ajustes.get(combinacion), ...(baudios !== undefined && { baudios }), ...(id !== undefined && { id }) })
    // Se cambia en la pantalla del inversor: el cable sigue enchufado y quien leía deja de oírlo.
    Object.assign(p.opciones, this.enchufe())
    if (this.lector.activo) { await this.lector.parar(); await this.preguntar() }
  }

  /** Los equipos que están puestos ahora. */
  get equipos(): EquiposPuestos {
    const c = this.config
    let x = this.fichas.get(c.combinacion)
    if (!x) this.fichas.set(c.combinacion, x = { inversor: { ...visto(c.inversor.catalogoId), nombre: c.modelo }, bateria: c.bateria && { ...visto(c.bateria.catalogoId), cantidad: c.bateria.cantidad }, paneles: c.mppts.map((m) => visto(m.panel)) })
    return x
  }

  /** Las que se pueden poner, con lo último que se sabe de cada una. */
  opciones(): Combinacion[] {
    return this.combinaciones.map((c) => {
      const e = c === this.config ? this.operacion.planta.estado : leerEstado(this.archivo(c))
      const panel = visto(c.mppts[0]!.panel), paneles = c.mppts.reduce((s, m) => s + m.enSerie * m.paralelo, 0)
      const inversor = visto(c.inversor.catalogoId), pila = c.bateria && visto(c.bateria.catalogoId)
      return {
        id: c.combinacion, marca: inversor.marca, perfil: elegirPerfil(c, this.o.perfiles).id, paneles, panel, inversor: { ...inversor, nombre: c.modelo },
        kwp: Math.round(c.mppts.reduce((s, m) => s + m.enSerie * m.paralelo * Number(equipo(m.panel)!.powerW), 0) / 10) / 100,
        bateria: pila && { ...pila, cantidad: c.bateria!.cantidad, kwh: Math.round(Number(pila.datos.capacityKWh) * c.bateria!.cantidad * 100) / 100 },
        soc: e?.bateria ? Math.round(e.bateria.soc * 100) : null, producido: e ? Math.round(e.total.pv) : null,
      }
    })
  }

  async parar(): Promise<void> {
    this.fin.abort()
    for (const o of this.vividas.values()) o.dejar()
    await this.turno
    await this.lector.parar()
    await this.radio?.apagar()
    this.operacion?.guardar()
    await this.puerto?.cerrar()
    await this.salida?.cerrar()
  }
}

function leerEstado(archivo: string): Operacion['planta']['estado'] | null {
  try { return JSON.parse(readFileSync(archivo, 'utf8')).estado } catch { return null }
}

/** Qué equipos quedaron puestos en cada sitio. */
export function recuerdo(datos: string) {
  const archivo = resolve(datos, 'emulador', 'elegidas.json')
  let elegidas: Record<string, string> = {}
  try { elegidas = JSON.parse(readFileSync(archivo, 'utf8')) } catch { /* la primera vez no hay */ }
  return {
    de: (nombre: string): string | undefined => elegidas[nombre],
    apuntar(nombre: string, id: string) {
      elegidas = { ...elegidas, [nombre]: id }
      mkdirSync(dirname(archivo), { recursive: true })
      writeFileSync(`${archivo}.tmp`, JSON.stringify(elegidas))
      renameSync(`${archivo}.tmp`, archivo)
    },
  }
}
