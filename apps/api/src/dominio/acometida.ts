/**
 * El servicio de la calle: lo anotado, la propuesta que sale de lo medido y qué debe dar un multímetro en el breaker de
 * entrada. Lo esperado sale solo de lo anotado: si la calle lleva un mes baja, lo medido haría pasar la falla por normal.
 */
import type { Api } from '@electsun/contratos'
import { SIN_CALLE_V } from './situacion.ts'

export function anotada(e: Api.EntradaAcometida, u: { nombre: string }, hoy: string, antes: Api.Acometida | null): Api.Acometida {
  // Mandarla otra vez sin cambios no le quita a quién la anotó.
  const igual = antes && (['tensionFasesV', 'tensionNeutroV', 'fases', 'frecuenciaHz'] as const).every((k) => antes[k] === e[k])
  return igual ? antes : { ...e, origen: 'anotada', anotadaPor: u.nombre, fecha: hoy }
}

/** Cuánto puede apartarse lo que suele medirse de una tensión de servicio, como en la plantilla de la visita. */
const MARGEN = 0.1
/** Las tensiones de servicio que se reconocen, con lo que se propone por cada una. */
const SERVICIOS: [medida: number, fases: number | null, neutro: number | null][] =
  [[120, null, 120], [208, 208, 120], [240, 240, 120], [277, 480, 277], [480, 480, 277]]

/**
 * Lo que sugiere lo medido estos días, para que alguien lo confirme en la casa. `medidaV`: la tensión de la calle que
 * suele haber; `segundaV`, la de la segunda fase, si el equipo da dos. Los equipos no siempre dicen si miden entre fases
 * o a neutro, así que solo se rellena lo que se ve. Cuando hay otra lectura posible, se dice en `duda`.
 */
export function propuesta(medidaV: number | null, hz: number | null, x: { trifasico?: boolean; segundaV?: number | null } = {}): Api.Acometida | null {
  if (medidaV === null || medidaV < SIN_CALLE_V) return null
  const de = (v: number) => SERVICIOS.filter(([n]) => Math.abs(v - n) <= n * MARGEN).sort((a, b) => Math.abs(v - a[0]) - Math.abs(v - b[0]))
  const posibles = de(medidaV)
  if (!posibles.length) return null
  let [medida, tensionFasesV, tensionNeutroV] = posibles[0]!
  // Entre 120 y 127 V manda el de aquí, pero más cerca de 127 que de 120 no se calla.
  const alta = medida === 120 && medidaV > 123.5
  let duda = posibles.length > 1 ? `Podría ser ${posibles.map(([n]) => `${n} V`).join(' o ')}: compruébalo en la casa.`
    : alta && !x.segundaV ? 'Podría ser 127 V: compruébalo en la casa.' : undefined
  // Dos fases que dan 120 cada una a neutro: fase partida. En una red de 120/208 dan lo mismo, y eso no se ve desde aquí.
  if (!x.trifasico && medida === 120 && x.segundaV && de(x.segundaV)[0]?.[0] === 120) {
    tensionFasesV = 240
    duda = `Mide entre L1 y L2: también podría ser 120/208${alta ? ' o 127/220' : ''}.`
  }
  return {
    tensionFasesV, tensionNeutroV, fases: x.trifasico || tensionFasesV === 480 ? 3 : 1, frecuenciaHz: hz !== null && hz < 55 ? 50 : 60,
    origen: 'propuesta', anotadaPor: null, fecha: null, ...(duda ? { duda } : null),
  }
}

/** Amperios por conductor. Nulo si la tensión medida no es ninguna de las dos de esa red: no se sabe qué está midiendo. */
export function amperios(a: Api.Acometida, potenciaW: number, tensionV: number): number | null {
  const es = (nominal: number | null) => nominal !== null && Math.abs(tensionV - nominal) <= nominal * 0.15
  const aNeutro = es(a.tensionNeutroV)
  if (!aNeutro && !es(a.tensionFasesV)) return null
  const reparto = !aNeutro ? (a.fases === 3 ? Math.sqrt(3) : 1) : a.fases === 3 ? 3 : a.tensionFasesV === null ? 1 : 2
  return Math.round((Math.abs(potenciaW) / (reparto * tensionV)) * 10) / 10
}

/** Los servicios de las siembras de demostración: el de una casa y el de un negocio grande. */
export const RED_DEMO = {
  casa: { tensionFasesV: 240, tensionNeutroV: 120, fases: 1, frecuenciaHz: 60, origen: 'anotada', anotadaPor: 'Instalador de demostración', fecha: null },
  industria: { tensionFasesV: 208, tensionNeutroV: 120, fases: 3, frecuenciaHz: 60, origen: 'anotada', anotadaPor: 'Instalador de demostración', fecha: null },
} as const satisfies Record<string, Api.Acometida>

/** Los rangos de la plantilla de la visita para 240 y 120 V; para las demás, un diez por ciento arriba y abajo. */
const DE_PLANTILLA: Record<number, string> = { 240: 'v_l1_l2', 120: 'v_l1_n' }

/** Las medidas del breaker de entrada según lo anotado. Sin anotar, ninguna tiene rango. */
export function enElBreaker(a: Api.Acometida | null | undefined, plantilla: (campo: string) => { min: number | null; max: number | null }) {
  if (a?.origen !== 'anotada') return null
  const rango = (v: number) => (DE_PLANTILLA[v] ? plantilla(DE_PLANTILLA[v]) : { min: Math.round(v * 0.9), max: Math.round(v * 1.1) })
  const [fn, ff] = [a.tensionNeutroV, a.tensionFasesV]
  return [
    ...(ff === null ? [] : [{ id: 'tension_calle', nombre: 'L1-L2', esperado: rango(ff) }]),
    ...(fn === null ? [] : [{ id: ff === null ? 'tension_calle' : 'tension_calle_ln', nombre: 'L1-N', esperado: rango(fn) }]),
  ]
}
