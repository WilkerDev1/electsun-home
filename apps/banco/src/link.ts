import type { FaseLink, Perfil, TramaLink, VistaLink } from '@electsun/contratos'
import { CAMINOS, type Camino, type Conexion, type Perdido } from './camino.ts'
import type { Resultado } from './pruebas.ts'

/** Una línea del registro. */
export interface Apunte { n: number; ts: string; que: 'fase' | 'dice' | 'conexion'; texto: string; mal?: true }
/** Lo que se sabe de un Link en la lista. */
export interface Ficha {
  id: string
  camino: Camino
  nombre: string
  /** Contesta ahora. */
  esta: boolean
  porQue: Perdido | null
  vista: VistaLink | null
  /** Solo en los emulados: la planta que tiene al otro lado del cable. */
  planta?: string
  puerto?: number
  pruebas: Resultado[] | null
  probando: boolean
}
export type Evento = { que: 'ficha'; dato: Ficha } | { que: 'trafico'; dato: TramaLink[] } | { que: 'registro'; dato: Apunte[] }

export const FASES: Record<FaseLink, string> = {
  arrancando: 'Arrancando', sin_adaptador: 'Sin adaptador', oyendo: 'Oyendo el cable', cable_ocupado: 'Cable ocupado', buscando: 'Buscando el inversor', leyendo: 'Leyendo',
  no_contesta: 'El inversor no contesta', dormido: 'Inversor dormido', desconocido: 'Inversor desconocido',
}
const MALAS = new Set<FaseLink>(['sin_adaptador', 'cable_ocupado', 'no_contesta', 'desconocido'])
const APUNTES = 400, TRAMAS = 80

/** El nombre Bluetooth de un inversor lleva parte de su serie, y una carpeta, el nombre de quien usa la máquina. */
export const limpio = (t: string) => t.replace(/\bBLE[0-9A-Z]{6}\b/g, 'BLE…').replace(/(?<![\w/])\/(?!dev\/)(?:[^\s/…]+\/)+/g, '')

const HORAS = new Set(['ts', 'desde', 'visto', 'arranque'])
/** Corre las horas de un Link que no sabe qué día es: las suyas cuentan desde que encendió, y al contestar dice en cuál va. */
export function correr<T>(x: T, ms: number): T {
  if (Array.isArray(x)) return x.map((y) => correr(y, ms)) as T
  if (typeof x !== 'object' || x === null) return x
  return Object.fromEntries(Object.entries(x).map(([k, y]) => [k, HORAS.has(k) && typeof y === 'string' ? new Date(Date.parse(y) + ms).toISOString() : correr(y, ms)])) as T
}

/** Un Link abierto, venga por donde venga: su última vista, lo que ha ido pasando y quién lo está mirando. */
export class LinkAbierto {
  readonly id: string
  readonly camino: Camino
  readonly nombre: string
  readonly planta: string | undefined
  readonly puerto: number | undefined
  readonly #c: Conexion
  readonly #oyen = new Set<(e: Evento) => void>()
  #vista: VistaLink | null = null
  #esta = false
  #porQue: Perdido | null = null
  #apuntes: Apunte[] = []
  #tramas: TramaLink[] = []
  #n = 0
  /** Lo que hay que sumar a sus horas, si no está en hora. */
  #corre = 0
  pruebas: Resultado[] | null = null
  probando = false

  constructor(o: { id: string; camino: Camino; nombre: string; conexion: Conexion; planta?: string; puerto?: number }) {
    if (!CAMINOS[o.camino].hecho) throw new Error(`Todavía no se llega a un Link por «${CAMINOS[o.camino].nombre}»`)
    this.id = o.id; this.camino = o.camino; this.nombre = o.nombre; this.planta = o.planta; this.puerto = o.puerto
    this.#c = o.conexion
    this.#c.oir({
      vista: (v) => this.#llega(v),
      tramas: (x) => { const t = this.#corre ? correr(x, this.#corre) : x; this.#tramas = [...this.#tramas, ...t].slice(-TRAMAS); this.#avisar({ que: 'trafico', dato: t }) },
      perdido: (por) => {
        if (!this.#esta && this.#porQue === por) return
        if (this.#esta) this.#apuntar({ que: 'conexion', texto: por === 'otro_idioma' ? 'Contesta algo que no se entiende' : 'El Link dejó de contestar', mal: true })
        this.#esta = false; this.#porQue = por
        this.cambio()
      },
    })
  }

  #llega(dicha: VistaLink) {
    this.#corre = dicha.reloj?.enHora === false ? Date.now() - Date.parse(dicha.ts) : 0
    const v = this.#corre ? correr(dicha, this.#corre) : dicha, a = this.#vista, { ts } = v
    if (!this.#esta) this.#apuntar({ ts, que: 'conexion', texto: `Conectado con ${v.link}` })
    if (!this.#esta || a?.fase !== v.fase) this.#apuntar({ ts, que: 'fase', texto: FASES[v.fase], ...(MALAS.has(v.fase) && { mal: true }) })
    const dice = v.dice && limpio(v.dice)
    if (dice && dice !== a?.dice) this.#apuntar({ ts, que: 'dice', texto: dice })
    this.#vista = { ...v, dice }
    this.#esta = true; this.#porQue = null
    this.cambio()
  }
  #apuntar(x: Omit<Apunte, 'n' | 'ts'> & { ts?: string }) {
    const apunte: Apunte = { ts: new Date().toISOString(), ...x, n: ++this.#n }
    this.#apuntes = [...this.#apuntes, apunte].slice(-APUNTES)
    this.#avisar({ que: 'registro', dato: [apunte] })
  }
  #avisar(e: Evento) { for (const f of this.#oyen) f(e) }
  cambio() { this.#avisar({ que: 'ficha', dato: this.ficha }) }

  get vista() { return this.#esta ? this.#vista : null }
  get registro(): readonly Apunte[] { return this.#apuntes }
  get ficha(): Ficha {
    return {
      id: this.id, camino: this.camino, nombre: this.nombre, esta: this.#esta, porQue: this.#porQue, vista: this.#vista, pruebas: this.pruebas, probando: this.probando,
      ...(this.planta && { planta: this.planta }), ...(this.puerto && { puerto: this.puerto }),
    }
  }
  perfil(): Promise<Perfil | null> { return this.#c.perfil() }
  /** Primero lo que ya se sabe; después, lo que vaya pasando. Devuelve cómo dejar de oírlo. */
  oir(f: (e: Evento) => void): () => void {
    f({ que: 'ficha', dato: this.ficha })
    f({ que: 'registro', dato: this.#apuntes })
    if (this.#tramas.length) f({ que: 'trafico', dato: this.#tramas })
    this.#oyen.add(f)
    return () => { this.#oyen.delete(f) }
  }
  cerrar() { this.#c.cerrar(); this.#oyen.clear() }
}
