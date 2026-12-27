import type { Cable, Con, Id, Instalacion, Pieza, Supuesto } from './tipos.ts'
import { cuenta, igual } from './valor.ts'

const AJENAS = new Set(['tierra', 'protector', 'monitoreo'])
/** Las que se pueden abrir. */
export const CORTAN = new Set(['breaker', 'fusible', 'seccionador'])
/** Toman de una entrada o de otra, y nadie lee de cuál. */
export const ELIGEN = new Set(['transferencia', 'bypass'])
/** Aquí no vale que entre lo que sale: o empieza o acaba la energía, o puede colgar algo que nadie anotó. */
const NO_CUADRAN = new Set(['calle', 'generador', 'panel', 'bateria', 'carga', 'inversor', 'medidor'])

/** Dos cables que son el mismo hilo si se cumple lo supuesto, y los que entonces no llevan nada. Sin `supone`, es lo normal pero no se da por hecho. */
export interface Par { pieza: Id; a: Cable; b: Cable; nada: Cable[]; supone: Supuesto[] | null }

/**
 * Las piezas y los cables como un grafo. Una unión es donde se juntan cables: una pieza o, en el inversor y en el seccionador de
 * varios polos, cada borne por separado. Los cables a ninguna parte no cuentan: `revisar` los dice.
 */
export class Grafo {
  readonly inst: Instalacion
  readonly piezas: Map<Id, Pieza>
  /** Los que llevan corriente: ni tierra, ni protectores, ni datos. */
  readonly cables: Cable[]
  readonly pares: Par[]
  /** Lo que hay en fila entre el medidor y el primer tablero o inversor, si nadie ha mirado que no cuelgue nada ahí, o si cuelga algo. */
  readonly #sinMirar: Set<Id>
  readonly #en = new Map<string, Cable[]>()
  readonly #pieza = new Map<string, Pieza>()
  readonly #suyos = new Map<Id, Cable[]>()
  readonly #clases: ReadonlyMap<string, Pieza[]>
  readonly #uniones: readonly string[]
  readonly #bornes: ReadonlyMap<Id, string[]>
  /** Donde se juntan las entradas de varios inversores. Lo que cada uno dice de la calle no se suma: puede ser lo mismo dicho dos veces. */
  readonly #entradas = new Set<string>()
  /** Lo que ya se miró: la instalación no cambia. */
  readonly #suman = new Map<string, boolean>()
  readonly #series = new Map<string, { cables: Cable[]; puntas: string[] }>()

