/**
 * De las capas a lo que se ve. Fábrica, plantilla de la oficina, ajustes del sistema, lo mío para todos y lo mío para este
 * sistema: cada una solo dice lo que cambia sobre las de debajo. Puro, sin reloj y sin estado.
 *
 * Dos filtros distintos. Lo que alguien no puede ver (nivel, oculta) se quita desde el principio: así da lo mismo componer con
 * las capas enteras que con las que el servidor ya recortó. Lo que hoy no aplica (sin batería, función apagada) se quita al
 * final: guarda su sitio y vuelve cuando aplique.
 */
import type { Api } from '@electsun/contratos'
import { tarjetaApagada, type Funcion } from '@electsun/contratos'
import { CATALOGO, tarjetaDe, tipoDe, type Forma, type Papel, type Tarjeta, type Vista } from './catalogo.ts'
import { aplica, fabricaVista, type DeFabrica, type Hay } from './fabrica.ts'

export type Cambios = Api.Cambios
export type ConfigGrafica = Api.ConfigGrafica
/** Las capas que hay por encima de la fábrica. `todos`: lo mío para todos los sistemas; `mio`: para este. */
export interface Capas { plantilla?: Cambios | null | undefined; sistema?: Cambios | null | undefined; todos?: Cambios | null | undefined; mio?: Cambios | null | undefined }
export type NombreCapa = 'fabrica' | 'plantilla' | 'sistema' | 'mio'

export interface Carta {
  id: string
  /** El tipo: lo que hay que pintar. */
  tarjeta: string
  config?: ConfigGrafica
  /** La talla en la computadora. */
  t: number
  recogida: boolean
  capa: NombreCapa
  /** La oficina la dejó puesta: lleva candado. */
  fija: boolean
  quitable: boolean
  /** Llegó de la oficina y esta persona, que ya había guardado algo, aún no la ha visto. */
  nueva: boolean
}
export interface Compuesta { cartas: Carta[]; /** Los tipos que se pueden añadir ahora: la galería. */ libres: string[] }

export interface Pedido {
  vista: Vista
  forma: Forma
  /** Como quién se compone: la oficina que mira lo de un cliente compone como `cliente`. */
  papel: Papel
  hay: Hay
  capas?: Capas
  /** La capa de abajo. Si no se dice, la de la vista. */
  fabrica?: DeFabrica[]
  /** Lo que el servidor dijo que se puede ver. Si no se dice, sale de las capas de la oficina. */
  disponibles?: readonly string[] | undefined
  /** Las funciones en prueba que están apagadas: lo suyo no sale ni en la galería. */
  apagadas?: readonly Funcion[]
}

/** Qué tipos puede ver y añadir ese papel en esa vista, con lo que la oficina le abre y le oculta. */
export function disponiblesDe(vista: Vista, papel: Papel, oficina: readonly (Cambios | null | undefined)[] = []): Set<string> {
  const de = CATALOGO.filter((x) => x.vistas.includes(vista))
  if (papel !== 'cliente') return new Set(de.map((x) => x.id))
  const suyas = new Map(de.filter((x) => x.nivel !== 'interna').map((x) => [x.id, x]))
  const D = new Set([...suyas.values()].filter((x) => x.nivel === 'libre' || x.imprescindible).map((x) => x.id))
  for (const c of oficina) {
    if (!c) continue
    for (const id of [...(c.ofrecidas ?? []), ...(c.puestas ?? []).map((p) => p.id), ...(c.fijas ?? [])]) if (suyas.has(tipoDe(id))) D.add(tipoDe(id))
    for (const id of c.ocultas ?? []) if (!suyas.get(tipoDe(id))?.imprescindible) D.delete(tipoDe(id))
  }
  return D
}

/**
 * El orden `O` sobre lo que hay en `base`: lo que `O` no nombra entra detrás de su vecino de abajo. Lo quitado (`quitada`) guarda
 * su sitio, pero no hace de vecino: lo que llega detrás de algo quitado se pone tras lo último que sí se ve.
 */
export function intercala(base: readonly string[], O: readonly string[], quitada: (id: string) => boolean = () => false): string[] {
  const hay = new Set(base), R: string[] = [], puestos = new Set<string>()
  for (const id of O) if (hay.has(id) && !puestos.has(id)) { puestos.add(id); R.push(id) }
  base.forEach((id, i) => {
    if (puestos.has(id)) return
    let j = i - 1
    while (j >= 0 && quitada(base[j]!)) j--
    puestos.add(id); R.splice(j < 0 ? 0 : R.indexOf(base[j]!) + 1, 0, id)
  })
  return R
}

