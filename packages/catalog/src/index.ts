import datos from '../data/equipment.json' with { type: 'json' }

/** Equipos de SolarSim, sin precios. Los campos dependen del tipo; lo que falta no se sabe. */
export interface EquipoCatalogo {
  id: string
  type: 'panel' | 'inverter' | 'battery'
  brand: string
  modelSeries: string
  displayName: string
  category?: string
  inverterType?: string
  powerW?: number
  powerKW?: number
  capacityKWh?: number
  voltageV?: number
  voltageMPPT?: string
  mpptCount?: number
  maxAcPowerKW?: number
  maxPvPowerKW?: number
  maxEfficiencyPct?: number
  efficiencyPct?: number
  tempCoeff?: number
  imp?: number
  isc?: number
  vmp?: number
  voc?: number
  dodPct?: number
  cycles?: number
  maxChargeCurrentA?: number
  dimensions?: string
  weightKg?: number
  annualDegradation?: number
  [otro: string]: unknown
}

export const CATALOGO = datos as unknown as readonly EquipoCatalogo[]
export const equipo = (id: string) => CATALOGO.find((e) => e.id === id)
