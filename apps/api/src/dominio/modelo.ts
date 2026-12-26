/** Lo que deberían dar unos paneles. Puro: con esto se pronostica y se mide contra qué se rinde. */
import { bajoNubes, enPanel, irradianciaClara, posicionSol } from '@electsun/sol'

const HORA = 3_600_000
/** Pérdidas normales de una casa: temperatura, cables, inversor y suciedad. */
export const RENDIMIENTO = 0.77

export interface Grupo { kwp: number; azimut: number | null; inclinacion: number | null }
export interface Paneles { grupos: Grupo[]; kwp: number; inversorKw: number | null; zona: { latitud: number; longitud: number } }

/** kWh que darían en la hora que empieza en `ts` con esa nubosidad. */
export const kwhHora = (p: Paneles, ts: number, nubes: number): number => kwEn(p, ts + HORA / 2, nubes)

/** kW que darían en ese instante. */
export function kwEn(p: Paneles, t: number, nubes: number): number {
  const sol = posicionSol(t, p.zona.latitud, p.zona.longitud)
  const horizontal = bajoNubes(irradianciaClara(sol), nubes)
  const kw = p.grupos.reduce((s, g) => s + (g.kwp * enPanel(sol, horizontal, g.azimut, g.inclinacion)) / 1000, 0) * RENDIMIENTO
  // El inversor no entrega más de lo suyo.
  return p.inversorKw === null ? kw : Math.min(kw, p.inversorKw)
}

/**
 * Un día normal de la época, por medias horas, en kW: la forma del sol sin nubes repartiendo los kWh de ese día normal.
 * Nulo sin saber qué paneles hay.
 */
export function kwNormal(p: Paneles, inicio: number, puntos: number, kwhDelDia: number): number[] | null {
  if (!p.grupos.length) return null
  const forma = Array.from({ length: puntos }, (_, i) => kwEn(p, inicio + (i + 0.5) * HORA / 2, 0))
  const area = forma.reduce((a, b) => a + b, 0) / 2
  return area > 0 ? forma.map((kw) => (kw * kwhDelDia) / area) : null
}

/** kWh de las 24 horas desde `inicio` sin una sola nube. */
export function kwhDespejado(p: Paneles, inicio: number): number {
  let suma = 0
  for (let h = 0; h < 24; h++) suma += kwhHora(p, inicio + h * HORA, 0)
  return suma
}

/** El valor que deja por debajo esa fracción de la lista, de 0 a 1. */
export function cuantil(valores: number[], q: number): number {
  const v = [...valores].sort((a, b) => a - b)
  const i = (v.length - 1) * q, abajo = Math.floor(i)
  return v[abajo]! + (v[Math.ceil(i)]! - v[abajo]!) * (i - abajo)
}
