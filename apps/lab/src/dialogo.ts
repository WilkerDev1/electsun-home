import type { Perfil } from '@electsun/contratos'
import { abridorVolcado, LectorPerfil, Maestro, type Ritmo, type TramaOida, type Volcado, type Vuelta } from '@electsun/modbus'
import { valorEn } from './analisis.ts'
import { vedado } from './vedados.ts'

/** Una lectura que otro equipo repite por el cable. */
export interface Repetida { id: number; funcion: number; direccion: number; cantidad: number; veces: number; contestadas: number; rechazo: string | null; cadaMs: number | null }

/** Una respuesta que tarda más que esto ya no es de esa pregunta. */
const ESPERA = 3000

/**
 * Empareja lo que se oye en un cable donde hablan otros. En Modbus RTU la respuesta no dice a qué dirección corresponde:
 * solo vale la que llega justo detrás de su pregunta, del mismo equipo, con la misma función y del mismo tamaño.
 */
export class Dialogo {
  readonly #lecturas = new Map<string, Repetida & { tiempos: number[] }>()
  readonly #registros = new Map<number, Volcado['registros']>()
  #pendiente: { clave: string; id: number; funcion: number; direccion: number; cantidad: number; t: number } | null = null
  #orden: { id: number; funcion: number; direccion: number; t: number } | null = null
  /** Órdenes de escritura de otro equipo, sin contar el acuse de recibo. */
  escrituras = 0
  /** Respuestas sin pregunta a la que asignarlas: no se sabe de qué registro son y no se usan. */
  sueltas = 0

  oir(x: TramaOida, t = Date.now()) {
    if (x.tipo === 'desconocida' || x.tipo === 'pylontech') return
    if (x.tipo === 'escritura') {
      const o = this.#orden
      const acuse = o && o.id === x.id && o.funcion === x.funcion && o.direccion === x.direccion && t - o.t < ESPERA
      this.#orden = acuse ? null : { id: x.id, funcion: x.funcion, direccion: x.direccion, t }
      if (!acuse) this.escrituras++
      this.#pendiente = null
      return
    }
    if (x.tipo === 'pregunta') {
      const clave = `${x.id}:${x.funcion}:${x.direccion}+${x.cantidad}`
      const l = this.#lecturas.get(clave) ?? { id: x.id, funcion: x.funcion, direccion: x.direccion, cantidad: x.cantidad, veces: 0, contestadas: 0, rechazo: null, cadaMs: null, tiempos: [] }
      l.veces++
      l.tiempos.push(t)
      if (l.tiempos.length > 50) l.tiempos.shift()
      this.#lecturas.set(clave, l)
      this.#pendiente = { clave, id: x.id, funcion: x.funcion, direccion: x.direccion, cantidad: x.cantidad, t }
      return
    }
    const p = this.#pendiente
    this.#pendiente = null
    if (!p || p.id !== x.id || p.funcion !== x.funcion || t - p.t > ESPERA || (x.tipo === 'respuesta' && x.palabras.length !== p.cantidad)) { this.sueltas++; return }
    const l = this.#lecturas.get(p.clave)!
    if (x.tipo === 'excepcion') { l.rechazo = `excepción ${x.codigo}`; return }
    l.contestadas++
    const r = this.#registros.get(x.id) ?? {}
    this.#registros.set(x.id, r)
    // La clave del Wi-Fi puede pasar por el cable: no se guarda.
    x.palabras.forEach((w, i) => { if (!vedado(x.funcion, p.direccion + i, 1, null)) (r[x.funcion] ??= {})[p.direccion + i] = w })
  }

  get lecturas(): Repetida[] {
    return [...this.#lecturas.values()].map(({ tiempos, ...l }) => {
      const saltos = tiempos.slice(1).map((t, i) => t - tiempos[i]!).sort((a, b) => a - b)
      return { ...l, cadaMs: saltos.length ? saltos[saltos.length >> 1]! : null }
    }).sort((a, b) => a.id - b.id || a.funcion - b.funcion || a.direccion - b.direccion)
  }

  /** Lo contestado por un equipo. Sin decir cuál, el que más datos dio: en el mismo cable puede haber un medidor. */
  registros(preferidos: readonly number[] = []): { id: number; registros: Volcado['registros'] } | null {
    const cuantos = (r: Volcado['registros']) => Object.values(r).reduce((a, y) => a + Object.keys(y).length, 0)
    const id = preferidos.find((x) => this.#registros.has(x)) ?? [...this.#registros].sort((a, b) => cuantos(b[1]) - cuantos(a[1]))[0]?.[0]
    return id === undefined ? null : { id, registros: this.#registros.get(id)! }
  }
}

const TODO: Ritmo[] = ['rapida', 'lenta', 'unica', 'profunda']
/** Los valores del perfil que caben en lo leído u oído. Lo que no estaba se calla: no es un fallo del equipo. */
export async function valoresDe(v: Volcado, perfil: Perfil): Promise<{ vuelta: Vuelta; conocidos: number; total: number }> {
  const registros = perfil.registros.filter((r) => valorEn(v, r))
  const claves = new Set(registros.map((r) => r.clave))
  const recorte: Perfil = { ...perfil, bloques: [], registros, derivados: perfil.derivados.filter((d) => d.terminos.every((t) => claves.has(t.clave))) }
  const t = await abridorVolcado({ ...v, dialecto: 'rtu' })({ baudios: 9600, paridad: 'N', bitsParada: 1 })
  const vuelta = await new LectorPerfil(new Maestro(t, { dialecto: 'rtu' }), recorte, v.id).leer(...TODO)
  const suyas = new Set(registros.flatMap((r) => Array.from({ length: r.palabras }, (_, i) => `${r.funcion}:${r.direccion + i}`)))
  return { vuelta, conocidos: suyas.size, total: Object.values(v.registros).reduce((a, r) => a + Object.keys(r).length, 0) }
}
