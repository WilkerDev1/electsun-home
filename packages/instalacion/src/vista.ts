/** Qué significan los números del inversor según cómo esté conectada la casa. */
import { Grafo } from './grafo.ts'
import type { Id, Instalacion, Lecturas, Pieza, Valores } from './tipos.ts'
import { num } from './valor.ts'

export interface Vista {
  /** Qué es el «consumo» que da el inversor: `toda` la casa, solo lo que cuelga del `respaldo`, o `nada` que sirva. Nulo: depende de dónde vaya la pinza, y nadie lo ha dicho. */
  consumo: 'toda' | 'respaldo' | 'nada' | null
  /** Si con lo que lee de la calle se sabe lo del medidor. Nulo: depende de la pinza. Falso también sin calle. */
  medidor: boolean | null
  /** Las cargas a las que la calle llega sin pasar por el inversor, y los tableros de ese lado donde puede haber más. */
  fuera: Id[]
}

/** Los inversores a los que está conectado el monitoreo. */
export function conectados(g: Grafo): Pieza[] {
  const D = g.inst.cables.filter((c) => c.puerto === 'datos' && [c.de, c.a].some((x) => g.piezas.get(x)?.clase === 'monitoreo'))
  return g.de('inversor').filter((p) => D.some((c) => c.de === p.id || c.a === p.id))
}
/** El inversor que se lee, si es uno solo. */
export function leido(g: Grafo): Pieza | undefined {
  const I = g.de('inversor'), D = conectados(g)
  return D.length === 1 ? D[0] : I.length === 1 ? I[0] : undefined
}
/** Los strings que, con varios inversores, no llegan a ninguno en el dibujo. */
export function stringsSueltos(g: Grafo): Pieza[] {
  if (g.de('inversor').length < 2) return []
  const llega = (p: Id, visto = new Set([p])): boolean => g.piezas.get(p)!.clase === 'inversor' || g.suyos(p).some((c) => { const q = g.otra(c, p); if (visto.has(q)) return false; visto.add(q); return llega(q, visto) })
  return g.de('panel').filter((p) => !llega(p.id))
}
/** La pinza que ve todo lo que entra. */
export const pinzaDeEntrada = (g: Grafo): Pieza | undefined => g.de('pinza').find((p) => enLaEntrada(g, p))
/** De qué inversor vale lo que dice de la calle. Con varios, solo del que lee la pinza de la entrada. */
export function lector(g: Grafo): Pieza | undefined {
  const I = g.de('inversor')
  return I.length > 1 ? I.find((i) => i.id === pinzaDeEntrada(g)?.inversor) : leido(g)
}
export const tieneRespaldo = (g: Grafo, i: Pieza): boolean => g.en(`${i.id}|respaldo`).length > 0
export const equipoDe = (g: Grafo, p: Pieza) => g.inst.equipos.find((e) => e.id === p.equipo)
/** Si esa pinza ve todo lo que entra: la calle le llega y, sin pasar por ella, no alcanza nada que gaste. Un generador tampoco. */
export function enLaEntrada(g: Grafo, pinza: Pieza): boolean {
  const llega = (clase: Pieza['clase'], barrera?: (p: Pieza) => boolean) => g.alcanza(g.de(clase).map((p) => p.id), barrera, true)
  // A un generador en su propio borne del inversor la pinza no lo ve, ni falta que hace.
  const escapa = (R: Set<Id>) => [...R].some((p) => g.piezas.get(p)!.clase === 'carga' || g.abierto(p) || (g.piezas.get(p)!.clase === 'inversor' && g.en(`${p}|red`).some((c) => R.has(g.otra(c, p)))))
  return llega('calle').has(pinza.id) && !(['calle', 'generador'] as const).some((x) => escapa(llega(x, (p) => p === pinza)))
}