  constructor(inst: Instalacion) {
    this.inst = inst
    this.piezas = new Map(inst.piezas.map((p) => [p.id, p]))
    this.cables = inst.cables.filter((c) => [c.de, c.a].every((x) => this.piezas.has(x) && !AJENAS.has(this.piezas.get(x)!.clase)) && c.puerto !== 'datos')
    for (const c of this.cables) for (const p of new Set([c.de, c.a])) { const u = this.union(p, c); this.#en.set(u, [...(this.#en.get(u) ?? []), c]); this.#pieza.set(u, this.piezas.get(p)!); this.#suyos.set(p, [...(this.#suyos.get(p) ?? []), c]) }
    this.#clases = Map.groupBy(inst.piezas, (p) => p.clase)
    this.#uniones = [...this.#en.keys()]
    this.#bornes = Map.groupBy(this.#uniones, (u) => u.slice(0, Math.max(0, u.lastIndexOf('|'))))
    this.#sinMirar = new Set(this.de('medidor').filter((m) => !m.directo).flatMap((m) => this.suyos(m.id).filter((c) => c.de === m.id)).flatMap((c) => this.serie(c)).flatMap(({ cables }) => cables.map((c) => c.a).filter((p) => cables.some((c) => c.de === p) && this.piezas.get(p)!.clase !== 'pinza')))
    this.pares = inst.piezas.flatMap((p) => this.#par(p) ?? [])
    const I = this.de('inversor'), visto = new Set<string>()
    if (I.length > 1 && this.de('calle').length) for (const i of I) for (const c of this.en(`${i.id}|respaldo`).length ? this.en(`${i.id}|red`) : []) for (const u of this.serie(c).puntas) if (visto.has(u)) this.#entradas.add(u); else visto.add(u)
  }
  de = (clase: Pieza['clase']): Pieza[] => this.#clases.get(clase) ?? []
  union = (p: Id, c: Cable): string => (['inversor', 'seccionador'].includes(this.piezas.get(p)!.clase) ? `${p}|${c.puerto ?? ''}` : p)
  en = (union: string): Cable[] => this.#en.get(union) ?? []
  uniones = (): readonly string[] => this.#uniones
  pieza = (union: string): Pieza => this.#pieza.get(union)!
  bornes = (inversor: Id): string[] => this.#bornes.get(inversor) ?? []
  suyos = (p: Id): Cable[] => this.#suyos.get(p) ?? []
  otra = (c: Cable, p: Id): Id => (c.de === p ? c.a : c.de)

  /**
   * El medidor, la transferencia y el bypass. Por el medidor pasa lo que va al inversor, si no cuelga nada en medio. Una transferencia se
   * supone en la calle. De un bypass que nadie ha mirado no se supone nada: `tomas` lo sabe si por él pasa corriente.
   */
  #par(p: Pieza): Par | null {
    const C = this.suyos(p.id), llegan = C.filter((c) => c.a === p.id), b = C.find((c) => c.de === p.id)
    if (!b) return null
    if (this.#sinMirar.has(p.id)) return this.de('medidor').some((m) => m.directo === false) ? null : { pieza: p.id, a: llegan[0]!, b, nada: [], supone: ['nada_antes'] }
    if (p.clase === 'medidor') return llegan.length === 1 && C.length === 2 && p.directo !== false ? { pieza: p.id, a: llegan[0]!, b, nada: [], supone: [p.directo ? 'cuentan_igual' : 'nada_antes'] } : null
    if (!ELIGEN.has(p.clase)) return null
    const dicho = p.clase === 'bypass' ? p.puesto != null : p.posicion != null
    const a = p.clase === 'bypass' ? llegan.find((c) => this.#viene(c.de, p.id, (x) => x.puerto === 'respaldo') !== !!p.puesto)
      : dicho ? llegan.find((c) => c.de === p.posicion) : llegan.find((c) => this.#viene(c.de, p.id, (x) => this.piezas.get(x.de)!.clase === 'calle'))
    // Con el bypass puesto y sin enclavamiento, del inversor puede seguir saliendo algo: de ese lado no se dice que no pase nada.
    return a ? { pieza: p.id, a, b, nada: p.puesto ? [] : llegan.filter((c) => c !== a), supone: dicho ? ['como_se_anoto'] : p.clase === 'bypass' ? null : ['transferencia_en_calle'] } : null
  }
  /** Si por ese lado, sin volver por `sin` ni cruzar un inversor, se llega a un cable así. */
  #viene(p: Id, sin: Id, es: (c: Cable) => boolean, visto = new Set([sin])): boolean {
    if (visto.has(p)) return false
    visto.add(p)
    return this.piezas.get(p)!.clase === 'inversor' ? this.suyos(p).some((c) => visto.has(this.otra(c, p)) && es(c)) : this.suyos(p).some((c) => es(c) || this.#viene(this.otra(c, p), sin, es, visto))
  }
  /** En una pieza que elige, a qué cables se sigue desde este con la posición anotada o la de todos los días. */
  sigue = (p: Id, c: Cable): Cable[] => this.pares.filter((x) => x.pieza === p).flatMap((x) => (x.a === c ? [x.b] : x.b === c ? [x.a] : []))

  /**
   * En una unión, lo que entra es lo que sale. No vale en un cable que no sigue, ni en un tablero donde puede haber circuitos que nadie
   * anotó.
   */
  cuadra(u: string): boolean {
    const p = this.pieza(u), C = this.en(u)
    if (p.clase !== 'tablero') return !NO_CUADRAN.has(p.clase) && C.length > 1
    return !!p.completo || C.some((c) => this.#alResto(p.id, c))
  }
  /** Si por ese cable se llega a «lo demás de la casa», aunque lleve en medio un breaker, una pinza o algo que solo deja pasar. */
  #alResto(p: Id, c: Cable): boolean {
    for (let k = 0; k < this.cables.length; k++) {
      p = this.otra(c, p)
      const x = this.piezas.get(p)!, C = this.en(this.union(p, c)), sigue = C.find((y) => y !== c)
      if (x.resto) return true
      if (!sigue || C.length !== 2 || x.clase === 'tablero' || NO_CUADRAN.has(x.clase) || ELIGEN.has(x.clase)) return false
      c = sigue
    }
    return false
  }
  /** Un tablero de la casa donde puede haber circuitos que nadie anotó. */
  abierto = (p: Id): boolean => this.piezas.get(p)!.clase === 'tablero' && this.en(p).length > 0 && !this.cuadra(p)
  /** Que además sea seguro, y no solo lo dibujado. */
  suma(u: string): boolean {
    const ya = this.#suman.get(u) ?? (this.cuadra(u) && !this.#sinMirar.has(this.pieza(u).id) && !this.#entradas.has(u))
    this.#suman.set(u, ya)
    return ya
  }
  /** El mismo hilo: los cables unidos uno detrás de otro, y las uniones donde acaba. `tableros`: sigue también por uno que solo da paso. */
  serie(c: Cable, tableros = false): { cables: Cable[]; puntas: string[] } {
    const clave = `${c.id}|${tableros}`, ya = this.#series.get(clave) ?? this.#recorre(c, tableros)
    this.#series.set(clave, ya)
    return ya
  }
  #recorre(c: Cable, tableros: boolean): { cables: Cable[]; puntas: string[] } {
    const cables = [c], puntas: string[] = []
    for (const p0 of [c.de, c.a]) {
      let p = p0, x = c
      for (;;) {
        const u = this.union(p, x), C = this.en(u), sigue = C.find((y) => y !== x)
        if (C.length !== 2 || !sigue || !this.cuadra(u) || (!tableros && this.pieza(u).clase === 'tablero') || cables.includes(sigue)) { puntas.push(u); break }
        cables.push(sigue); p = this.otra(sigue, p); x = sigue
      }
    }
    return { cables, puntas }
  }
  /** Si entre un borne del inversor y esa pieza no puede colgar nada: lo que pasa por una es lo de la otra. */
  pegada(borne: string, id: Id): boolean {
    let c = this.en(borne)[0], p = borne.split('|')[0]!
    if (!c || this.en(borne).length > 1) return false
    for (let k = 0; k < this.cables.length; k++) {
      p = this.otra(c, p)
      if (p === id) return true
      const u = this.union(p, c), sigue = this.en(u).find((x) => x !== c)
      if (!sigue || this.en(u).length !== 2 || !this.suma(u) || this.pieza(u).clase === 'tablero') return false
      c = sigue
    }
    return false
  }
  /** Las piezas a las que llega la energía desde ahí sin cruzar un inversor ni las que se digan. `bypass`: como si pudiera estar puesto. */
  alcanza(desde: Id[], barrera: (p: Pieza) => boolean = () => false, bypass = false): Set<Id> {
    const visto = new Set<string>(), cola: [Id, Cable | null][] = desde.map((p) => [p, null]), llega = new Set(desde)
    for (let x = cola.pop(); x; x = cola.pop()) {
      const [p, por] = x, clase = this.piezas.get(p)!.clase, elige = ELIGEN.has(clase) && !(bypass && clase === 'bypass'), clave = elige ? `${p}|${por?.id}` : p
      if (visto.has(clave) || (clase === 'inversor' && por)) continue
      visto.add(clave)
      for (const c of elige && por ? this.sigue(p, por) : this.suyos(p)) { const q = this.otra(c, p); if (!barrera(this.piezas.get(q)!)) { llega.add(q); cola.push([q, c]) } }
    }
    return llega
  }
}

/** Lo que pasa por cada cable, positivo de `de` a `a`. */
export type Flujo = Map<Id, Con>
/** Lo que entra por una unión y se queda dentro: los bornes del inversor. */
export type Bornes = Map<string, Con>

/** Con esto por una entrada ya no es ruido: la pieza está tomando de ahí. */
const LLEVA_W = 50
/**
 * De dónde toma ahora cada pieza que elige: de la entrada por la que se ve pasar corriente o, si no, de donde se anotó o se supone. Al
 * bypass que alguien miró se le cree, y si no cuadra se pregunta. Del que nadie ha mirado, que la casa tome del inversor hace pensar que
 * no está puesto; no lo asegura, porque sin enclavamiento puede tomar de los dos lados a la vez.
 */
export function tomas(g: Grafo, f: Flujo): Par[] {
  return g.pares.flatMap((x) => {
    const clase = g.piezas.get(x.pieza)!.clase, llegan = g.suyos(x.pieza).filter((c) => c.a === x.pieza), dicho = x.supone?.includes('como_se_anoto')
    // Lo que alguien anotó solo lo desmiente lo que se sabe sin suponer nada.
    const pasa = (c: Cable) => { const w = f.get(c.id); return w && !(dicho && w.supone) ? Math.abs(w.valor) > LLEVA_W : null }, lleva = llegan.filter(pasa)
    if (!ELIGEN.has(clase) || (clase === 'bypass' && x.supone) || !lleva.length) return x.supone ? [x] : []
    const [a, otra] = lleva, S = f.get(a!.id)!.supone ?? []
    if (otra || (clase === 'bypass' && a !== x.a)) return []
    return [{ ...x, a: a!, nada: llegan.filter((c) => c !== a), supone: clase === 'bypass' ? [...S, 'bypass_sin_poner'] : S }]
  })
}

/** Lo que falta por entrar en una unión, sin contar los cables que no se saben. */
function resto(g: Grafo, u: string, f: Flujo, bornes: Bornes): { falta: Cable[]; entra: number; usa: Con[]; signo: (c: Cable) => number } | null {
  if (!bornes.has(u) && !g.suma(u)) return null
  const dentro = bornes.get(u), p = g.pieza(u).id, signo = (c: Cable) => (c.a === p ? 1 : -1), C = g.en(u)
  const saben = C.flatMap((c) => { const x = f.get(c.id); return x ? [{ c, x }] : [] })
  return { falta: C.filter((c) => !f.has(c.id)), entra: (dentro?.valor ?? 0) - saben.reduce((s, { c, x }) => s + signo(c) * x.valor, 0), usa: [...saben.map(({ x }) => x), ...(dentro ? [dentro] : [])], signo }
}
/** Completa lo que falta: donde solo no se sabe un cable, es la resta. */
export function repartir(g: Grafo, f: Flujo, bornes: Bornes, soloSerie = false): void {
  // Con un solo dato no hay cuenta: es el mismo hilo, medido en otra punta. Eso va antes que restar.
  const pasada = (hilo: boolean): boolean => {
    let algo = false
    for (const u of g.uniones()) {
      // Solo donde falta uno. Casi todas están ya completas: se mira antes de sumar nada.
      if (g.en(u).reduce((n, c) => (f.has(c.id) ? n : n + 1), 0) !== 1) continue
      const r = resto(g, u, f, bornes)
      if (!r?.usa.length || (r.usa.length === 1) !== hilo || (soloSerie && g.en(u).length > 2)) continue
      const c = r.falta[0]!, valor = r.entra * r.signo(c) || 0
      f.set(c.id, hilo ? { ...r.usa[0]!, valor } : cuenta(valor, r.usa))
      algo = true
      if (!hilo) return true
    }
    return algo
  }
  while (pasada(true) || pasada(false));
}
/** Baterías en paralelo: lo que quede por repartir, a partes iguales. */
export function repartirBaterias(g: Grafo, f: Flujo, bornes: Bornes): void {
  for (const u of g.uniones()) {
    const r = resto(g, u, f, bornes)
    if (!r || r.falta.length < 2 || !r.usa.length || !r.falta.every((c) => g.serie(c).puntas.some((x) => g.pieza(x).clase === 'bateria'))) continue
    for (const c of r.falta) f.set(c.id, cuenta((r.entra / r.falta.length) * r.signo(c) || 0, r.usa, ['baterias_iguales']))
  }
}
/**
 * Todo lo que se puede saber: primero lo seguro; después, lo que hay que suponer. `pares`: por dónde sigue lo que llega a cada pieza que
 * elige. Devuelve los cables por donde se supone que no pasa nada porque la pieza toma de otro: ese cero vale para la cuenta y no se enseña.
 * `vatios`: los del cable entero, si lo que se reparte son amperios o una fase. Cruzan lo que cruzaron ellos, suponiendo lo mismo.
 */
export function resolver(g: Grafo, f: Flujo, bornes: Bornes, todos: readonly Par[], { luego = [], soloSerie = false, vatios }: { luego?: readonly [Id, Con][]; soloSerie?: boolean; vatios?: Flujo } = {}): Set<Id> {
  const nada = new Set<Id>()
  const sonIguales = (x: Par): boolean => {
    const a = vatios?.get(x.a.id), b = vatios?.get(x.b.id)
    // Sin vatios que lo digan, una pieza que elige deja pasar lo mismo solo si por sus otras entradas no viene nada.
    return a && b ? Math.abs(a.valor - b.valor) < 1 : !vatios || (!a && !b && (!ELIGEN.has(g.piezas.get(x.pieza)!.clase) || x.nada.length > 0))
  }
  const todo = (supone: boolean) => {
    for (let n = -1; n !== f.size;) {
      n = f.size
      repartir(g, f, bornes, soloSerie)
      const pares = todos.filter((x) => x.supone && (supone || !x.supone.length))
      // Por una transferencia los vatios no lo necesitan: con la otra entrada en cero, lo que entra es lo que sale.
      for (const x of pares) if ((vatios || !ELIGEN.has(g.piezas.get(x.pieza)!.clase)) && sonIguales(x)) {
        const [a, b] = f.has(x.a.id) ? [x.a, x.b] : [x.b, x.a], sabe = f.get(a.id)
        if (sabe && !f.has(b.id)) f.set(b.id, x.supone!.length ? cuenta(sabe.valor, [sabe], x.supone!) : igual(sabe))
      }
      // Lo último: lo que se pueda saber de otra forma vale más que darlo por parado.
      if (!soloSerie && f.size && f.size === n) for (const x of pares) for (const c of x.nada) if (!f.has(c.id)) { f.set(c.id, cuenta(0, [], x.supone!)); if (x.supone!.length) nada.add(c.id) }
    }
  }
  todo(false)
  // De una en una: la segunda quizá ya salga de la primera, y dos suposiciones distintas no cuadrarían.
  for (const [c, x] of luego) if (!f.has(c)) { f.set(c, x); todo(false) }
  if (!soloSerie) repartirBaterias(g, f, bornes)
  todo(true)
  // Ese cero sigue hilo arriba, también al otro lado del medidor.
  const ocultos = new Set<Id>(), oculta = (c: Cable) => {
    for (const x of g.serie(c, true).cables) if (!ocultos.has(x.id)) { ocultos.add(x.id); for (const p of todos) if (p.a === x || p.b === x) oculta(p.a === x ? p.b : p.a) }
  }
  for (const c of g.cables) if (nada.has(c.id)) oculta(c)
  return ocultos
}
