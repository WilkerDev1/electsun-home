import type { Perfil } from '@electsun/contratos'
import { type Aviso, avisosDe, decodificar, fueraDeRango, type Valor } from './decodificar.ts'
import { ErrorModbus, type Maestro } from './maestro.ts'
import type { Funcion } from './trama.ts'

type Registro = Perfil['registros'][number]
export type Ritmo = Registro['ritmo']
export interface Bloque { funcion: Funcion; direccion: number; cantidad: number; registros: Registro[] }

/** Hueco que sale más barato leer que saltar: cada petición extra cuesta la pausa del bus y unos 25 bytes. */
const HUECO_MAX = 8

const fin = (r: Registro) => r.direccion + r.palabras

/** Agrupa registros en lecturas contiguas. Los bloques declarados por el perfil mandan; el resto se agrupa solo. */
export function planificar(perfil: Perfil, registros: readonly Registro[]): Bloque[] {
  const bloques: Bloque[] = []
  const sueltos = new Set(registros)
  for (const b of perfil.bloques) {
    const dentro = registros.filter((r) => sueltos.has(r) && r.funcion === b.funcion && r.direccion >= b.direccion && fin(r) <= b.direccion + b.cantidad)
    if (!dentro.length) continue
    dentro.forEach((r) => sueltos.delete(r))
    bloques.push({ ...b, registros: dentro })
  }
  for (const funcion of [3, 4] as const) {
    let actual: Bloque | null = null
    for (const r of [...sueltos].filter((x) => x.funcion === funcion).sort((a, b) => a.direccion - b.direccion)) {
      const hasta: number = actual ? Math.max(actual.direccion + actual.cantidad, fin(r)) : 0
      if (actual && r.direccion - (actual.direccion + actual.cantidad) <= HUECO_MAX && hasta - actual.direccion <= perfil.comunicacion.maxRegistros) {
        actual.cantidad = hasta - actual.direccion
        actual.registros.push(r)
      } else {
        actual = { funcion, direccion: r.direccion, cantidad: r.palabras, registros: [r] }
        bloques.push(actual)
      }
    }
  }
  return bloques
}

export interface Vuelta {
  valores: Record<string, Valor>
  /** Claves que se intentaron y no salieron: sin respuesta, excepción o valor imposible. */
  fallidas: string[]
  /** El equipo contestó que ese dato no existe ahora mismo. No es un fallo. */
  ausentes: string[]
  motivos: Record<string, string>
  avisos: Aviso[]
  /** Registros de alarma que sí se leyeron: solo de estos se puede afirmar que una alarma se apagó. */
  avisosLeidos: string[]
  /** Algo contestó, aunque fuera una excepción. */
  huboRespuesta: boolean
}

/** Por debajo de esta tensión no hay luz de la calle. */
export const SIN_RED_V = 50

/** Ninguno de los que se leen es mayor: más que esto es una lectura rota, y no abre el tope. */
const MAYOR_W = 400_000

/** Cada cuántas vueltas se vuelve a probar lo que el equipo dijo que no existe. */
const REPASO = 200
const claveDe = (b: Bloque) => `${b.funcion}:${b.direccion}+${b.cantidad}`

export class LectorPerfil {
  readonly #planes = new Map<string, Bloque[]>()
  readonly #noExisten = new Map<string, number>()
  readonly #buenos = new Set<string>()
  #vuelta = 0
  /** El tamaño que dice el propio equipo. Hasta que lo diga, el tope de una casa. */
  #kw: number | null = null

  readonly maestro: Maestro
  readonly perfil: Perfil
  readonly id: number

  constructor(maestro: Maestro, perfil: Perfil, id: number) {
    this.maestro = maestro
    this.perfil = perfil
    this.id = id
    maestro.conoce(id, perfil)
    maestro.pausaMs = perfil.comunicacion.pausaMs
    maestro.esperaMs = perfil.comunicacion.esperaMs
  }

