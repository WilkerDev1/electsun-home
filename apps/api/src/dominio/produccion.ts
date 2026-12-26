/**
 * Irradiancia horizontal media de Santo Domingo (18.47 N, 69.93 O), kWh/m²·día, enero a diciembre.
 * Fuente: NASA POWER, climatología ALLSKY_SFC_SW_DWN 2001–2025 (licencia CC BY 4.0),
 * https://power.larc.nasa.gov/ — consultada el 26-12-2026.
 */
export const IRRADIANCIA = [4.62, 5.43, 6.0, 6.22, 6.02, 5.97, 6.06, 5.82, 5.63, 5.05, 4.62, 4.4] as const

/** Rendimiento global supuesto de un sistema residencial (temperatura, cableado, inversor, suciedad). */
const RENDIMIENTO = 0.77

/** Corrección gruesa por orientación; el óptimo es sur (180°) con ~18° de inclinación. Sin dato, 1. */
export function factorOrientacion(azimut: number | null, inclinacion: number | null): number {
  if (inclinacion === null) return 1
  const rad = (g: number) => (g * Math.PI) / 180
  const porInclinacion = ((inclinacion - 18) / 90) ** 2 * 0.5
  const porAzimut = azimut === null ? 0 : Math.sin(rad(inclinacion)) * (1 - Math.cos(rad(azimut - 180))) * 0.15
  return Math.max(0.6, 1 - porInclinacion - porAzimut)
}

/** kWh esperados en un día medio de ese mes. `grupos`: potencia DC y orientación de cada string. */
export function esperadoDia(dia: string, grupos: { kwp: number; azimut: number | null; inclinacion: number | null }[]): number {
  const irradiancia = IRRADIANCIA[Number(dia.slice(5, 7)) - 1]!
  return grupos.reduce((s, g) => s + g.kwp * irradiancia * RENDIMIENTO * factorOrientacion(g.azimut, g.inclinacion), 0)
}