interface Estado { tarjeta: Tarjeta; config?: ConfigGrafica; t: number; recogida: boolean; capa: NombreCapa }

export function compone({ vista, forma, papel, hay, capas = {}, fabrica, disponibles, apagadas = [] }: Pedido): Compuesta {
  const D = disponibles ? new Set(disponibles) : disponiblesDe(vista, papel, [capas.plantilla, capas.sistema])
  const puede = (id: string): Tarjeta | null => {
    const x = tarjetaDe(id)
    return x && D.has(x.id) && x.vistas.includes(vista) && (papel !== 'cliente' || x.nivel !== 'interna') ? x : null
  }
  const E = new Map<string, Estado>(), fuera = new Set<string>(), fijas = new Set<string>()
  let orden: string[] = []
  const mete = (id: string, capa: NombreCapa, config?: ConfigGrafica) => {
    const x = puede(id); if (!x) return
    // Una gráfica sin qué medir no es nada.
    if (x.config && !config && !E.has(id)) return
    const ya = E.get(id)
    if (ya) { if (x.config && config) { ya.config = config; ya.capa = capa } return }
    E.set(id, { tarjeta: x, ...(x.config && config && { config }), t: 0, recogida: false, capa })
    orden.push(id)
  }
  for (const f of fabrica ?? fabricaVista(vista, forma, hay)) { mete(f.id, 'fabrica'); const e = E.get(f.id); if (e) { e.t = f.t; e.recogida = !!f.recogida && !e.tarjeta.imprescindible } }

  const PILA = [['plantilla', capas.plantilla, true], ['sistema', capas.sistema, true], ['mio', capas.todos, false], ['mio', capas.mio, false]] as const
  for (const [capa, c, oficina] of PILA) {
    if (!c) continue
    for (const p of [...(c.puestas ?? []), ...(c.en?.[forma]?.puestas ?? [])]) { mete(p.id, capa, p.config); fuera.delete(p.id) }
    for (const id of [...(c.quitadas ?? []), ...(c.en?.[forma]?.quitadas ?? [])]) {
      // Lo fijado solo lo quita la oficina.
      if (oficina) fijas.delete(id)
      if (!fijas.has(id) && !E.get(id)?.tarjeta.imprescindible) fuera.add(id)
    }
    for (const id of c.recogidas ?? []) { const e = E.get(id); if (e && !e.tarjeta.imprescindible) e.recogida = true }
    for (const id of c.abiertas ?? []) { const e = E.get(id); if (e) e.recogida = false }
    if (oficina) for (const id of c.fijas ?? []) { mete(id, capa); if (E.has(id)) { fijas.add(id); fuera.delete(id) } }
    if (forma === 'ancho') {
      if (c.orden?.ancho) {
        orden = intercala(orden, c.orden.ancho.map((q) => q.id), (id) => fuera.has(id))
        for (const q of c.orden.ancho) { const e = E.get(q.id); if (e) e.t = q.t }
      }
    } else if (c.orden?.movil) orden = intercala(orden, c.orden.movil, (id) => fuera.has(id))
  }

  const conocidas = new Set([...(capas.todos?.conocidas ?? []), ...(capas.mio?.conocidas ?? [])].filter((id) => D.has(tipoDe(id))))
  const vale = (x: Tarjeta) => aplica(x.necesita, hay, vista) && !tarjetaApagada(x.id, apagadas)
  const cartas = orden.flatMap((id): Carta[] => {
    const e = E.get(id)!
    if (fuera.has(id) || !vale(e.tarjeta)) return []
    const fija = fijas.has(id)
    return [{ id, tarjeta: e.tarjeta.id, ...(e.config && { config: e.config }), t: e.t, recogida: e.recogida, capa: e.capa, fija, quitable: !fija && !e.tarjeta.imprescindible, nueva: conocidas.size > 0 && (e.capa === 'plantilla' || e.capa === 'sistema') && !conocidas.has(id) }]
  })
  const puestas = new Set(cartas.map((q) => q.tarjeta))
  return { cartas, libres: CATALOGO.filter((x) => D.has(x.id) && !!puede(x.repetible ? `${x.id}:x` : x.id) && vale(x) && (x.repetible || !puestas.has(x.id))).map((x) => x.id) }
}
