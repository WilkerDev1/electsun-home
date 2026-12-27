/**
 * Con cada breaker abierto o cerrado, qué le sigue llegando tensión. **Esto no dice que algo esté en cero**: dice a dónde puede llegar una
 * fuente. Lo que abre el candado es medir (`docs/investigacion/corte-seguro.md`). Ante la duda, con tensión.
 */
import { CORTAN, ELIGEN, Grafo } from './grafo.ts'
import type { Cable, Id, Instalacion, Pieza } from './tipos.ts'
import { stringsSueltos } from './vista.ts'

export interface Llaves {
  /** Breakers, fusibles y seccionadores que alguien acaba de abrir. Lo demás se da por cerrado. */
  abiertos?: Iterable<Id>
  /**
   * De dónde toman ahora una transferencia (la pieza) y un bypass (si está puesto), comprobado en este momento. Lo que se anotó otro
   * día no vale: nadie lee su posición.
   */
  posiciones?: Readonly<Record<Id, Id | boolean>>
  /** No hay sol. Sin decirlo, se cuenta con que lo hay. */
  noche?: boolean
  /** Ya pasó la espera del inversor con todo abierto. */
  esperado?: boolean
}
export interface Vida {
  tension: boolean
  /** `fuente`: le llega seguro. `puede`: hay por dónde, aunque no debería. `guarda`: el inversor aún tiene carga dentro. Nulo: no le llega nada conocido. */
  porque: 'fuente' | 'puede' | 'guarda' | null
  /** De dónde: calle, paneles, baterías o generador. */
  fuentes: Id[]
}
export interface Vivos { piezas: Record<Id, Vida>; cables: Record<Id, Vida> }

