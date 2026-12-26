import type { Api } from '@electsun/contratos'

/** Hacia dónde va la energía ahora. Positivo = en el sentido del recorrido dibujado; nulo = sin lectura. */
export interface Flujos {
  /** Paneles → inversor. */
  paneles: number | null
  /** Inversor → batería. Negativo cuando la batería alimenta. */
  bateria: number | null
  /** Inversor → casa. */
  casa: number | null
  /** Inversor → calle. Negativo cuando entra de la calle. */
  calle: number | null
}
export type Tramo = keyof Flujos
export const TRAMOS = ['paneles', 'bateria', 'casa', 'calle'] as const satisfies readonly Tramo[]
/** Por debajo de esto es ruido del medidor, no un flujo. */
export const UMBRAL_W = 50

type Medidas = { pv: number | null; bateria: number | null; carga: number | null; red: number | null }

export const medidasDe = (l: Api.Lectura | null | undefined): Medidas => {
  const n = (k: string) => { const v = l?.valores[k]; return typeof v === 'number' ? v : null }
  return { pv: n('pv.potencia'), bateria: n('bateria.potencia'), carga: n('carga.potencia'), red: n('red.potencia') }
}

/** Del signo de los contratos (batería positiva al descargar, red positiva al importar) al sentido de cada cable. */
export function flujosDe(m: Medidas, tipo: Api.TipoSistema): Flujos {
  const al = (x: number | null) => (x === null ? null : -x)
  return { paneles: m.pv, bateria: tipo === 'inyeccion' ? null : al(m.bateria), casa: m.carga, calle: tipo === 'aislado' ? null : al(m.red) }
}

/** -1, 0 o 1. */
export const sentido = (w: number | null) => (w === null || Math.abs(w) < UMBRAL_W ? 0 : Math.sign(w))
/** Velocidad del pulso en anchos de imagen por segundo: 0 si no hay flujo; crece despacio con la potencia. */
export const velocidad = (w: number | null) => (sentido(w) === 0 ? 0 : 0.035 + 0.045 * Math.log10(1 + Math.abs(w!) / 150))

/** De dónde sale sobre todo lo que gasta la casa: da el color al cable de la casa. */
export function fuentePrincipal(f: Flujos): 'paneles' | 'bateria' | 'calle' | null {
  const bat = Math.max(0, -(f.bateria ?? 0)), calle = Math.max(0, -(f.calle ?? 0)), sol = Math.max(0, f.paneles ?? 0)
  const m = Math.max(bat, calle, sol)
  return m < UMBRAL_W ? null : m === sol ? 'paneles' : m === bat ? 'bateria' : 'calle'
}
