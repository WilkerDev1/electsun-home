/** La misma puerta que `src/datos/periodos.ts`, con días inventados que siempre salen iguales. */
import type * as Real from '../../../datos/periodos.ts'
import type { Fina } from '../../../graficas/ventana.ts'
import { FLOTA, sistemaDe } from './flota.ts'
import { balance, N } from './modelo.ts'
import { parametrosDe } from './parametros.ts'
import { vistaEnergia } from './secciones.ts'
import { diaPasado, hoyDe, HOY, lecturas, SISTEMAS } from './sistemas.ts'

export type { Compuesto, PideDias } from '../../../datos/periodos.ts'
const de = (id: string) => SISTEMAS.find((x) => x.id === id) ?? FLOTA.filter((x) => x.id === id).map(sistemaDe)[0]
/** Los mismos puntos que daría el servidor: uno por hora en un mes, de cinco en cinco minutos de cerca. */
export const fuenteDias: typeof Real.fuenteDias = { pide: (q) => new Promise((ya) => setTimeout(() => {
  const s = de(q.sistema), largo = q.hasta - q.desde, paso = [1 / 12, 0.25, 0.5, 1].find((p) => largo / p <= 800) ?? 1, fin = q.k0 * 24 + q.ahora, r: Record<string, Fina> = {}; if (!s) return ya(r)
  const P = parametrosDe(s, 'normal'), n = Math.ceil(largo / paso)
  for (const id of q.ids) { const p = P.find((x) => x.id === (id === 'bateria' ? 'bat' : id)); r[id] = { desde: q.desde, hasta: Math.min(q.hasta, fin), paso, t: [], v: [] }; if (!p) continue
    for (let i = 0; i < n; i++) { const t = q.desde + (i + 0.5) * paso; if (t > fin) break; const k = q.k0 - Math.floor(t / 24), h = t % 24, j = Math.min(N - 1, Math.floor(h * 6)), d = k > 0 ? diaPasado(s, k) : hoyDe(s, 'normal', q.ahora); r[id]!.t!.push(t); r[id]!.v.push(p.f(lecturas(s, d, h, 'normal'), d, h, j)) } }
  ya(r)
}, 160)) }
export const diaDeHace: typeof Real.diaDeHace = (k) => HOY - k
export const nombreDe: typeof Real.nombreDe = (que, k) => {
  const f = que === 'dia' ? new Date(Date.UTC(2027, 0, HOY - k)) : new Date(Date.UTC(2027, -k, 1)), t = (o: Intl.DateTimeFormatOptions) => f.toLocaleDateString('es-DO', { timeZone: 'UTC', ...o }).replace(',', ''), M = (x: string) => x[0]!.toUpperCase() + x.slice(1)
  return que === 'mes' ? { largo: M(t({ month: 'long' })), medio: t({ month: 'short' }).replace('sept', 'sep'), corto: M(t({ month: 'long' }))[0]! } : { largo: k === 0 ? 'Hoy' : k === 1 ? 'Ayer' : M(t({ weekday: 'long', day: 'numeric', month: 'long' })), medio: k ? `${t({ weekday: 'short' })} ${f.getUTCDate()}` : 'hoy', corto: String(f.getUTCDate()) }
}
export const compuestoDe: typeof Real.compuestoDe = (s, estado, que, k) => {
  const ahora = 11.6, hoy = hoyDe(s, estado, ahora), d = que === 'dia' ? (k ? diaPasado(s, k) : hoy) : null, i = k ? N : Math.round(ahora * 6), v = d ? null : vistaEnergia(s, hoy, ahora, estado, 'mes', k)
  return { id: `${que}${k}`, hasta: k ? null : ahora, leido: null, b: (d ? balance(d, i) : v!.balance) as unknown as Real.Compuesto['b'], calculada: true, faltan: 0, curvas: d ? { pv: d.pv, casa: d.casa, hasta: i } : null, dias: v ? v.tramos.map((t) => ({ t: t.t, pv: t.pv, casa: t.casa })) : null }
}
