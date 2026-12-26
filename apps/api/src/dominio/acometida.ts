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

/**
 * Lo que sugiere lo medido estos días, para que alguien lo confirme en la casa. `medidaV`: la tensión de la calle que
 * suele haber. Los equipos no dicen si miden entre fases o a neutro, así que solo se rellena la que se ve.
 */
export function propuesta(medidaV: number | null, hz: number | null, trifasico: boolean): Api.Acometida | null {
  if (medidaV === null || medidaV < SIN_CALLE_V) return null
  const cerca = (n: number) => Math.abs(medidaV - n) <= n * 0.08
  const [tensionFasesV, tensionNeutroV] = cerca(120) ? [null, 120] : cerca(277) ? [480, 277] : cerca(208) ? [208, 120] : cerca(240) ? [240, 120] : cerca(480) ? [480, 277] : [null, null]
  if (tensionFasesV === null && tensionNeutroV === null) return null
  return { tensionFasesV, tensionNeutroV, fases: trifasico || tensionFasesV === 480 ? 3 : 1, frecuenciaHz: hz !== null && hz < 55 ? 50 : 60, origen: 'propuesta', anotadaPor: null, fecha: null }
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
