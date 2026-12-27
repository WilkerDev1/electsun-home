/** El gemelo ficticio de `src/datos/bateria.ts`. No llega por parche: es nuestro. */
import type { Barra, Bateria } from '../../../datos/bateria.ts'
import { en, type Dia } from './modelo.ts'
import { autonomia, hoyDe, type Sistema } from './sistemas.ts'

const hastaFinal = (kw: number, kwh: number, h: number, que: 'llena' | 'minimo') => { const falta = kwh / kw; return falta > 0.02 && falta < 48 ? { que, falta, a: (h + falta) % 24 } : null }
const barraTension = (corte: number | null, tope: number | null): Barra | undefined => (corte === null || tope === null ? undefined : { a: corte - (tope - corte) * 0.15, b: tope + (tope - corte) * 0.15, bueno: [corte, tope] })
export function bateriaDe(s: Sistema, l: { bateriaTemp: number | null }, soc: number | null, d: Dia, reloj: number): Bateria {
  const cabe = (s.planta.bateriaKwh * s.soh) / 100, kw = en(d.bateria, reloj) ?? 0, ya = en(d.soc, reloj) ?? 0, dado = s.ciclos * cabe, n = Math.max(1, Math.round(s.planta.bateriaKwh / 16))
  return { cabe, guardada: soc === null ? null : (soc / 100) * cabe, dura: soc === null ? null : autonomia(s, d, reloj), rumbo: soc === null ? null : kw < -0.05 && ya < 99 ? hastaFinal(-kw, ((100 - ya) / 100) * cabe, reloj, 'llena') : kw > 0.05 && ya > 20 ? hastaFinal(kw, ((ya - 20) / 100) * cabe, reloj, 'minimo') : null,
    tension: barraTension(47.5, 58.4), corriente: { a: -200 * n, b: 200 * n, bueno: [-165 * n, 165 * n] }, calorCeldas: l.bateriaTemp === null ? null : [l.bateriaTemp - 0.6, l.bateriaTemp + 1.2], admite: { carga: 165 * n, descarga: 200 * n }, salud: s.soh, ciclos: { v: s.ciclos, cuenta: false, de: 8000 }, siempre: { guardado: dado / 0.95, dado } }
}
export const enMarcha = (s: Sistema) => s.ciclos * 24
export const reservaDe = (s: Sistema): { pct: number; supuesta: boolean } | null => (s.planta.bateriaKwh > 0 ? { pct: s.planta.reserva ?? 10, supuesta: s.planta.reserva === undefined } : null)
export const respaldoSupuesto = (_s: Sistema): boolean => false
export const anotaReserva = (_s: Sistema, _pct: number | null, _falla: (t: string) => void) => () => {}
export const usoDe = (s: Sistema): 'respaldo' | 'diario' | null => (s.planta.bateriaKwh > 0 ? s.usoBateria ?? null : null)
export const siSeVaLaLuz = (s: Sistema): { horas: number; supuesto: boolean } | null => (s.usoBateria === 'respaldo' ? { horas: autonomia(s, hoyDe(s, 'normal', 11.6), 11.6) ?? 0, supuesto: false } : null)
export const anotaUso = (s: Sistema, uso: 'respaldo' | 'diario' | null, _falla: (t: string) => void) => { const era = s.usoBateria; s.usoBateria = uso ?? undefined; return () => { s.usoBateria = era } }
