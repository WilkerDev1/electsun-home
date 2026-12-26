import { velocidad } from '@/escena/flujos'
import { escalaDe, mayorDe, type Corrientes, type Mezcla } from './corrientes'
import type { PlanoSala } from './plano'

export type P = readonly [number, number]
export interface Rio {
  id: string
  /** Cauce, del nacimiento a la desembocadura. */
  puntos: P[]
  /** Grosor en píxeles al empezar y al acabar. Cero: solo se ve el cauce vacío. */
  w0: number
  w1: number
  mezcla: Mezcla
  /** Píxeles por segundo; negativa si corre al revés de como se dibujó. */
  paso: number
  /** `perdida` se deshace por el camino. */
  clase: 'agua' | 'perdida'
  /** Píxeles que tarda en aparecer y en irse: así un cauce sale de otro sin que se vea la junta. */
  nace: number
  muere: number
}
const SOL: Mezcla = [1, 0, 0], CALLE: Mezcla = [0, 0, 1]

/** Curva cúbica en tramos. */
export function curva(a: P, b: P, c: P, d: P, n = 64): P[] {
  return Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0], u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1]] as const })
}
const ese = (a: P, b: P, k = 0.5) => curva(a, [a[0] + (b[0] - a[0]) * k, a[1]], [b[0] - (b[0] - a[0]) * k, b[1]], b)
const eseV = (a: P, b: P, k = 0.5) => curva(a, [a[0], a[1] + (b[1] - a[1]) * k], [b[0], b[1] - (b[1] - a[1]) * k], b)
/** Un codo: sale en vertical y llega en horizontal, o al revés. */
const codo = (a: P, b: P, vertical: boolean) => { const q: P = vertical ? [a[0], b[1]] : [b[0], a[1]], f = 0.6; return curva(a, [a[0] + (q[0] - a[0]) * f, a[1] + (q[1] - a[1]) * f], [b[0] + (q[0] - b[0]) * f, b[1] + (q[1] - b[1]) * f], b) }
const recta = (a: P, b: P) => curva(a, [a[0] + (b[0] - a[0]) / 3, a[1] + (b[1] - a[1]) / 3], [a[0] + ((b[0] - a[0]) * 2) / 3, a[1] + ((b[1] - a[1]) * 2) / 3], b, 12)
const unir = (...t: P[][]) => t.flatMap((x, i) => (i ? x.slice(1) : x))

/** El mismo camino con los puntos a la misma distancia. */
export function parejo(puntos: P[], paso = 4): P[] {
  const s: P[] = [puntos[0]!]
  let falta = paso
  for (let i = 1; i < puntos.length; i++) {
    const a = puntos[i - 1]!, b = puntos[i]!, l = Math.hypot(b[0] - a[0], b[1] - a[1])
    let en = falta
    for (; en < l; en += paso) s.push([a[0] + ((b[0] - a[0]) * en) / l, a[1] + ((b[1] - a[1]) * en) / l])
    falta = en - l
  }
  // El último punto es siempre el de llegada; si el anterior quedó pegado, lo sustituye.
  const fin = puntos.at(-1)!, u = s.at(-1)!
  if (s.length > 1 && Math.hypot(fin[0] - u[0], fin[1] - u[1]) < paso / 2) s.pop()
  return [...s, fin]
}
/**
 * Cuánto puede ensancharse una cinta a cada lado sin doblarse sobre sí misma: por dentro de un giro, hasta su centro.
 * Se estrecha poco a poco, porque de golpe el borde del resplandor saca púas.
 */
export function holgura(p: P[]): { largos: number[]; cabe: [number[], number[]] } {
  const n = p.length, largos = [0], cabe: [number[], number[]] = [Array(n).fill(1e4), Array(n).fill(1e4)]
  for (let i = 1; i < n; i++) largos.push(largos[i - 1]! + Math.hypot(p[i]![0] - p[i - 1]![0], p[i]![1] - p[i - 1]![1]))
  for (let i = 1; i < n - 1; i++) {
    const ux = p[i]![0] - p[i - 1]![0], uy = p[i]![1] - p[i - 1]![1], vx = p[i + 1]![0] - p[i]![0], vy = p[i + 1]![1] - p[i]![1], giro = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)
    if (Math.abs(giro) > 1e-3) cabe[giro > 0 ? 1 : 0][i] = (Math.min(Math.hypot(ux, uy), Math.hypot(vx, vy)) / Math.abs(giro)) * 0.9
  }
  for (const c of cabe) {
    for (let i = 1; i < n; i++) c[i] = Math.min(c[i]!, c[i - 1]! + largos[i]! - largos[i - 1]!)
    for (let i = n - 2; i >= 0; i--) c[i] = Math.min(c[i]!, c[i + 1]! + largos[i + 1]! - largos[i]!)
  }
  return { largos, cabe }
}

