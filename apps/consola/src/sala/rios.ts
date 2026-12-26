import { velocidad } from '@/escena/flujos'
import { QUIETO_W } from '../estado'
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
  /** `calor` y `perdida` se deshacen por el camino. */
  clase: 'agua' | 'calor' | 'perdida'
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
  // En reposo gasta lo suyo, pero no se dibuja como si estuviera trabajando.
  const trabaja = Math.max(...c.strings.map((s) => s.w), Math.abs(c.bateria.w), Math.abs(c.inversor.w) - c.calor) >= QUIETO_W
  const calor = Math.min(1, 0.35 + c.calor / 500) * I.ancho * 0.5, gi = g(c.inversor.w)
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
    if (trabaja && c.calor > 12) pon('calor', recta([cx, I.y + 10], [cx, I.y - 38]), c.calor, SOL, { clase: 'calor', w0: calor, w1: calor * 1.15 })
    return r
  }

  let x = cx - sumaS / 2
  c.strings.forEach((s, i) => {
    const q = p.strings[i]!, w = enString[i]!, ini: P = [q.x + q.ancho / 2, q.y + q.alto - 12], gp = Math.min(p.tope * 0.6, g(s.perdido))
    pon(`string${i}`, eseV(ini, [w ? x + w / 2 : cx, cy], 0.6), s.w, SOL, { nace: 34 })
    if (s.perdido > 40) { const xp = ini[0] + w / 2 + gp / 2 + 1; pon(`perdida${i}`, curva([xp, ini[1]], [xp, ini[1] + 26], [xp + 6, ini[1] + 40], [xp + 30, ini[1] + 58]), s.perdido, SOL, { clase: 'perdida', w0: gp, w1: gp * 0.6, nace: 26 }) }
    x += w
  })
  const abajo = I.y + I.alto, eje = cx + orilla + gCasa / 2
  if (B) pon('bateria', eseV([B.x + B.ancho / 2, B.y + 10], [cx - I.ancho * 0.24, abajo - 10], 0.55), c.bateria.w, c.bateria.mezcla)
  const L = abajo + 50, sale = L - 26, entra = L + 26, cX = C.x + C.ancho / 2, boca = C.y + 10
  pon('inversor', recta([cx, cy], [cx, gt ? sale : gd ? entra + 24 : T.y]), c.inversor.w, c.inversor.mezcla, { muere: nudo ? 8 : 0 })
  if (nudo) pon('casa', recta([eje, vende ? sale - 26 : entra - 6], [eje, T.y]), c.casa.w, c.casa.mezcla, { w0: gCasa, nace: 26 })
  const ducto = (xs: number, yl: number, xl: number, y0: number, y1: number) => unir(recta([xs, boca], [xs, yl + 28]), codo([xs, yl + 28], [xs - 28, yl], true), recta([xs - 28, yl], [xl + 26, yl]), codo([xl + 26, yl], [xl, y0], false), recta([xl, y0], [xl, y1]))
  pon('calle', ducto(cX + gd / 2, L - gd / 2, cx + gi / 2 - gt / 2, sale, sale - 26), trato, mTrato, { muere: 26 })
  if (gd) pon('compra', ducto(cX - gt / 2, L + gt / 2, cx + orilla + gCasa - gd / 2, entra, entra + 24), aLaCasa, CALLE, { muere: 24 })
  const primera = p.aparatos[0]!, dos = p.aparatos.some((a) => a.x !== primera.x), tronco = dos ? cx : primera.x - 13, ramas = primera.y - 30
  // Cada aparato baja por su carril del tronco: el que se va antes, por fuera.
  const pesos = c.aparatos.map((_, i) => i), carriles = new Map<number, number>()
  const izquierda = dos ? pesos.filter((i) => p.aparatos[i]!.x === primera.x) : [], derecha = pesos.filter((i) => !izquierda.includes(i))
  let l = -sumaA / 2
  for (const i of [...izquierda, ...derecha.toReversed()]) { carriles.set(i, l + enAparato[i]! / 2); l += enAparato[i]! }
  c.aparatos.forEach((w, i) => {
    const q = p.aparatos[i]!, d = enAparato[i] ? carriles.get(i)! : 0, yq = q.y + q.alto / 2, hacia = q.x > tronco ? 1 : -1, giro = 15, xs = Math.max(tronco + d * (dos ? 1 : 0.55), 6), xi = (enAparato[i] ? eje : cx) + d
    const rama = codo([xs, yq - giro], [hacia > 0 ? q.x + 4 : q.x + q.ancho - 4, yq], true)
    // Apagados todos comparten tronco: basta con dibujar su rama, y el tronco una vez.
    const R = p.rodeo, vuelta = 24 + sumaA / 2, baja = R === null
      ? unir(recta([xi, T.y - 24], [xi, T.y]), eseV([xi, T.y], [xs, ramas], 0.62), recta([xs, ramas], [xs, yq - giro]))
      // El carril de la izquierda dobla por dentro: arriba al ir de lado, y otra vez a la izquierda al bajar.
      : unir(recta([xi, T.y - 24], [xi, R - vuelta]), codo([xi, R - vuelta], [xi - vuelta - d, R + d], true), recta([xi - vuelta - d, R + d], [tronco + vuelta, R + d]), codo([tronco + vuelta, R + d], [xs, R + vuelta], false), recta([xs, R + vuelta], [xs, yq - giro]))
    pon(`aparato${i}`, enAparato[i] || (i === 0 && !sumaA) ? unir(baja, rama) : rama, w, c.casa.mezcla, { nace: enAparato[i] ? 24 : 6 })
  })
  if (trabaja && c.calor > 12) pon('calor', recta([cx, I.y + 10], [cx, I.y - 38]), c.calor, SOL, { clase: 'calor', w0: calor, w1: calor * 1.15 })
  return r
}
