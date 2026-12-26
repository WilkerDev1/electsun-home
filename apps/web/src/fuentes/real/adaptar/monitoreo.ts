/** Cómo está el Link de un sistema y qué lecturas llegaron. Puro. */
import type { Api } from '@electsun/contratos'
import type { Corte } from '../../../datos/ficha.ts'
import { deTs, diaDe } from './tiempo.ts'

export type Llegada = 'llego' | 'tarde' | 'falta' | null
export const barras = (dbm: number | null, enLinea: boolean, cable: boolean) => (!enLinea ? 0 : cable ? 4 : dbm === null ? 0 : dbm > -62 ? 4 : dbm > -72 ? 3 : dbm > -84 ? 2 : 1)
export function cortesDeFicha(m: Api.FichaMonitoreo, zona: string, hoy: number, h: number): Corte[] {
  return m.cortes.map((c) => { const t = deTs(c.desde, zona), dia = hoy - t.dia, hasta = c.hasta ? t.h + (Date.parse(c.hasta) - Date.parse(c.desde)) / 36e5 : h + dia * 24; return { dia, desde: t.h, hasta, que: 'internet' as const, tarde: c.llegoDespues === true } }).sort((a, b) => a.dia - b.dia || b.desde - a.desde)
}
/** Qué pasó con las lecturas de cada media hora. `d`: hace cuántos días; `i`: la media hora. */
export function llegadas(m: Api.FichaMonitoreo, hoy: number): (d: number, i: number) => Llegada {
  const D = new Map((m.llegadas?.dias ?? []).map((q) => [hoy - diaDe(q.fecha), q.tramos])), paso = (m.llegadas?.intervaloMin ?? 30) / 30
  return (d, i) => D.get(d)?.[Math.floor(i / paso)] ?? null
}