/** Todos los ríos de un instante. Lo que entra a un cauce es lo que sale: los grosores suman. */
export function riosDe(c: Corrientes, p: PlanoSala): Rio[] {
  const k = escalaDe(mayorDe(c), p.tope), g = (w: number) => { const a = Math.abs(w); return a < 4 ? 0 : Math.max(1.6, a * k) }, v = (w: number) => Math.sign(w) * velocidad(Math.max(60, Math.abs(w))) * 900
  const r: Rio[] = [], { inversor: I, tablero: T, calle: C, bateria: B } = p, cx = I.x + I.ancho / 2, cy = I.y + I.alto / 2
  const pon = (id: string, puntos: P[], w: number, mezcla: Mezcla, o: { clase?: Rio['clase']; w0?: number; w1?: number; nace?: number; muere?: number } = {}) => {
    const w0 = o.w0 ?? g(w)
    r.push({ id, puntos, w0, w1: o.w1 ?? w0, mezcla, paso: Math.abs(w) < 4 ? 0 : v(w), clase: o.clase ?? 'agua', nace: o.nace ?? 14, muere: o.muere ?? 0 })
  }
  const enString = c.strings.map((s) => g(s.w)), sumaS = enString.reduce((a, b) => a + b, 0), enAparato = c.aparatos.map(g), sumaA = enAparato.reduce((a, b) => a + b, 0)
  const gi = g(c.inversor.w)
  // La calle tiene dos carriles: el que va a la casa y el que trata con el inversor (vender, o cargar la batería).
  const alInversor = Math.max(0, -c.inversor.w), aLaCasa = Math.max(0, c.calle.w - alInversor), vende = Math.max(0, -c.calle.w)
  const trato = vende > 0 ? -vende : alInversor, gt = g(trato), gd = g(aLaCasa), gCasa = Math.max(sumaA, g(c.casa.w)), mTrato: Mezcla = vende > 0 ? c.calle.mezcla : CALLE
  /** Desde el borde del tronco: dónde empieza el carril de la casa. */
  const orilla = c.inversor.w > 0 ? -gi / 2 : -gCasa / 2, nudo = gt > 0 || gd > 0

  if (p.forma === 'ancha') {
    let y = cy - sumaS / 2
    c.strings.forEach((s, i) => {
      const q = p.strings[i]!, w = enString[i]!, ini: P = [q.x + q.ancho - 34, q.y + q.alto / 2], gp = Math.min(p.tope * 0.7, g(s.perdido))
      pon(`string${i}`, ese(ini, [cx, w ? y + w / 2 : cy], 0.55), s.w, SOL, { nace: 64 })
      if (s.perdido > 40) { const yp = ini[1] - w / 2 - gp / 2 - 1; pon(`perdida${i}`, curva([ini[0] + 10, yp], [ini[0] + 60, yp], [ini[0] + 84, yp - 8], [ini[0] + 116, yp - 42]), s.perdido, SOL, { clase: 'perdida', w0: gp, w1: gp * 0.7, nace: 40 }) }
      y += w
    })
    if (B) pon('bateria', recta([B.x + B.ancho / 2, B.y + 10], [cx, cy + I.alto * 0.2]), c.bateria.w, c.bateria.mezcla)
    const cX = C.x + C.ancho / 2, pozo = C.y + 10, sale = cX - 72, entra = cX + 40, eje = cy + orilla + gCasa / 2, hasta = gt ? sale : gd ? entra + 36 : T.x
    pon('inversor', recta([cx, cy], [hasta, cy]), c.inversor.w, c.inversor.mezcla, { muere: nudo ? 10 : 0 })
    if (nudo) pon('casa', recta([vende ? sale - 50 : entra, eje], [T.x, eje]), c.casa.w, c.casa.mezcla, { w0: gCasa, nace: vende ? 50 : 36 })
    const yt = cy + gi / 2 - gt / 2, xt = cX - gd / 2, yd = cy + orilla + gCasa - gd / 2, xd = cX + gt / 2
    pon('calle', unir(codo([xt, pozo], [sale, yt], true), recta([sale, yt], [sale - 50, yt])), trato, mTrato, { muere: 50 })
    if (gd) pon('compra', unir(codo([xd, pozo], [entra + 14, yd], true), recta([entra + 14, yd], [entra + 44, yd])), aLaCasa, CALLE, { muere: 30 })
    let l = cy + orilla
    c.aparatos.forEach((w, i) => { const q = p.aparatos[i]!, e = enAparato[i]!, yi = e ? l + e / 2 : cy; pon(`aparato${i}`, unir(recta([T.x - 34, yi], [T.x, yi]), ese([T.x, yi], [q.x + 2, q.y + q.alto / 2], 0.56)), w, c.casa.mezcla, { nace: e ? 34 : 60 }); l += e })
    return r
  }

  // De arriba abajo: los paneles caen al inversor; la batería y la calle le llegan de lado; de él y de la calle baja a la casa.
  let x = cx - sumaS / 2
  c.strings.forEach((s, i) => {
    const q = p.strings[i]!, w = enString[i]!, ini: P = [q.x + q.ancho / 2, q.y + q.alto - 14]
    pon(`string${i}`, eseV(ini, [w ? x + w / 2 : cx, I.y + 16], 0.62), s.w, SOL, { nace: 10 })
    x += w
  })
  const K = p.casa!, medio = I.y + I.alto / 2, cC = C.x + C.ancho / 2, delInversor = Math.max(0, c.casa.w - aLaCasa), entra: Mezcla = c.inversor.w > 0 ? c.inversor.mezcla : SOL
  if (B) pon('bateria', recta([B.x + B.ancho - 14, medio], [I.x + 14, medio]), c.bateria.w, c.bateria.mezcla)
  pon('calle', recta([C.x + 14, medio], [I.x + I.ancho - 14, medio]), trato, mTrato)
  pon('casa', recta([cx, I.y + I.alto - 14], [cx, K.y + 14]), delInversor, entra)
  if (gd) pon('compra', recta([cC, C.y + C.alto - 14], [cC, K.y + 14]), aLaCasa, CALLE)
  return r
}
