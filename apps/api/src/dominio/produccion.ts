/** Lo que deberían dar en un día, en el plano de cada grupo de paneles: con el sol que hubo o, sin él, con el de un día normal. */
import { enPanel, irradianciaClara, posicionSol } from '@electsun/sol'
import type { Api } from '@electsun/contratos'
import { irradianciaMedia } from './irradiancia.ts'
import { RENDIMIENTO, type Grupo, type Paneles } from './modelo.ts'

/** El sol que de verdad llegó ese día a ese sitio, en kWh/m² en horizontal. Nulo: todavía no se sabe. */
export type SolReal = (latitud: number, longitud: number, dia: string) => number | null

/** Con la que se miden los planos cuando no se dice de dónde: la de Santo Domingo. */
const LONGITUD_SD = -69.93

const PASO_MS = 600_000
/** Lo que recibe un panel por cada kWh del suelo con el cielo cerrado y con el despejado, y los kWh/m² de ese día despejado. */
interface Extremos { cerrado: number; claro: number; dia: number }
const vistos = new Map<string, Extremos>()
/** Con menos de esta parte del sol de un día despejado, toda la luz llega de todas partes (`enPanel`). */
const CERRADO = 0.25

function extremos(mes: number, lat: number, azimut: number | null, inclinacion: number): Extremos {
  const clave = `${mes}|${lat}|${azimut}|${inclinacion}`
  let e = vistos.get(clave)
  if (e === undefined) {
    // A mitad de mes, y en longitud 0: el día va de medianoche a medianoche UTC sin partir el sol.
    const inicio = Date.UTC(2026, mes - 1, 15)
    const soles = Array.from({ length: 86_400_000 / PASO_MS }, (_, i) => posicionSol(inicio + (i + 0.5) * PASO_MS, lat, 0)).filter((x) => x.altura > 0)
    const claro = soles.map((x) => irradianciaClara(x)), total = claro.reduce((a, b) => a + b, 0)
    const con = (parte: number) => soles.reduce((a, x, i) => a + enPanel(x, claro[i]! * parte, azimut, inclinacion), 0) / (total * parte)
    e = { cerrado: con(CERRADO), claro: con(1), dia: (total * PASO_MS) / 3_600_000_000 }
    if (vistos.size > 20_000) vistos.clear()
    vistos.set(clave, e)
  }
  return e
}

/**
 * Cuánto recibe un panel por cada kWh que llega al suelo en un día de ese mes (1 a 12) en el que llegan `horizontal`
 * kWh/m²: con el cielo tapado la inclinación pesa menos. Sin inclinación, 1.
 *
 * El cielo despejado se rebaja por igual todo el día hasta lo que llegó, y `enPanel` reparte la luz en línea recta entre
 * los dos extremos: con ellos basta, y cada nivel de sol no cuesta otra vuelta al día.
 */
export function factorPlano(mes: number, latitud: number, azimut: number | null, inclinacion: number | null, horizontal = irradianciaMedia(mes, latitud, LONGITUD_SD)): number {
  if (!inclinacion) return 1
  // Medio grado de latitud no llega a mover el resultado un 1 %.
  const e = extremos(mes, Math.round(latitud * 2) / 2, azimut, inclinacion)
  return e.cerrado + (e.claro - e.cerrado) * Math.min(1, Math.max(0, (horizontal / e.dia - CERRADO) / (1 - CERRADO)))
}

/**
 * kWh esperados ese día: cada grupo, con los vatios y la orientación de sus paneles. Con `sol`, con lo que llegó ese
 * día; sin él, o si aún no se sabe, con el promedio de su mes en ese sitio.
 */
export function esperadoDia(dia: string, p: Pick<Paneles, 'grupos' | 'zona'>, sol?: SolReal | null): number {
  const mes = Number(dia.slice(5, 7)), { latitud, longitud } = p.zona
  const llega = sol?.(latitud, longitud, dia) ?? irradianciaMedia(mes, latitud, longitud)
  return p.grupos.reduce((s, g) => s + g.kwp * llega * RENDIMIENTO * factorPlano(mes, latitud, g.azimut, g.inclinacion, llega), 0)
}

/** Lo que falta anotar y se supone: sin inclinación, en horizontal; sin orientación, al sur. */
export function supuestosDe(grupos: Grupo[]): Api.Supuesto[] {
  const x: Api.Supuesto[] = []
  if (grupos.some((g) => g.inclinacion === null)) x.push('inclinacion')
  if (grupos.some((g) => g.azimut === null && g.inclinacion)) x.push('orientacion')
  return x
}
