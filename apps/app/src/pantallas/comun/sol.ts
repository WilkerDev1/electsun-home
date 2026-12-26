import type { Api } from '@electsun/contratos'

/**
 * A dónde fue lo que dieron los paneles, en kWh. Las tres partes vienen medidas del servidor: aquí solo se ponen juntas.
 * Si no suman lo que dio el sol (la batería también se carga de la calle, falta un contador), es nulo: no se reparte a ojo.
 */
export function repartoSol({ totales: t, origenConsumo: o }: Pick<Api.Historia, 'totales' | 'origenConsumo'>): { casa: number; bateria: number; calle: number } | null {
  if (t.pv === null || t.pv < 0.5 || !o) return null
  const r = { casa: o.solar, bateria: t.cargaBateria ?? 0, calle: t.exportada ?? 0 }
  return Math.abs(r.casa + r.bateria + r.calle - t.pv) <= Math.max(0.3, t.pv * 0.05) ? r : null
}
