import { acotar, azar, ruido, suave } from './azar.ts'
import { porMes } from './sol.ts'
import { diaLocal, horaLocal, mesDecimal } from './tiempo.ts'

/** Normales de Santo Domingo por mes: temperatura mínima y máxima, y proporción de días de lluvia. */
const MINIMA = [19.6, 19.7, 20.3, 21.2, 22.3, 22.9, 22.8, 22.9, 22.8, 22.4, 21.5, 20.3]
const MAXIMA = [29.2, 29.2, 29.6, 30.2, 30.6, 31.2, 31.7, 31.9, 31.8, 31.4, 30.6, 29.6]
const LLUVIA = [0.16, 0.14, 0.14, 0.2, 0.36, 0.3, 0.27, 0.32, 0.36, 0.36, 0.27, 0.18]

export interface Clima {
  /** Cielo cubierto, 0 a 1. */
  nubes: number
  /** Factor sobre la directa y la difusa de cielo despejado. */
  directa: number
  difusa: number
  temperatura: number
  viento: number
}

export const diaDeLluvia = (semilla: number, dia: number) =>
  azar(semilla, 100, dia) < porMes(LLUVIA, mesDecimal(dia * 86400 + 57600))

function delDia(semilla: number, dia: number): number {
  const r = azar(semilla, 101, dia)
  return diaDeLluvia(semilla, dia) ? 0.5 + 0.42 * r : 0.03 + 0.42 * r ** 1.5
}

/** `forzadas`: nubosidad pedida a mano; nulo deja la natural. `bordes`: nubes de borde deshilachado, que en 3 s quitan 500 W, como las medidas el 26-dic-2026. */
export function clima(semilla: number, t: number, forzadas: number | null = null, bordes = false): Clima {
  const dia = diaLocal(t)
  const hora = horaLocal(t)
  const mes = mesDecimal(t)
  let nubes = forzadas ?? 0
  if (forzadas === null) {
    const media = hora >= 3 ? delDia(semilla, dia) : delDia(semilla, dia - 1) + (delDia(semilla, dia) - delDia(semilla, dia - 1)) * suave(hora / 3)
    // En el Caribe la nube crece con el calor de la tarde.
    const tarde = Math.exp(-(((hora - 14.5) / 2.6) ** 2)) * (0.05 + 0.13 * porMes(LLUVIA, mes) / 0.36)
    nubes = acotar(media + tarde + 0.14 * ruido(semilla, 102, t, 9000), 0, 1)
  }
  // El sol se ve cuando el ruido supera la nubosidad; cada nube tapa entre medio minuto y varios minutos.
  const n = 0.6 * ruido(semilla, 103, t, 1300) + 0.5 * ruido(semilla, 104, t, 420) + 0.28 * ruido(semilla, 105, t, 130) + (bordes ? 0.05 * ruido(semilla, 112, t, 11) : 0)
  const u = 1 / (1 + Math.exp(-n / 0.255))
  const visible = nubes <= 0.01 ? 1 : nubes >= 0.99 ? 0 : suave((u - nubes) / 0.2 + 0.5)
  // Unas nubes son un velo y otras tapan del todo.
  const velo = (0.3 + 0.3 * ruido(semilla, 109, t, 700) + 0.12 * ruido(semilla, 110, t, 90)) * (1 - nubes) ** 1.5
  const directa = visible * (1 - 0.18 * nubes - 0.05 * nubes * (1 + ruido(semilla, 111, t, 200))) + (1 - visible) * Math.max(0, velo)
  // Junto al borde de una nube la difusa sube: de ahí los picos por encima de cielo despejado.
  const difusa = 1 + 1.7 * nubes - 1.25 * nubes ** 2 + 0.22 * ruido(semilla, 106, t, 500) * nubes
  const vaiven = 1.3 * ruido(semilla, 107, t, 2.5 * 86400)
  const min = porMes(MINIMA, mes)
  const max = porMes(MAXIMA, mes) - 3.2 * Math.max(0, nubes - 0.35)
  const onda = hora < 6 ? 0.22 * (6 - hora) / 6 : hora < 14 ? Math.sin(((hora - 6) / 8) * Math.PI / 2) ** 1.3 : 0.22 + 0.78 * Math.cos(((hora - 14) / 10) * Math.PI / 2) ** 1.5
  const brisa = 1.6 + 2.2 * Math.max(0, Math.sin(((hora - 8) / 12) * Math.PI))
  return { nubes, directa, difusa, temperatura: min + (max - min) * onda + vaiven, viento: Math.max(0.3, brisa * (1 + 0.45 * ruido(semilla, 108, t, 900))) }
}
