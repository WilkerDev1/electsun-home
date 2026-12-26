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
  /** Tensión en vacío de un panel; en un inversor, la máxima que admite en una entrada de paneles. */
  voc?: number
  /** Lo que admite cada entrada de paneles de un inversor. Si no son iguales, `maxPvCurrentsA`, en su orden. */
  maxPvCurrentPerMpptA?: number
  maxPvShortCircuitCurrentPerMpptA?: number
  maxPvCurrentsA?: number[]
  maxPvShortCircuitCurrentsA?: number[]
  /** De dónde salen las cifras. */
  datasheetUrl?: string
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
