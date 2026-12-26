import { azar, normal, ruido } from './azar.ts'
import { diaLocal, horaLocal, inicioDia } from './tiempo.ts'

export interface Red { presente: boolean; tension: number; l1: number; l2: number; frecuencia: number }

/** Apagones del día: cuántos (Poisson), a qué hora (más de tarde y noche) y cuánto duran (lognormal; algunos son parpadeos). */
export function apagones(semilla: number, porDia: number, dia: number): { ini: number; fin: number }[] {
  const lista = []
  let p = azar(semilla, 500, dia)
  let termino = Math.exp(-porDia)
  for (let k = 0; k < 5 && p > termino; k++) {
    p -= termino
    termino *= porDia / (k + 1)
    const r = azar(semilla, 510 + k, dia)
    const hora = azar(semilla, 520 + k, dia) < 0.62 ? 12 + 11 * r : 24 * r
    const minutos = azar(semilla, 530 + k, dia) < 0.18 ? 1 + 4 * r : Math.min(420, Math.max(8, 75 * Math.exp(0.85 * normal(semilla, 540 + k, dia))))
    const ini = inicioDia(dia) + hora * 3600
    lista.push({ ini, fin: ini + minutos * 60 })
  }
  return lista
}

/** Fin del apagón en curso, o nulo si hay red. */
export function apagonEn(semilla: number, porDia: number, t: number): number | null {
  let fin: number | null = null
  const dia = diaLocal(t)
  for (const d of [dia - 1, dia]) for (const a of apagones(semilla, porDia, d)) if (t >= a.ini && t < a.fin) fin = Math.max(fin ?? 0, a.fin)
  return fin
}

/** Red de 120/240 V a 60 Hz: baja en la hora pico de la noche y algo a mediodía. `base`, la de media mañana. */
export function red(semilla: number, t: number, presente: boolean, base = 243): Red {
  if (!presente) return { presente, tension: 0, l1: 0, l2: 0, frecuencia: 0 }
  const h = horaLocal(t)
  const pico = Math.exp(-(((h - 20.6) / 1.9) ** 2)) * (9 + 6 * azar(semilla, 550, diaLocal(t))) + Math.exp(-(((h - 13.5) / 2.5) ** 2)) * 4
  const libre = base - pico + 2.6 * ruido(semilla, 551, t, 9000) + 1.4 * ruido(semilla, 552, t, 400) + 0.5 * ruido(semilla, 553, t, 9)
  const tension = libre > 261 ? 261 + (libre - 261) * 0.3 : libre // donde ya es alta, el transformador la frena antes de que el inversor se suelte
  const desnivel = 1.1 * ruido(semilla, 554, t, 1500)
  const frecuencia = 60 + 0.05 * ruido(semilla, 555, t, 700) + 0.035 * ruido(semilla, 556, t, 60) + 0.012 * ruido(semilla, 557, t, 5)
  return { presente, tension, l1: tension / 2 + desnivel, l2: tension / 2 - desnivel, frecuencia }
}
