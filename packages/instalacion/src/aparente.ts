/**
 * La potencia aparente de cada línea del respaldo: con motores, lo que de verdad pasa por el cable. Llega cada minuto o más, y los vatios cada
 * pocos segundos: aquí se decide hasta cuándo vale.
 */
import type { Instante, Valores } from './tipos.ts'
import { num } from './valor.ts'

export const LINEAS = [1, 2, 3] as const
/** Pasado esto no se sabe qué hay encendido. Menos que los diez minutos de un aviso: ninguno sale con una sola lectura. */
const VIGENCIA_S = 360
/** Los vatios pueden moverse esto sin que haya entrado o salido otro motor. */
const seParecen = (W: number, W0: number, VA: number) => Math.abs(Math.abs(W) - Math.abs(W0)) <= 50 + 0.1 * VA
const claves = (n: number) => { const x = `crudo.respaldo.${n}.`; return { W: `${x}potencia`, VA: `${x}potenciaAparente`, W0: `${x}aparente.potencia`, hace: `${x}aparente.haceS` } }

export interface Vuelta { ts: Instante; valores: Valores }
/**
 * Pone en cada vuelta la última potencia aparente que siga valiendo, con los vatios de entonces y los segundos que hace. Si los vatios cambian
 * mucho deja de valer hasta la siguiente, aunque vuelvan: así la cifra no va y viene. `vueltas`: tal como llegaron, sin rellenar con lo de
 * antes, y en orden. Una que ya pasó por aquí se puede volver a dar, delante de las nuevas.
 */
export function conAparente(vueltas: readonly Vuelta[]): Valores[] {
  const sabe = new Map<number, { VA: number; W0: number; ts: Instante }>()
  return vueltas.map(({ ts, valores: v }) => {
    const r: Record<string, Valores[string]> = { ...v }
    for (const n of LINEAS) {
      const k = claves(n), W = num(v[k.W]), VA = num(v[k.VA]), W0 = num(v[k.W0]), hace = num(v[k.hace])
      if (VA !== null) { if (W0 !== null && hace !== null) sabe.set(n, { VA, W0, ts: ts - hace * 1000 }); else if (W !== null) sabe.set(n, { VA, W0: W, ts }); else sabe.delete(n) }
      const s = sabe.get(n), haceS = s ? (ts - s.ts) / 1000 : 0
      if (s && (haceS < 0 || haceS > VIGENCIA_S || (W !== null && !seParecen(W, s.W0, s.VA)))) sabe.delete(n)
      if (W !== null && sabe.has(n)) Object.assign(r, { [k.VA]: s!.VA, [k.W0]: s!.W0, [k.hace]: haceS })
      else { delete r[k.W0]; delete r[k.hace] }
    }
    return r
  })
}

/**
 * Los VA de una línea ahora, y si son de antes. Sin los vatios de entonces no se sabe de cuándo son, y no se usan. Si los vatios se movieron un
 * poco se deja quieta la parte reactiva, que es la de los motores: así la cifra los sigue sin saltos.
 */
export function aparenteDe(v: Valores, n: number): { va: number; antes: boolean } | null {
  const k = claves(n), W = num(v[k.W]), VA = num(v[k.VA]), W0 = num(v[k.W0]), hace = num(v[k.hace])
  if (W === null || VA === null || W0 === null || hace === null || !VA || hace < 0 || hace > VIGENCIA_S || !seParecen(W, W0, VA)) return null
  // Nunca puede ser menos que los vatios: si lo es, no es lo que creemos.
  if (VA < Math.abs(W0) * 0.98 - 3) return null
  return { va: Math.hypot(W, Math.sqrt(Math.max(0, VA ** 2 - W0 ** 2))), antes: hace > 0 || Math.abs(W) !== Math.abs(W0) }
}