/** Un cable por el lado de una pieza. */
interface Lado { c: Cable; p: Id; clave: string }
/** Por dónde puede ir la tensión en esa instalación, con las posiciones que se miraron. Lo que se abre se dice en cada vuelta. */
class Caminos {
  readonly g: Grafo
  #ll: Llaves
  #sigue = new Map<string, Lado[]>()
  /** Donde acaban los strings que no se sabe de qué inversor son, y a dónde pueden llegar: a cualquiera, antes o después de su seccionador. */
  #cabos: { panel: Id; p: Id; lado?: Lado }[] = []
  #bornes: Lado[] = []
  #esBorne: Set<string>
  constructor(g: Grafo, ll: Llaves) {
    this.g = g; this.#ll = ll
    const S = stringsSueltos(g)
    for (const panel of S.map((p) => p.id)) {
      const visto = new Set([panel])
      for (const p of visto) {
        const C = g.suyos(p), llega = C.find((c) => c.a === p)
        for (const c of C) visto.add(g.otra(c, p))
        if (!C.some((c) => c.de === p)) this.#cabos.push({ panel, p, ...(llega && { lado: this.#lado(llega, p) }) })
      }
    }
    if (S.length) for (const i of g.de('inversor')) for (const c of g.suyos(i.id)) {
      this.#bornes.push(this.#lado(c, i.id))
      if (c.puerto?.startsWith('pv.')) for (const x of g.serie(c).cables) for (const p of [x.de, x.a]) if (['breaker', 'seccionador'].includes(g.piezas.get(p)!.clase)) for (const y of g.suyos(p)) if (y.puerto === x.puerto) this.#bornes.push(this.#lado(y, p))
    }
    this.#esBorne = new Set(this.#bornes.map((x) => x.clave))
  }
  #lado = (c: Cable, p: Id): Lado => ({ c, p, clave: `${c.id}|${p}` })
  /** A qué se sigue desde ahí. Lo de una pieza no cambia al abrir otra: se guarda. */
  #desde({ c, p, clave }: Lado, abierto: boolean, seguro: boolean): Lado[] {
    const k = `${clave}|${abierto}|${seguro}`, ya = this.#sigue.get(k)
    if (ya) return ya
    const { g } = this, u = g.union(p, c), { clase } = g.piezas.get(p)!
    const sigue = abierto
      // Abierto no pasa al otro lado, pero lo que comparte borne con este sigue unido a él: dos strings en la misma entrada, por ejemplo.
      ? g.en(u).filter((y) => (y.a === p) === (c.a === p))
      : ELIGEN.has(clase) ? elige(g, g.piezas.get(p)!, c, this.#ll.posiciones?.[p], seguro)
      // Con el inversor encendido, la casa tiene corriente. Por los demás bornes no debería salir nada, pero eso no se da por hecho.
      : clase === 'inversor' ? g.suyos(p).filter((y) => g.union(p, y) === u || !seguro || (y.puerto === 'respaldo')) : g.en(u)
    const r = sigue.flatMap((y) => [this.#lado(y, p), this.#lado(y, g.otra(y, p))])
    this.#sigue.set(k, r)
    return r
  }
  /** Los cables a los que se llega desde una pieza o un cable, y las piezas que tocan. `seguro`: solo por donde la tensión pasa sin duda. */
  inunda(donde: Id, abiertos: ReadonlySet<Id>, seguro: boolean): { cables: Set<Id>; piezas: Set<Id> } {
    const { g } = this, cables = new Set<Id>(), piezas = new Set<Id>(), visto = new Set<string>(), corta = (p: Id) => abiertos.has(p) && CORTAN.has(g.piezas.get(p)!.clase)
    const cola = (g.piezas.has(donde) ? g.suyos(donde) : g.cables.filter((c) => c.id === donde)).flatMap((c) => [this.#lado(c, c.de), this.#lado(c, c.a)])
    // Un string suelto es de un solo inversor: el que se mira puede ir a cualquiera, pero por él no se pasa de un inversor a otro.
    const P = seguro ? [] : this.#cabos.filter((x) => x.p === donde || x.panel === donde || cola.some((y) => y.p === x.p || y.p === x.panel)), mios = new Set(P.map((x) => x.p)), ajenos = seguro ? [] : this.#cabos.filter((x) => !mios.has(x.p))
    if (P.some((x) => !x.lado)) cola.push(...this.#bornes)
    let llego = false
    for (let x = cola.pop(); x; x = cola.pop()) {
      if (visto.has(x.clave)) continue
      visto.add(x.clave); cables.add(x.c.id); piezas.add(x.p)
      const abierto = corta(x.p)
      cola.push(...this.#desde(x, abierto, seguro))
      if (!abierto && mios.has(x.p)) cola.push(...this.#bornes)
      if (llego || !ajenos.length || !this.#esBorne.has(x.clave)) continue
      llego = true
      for (const { p, lado } of ajenos) { piezas.add(p); if (lado && !corta(p)) cola.push(lado) }
    }
    return { cables, piezas }
  }
  /** Lo que da tensión. */
  fuentes = (): Pieza[] => this.g.inst.piezas.filter((f) => ['calle', 'generador', 'bateria', 'panel'].includes(f.clase) && !(f.clase === 'panel' && this.#ll.noche))
}
function elige(g: Grafo, p: Pieza, c: Cable, posicion: Id | boolean | undefined, seguro: boolean): Cable[] {
  const C = g.suyos(p.id), llegan = C.filter((x) => x.a === p.id), sale = C.filter((x) => x.de === p.id)
  // Un bypass puesto puede juntar la calle con la salida del inversor: no todos llevan enclavamiento.
  const juntos = p.clase === 'bypass' && !seguro
  if (posicion === undefined) return seguro ? [] : juntos ? C : llegan.includes(c) ? sale : llegan
  const par = new Grafo({ ...g.inst, piezas: g.inst.piezas.map((x) => (x.id !== p.id ? x : p.clase === 'bypass' ? { ...x, puesto: posicion === true } : { ...x, posicion: String(posicion) })) })
  return posicion === true && juntos ? C : par.sigue(p.id, c)
}

export function conTension(inst: Instalacion, llaves: Llaves = {}): Vivos {
  const g = new Grafo(inst), K = new Caminos(g, llaves), abiertos = new Set(llaves.abiertos), piezas: Vivos['piezas'] = {}, cables: Vivos['cables'] = {}
  for (const [L, r] of [[inst.piezas, piezas], [inst.cables, cables]] as const) for (const x of L) r[x.id] = { tension: false, porque: null, fuentes: [] }
  const marca = (v: Vida, porque: NonNullable<Vida['porque']>, fuente?: Id) => {
    if (fuente && !v.fuentes.includes(fuente)) v.fuentes.push(fuente)
    if (!v.porque || porque === 'fuente') v.porque = porque
    v.tension = true
  }
  for (const f of K.fuentes()) {
    // El generador puede arrancar solo: con él nunca es seguro, pero siempre es posible.
    for (const seguro of f.clase === 'generador' ? [false] : [true, false]) {
      const r = K.inunda(f.id, abiertos, seguro), porque = seguro ? 'fuente' : 'puede'
      marca(piezas[f.id]!, porque, f.id)
      for (const c of r.cables) marca(cables[c]!, porque, f.id)
      for (const p of r.piezas) marca(piezas[p]!, porque, f.id)
    }
  }
  if (!llaves.esperado) for (const i of g.de('inversor')) {
    // Sin ninguna fuente, los condensadores tardan en descargarse, y con ellos todo lo que siga unido a sus bornes.
    if (piezas[i.id]!.tension) continue
    const r = K.inunda(i.id, abiertos, false)
    marca(piezas[i.id]!, 'guarda')
    for (const c of r.cables) marca(cables[c]!, 'guarda')
    for (const p of r.piezas) marca(piezas[p]!, 'guarda')
  }
  return { piezas, cables }
}

/**
 * Qué hay que abrir para que a una pieza o a un cable no le llegue nada: lo primero que se puede abrir por cada camino. `siempre`: las
 * fuentes que le llegan sin nada que abrir en medio; ahí no se puede quitar la tensión. El orden y la espera los pone el manual.
 */
export function queAbrir(inst: Instalacion, donde: Id, llaves: Llaves = {}): { abre: Id[]; siempre: Id[] } {
  const g = new Grafo(inst), K = new Caminos(g, llaves), pieza = g.piezas.get(donde), abre = new Set(llaves.abiertos), nuevos: Id[] = []
  // Lo que llega por donde es seguro llega también por donde podría: con mirar esto último basta.
  const llegan = (abiertos: ReadonlySet<Id>) => K.fuentes().filter((f) => { const r = K.inunda(f.id, abiertos, false); return f.id === donde || (pieza ? r.piezas : r.cables).has(donde) }).map((f) => f.id)
  // Lo que se puede abrir y toca el mismo trozo vivo. Una pieza que se abre tiene bornes a los dos lados: hay que cortar más allá.
  const r = K.inunda(donde, new Set(inst.piezas.filter((p) => CORTAN.has(p.clase) && p.id !== donde).map((p) => p.id)), false)
  for (const p of r.piezas) if (CORTAN.has(g.piezas.get(p)!.clase) && p !== donde && !abre.has(p)) { abre.add(p); nuevos.push(p) }
  // Sobra abrir lo que no cambia nada: el breaker que solo da a la casa, por ejemplo.
  const siempre = llegan(abre)
  return { abre: nuevos.filter((p) => llegan(new Set([...abre].filter((x) => x !== p))).length > siempre.length), siempre }
}
