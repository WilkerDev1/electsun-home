/**
 * Con cada breaker abierto o cerrado, qué le sigue llegando tensión. **Esto no dice que algo esté en cero**: dice a dónde puede llegar una
 * fuente. Lo que abre el candado es medir (`docs/investigacion/corte-seguro.md`). Ante la duda, con tensión.
 */
import { CORTAN, ELIGEN, Grafo } from './grafo.ts'
import type { Cable, Id, Instalacion, Pieza } from './tipos.ts'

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

/** Los cables a los que se llega desde esos, y las piezas que tocan. `seguro`: solo por donde la tensión pasa sin duda. */
function inunda(g: Grafo, desde: Cable[], ll: Llaves, abiertos: Set<Id>, seguro: boolean): { cables: Set<Id>; piezas: Set<Id> } {
  const cables = new Set<Id>(), piezas = new Set<Id>(), visto = new Set<string>(), cola: [Cable, Id][] = desde.flatMap((c) => [[c, c.de], [c, c.a]] as [Cable, Id][])
  for (let x = cola.pop(); x; x = cola.pop()) {
    const [c, p] = x, u = g.union(p, c), clase = g.piezas.get(p)!.clase, clave = `${c.id}|${p}`
    if (visto.has(clave)) continue
    visto.add(clave); cables.add(c.id); piezas.add(p)
    const sigue = CORTAN.has(clase) && abiertos.has(p)
      // Abierto no pasa al otro lado, pero lo que comparte borne con este sigue unido a él: dos strings en la misma entrada, por ejemplo.
      ? g.en(u).filter((y) => (y.a === p) === (c.a === p))
      : ELIGEN.has(clase) ? elige(g, g.piezas.get(p)!, c, ll.posiciones?.[p], seguro)
      // Con el inversor encendido, la casa tiene corriente. Por los demás bornes no debería salir nada, pero eso no se da por hecho.
      : clase === 'inversor' ? g.suyos(p).filter((y) => g.union(p, y) === u || !seguro || (y.puerto === 'respaldo')) : g.en(u)
    for (const y of sigue) cola.push([y, p], [y, g.otra(y, p)])
  }
  return { cables, piezas }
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
  const g = new Grafo(inst), abiertos = new Set(llaves.abiertos), piezas: Vivos['piezas'] = {}, cables: Vivos['cables'] = {}
  for (const [L, r] of [[inst.piezas, piezas], [inst.cables, cables]] as const) for (const x of L) r[x.id] = { tension: false, porque: null, fuentes: [] }
  const marca = (v: Vida, porque: NonNullable<Vida['porque']>, fuente?: Id) => {
    if (fuente && !v.fuentes.includes(fuente)) v.fuentes.push(fuente)
    if (!v.porque || porque === 'fuente') v.porque = porque
    v.tension = true
  }
  for (const f of inst.piezas) {
    if (!['calle', 'generador', 'bateria', 'panel'].includes(f.clase) || (f.clase === 'panel' && llaves.noche)) continue
    // El generador puede arrancar solo: con él nunca es seguro, pero siempre es posible.
    for (const seguro of f.clase === 'generador' ? [false] : [true, false]) {
      const r = inunda(g, g.suyos(f.id), llaves, abiertos, seguro), porque = seguro ? 'fuente' : 'puede'
      marca(piezas[f.id]!, porque, f.id)
      for (const c of r.cables) marca(cables[c]!, porque, f.id)
      for (const p of r.piezas) marca(piezas[p]!, porque, f.id)
    }
  }
  if (!llaves.esperado) for (const i of g.de('inversor')) {
    // Sin ninguna fuente, los condensadores tardan en descargarse, y con ellos todo lo que siga unido a sus bornes.
    if (piezas[i.id]!.tension) continue
    const r = inunda(g, g.suyos(i.id), llaves, abiertos, false)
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
  const g = new Grafo(inst), pieza = g.piezas.get(donde), abre = new Set(llaves.abiertos), nuevos: Id[] = []
  const vivo = (x: Llaves) => { const v = conTension(inst, { ...llaves, ...x, esperado: true }); return (pieza ? v.piezas : v.cables)[donde] }
  const C = pieza ? g.suyos(donde) : g.cables.filter((c) => c.id === donde)
  // Lo que se puede abrir y toca el mismo trozo vivo. Una pieza que se abre tiene bornes a los dos lados: hay que cortar más allá.
  const propios = new Set(pieza && CORTAN.has(pieza.clase) ? [donde] : [])
  const r = inunda(g, C, llaves, new Set(inst.piezas.filter((p) => CORTAN.has(p.clase) && !propios.has(p.id)).map((p) => p.id)), false)
  for (const p of r.piezas) if (CORTAN.has(g.piezas.get(p)!.clase) && !propios.has(p) && !abre.has(p)) { abre.add(p); nuevos.push(p) }
  // Sobra abrir lo que no cambia nada: el breaker que solo da a la casa, por ejemplo.
  const todo = vivo({ abiertos: abre })
  const necesarios = nuevos.filter((p) => { const v = vivo({ abiertos: [...abre].filter((x) => x !== p) }); return (v?.fuentes.length ?? 0) > (todo?.fuentes.length ?? 0) })
  return { abre: necesarios, siempre: todo?.fuentes ?? [] }
}
