/**
 * El inicio del cliente en escritorio, tal como viene: qué tarjetas y en qué orden según lo que esa casa tiene que contar.
 * Una tarjeta sin nada que contar no se pone vacía: se encoge, se junta con otra o espera a tener algo. Cada tramo cierra sus 24 columnas.
 */
import type { Puesta } from '../panel/rejilla.ts'
import { CASO } from './casos.ts'
import type { Sistema } from './sistemas.ts'

export interface Hay {
  /** Días con lecturas. Cero: todavía no ha llegado ninguna. */ dias: number
  bateria: boolean; calle: boolean; link: boolean
  /** Hay tarifa anotada, y se sabe quién la dijo. */ tarifa: boolean
  plan: boolean; visita: boolean; /** Cuántos renglones trae «Servicio y papeles». */ papeles: number
}
/** Con menos de una semana, una gráfica de 30 días o de horas por día es un marco vacío. */
export const SEMANA_LEIDA = 7
export const hayDe = (s: Sistema): Hay => { const nada = CASO === 'nuevo' || CASO === 'sinpapeles'; return { dias: CASO === 'nuevo' ? 1 : 345, bateria: s.planta.bateriaKwh > 0, calle: s.tipo !== 'aislado', link: s.equipos.some((e) => e.id === 'link'), tarifa: CASO !== 'nuevo' && CASO !== 'sintarifa', plan: !nada, visita: !nada, papeles: nada ? 0 : 5 } }

/** Lo que se pone junto en un hueco: `v` es una tarjeta con su talla; varias seguidas hacen un renglón. */
type V = [id: string, t: number]
const P = (...L: (V | V[])[]): Puesta[] => L.flatMap((q) => (typeof q[0] === 'string' ? [q as V] : (q as V[]))).map(([id, t]) => ({ id, t }))
export function fabricaDe(h: Hay): Puesta[] {
  const historia = h.dias >= SEMANA_LEIDA, cita: V[] = h.visita ? [['visita', 0]] : h.papeles ? [] : [['servicio', 0]], papeles = h.papeles > 0 ? P(['papeles', h.papeles > 2 ? (h.link ? 2 : 3) : 0], ...(h.link ? [['link', h.papeles > 2 ? 1 : 0] as V] : [])) : []
  // Ni una lectura: la casa, sus equipos y el cielo.
  if (!h.dias) { const plan: V[] = h.plan ? [['contrato', 0]] : [], junto = cita.length ? cita : plan; return [...P(['casa', 1], ['clima', 2], junto.length ? junto : ['horas', 0], ['equipos', 1], ['semana', 0], cita.length ? plan : [], junto.length ? [['horas', 1]] : []), ...papeles] }
  // Renglones de 8 columnas y 2 filas, por orden de lo que importa. Tapan lo que deja una tarjeta que esa casa no lleva.
  const pares: V[] = [...(h.plan ? [['contrato', 0] as V] : []), ...(historia ? [['co2', 0] as V] : []), ['independencia', 0]], R: V[][] = [...(cita.length ? [cita] : []), ...(historia || h.tarifa ? [] : [[['tarifa', 1] as V]]), ...(h.plan || historia ? [pares.slice(0, 2)] : []), [['hoy', 0]], [['horas', 0]]], otro = () => R.shift() ?? []
  let L = P(['ahora', 0], ['casa', 0], ...(h.bateria ? [['bateria', 1] as V] : [['semana', 0] as V, otro()]), ['dia', 1], ['balance', 0])
  if (historia) L = [...L, ...P(['generacion', 1], ['calor', 0], ...((h.tarifa ? [['ahorro', 0], ['retorno', 0]] : [['mejor', 0], ['tarifa', 0]]) as V[])), ...P(['propia', 0], ['equipos', 1], ['salud', 0])]
  const cielo = P(['clima', 1], ...((!h.calle ? [['semana', 2]] : h.bateria ? [['semana', 0], ['calle', 1]] : [['calle', 2]]) as V[]).filter(([id]) => h.bateria || id !== 'semana'))
  if (!historia) L = [...L, ...cielo, ...P(['equipos', 1], ['salud', 0], otro(), otro())]; else L = [...L, ...cielo]
  // Lo que quedó sin sitio se junta en un renglón entero.
  if (R.length > 2) L = [...L, ...P(...R.slice(0, 3))]
  return [...L, ...papeles]
}
