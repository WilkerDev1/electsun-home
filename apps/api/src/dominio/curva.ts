/** Una curva de cerca: tal cual si cabe; si no, por tramos que guardan su pico. Un hueco es un nulo, nunca un cero ni una recta. */
import { redondo } from './dato.ts'

/** `v` nulo: hubo lectura y no había nada que medir, como la tensión de la calle en un apagón. */
export interface Muestra { t: number; v: number | null }
export interface Curva {
  pasoS: number | null; agrupada: boolean
  t: number[]; valores: (number | null)[]; minimos?: (number | null)[]; maximos?: (number | null)[]
  min: number | null; max: number | null
}

const PASOS_S = [5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600]
/** El tramo con el que ese ancho cabe en `tope` puntos. */
export const pasoPara = (anchoMs: number, tope: number, minimoS = 0) =>
  PASOS_S.find((p) => p >= minimoS && p * 1000 * (tope - 1) >= anchoMs) ?? Math.max(PASOS_S.at(-1)!, Math.ceil(anchoMs / 1000 / (tope - 1)))

const mediana = (x: number[]) => [...x].sort((a, b) => a - b)[x.length >> 1]
/** Faltan al menos dos lecturas seguidas: una que se retrasa no es un corte. */
const VECES = 3, VECINOS = 5

/**
 * `muestras` va en orden. `desde`: el cero de `t`. `rejilla`: de donde salen los tramos, para que al mover la ventana caigan
 * siempre en el mismo sitio. `ritmoS`: cada cuánto se lee, si con lo que hay no se puede saber.
 */
export function curva(muestras: Muestra[], o: { desde: number; hasta: number; rejilla: number; tope: number; ritmoS: number; contador: boolean }): Curva {
  const pasos = muestras.slice(1).map((m, i) => m.t - muestras[i]!.t)
  const suele = mediana(pasos) ?? o.ritmoS * 1000
  // Con los de alrededor: si a media tarde se pidió leer más despacio, eso no son cortes.
  const corte = pasos.map((p, i) => p > VECES * Math.max(mediana(pasos.slice(Math.max(0, i - VECINOS), i)) ?? suele, mediana(pasos.slice(i + 1, i + 1 + VECINOS)) ?? suele))
  const extremos = (de: Muestra[]) => {
    const v = de.flatMap((m) => (m.v === null ? [] : [m.v]))
    return v.length ? { min: redondo(v.reduce((a, b) => Math.min(a, b)), 3), max: redondo(v.reduce((a, b) => Math.max(a, b)), 3) } : null
  }
  const dentro = muestras.filter((m) => m.t >= o.desde), suyos = extremos(dentro)
  if (!suyos) return { pasoS: null, agrupada: false, t: [], valores: [], min: null, max: null }
  const seg = (t: number) => redondo((t - o.desde) / 1000, 1)
  const c: Curva = { pasoS: redondo(suele / 1000, 1), agrupada: false, t: [], valores: [], ...suyos }

  if (dentro.length + corte.filter(Boolean).length <= o.tope) {
    const pon = (t: number, v: number | null) => {
      // De un hueco basta con su comienzo.
      if (v === null && c.valores.at(-1) === null) return
      c.t.push(seg(t))
      c.valores.push(v === null ? null : redondo(v, 3))
    }
    muestras.forEach((m, i) => {
      if (m.t < o.desde) return
      if (corte[i - 1]) pon(Math.max(muestras[i - 1]!.t + suele, o.desde), null)
      pon(m.t, m.v)
    })
    return c
  }

  const pasoS = pasoPara(o.hasta - o.desde, o.tope, (2 * suele) / 1000), paso = pasoS * 1000
  const primero = o.rejilla + Math.floor((o.desde - o.rejilla) / paso) * paso
  const minimos: (number | null)[] = [], maximos: (number | null)[] = []
  const pon = (n: number, v: number[]) => {
    if (!v.length && c.valores.at(-1) === null) return
    c.t.push(seg(primero + n * paso))
    // Un contador vale por lo último que marcaba.
    c.valores.push(!v.length ? null : redondo(o.contador ? v.at(-1)! : v.reduce((a, b) => a + b, 0) / v.length, 3))
    minimos.push(v.length ? redondo(Math.min(...v), 3) : null)
    maximos.push(v.length ? redondo(Math.max(...v), 3) : null)
  }
  let tramo = -1, suyas: number[] = []
  muestras.forEach((m, i) => {
    const n = Math.floor((m.t - primero) / paso)
    if (n !== tramo) {
      if (tramo >= 0) pon(tramo, suyas)
      if (tramo >= 0 && n > tramo + 1 && corte[i - 1]) pon(tramo + 1, [])
      tramo = n
      suyas = []
    }
    if (m.v !== null) suyas.push(m.v)
  })
  pon(tramo, suyas)
  return { ...c, ...extremos(muestras)!, pasoS, agrupada: true, ...(o.contador ? {} : { minimos, maximos }) }
}
