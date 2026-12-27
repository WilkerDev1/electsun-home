import type { Api } from '@electsun/contratos'
import { redondo } from './dato.ts'

/** El factor simplificado de la red dominicana para huella de carbono. */
export const FACTOR_CO2 = {
  kgPorKwh: 0.6277, anio: 2024,
  fuente: 'Ministerio de Energía y Minas de la República Dominicana, Actualización del factor de emisión de CO₂ del SENI (2019–2024), 2025',
}

/**
 * Equivalencias de la EPA (https://www.epa.gov/energy/greenhouse-gas-equivalencies-calculator-calculations-and-references,
 * dominio público, página del 4 de agosto de 2026): kilos de CO₂ de quemar uno de carbón (9.00 × 10⁻⁴ t por libra) y los
 * que guarda un árbol de ciudad en sus primeros diez años (0.060 t).
 */
const KG_CO2_POR_KG_CARBON = 0.9 / 0.45359237
const KG_CO2_POR_ARBOL = 60

/** Lo que evitó esa energía de los paneles frente a comprarla a la red. Son equivalencias: siempre con «≈». */
export function huella(kwh: number): Api.Huella {
  const co2 = kwh * FACTOR_CO2.kgPorKwh
  return { kwh: redondo(kwh), co2Kg: redondo(co2), carbonKg: redondo(co2 / KG_CO2_POR_KG_CARBON), arboles: Math.round(co2 / KG_CO2_POR_ARBOL) }
}
