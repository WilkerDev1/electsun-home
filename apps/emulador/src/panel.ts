import type { EquipoCatalogo } from '@electsun/catalogo'

/** Curva I-V explícita de un panel a partir de los cuatro puntos de su ficha. */
export interface Panel { voc: number; isc: number; vmp: number; imp: number; gamma: number; celdas: number; degradacion: number }

/** Lo que la ficha no trae se deduce: celdas en serie por la Voc, y coeficientes de Voc e Isc a partir del de potencia. */
export function panelDe(e: EquipoCatalogo): Panel {
  // Sin datos eléctricos solo queda la potencia: se supone un módulo de 66 celdas (Vmp 40,5 V) con las proporciones usuales de la ficha.
  if (!e.powerW) throw new Error(`${e.id}: falta la potencia en el catálogo`)
  const vmp = e.vmp ?? 40.5
  const imp = e.imp ?? e.powerW / vmp
  const voc = e.voc ?? vmp / 0.845
  const isc = e.isc ?? imp * 1.06
  return { voc, isc, vmp, imp, gamma: (e.tempCoeff ?? -0.32) / 100, celdas: Math.round(voc / 0.705), degradacion: (e.annualDegradation ?? 0.5) / 100 }
}

export interface Curva { voc: number; isc: number; vmp: number; imp: number; c1: number; c2: number }
const ALFA = 0.00046
const NADA: Curva = { voc: 0, isc: 0, vmp: 0, imp: 0, c1: 0, c2: 1 }

/** Curva de `enSerie` paneles y `paralelo` strings con irradiancia `g` (W/m²) y celda a `tc` °C. */
export function curva(p: Panel, g: number, tc: number, enSerie: number, paralelo: number): Curva {
  if (g < 1) return NADA
  const x = g / 1000
  const dT = tc - 25
  const log = p.celdas * 0.0282 * Math.log(x)
  const voc = p.voc * (1 + p.gamma * 0.87 * dT) + log
  const isc = p.isc * x * (1 + ALFA * dT)
  const vmp = Math.min(p.vmp * (1 + (p.gamma - ALFA) * dT) + log + 0.14 * p.imp * (1 - x), voc * 0.88)
  const imp = p.imp * x * (1 + ALFA * dT)
  if (vmp <= 0) return NADA
  const c2 = (vmp / voc - 1) / Math.log(1 - imp / isc)
  return { voc: voc * enSerie, isc: isc * paralelo, vmp: vmp * enSerie, imp: imp * paralelo, c1: (1 - imp / isc) * Math.exp(-vmp / (c2 * voc)), c2 }
}

export const corriente = (c: Curva, v: number) => c.voc <= 0 || v >= c.voc ? 0 : Math.max(0, c.isc * (1 - c.c1 * (Math.exp(v / (c.c2 * c.voc)) - 1)))

export interface LimitesMppt { vMin: number; vMax: number; iMax: number }
export interface PuntoPv { v: number; i: number; p: number }

/** Mejor punto que alcanza el seguidor dentro de su ventana de tensión y de corriente. */
export function mejorPunto(c: Curva, l: LimitesMppt): PuntoPv {
  if (c.voc < l.vMin * 0.7 || c.imp <= 0) return { v: c.voc, i: 0, p: 0 }
  let v = Math.min(Math.max(c.vmp, l.vMin), l.vMax)
  let i = corriente(c, v)
  if (i > l.iMax) { v = buscar(c, v, (_, j) => j > l.iMax); i = corriente(c, v) }
  return { v, i, p: v * i }
}

/** Para entregar menos potencia, el inversor sube la tensión hacia la de circuito abierto. */
export function puntoRecortado(c: Curva, desde: PuntoPv, potencia: number): PuntoPv {
  if (potencia >= desde.p) return desde
  if (potencia <= 0) return { v: c.voc, i: 0, p: 0 }
  const v = buscar(c, desde.v, (u, j) => u * j > potencia)
  return { v, i: potencia / v, p: potencia }
}

function buscar(c: Curva, desde: number, sobra: (v: number, i: number) => boolean): number {
  let a = desde
  let b = c.voc
  for (let k = 0; k < 24; k++) { const m = (a + b) / 2; if (sobra(m, corriente(c, m))) a = m; else b = m }
  return b
}
