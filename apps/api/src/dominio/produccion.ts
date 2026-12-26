/** Lo que da un día normal de cada época, en el plano de cada grupo de paneles. */
import { enPanel, irradianciaClara, posicionSol } from '@electsun/sol'
import type { Api } from '@electsun/contratos'
import { RENDIMIENTO, type Grupo, type Paneles } from './modelo.ts'

/**
 * Irradiancia horizontal media de Santo Domingo (18.47 N, 69.93 O), kWh/m²·día, enero a diciembre.
 * Fuente: NASA POWER, climatología ALLSKY_SFC_SW_DWN 2001–2025 (licencia CC BY 4.0),
 * https://power.larc.nasa.gov/ — consultada el 26-12-2026.
 */
export const IRRADIANCIA = [4.62, 5.43, 6.0, 6.22, 6.02, 5.97, 6.06, 5.82, 5.63, 5.05, 4.62, 4.4] as const

const PASO_MS = 600_000
const vistos = new Map<string, number>()

/** Cuánto recibe un panel por cada kWh que llega al suelo en un día medio de ese mes (1 a 12). Sin inclinación, 1. */
export function factorPlano(mes: number, latitud: number, azimut: number | null, inclinacion: number | null): number {
  if (!inclinacion) return 1
  // Medio grado de latitud no llega a mover el resultado un 1 %.
  const lat = Math.round(latitud * 2) / 2
  const clave = `${mes}|${lat}|${azimut}|${inclinacion}`
  let f = vistos.get(clave)
  if (f === undefined) {
    // A mitad de mes, y en longitud 0: el día va de medianoche a medianoche UTC sin partir el sol.
    const inicio = Date.UTC(2026, mes - 1, 15)
    const soles = Array.from({ length: 86_400_000 / PASO_MS }, (_, i) => posicionSol(inicio + (i + 0.5) * PASO_MS, lat, 0)).filter((x) => x.altura > 0)
    const claro = soles.map((x) => irradianciaClara(x))
    const total = claro.reduce((a, b) => a + b, 0)
    // La forma del cielo despejado, rebajada hasta lo que de verdad llega en ese mes.
    const parte = (IRRADIANCIA[mes - 1]! * 1000) / ((total * PASO_MS) / 3_600_000)
    f = soles.reduce((a, x, i) => a + enPanel(x, claro[i]! * parte, azimut, inclinacion), 0) / (total * parte)
    if (vistos.size > 5000) vistos.clear()
    vistos.set(clave, f)
  }
  return f
}

/** kWh esperados en un día medio de ese mes: cada grupo, con los vatios y la orientación de sus paneles. */
export function esperadoDia(dia: string, p: Pick<Paneles, 'grupos' | 'zona'>): number {
  const mes = Number(dia.slice(5, 7))
  return p.grupos.reduce((s, g) => s + g.kwp * IRRADIANCIA[mes - 1]! * RENDIMIENTO * factorPlano(mes, p.zona.latitud, g.azimut, g.inclinacion), 0)
}

/** Lo que falta anotar y se supone: sin inclinación, en horizontal; sin orientación, al sur. */
export function supuestosDe(grupos: Grupo[]): Api.Supuesto[] {
  const x: Api.Supuesto[] = []
  if (grupos.some((g) => g.inclinacion === null)) x.push('inclinacion')
  if (grupos.some((g) => g.azimut === null && g.inclinacion)) x.push('orientacion')
  return x
}