  async leer(...ritmos: Ritmo[]): Promise<Vuelta> {
    this.#vuelta++
    const clave = ritmos.join()
    const plan = this.#planes.get(clave) ?? planificar(this.perfil, this.perfil.registros.filter((r) => ritmos.includes(r.ritmo)))
    const v: Vuelta = { valores: {}, fallidas: [], ausentes: [], motivos: {}, avisos: [], avisosLeidos: [], huboRespuesta: false }
    const siguiente: Bloque[] = []
    let silencios = 0
    // Primero lo que ya contestó alguna vez: dice si hay alguien antes de gastar esperas en lo dudoso.
    const orden = [...plan].sort((a, b) => Number(this.#buenos.has(claveDe(b))) - Number(this.#buenos.has(claveDe(a))))
    for (const b of orden) {
      if (silencios >= 2 && !v.huboRespuesta) {
        // Nadie contesta: no tiene sentido agotar la espera de cada bloque.
        this.#fallar(v, b.registros, 'Sin respuesta')
        siguiente.push(b)
        continue
      }
      const r = await this.#bloque(b, v)
      if (r === 'silencio') silencios++
      siguiente.push(...(Array.isArray(r) ? r : [b]))
    }
    this.#planes.set(clave, siguiente)
    for (const r of this.perfil.registros) if (r.soloCon && r.clave in v.valores && v.valores[r.soloCon] === 0) v.valores[r.clave] = 0
    this.#derivar(v)
    this.#situar(v)
    return v
  }

  #fallar(v: Vuelta, registros: Registro[], motivo: string) {
    for (const r of registros) { v.fallidas.push(r.clave); v.motivos[r.clave] = motivo }
  }

  /** Lee un bloque. Devuelve los trozos en que hubo que partirlo, para no tropezar dos veces con el mismo hueco. */
  async #bloque(b: Bloque, v: Vuelta): Promise<Bloque[] | 'silencio'> {
    const clave = claveDe(b)
    const visto = this.#noExisten.get(clave)
    if (visto !== undefined && this.#vuelta - visto < REPASO) return [b]
    let palabras: number[]
    try {
      palabras = await this.maestro.leer({ id: this.id, funcion: b.funcion, direccion: b.direccion, cantidad: b.cantidad })
    } catch (e) {
      if (!(e instanceof ErrorModbus) || e.fallo === 'cerrado') throw e
      const rechazo = e.fallo === 'excepcion'
      if (rechazo) v.huboRespuesta = true
      // Hay equipos que ante un hueco no dan excepción, se callan. Solo se parte si ese bloque nunca funcionó y el resto sí contesta.
      const partir = rechazo ? e.codigo !== 6 : !this.#buenos.has(clave) && v.huboRespuesta
      if (partir && b.registros.length > 1) {
        const trozos: Bloque[] = []
        for (const m of mitades(b)) {
          const r = await this.#bloque(m, v)
          trozos.push(...(Array.isArray(r) ? r : [m]))
        }
        return trozos
      }
      this.#fallar(v, b.registros, e.message)
      if (rechazo ? (e.codigo ?? 0) <= 3 : partir && v.huboRespuesta) this.#noExisten.set(clave, this.#vuelta)
      return rechazo ? [b] : 'silencio'
    }
    v.huboRespuesta = true
    this.#buenos.add(clave)
    this.#noExisten.delete(clave)
    for (const r of b.registros) {
      const w = palabras.slice(r.direccion - b.direccion, fin(r) - b.direccion)
      const d = decodificar(r, w, this.#kw)
      if (d.ok) {
        v.valores[r.clave] = d.valor
        if (r.clave === 'identidad.potenciaNominal' && typeof d.valor === 'number' && d.valor > 0 && d.valor <= MAYOR_W) this.#kw = d.valor / 1000
        if (r.clave.startsWith('alarma.') || r.clave.startsWith('falla.')) v.avisosLeidos.push(r.clave)
        v.avisos.push(...avisosDe(r, w))
      } else {
        if (d.motivo === 'invalido') v.fallidas.push(r.clave)
        else v.ausentes.push(r.clave)
        v.motivos[r.clave] = d.detalle
      }
    }
    return [b]
  }

  /** El «normal» de algunos híbridos (Deye) no distingue la red del respaldo: con la calle sin tensión, es respaldo. */
  #situar(v: Vuelta) {
    const t = v.valores['red.tension']
    if (this.perfil.tipoSistema === 'hibrido' && v.valores['inversor.estado'] === 'en_red' && typeof t === 'number' && t < SIN_RED_V) v.valores['inversor.estado'] = 'respaldo'
  }

  #derivar(v: Vuelta) {
    for (const d of this.perfil.derivados) {
      if (!d.terminos.some((t) => t.clave in v.valores || v.fallidas.includes(t.clave))) continue
      const xs = d.terminos.map((t) => { const x = v.valores[t.clave]; return typeof x === 'number' ? x * t.factor : null })
      if (xs.includes(null)) {
        const fallo = d.terminos.some((t) => v.fallidas.includes(t.clave))
        ;(fallo ? v.fallidas : v.ausentes).push(d.clave)
        v.motivos[d.clave] = 'falta un término'
        continue
      }
      const total = Number((xs as number[]).reduce((a, b) => a + b, 0).toFixed(6))
      if (d.ceroSinMedir && total === 0) { v.ausentes.push(d.clave); v.motivos[d.clave] = 'da 0: no se está midiendo'; continue }
      const mal = fueraDeRango(d.clave, total, this.#kw)
      if (mal) { v.fallidas.push(d.clave); v.motivos[d.clave] = mal } else v.valores[d.clave] = total
    }
  }
}

function mitades(b: Bloque): Bloque[] {
  const k = Math.ceil(b.registros.length / 2)
  const orden = b.registros.toSorted((x, y) => x.direccion - y.direccion)
  return [orden.slice(0, k), orden.slice(k)].map((registros) => {
    const direccion = registros[0]!.direccion
    return { funcion: b.funcion, direccion, cantidad: Math.max(...registros.map(fin)) - direccion, registros }
  })
}
