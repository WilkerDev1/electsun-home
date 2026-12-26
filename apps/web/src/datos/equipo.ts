// Lo que el inversor sabe además de sus kilovatios. Todo es de solo lectura, y lo que el equipo no da se queda en nulo.
import { leer } from '../fuentes/real/tienda.ts'
import { enMarcha } from './bateria.ts'
import { en, type balance, type Dia } from './modelo.ts'
import { lecturas, ultimaDe, type Estado, type Sistema } from './sistemas.ts'

/** El propio equipo dice cuánta energía propia lleva y su pico del día. Hoy ninguno de los que se leen: sale de sumar las lecturas y lleva «≈». */
export const loDice = (_s: Sistema) => false
/** Lo que gasta la casa no lo mide el inversor: sale de lo demás. */
export const casaDeducida = (s: Sistema) => { const V = ultimaDe(s.id)?.l.valores; return !!V && !('energia.hoy.carga' in V) }

export interface Parte { t: string; /** De lo que gastó la casa, lo que no vino de la calle. */ casa: number | null; /** De lo que dieron los paneles, lo que no se fue a la calle. */ sol: number | null }
/** Autosuficiencia y autoconsumo de hoy, el mes, el año y desde que hay lecturas. Un periodo que no suma ningún día al de antes no sale: con un día leído, solo hoy. */
export function propiaDe(s: Sistema, b: ReturnType<typeof balance>, sinHoy = false): Parte[] {
  const casa = !sinHoy && b.casa && b.calleCasa !== null ? 1 - b.calleCasa / b.casa : null, sol = !sinHoy && b.sol && b.solCalle !== null ? 1 - b.solCalle / b.sol : null, tope = (v: number | null) => (v === null ? null : Math.min(1, Math.max(0, v)))
  const P = s.id ? leer('ahorro', { id: s.id, consulta: { periodo: 'mes' } }, 30 * 60_000)?.propia : undefined, de = (t: string, k: 'mes' | 'anio' | 'siempre') => ({ t, casa: P?.[k].autosuficiencia.valor ?? null, sol: P?.[k].autoconsumo.valor ?? null, dias: P?.[k].dias ?? 0 })
  const hoy = { t: 'Hoy', casa: tope(casa), sol: tope(sol) }, L = [de('Mes', 'mes'), de('Año', 'anio'), de('Total', 'siempre')]; if (!P) return [hoy, ...L]
  let dias = sinHoy ? 0 : P.hoy.dias
  return [hoy, ...L.filter((q) => (q.dias > dias ? ((dias = q.dias), true) : false))]
}

export interface Extra { horas: number | null; pico: { kw: number; h: number } | null; celdaT: [number, number] | null; bms: { v: [number, number]; carga: number; descarga: number } | null; /** El pico y las horas los da el equipo, no una cuenta. */ dice: { horas: boolean; pico: boolean } }
export function extraDe(s: Sistema, d: Dia, h: number, estado: Estado, _diasPuesto: number): Extra {
  const l = lecturas(s, d, h, estado); let k = -1; for (let i = 0; i <= Math.round(h * 6); i++) if ((d.pv[i] ?? 0) > (k < 0 ? 0.05 : d.pv[k]!)) k = i
  return { horas: enMarcha(s), pico: en(d.pv, h) === null && k < 0 || k < 0 ? null : { kw: d.pv[k]!, h: k / 6 }, celdaT: l.celdaFria == null || l.celdaCaliente == null ? null : [l.celdaFria, l.celdaCaliente], bms: null, dice: { horas: true, pico: false } }
}

// ── Ajustes del instalador ──
export interface Franja { que: 'carga' | 'descarga'; de: number; a: number; kw: number; soc: number }
export interface Marca { v: number; t: string }
export interface Corte { lado: 'alta' | 'baja'; v: number; ms: number }
export interface Ajustes {
  modo: string; franjas: Franja[]
  bateria: { marcas: Marca[]; filas: [string, string][] } | null
  grupos: { t: string; filas: [string, string][] }[]
  red: { nominal: number; cortes: Corte[]; hz: [number, number]; filas: [string, string][] } | null
}
/** La API no sirve los ajustes del inversor con su significado, solo como filas del escaneo. Mientras, el botón no sale. */
export const ajustesDe = (_s: Sistema): Ajustes | null => null
