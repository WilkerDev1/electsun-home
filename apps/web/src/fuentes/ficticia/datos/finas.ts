import { azar, ruido } from './modelo.ts'
import type { Fina } from '../../../graficas/ventana.ts'

/**
 * De dónde salen las lecturas finas al acercar una gráfica. La app de verdad cambia `fuenteFina.pide` por su llamada a la API y no toca nada más:
 * `sistema`, qué series (`pv`, `casa`, `a0`…), de qué hora a qué hora de hoy y cada cuánto, en horas. Contesta solo lo que tenga: un hueco es `null`, una serie que falta no viene.
 * Mientras llega, y si falla, se sigue viendo la línea del día.
 */
export interface PideFinas { sistema: string; ids: string[]; desde: number; hasta: number; paso: number; /** La serie del día, por si quien contesta solo tiene eso. */ dia: Record<string, (number | null)[]>; ahora: number }
export const fuenteFina: { pide: (q: PideFinas) => Promise<Record<string, Fina>> } = { pide: (q) => new Promise((ya) => setTimeout(() => ya(deMuestra(q)), 180)) }

/** Demo: lo que habría entre dos lecturas de diez minutos. Pasa por las mismas cifras que la línea del día; en la app nada de esto existe, son lecturas. */
export function deMuestra({ sistema, ids, desde, hasta, paso, dia, ahora }: PideFinas): Record<string, Fina> {
  const s = [...sistema].reduce((a, c) => a + c.charCodeAt(0), 0), n = Math.round((hasta - desde) / paso) + 1
  return Object.fromEntries(ids.flatMap((id) => {
    const D = dia[id]; if (!D) return []
    const fino = Math.max(0.0001, ...D.map((v) => Math.abs(v ?? 0))), casa = id === 'casa', sol = /^(pv|a\d+|bat|calle|abat|uso)$/.test(id), k = s + (id === 'casa' ? 7 : sol ? 3 : 40)
    return [[id, { desde, paso, v: Array.from({ length: n }, (_, i) => {
      const h = desde + i * paso, q = h * 6, a = D[Math.floor(q + 1e-9)], b = D[Math.min(D.length - 1, Math.ceil(q - 1e-9))]; if (h > ahora + 1e-6 || a === null || a === undefined || b === null || b === undefined) return null
      const f = q % 1, base = a + (b - a) * f, ventana = Math.sqrt(Math.max(0, 4 * f * (1 - f)))
      // El sol tiembla con las nubes; la casa va a escalones, con la nevera y la bomba.
      const mueve = casa ? (azar(Math.floor(h * 21) + k) > 0.55 ? 0.09 : -0.03) + (azar(Math.floor(h * 55) + k) > 0.9 ? 0.16 : 0) + 0.012 * (azar(i + k) - 0.5) : sol ? 0.075 * (ruido(h * 26, k) - 0.5) + 0.05 * (ruido(h * 130, k + 2) - 0.5) + 0.01 * (azar(i + k) - 0.5) : 0.006 * (ruido(h * 40, k) - 0.5) + 0.0015 * (azar(i + k) - 0.5)
      return base + (Math.abs(a) + Math.abs(b) < 1e-6 ? 0 : mueve * ventana * (casa || sol ? Math.min(fino, 8) : fino)) }) }] as const]
  }))
}
