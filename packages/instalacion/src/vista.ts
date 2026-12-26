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

/** El inversor al que está conectado el monitoreo; si nadie lo dijo y solo hay uno, ese. */
export function leido(g: Grafo): Pieza | undefined {
  const I = g.de('inversor'), unido = g.inst.cables.find((c) => c.puerto === 'datos' && [c.de, c.a].some((x) => g.piezas.get(x)?.clase === 'monitoreo'))
  return I.find((p) => unido && (p.id === unido.de || p.id === unido.a)) ?? (I.length === 1 ? I[0] : undefined)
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
  if (!i) return { consumo: 'nada', medidor: false, fuera }
  const pinzas = g.de('pinza'), entrada = pinzas.some((p) => enLaEntrada(g, p)), respaldo = tieneRespaldo(g, i), toda = respaldo && !fuera.length, sabido = i.sinPinza || pinzas.length > 0
  return {
    consumo: toda || entrada ? 'toda' : !sabido ? null : respaldo ? 'respaldo' : 'nada',
    medidor: !calle.length || g.de('medidor').some((m) => m.directo === false) ? false : (toda && llega.has(i.id)) || entrada ? true : sabido || toda ? false : null,
    fuera,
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
/** Un bypass que no está donde se dijo, o que quizá esté puesto. Es un indicio para preguntar, no para afirmarlo: la casa puede estar apagada. */
export function preguntas(inst: Instalacion, lecturas: Lecturas): { pieza: Id; texto: string }[] {
  const g = new Grafo(inst), i = leido(g), x = i && lecturas[i.id] ? casaACero(lecturas[i.id]!) : null
  if (!x?.luz) return []
  return g.de('bypass').flatMap((b) => (x.nada && b.puesto !== true ? [{ pieza: b.id, texto: '¿Está puesto el bypass?' }] : !x.nada && b.puesto ? [{ pieza: b.id, texto: '¿Sigue puesto el bypass?' }] : []))
}