export function verCon(g: Grafo, i: Pieza | undefined): Vista {
  const calle = g.de('calle'), llega = g.alcanza(calle.map((p) => p.id)), fuera = [...g.alcanza([...calle, ...g.de('generador')].map((p) => p.id))].filter((x) => g.piezas.get(x)!.clase === 'carga' || g.abierto(x))
  if (g.de('inversor').length > 1) return { ...deVarios(g, fuera), fuera }
  if (!i) return { consumo: 'nada', medidor: false, fuera }
  const pinzas = g.de('pinza'), entrada = pinzas.some((p) => enLaEntrada(g, p)), respaldo = tieneRespaldo(g, i), toda = respaldo && !fuera.length, sabido = i.sinPinza || pinzas.length > 0
  return {
    consumo: toda || entrada ? 'toda' : !sabido ? null : respaldo ? 'respaldo' : 'nada',
    medidor: !calle.length || g.de('medidor').some((m) => m.directo === false) ? false : (toda && llega.has(i.id)) || entrada ? true : sabido || toda ? false : null,
    fuera,
  }
}
/** Con varios, la casa se cuenta entre todos, y la calle es la de la pinza de la entrada. */
function deVarios(g: Grafo, fuera: Id[]): Pick<Vista, 'consumo' | 'medidor'> {
  const I = g.de('inversor'), P = g.de('pinza'), respaldo = I.every((i) => tieneRespaldo(g, i)), sabida = !!lector(g), falta = P.length ? !!pinzaDeEntrada(g) : I.some((i) => !i.sinPinza)
  return {
    consumo: sabida || (respaldo && !fuera.length) ? 'toda' : falta ? null : respaldo ? 'respaldo' : 'nada',
    medidor: !g.de('calle').length || g.de('medidor').some((m) => m.directo === false) ? false : sabida ? true : falta ? null : false,
  }
}
export const vista = (inst: Instalacion): Vista => { const g = new Grafo(inst); return verCon(g, leido(g)) }

/** El inversor no ve gastar nada a la casa. */
const CASI_NADA_W = 50, HAY_LUZ_V = 50
/** Nulo: no se leyó nada de la casa. `luz`, si se sabe, es si hay en la calle. */
function casaACero(v: Valores): { nada: boolean; luz: boolean | null } | null {
  const sale = [num(v['carga.potencia']), num(v['respaldo.potencia'])].filter((x) => x !== null), V = [num(v['red.tension']), num(v['red.1.tension'])].filter((x) => x !== null)
  return sale.length ? { nada: sale.every((x) => x < CASI_NADA_W), luz: V.length ? Math.max(...V) >= HAY_LUZ_V : null } : null
}
/** Entre varios, la casa está a cero si no le da ninguno: si falta uno, no se sabe. */
const deTodos = (X: ReturnType<typeof casaACero>[]): ReturnType<typeof casaACero> => {
  const L = X.filter((x) => x !== null), luz = L.map((x) => x.luz).filter((x) => x !== null)
  return L.some((x) => !x.nada) || L.length === X.length ? { nada: L.every((x) => x.nada), luz: luz.length ? luz.includes(true) : null } : null
}
/** Un bypass que no está donde se dijo, o que quizá esté puesto. Es un indicio para preguntar, no para afirmarlo: la casa puede estar apagada. */
export function preguntas(inst: Instalacion, lecturas: Lecturas): { pieza: Id; texto: string }[] {
  const g = new Grafo(inst), i = leido(g), I = g.de('inversor'), x = I.length > 1 ? deTodos(I.map((p) => (lecturas[p.id] ? casaACero(lecturas[p.id]!) : null))) : i && lecturas[i.id] ? casaACero(lecturas[i.id]!) : null
  if (!x?.luz) return []
  return g.de('bypass').flatMap((b) => (x.nada && b.puesto !== true ? [{ pieza: b.id, texto: '¿Está puesto el bypass?' }] : !x.nada && b.puesto ? [{ pieza: b.id, texto: '¿Sigue puesto el bypass?' }] : []))
}
