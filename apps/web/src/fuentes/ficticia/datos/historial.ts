/** La misma puerta que `src/datos/historial.ts`, con días inventados que siempre salen iguales. */
import type * as Real from '../../../datos/historial.ts'
import { FLOTA } from './flota.ts'
import { nombreDe } from './periodos.ts'
import { vistaEnergia, type TramoE } from './secciones.ts'
import { hoyDe, type Sistema } from './sistemas.ts'

export type { BarraH, Hitos, HistorialE, HuellaV, QueHistorial, Sumas } from '../../../datos/historial.ts'
const AHORA = 11.6, KG = 0.6277
const huella = (kwh: number) => ({ kwh, co2Kg: kwh * KG, carbonKg: (kwh * KG) / 1.984, arboles: Math.round((kwh * KG) / 60) })
const mas = (L: (number | null)[]) => { const V = L.filter((v): v is number => v !== null); return V.length ? V.reduce((a, b) => a + b, 0) : null }
const sumas = (t: TramoE): Real.Sumas => { const b = t.origen?.bateria ?? null; return { sol: t.pv, casa: t.casa, calculada: true, solAprox: false, bateriaAprox: false, comprado: t.comprado ?? null, vendido: t.vendido ?? null, descarga: b, carga: b === null ? null : b * 1.07, faltan: 0 } }
const tramos = (s: Sistema, que: 'semana' | 'mes' | 'anio', paso: number) => vistaEnergia(s, hoyDe(s, 'normal', AHORA), AHORA, 'normal', que, paso).tramos
export const historialDe: typeof Real.historialDe = (s, que, paso) => {
  const mes = que === 'mes' || que === 'semana', d = tramos(s as unknown as Sistema, mes ? que : 'anio', mes ? paso : 0).map((t): Real.BarraH => ({ ...sumas(t), id: t.id, ...nombreDe(mes ? 'dia' : 'mes', t.k), largo: t.largo, futuro: false, abre: mes ? null : { que: 'mes', paso: t.k } }))
  const T = (k: keyof Real.Sumas) => mas(d.map((q) => q[k] as number | null)), sol = T('sol')
  return { titulo: que === 'semana' ? (paso ? `${nombreDe('dia', 7 * paso + 6).medio} a ${nombreDe('dia', 7 * paso).medio}` : 'Últimos 7 días') : mes ? nombreDe('mes', paso).largo : que === 'anio' ? '2026' : 'Desde el 4 feb 2026', d, total: { sol, casa: T('casa'), calculada: true, solAprox: false, bateriaAprox: false, comprado: T('comprado'), vendido: T('vendido'), carga: T('carga'), descarga: T('descarga'), faltan: 0 }, antes: mes && paso < 10, contador: que === 'total' ? { sol: (sol ?? 0) * 1.6, comprado: null, vendido: null, carga: null, descarga: null } : null }
}
export const huellaDe: typeof Real.huellaDe = (s) => huella((mas(tramos(s as unknown as Sistema, 'anio', 0).map((t) => t.pv)) ?? 0) * 1.6)
export const hitosDe: typeof Real.hitosDe = () => ({ huella: huella(FLOTA.reduce((a, x) => a + x.kwp, 0) * 1450), sistemas: FLOTA.length - 1, de: FLOTA.length, porDia: FLOTA.reduce((a, x) => a + x.kwp, 0) * 4 })
export const dentroDe: typeof Real.dentroDe = (n) => (n < 45 ? 'el 14 ene' : 'hacia abr 2027')
