import type { Sistema } from '../datos/sistemas.ts'
import { stringsDe } from '../datos/sistemas.ts'
import type { Pieza } from '../pantallas/estudio'
import { piezaDe } from '../pantallas/estudio'

/** Dónde va cada equipo y por dónde pasa cada cable. Las fotos traen el sitio de sus bornes, así que los cables salen de donde salen de verdad. */
export type P = [number, number]
export interface Nodo { id: string; pieza: string; estado?: string; x: number; y: number; w: number; alto: number; nombre: string; ancla: (n: string) => P; ficha?: 'paneles' | 'inversor' | 'bateria' | 'medidor' | 'link'; /** Parte de la escena que ocupa el edificio, de 0 a 1. */ caja?: number[] }
export interface Cable { id: string; tramo: string; d: string; de: string; a: string; et: P; grueso: number; pts: P[]; corte?: P }
export interface Cuerda { i: number; n: number; x: number; y: number; w: number; h: number; pw: number }
export interface Plano { w: number; h: number; nodos: Nodo[]; cables: Cable[]; cuerdas: Cuerda[] }

/** Polilínea con codos redondos. */
export function tubo(p: P[], r = 26) {
  const L = p.filter((q, i) => !i || Math.hypot(q[0] - p[i - 1]![0], q[1] - p[i - 1]![1]) > 0.5); let d = `M${L[0]![0].toFixed(1)} ${L[0]![1].toFixed(1)}`
  for (let i = 1; i < L.length - 1; i++) { const [a, b, c] = [L[i - 1]!, L[i]!, L[i + 1]!], u = Math.hypot(a[0] - b[0], a[1] - b[1]), v = Math.hypot(c[0] - b[0], c[1] - b[1]), k = Math.min(r, u / 2, v / 2); d += `L${(b[0] + ((a[0] - b[0]) / u) * k).toFixed(1)} ${(b[1] + ((a[1] - b[1]) / u) * k).toFixed(1)}Q${b[0].toFixed(1)} ${b[1].toFixed(1)} ${(b[0] + ((c[0] - b[0]) / v) * k).toFixed(1)} ${(b[1] + ((c[1] - b[1]) / v) * k).toFixed(1)}` }
  const z = L.at(-1)!; return d + `L${z[0].toFixed(1)} ${z[1].toFixed(1)}`
}
/** El punto que está a esa fracción del cable, contando desde el principio. */
export function enPts(p: P[], k: number): { q: P; i: number } { const L = p.map((a, i) => (i ? Math.hypot(a[0] - p[i - 1]![0], a[1] - p[i - 1]![1]) : 0)); let d = k * L.reduce((a, b) => a + b, 0), i = 1; while (i < p.length - 1 && d > L[i]!) { d -= L[i]!; i++ } const f = d / (L[i] || 1), a = p[i - 1]!, b = p[i]!; return { q: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], i } }
/** El pedazo de un cable entre dos fracciones: la batería hasta su breaker, la calle hasta el suyo. */
export const pedazo = (p: P[], a: number, b: number): P[] => { const A = enPts(p, a), B = enPts(p, b); return [A.q, ...p.slice(A.i, B.i), B.q] }
/** Cómo se llama lo que hay al final del cable. */
export const NOMBRE_EDIFICIO: Record<Sistema['escena'], string> = { casa: 'Casa', villa: 'Villa', edificio: 'Edificio', comercio: 'Negocio', fabrica: 'Nave', finca: 'Finca' }
export function planoDe(s: Sistema, piezas: Record<string, Pieza>, alta: boolean, caja: number[]): Plano | null {
  if (!piezas['inversor-hibrido'] || !piezas.poste) return null
  /** Coloca una pieza: `cx` es el centro del objeto, `y` su borde de arriba y `alto` lo que mide, sin contar la sombra. */
  const pon = (id: string, pieza: string, nombre: string, cx: number, y: number, alto: number, estado?: string, ficha?: Nodo['ficha']): Nodo => {
    const e = piezas[pieza]!.estados, v = (e[estado ?? ''] ?? Object.values(e)[0]!).frontal!, H = alto / (v.caja[3] - v.caja[1]), W = (H * v.ancho) / v.alto, w = W * (v.caja[2] - v.caja[0]), x = cx - w / 2, ox = x - v.caja[0] * W, oy = y - v.caja[1] * H
    return { id, pieza, estado, x, y, w, alto, nombre, ficha, ancla: (n) => { const a = v.anclas?.[n]; return a ? [ox + a[0] * W, oy + a[1] * H] : [cx, y + alto] } }
  }
  const T = s.tipo, hib = T === 'hibrido', ais = T === 'aislado', iny = T === 'inyeccion', E = (id: string) => s.equipos.find((e) => e.id === id), eInv = E('inversor')!, eBat = E('bateria'), modelo = `${eInv.cantidad > 1 ? `${eInv.cantidad} × ` : ''}${eInv.modelo}`, pInv = piezaDe(eInv, T), nB = eBat?.cantidad ?? 0, apila = nB > 3, pBat = eBat ? piezaDe(eBat, T) : ''
  /** Altura en el plano a partir de la de verdad, para que un equipo chico se vea chico. */
  const real = (p: string, grande: number, k: number) => Math.min(grande, Math.max(grande * 0.7, piezas[p]!.medidas_mm[1]! * k))
  const nodos: Nodo[] = [], cables: Cable[] = [], cuerdas: Cuerda[] = [], S = stringsDe(s), k = S.length, max = Math.max(...S)
  const w = alta ? 800 : 1760, h = alta ? 1235 : 980

  // Techo. Entre fila y fila cabe la etiqueta entera al tamaño más chico en que se ve el plano: nunca pisa los paneles de arriba.
  const zona = alta ? { x: 24, y: 34, w: 552, h: k > 2 ? 360 : 310 } : { x: 60, y: 44, w: 1130, h: 300 }, gx = alta ? 26 : 46, gy = alta ? 82 : 76, tam = (c: number) => { const f = Math.ceil(k / c); return Math.min(alta ? 52 : 56, (zona.w - gx * (c - 1)) / c / max, (zona.h - gy * (f - 1)) / f / 2.1) }, cols = Array.from({ length: k }, (_, i) => i + 1).reduce((a, c) => (tam(c) > tam(a) + 0.01 ? c : a), 1), filas = Math.ceil(k / cols), cw = (zona.w - gx * (cols - 1)) / cols, pw = tam(cols), ph = pw * 2.1
  S.forEach((n, i) => { const c = i % cols, f = Math.floor(i / cols); cuerdas.push({ i, n, pw, x: zona.x + c * (cw + gx), y: zona.y + f * (ph + gy), w: n * pw, h: ph }) })
  const finTecho = zona.y + filas * ph + (filas - 1) * gy

  // Equipos
  const inv = iny ? pon('inversor', pInv, modelo, alta ? 300 : 500, alta ? 455 : 430, alta ? 270 : 320, undefined, 'inversor') : pon('inversor', pInv, modelo, alta ? 385 : 640, alta ? 430 : 396, real(pInv, alta ? 370 : 450, alta ? 0.44 : 0.53), undefined, 'inversor')
  nodos.push(inv)
  const cBat: Nodo[] = []
  if (nB) { if (apila) cBat.push(pon('bateria', 'bateria-apilable', `${E('bateria')!.modelo}`, alta ? 118 : 250, alta ? 500 : 470, alta ? 250 : 400, '4', 'bateria')); else for (let i = 0; i < Math.min(2, nB); i++) cBat.push(pon(`bateria${i || ''}`, pBat, nB > 1 ? (nB > 2 && i ? `Batería 2 y 3` : `Batería ${i + 1}`) : E('bateria')!.modelo, alta ? 100 : i ? 165 : 385, alta ? (i ? 720 : 440) : 505, real(pBat, alta ? 250 : 340, alta ? 0.28 : 0.38), undefined, 'bateria')); nodos.push(...cBat) }
  const der = inv.x + inv.w, bajoInv = inv.y + inv.alto
  const link = pon('link', 'electsun-link', 'Electsun Link', alta ? 612 : der + 130, alta ? 455 : 404, alta ? 112 : 130, undefined, 'link'); if (!s.sinLink) nodos.push(link)
  const tab = pon('tablero', 'tablero', hib ? 'Respaldo' : 'Protecciones', alta ? 330 : iny ? 1010 : 1130, alta ? 920 : 610, alta ? 205 : 240, 'cerrado'); nodos.push(tab)
  // El edificio de este sistema, recortado de su escena y apoyado en el mismo suelo.
  const cajaW = alta ? 290 : 420, prop = ((caja[2]! - caja[0]!) * 1500) / ((caja[3]! - caja[1]!) * 1250), cH = Math.min(cajaW / prop, alta ? 190 : 270), cW = cH * prop, cx = alta ? 640 : 1530, suelo = alta ? 1150 : 940, casa: Nodo = { id: 'casa', pieza: 'casa', nombre: NOMBRE_EDIFICIO[s.escena], x: cx - cW / 2, y: suelo - cH, w: cW, alto: cH, caja, ancla: () => [cx, suelo] }; nodos.push(casa)
  let poste: Nodo | null = null, med: Nodo | null = null, gen: Nodo | null = null
  if (ais) { gen = pon('generador', 'generador', 'Generador', alta ? 690 : 1480, alta ? 130 : 330, alta ? 140 : 220); nodos.push(gen) }
  else { poste = pon('poste', 'poste', 'La calle', alta ? 690 : 1400, alta ? 30 : 44, alta ? 330 : 490); med = pon('medidor', 'medidor', 'Medidor', alta ? 738 : 1625, alta ? 420 : 300, alta ? 185 : 235, undefined, 'medidor'); nodos.push(poste, med) }

  const cable = (id: string, tramo: string, de: string, a: string, p: P[], et: P, grueso: number, corte?: P) => cables.push({ id, tramo, de, a, d: tubo(p, alta ? 18 : 24), pts: p, et, grueso, corte })
  /** Un borne de costado sale hacia el lado; uno de abajo, hacia abajo hasta su carril. */
  const lateral = (p: P) => p[0] > der - 14 && p[1] < bajoInv - 20
  const sube = alta ? 14 : 22, base = bajoInv + (alta ? 22 : 34)

  // Strings: bajan por detrás del inversor y suben a su borne.
  const aPv = inv.ancla('paneles'), paso = Math.min(alta ? 9 : 13, (inv.w * 0.55) / k)
  cuerdas.forEach((c, j) => { const cx = c.x + c.w / 2, X = aPv[0] - (alta ? 16 : 26) + (j - (k - 1) / 2) * paso, ult = Math.floor(j / cols) === filas - 1, y0 = c.y + c.h, ym = finTecho + (alta ? 16 : 24) + (k > 4 ? (j % cols) * 7 : j * (alta ? 9 : 12)), rx = ult ? cx : c.x + c.w + (alta ? 8 : 14) + (j % cols) * 0, fin: P = [aPv[0] + (j - (k - 1) / 2) * Math.min(6, paso), aPv[1] - 4]
    cable(`s${j}`, `s${j}`, `string${j}`, 'inversor', [...(ult ? [[cx, y0 - 2]] as P[] : [[c.x + c.w - 4, y0 - c.h * 0.3], [rx, y0 - c.h * 0.3]] as P[]), [rx, ym], [X, ym], [X, base], [fin[0], base], fin], [ult ? cx : rx, ult ? y0 + 6 : y0 - c.h * 0.3], alta ? 6 : 8) })

  // Batería
  cBat.forEach((b, i) => { const p = b.ancla('inversor'), f = inv.ancla('bateria'), y = Math.max(bajoInv, alta ? 0 : b.y + b.alto) + (alta ? 40 : 56), x = b.x + b.w + (alta ? 20 : 26); cable(`bateria${i || ''}`, 'bateria', b.id, 'inversor', [p, [x, p[1]], [x, y], [f[0], y], [f[0], f[1] - 4]], i ? [x, (p[1] + y) / 2] : [(x + f[0]) / 2, y], alta ? 11 : 15) })

  // Casa
  const xD = alta ? 556 : iny ? 800 : 995, yCa = alta ? 850 : Math.max(bajoInv + 60, 905)
  if (!iny) {
    const p = inv.ancla('casa'), e = tab.ancla('calle')
    if (alta) cable('casa', 'casa', 'inversor', 'tablero', [...(lateral(p) ? [p, [xD, p[1]], [xD, 882]] : [p, [p[0], 882]]) as P[], [tab.x + tab.w / 2, 882], [tab.x + tab.w / 2, tab.y + 6]], [(xD + tab.x + tab.w / 2) / 2, 882], 9)
    else cable('casa', 'casa', 'inversor', 'tablero', [...(lateral(p) ? [p, [xD - 34, p[1]], [xD - 34, yCa]] : [p, [p[0], yCa]]) as P[], [e[0], yCa], [e[0], e[1] - 6]], [lateral(p) ? xD - 34 : (p[0] + e[0]) / 2, lateral(p) ? (p[1] + yCa) / 2 : yCa], 11)
  } else { const p = inv.ancla('casa'), xe = tab.x + tab.w * (alta ? 0.5 : 0.2); alta ? cable('salida', 'inversor', 'inversor', 'tablero', [[p[0], p[1] - 4], [p[0], 800], [xe, 800], [xe, tab.y + 6]], [(p[0] + xe) / 2, 800], 9) : cable('salida', 'inversor', 'inversor', 'tablero', [[p[0], p[1] - 4], [p[0], yCa - 10], [xe, yCa - 10], [xe, tab.y + tab.alto - 6]], [(p[0] + xe) / 2, yCa - 10], 11) }
  const sc = tab.ancla('casa'), yT = tab.y + tab.alto + (alta ? 26 : 50), en: P = alta ? [casa.x + casa.w * 0.34, casa.y + casa.alto * 0.8] : [casa.x + casa.w * 0.1, yT]
  cable('casa2', 'casa', 'tablero', 'casa', alta ? [[sc[0], sc[1] - 6], [sc[0], yT + 14], [en[0], yT + 14], en] : [[sc[0], sc[1] - 6], [sc[0], yT], en], alta ? [(sc[0] + en[0]) / 2, yT + 14] : [(sc[0] + en[0] - 40) / 2, yT], alta ? 9 : 11)

  // Calle o generador
  const lejos: P = med ? med.ancla('casa') : gen!.ancla('inversor')
  if (med && poste) { const a = poste.ancla('casa'), b = med.ancla('calle'); cable('acometida', 'calle', 'poste', 'medidor', [a, [b[0], a[1] + (alta ? 6 : 10)], [b[0], b[1] + 6]], [b[0], (a[1] + b[1]) / 2], alta ? 7 : 9, [b[0], (a[1] + b[1]) / 2]) }
  if (iny) { const x0 = tab.x + tab.w * 0.78, y1 = alta ? 880 : 566; cable('calle', 'calle', 'tablero', 'medidor', alta ? [[x0, tab.y + 6], [x0, y1], [xD + 50, y1], [xD + 50, lejos[1] + 44], [lejos[0], lejos[1] + 44], [lejos[0], lejos[1] - 6]] : [[x0, tab.y + 6], [x0, y1], [lejos[0], y1], [lejos[0], lejos[1] - 6]], alta ? [xD + 50, 740] : [(x0 + lejos[0]) / 2, y1], alta ? 9 : 11) }
  else { const p = inv.ancla(ais ? 'generador' : 'calle'), y2 = alta ? (ais ? 330 : lejos[1] + 44) : 572, x2 = alta ? xD + (ais ? -14 : 24) : xD, tr = ais ? 'generador' : 'calle', yb = alta ? 860 : yCa + 34
    cable(tr, tr, 'inversor', ais ? 'generador' : 'medidor', [...(lateral(p) ? [p, [x2, p[1]]] : [p, [p[0], yb], [x2, yb]]) as P[], [x2, y2], [lejos[0], y2], [lejos[0], ais ? gen!.y + gen!.alto - 10 : lejos[1] - 6]], [(x2 + lejos[0]) / 2, y2], alta ? 9 : 11) }

  // RS485
  if (!s.sinLink) { const l = link.ancla('inversor'), yl = link.y + link.alto + (alta ? 30 : 36); cable('datos', 'datos', 'link', 'inversor', [l, [l[0], yl], [der - 8, yl]], [(l[0] + der) / 2, yl], alta ? 3 : 4) }
  return { w, h, nodos, cables, cuerdas }
}
