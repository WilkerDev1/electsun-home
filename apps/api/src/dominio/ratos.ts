/**
 * De qué ratos se conservan las lecturas tal como llegaron cuando ya toca borrarlas: los de alrededor de cada alerta, para que
 * una de hace meses se pueda ver con sus puntos. Puro.
 *
 * El tope es por sistema: a una lectura cada 5 s, un día son 17.280 filas. Lo de siempre son tres días de todo, así que en el
 * peor caso cada sistema guarda un tercio más, y lo corriente es mucho menos (docs/api-cambios-45.md lleva lo medido).
 */
import type { Api } from '@electsun/contratos'

const MIN = 60_000
export const RATOS = {
  /** Lo que se guarda antes y después. */
  margenMs: 15 * MIN,
  /** De una larga, el principio y el final: esto hacia dentro. */
  dentroMs: 30 * MIN,
  /** Por alerta, aunque se repitiera muchas veces ese día. */
  alertaMs: 3 * 60 * MIN,
  /** Por sistema. Con varios inversores se reparte entre ellos: cada uno tiene sus lecturas. */
  sistemaMs: 24 * 60 * MIN,
} as const

export type Tramo = [desde: number, hasta: number]
export interface DeAlerta { gravedad: Api.Alerta['gravedad']; asunto: Api.Asunto; desde: Date; hasta: Date | null; episodios: [string, string | null][] | null }

/** Los que se tocan, en uno; del más antiguo al más reciente. */
export function juntar(T: Tramo[]): Tramo[] {
  const r: Tramo[] = []
  for (const [a, b] of [...T].sort((x, y) => x[0] - y[0])) {
    const u = r.at(-1)
    if (u && a <= u[1]) u[1] = Math.max(u[1], b)
    else r.push([a, b])
  }
  return r
}
const largo = (T: Tramo[]) => T.reduce((s, [a, b]) => s + b - a, 0)

/** Los de una alerta: enteros si son cortos; si no, el principio y el final. */
export function deUna(a: DeAlerta, ahora: number): Tramo[] {
  const { margenMs: M, dentroMs: D } = RATOS
  const veces = a.episodios?.length ? a.episodios.map(([d, h]) => [Date.parse(d), h ? Date.parse(h) : a.hasta?.getTime() ?? ahora] as const) : [[a.desde.getTime(), a.hasta?.getTime() ?? ahora] as const]
  let queda: number = RATOS.alertaMs
  const r: Tramo[] = []
  // Si no caben todas las veces, las últimas.
  for (const [d, h] of [...veces].reverse()) {
    for (const [x, y] of (h - d <= 2 * D ? [[d - M, h + M]] : [[d - M, d + D], [h - D, h + M]]) as Tramo[]) {
      if (y - x > queda) return juntar(r)
      queda -= y - x
      r.push([x, y])
    }
  }
  return juntar(r)
}

const PESO = { critica: 0, aviso: 1, info: 2 } as const
/** Los de un sistema, hasta el tope: primero lo más grave y, dentro, lo más reciente. */
export function ratosDe(alertas: DeAlerta[], ahora: number, inversores = 1): Tramo[] {
  const tope = RATOS.sistemaMs / Math.max(1, inversores)
  let r: Tramo[] = []
  for (const a of alertas.filter((x) => x.asunto !== 'garantia' && x.asunto !== 'contrato').sort((x, y) => PESO[x.gravedad] - PESO[y.gravedad] || y.desde.getTime() - x.desde.getTime())) {
    const con = juntar([...r, ...deUna(a, ahora)])
    if (largo(con) > tope) break
    r = con
  }
  return r
}
