/**
 * Dónde va cada tarjeta y por dónde pasa cada cable. Puro: la instalación y lo que alguien movió adentro, medidas afuera.
 * La cifra y el nombre son parte de la tarjeta, y los cables se trazan esquivándolas: así nada puede tapar nada, ni ordenado solo ni a mano.
 * Una unidad es un píxel de un teléfono de 360. El dibujo se agranda para llenar, y no se encoge por debajo de eso: la letra más chica es de 12.
 */
import type { Clase, Id, Instalacion } from './motor.ts'
import { esquema, type Esquema, type Grupo, type Hilo } from './grupos.ts'

export type P = [number, number]
export interface Caja { x: number; y: number; w: number; h: number }
/** `alta`: tarjetas en el teléfono. `ancha`: las mismas, en una tableta, y el plano. `montaje`: los equipos grandes, sin tarjeta (en `montaje.ts`). */
export type Forma = 'alta' | 'ancha' | 'montaje'
/** La esquina de cada tarjeta, en pasos de rejilla. Lo que no está aquí se ordena solo. */
export type Disposicion = Readonly<Record<Id, readonly [number, number]>>
export interface Tarjeta extends Caja { g: Grupo; /** Alto de la foto o el símbolo; debajo van nombre y cifra. */ foto: number; /** En el montaje: el equipo tal cual, con sus bornas. */ m?: Montado }
export interface Trazo { h: Hilo; pts: P[]; /** Centro del símbolo de lo que lleva en medio. */ simbolo: P | null; /** No hubo por dónde pasar sin cruzar una tarjeta. */ apretado?: boolean }
export interface Orden { w: number; h: number; tarjetas: Tarjeta[]; trazos: Trazo[]; e: Esquema }
/** Un string en el lienzo: `pw` es lo que mide un panel de ancho y `baja`, su cable hasta donde se junta con los demás. */
export interface Cuerda extends Caja { id: Id; n: number; pw: number; paneles: number }
/** Todo en medidas desde la esquina de la tarjeta. */
/** Los strings de un inversor juntos, o todos si no se sabe de cuál es cada uno. */
export interface Bloque extends Caja { /** Su inversor. */ id: Id | null; k: number; cuerdas: Cuerda[] }
export interface Montado { que: 'foto' | 'casa' | 'strings' | 'campo' | 'carta'; /** Los del campo. */ bloques?: Bloque[]; /** La canaleta por donde salen varios inversores en fila. */ bandeja?: Caja; /** Cada equipo de verdad: la foto sin su sombra. */ unidades: Caja[]; cuerdas?: Cuerda[]; /** Ancho de lo que se lee en cada string, y si cabe su nombre entero. */ etiqueta?: number; larga?: boolean }

export const PASO = 8
export const ANCHO: Record<Forma, number> = { alta: 344, ancha: 688, montaje: 944 }
/** El símbolo de lo que va en un cable. */
export const SIMBOLO = 26
/** Lo mínimo entre dos tarjetas: lo que hace falta para que pase un cable. */
const AIRE = 2
/** Nombre y cifra, con aire hasta la foto: a varias les cuelgan cables o una sombra. */
export const PIE = 45
export const llevaSimbolo = (h: Hilo) => h.pasa.some((g) => !g.union) || h.ramas.length > 0
/** Hasta cuántos strings se ven de uno en uno. */
export const FILAS = 4
/** A partir de cuántos strings no cabe el rótulo de cada uno. */
export const MUCHOS = 12
export const medida = (g: Grupo, cargas = 1): { w: number; h: number; foto: number } => {
  const M = (w: number, foto: number) => ({ w, h: foto + PIE + 10, foto }), n = g.piezas.length
  if (g.union) return { w: 16, h: 16, foto: 0 }
  if (EN_MEDIO.has(g.clase)) return { w: 40, h: 40, foto: 24 }
  const T: Partial<Record<Clase, () => { w: number; h: number; foto: number }>> = {
    panel: () => (n > FILAS ? M(200, 56) : { w: 200, h: Math.ceil((n * 30 + 14) / PASO) * PASO, foto: n * 30 }),
    inversor: () => M(96, 88), bateria: () => M(88, 80), calle: () => M(96, 64), medidor: () => M(96, 56), tablero: () => M(96, 48), carga: () => M(cargas > 1 ? 104 : 136, 56), generador: () => M(88, 48), monitoreo: () => M(88, 32), bypass: () => M(88, 32), transferencia: () => M(104, 32), transformador: () => M(104, 32),
  }
  const m = (T[g.clase] ?? (() => M(88, 40)))(); return { ...m, h: Math.ceil(m.h / PASO) * PASO }
}
export const EN_MEDIO = new Set<Clase>(['breaker', 'fusible', 'seccionador', 'pinza', 'protector', 'tierra'])

// ── Ordenar solo ──
/** Los sitios de cada clase, del mejor al último: columna y fila. */
type Sitio = [number, number]
const TODOS = (cols: number, filas: number): Sitio[] => Array.from({ length: filas * cols }, (_, i) => [i % cols, Math.floor(i / cols)])
function sitios(g: Grupo, e: Esquema, forma: Forma): Sitio[] {
  const alta = forma === 'alta', hay = (c: Clase) => e.grupos.some((q) => q.clase === c && !q.union), H = (x: Id, y: Id) => e.hilos.some((h) => h.de === x && h.a === y)
  /** Si la energía llega a esta pieza después de pasar por el inversor. */
  const trasInversor = (id: Id): boolean => { const visto = new Set<Id>(), cola = ['inversor']; for (let x = cola.pop(); x; x = cola.pop()) for (const h of e.hilos) if (h.de === x && !visto.has(h.a)) { visto.add(h.a); cola.push(h.a) } return visto.has(id) }
  const medio = hay('bypass') || hay('transferencia'), otroTablero = g.clase === 'tablero' && e.grupos.some((q) => q.clase === 'tablero' && !q.union && q !== g)
  if (alta) switch (g.clase) {
    case 'panel': return [[0, 0]]
    case 'calle': return [[2, 0]]
    case 'inversor': return [[1, 1]]
    case 'bateria': return [[0, 1]]
    case 'medidor': return [[2, 1]]
    case 'tablero': return trasInversor(g.id) || !otroTablero ? [[1, 2], [1, 3], [0, 3], [2, 3]] : [[2, 2], [2, 3]]
    case 'carga': { const t = e.hilos.find((h) => h.a === g.id)?.de; return t && !trasInversor(t) && hay('inversor') && e.grupos.filter((q) => q.clase === 'tablero' && !q.union).length > 1 ? [[2, 3], [2, 4]] : [[1, 3], [1, 4], [0, 4], [2, 4]] }
    case 'bypass': return [[2, 2], [2, 3], [0, 3]]
    case 'transferencia': return [[2, 2], [2, 3]]
    case 'generador': return hay('medidor') ? [[2, 2], [2, 3], [0, 3], [0, 2], [2, 4]] : [[2, 1], [2, 0]]
    case 'monitoreo': return [[0, 2], [0, 3], [2, 2], [2, 3]]
    default: return []
  }
  switch (g.clase) {
    case 'panel': return [[0, 0]]
    case 'calle': return [[4, 0]]
    case 'medidor': return [[3, 0]]
    case 'inversor': return [[2, 0]]
    case 'bateria': return [[1, 1]]
    case 'monitoreo': return [[0, 1], [0, 2], [2, 2]]
    case 'tablero': return otroTablero && trasInversor(g.id) ? (H('inversor', g.id) ? [[2, 1], [2, 2]] : [[2, 1], [3, 1], [3, 2]]) : medio ? [[3, 2], [3, 1]] : [[3, 1], [3, 2]]
    case 'carga': { const t = e.hilos.find((h) => h.a === g.id)?.de, dos = e.grupos.filter((q) => q.clase === 'tablero' && !q.union).length > 1; return dos && t && trasInversor(t) ? [[3, 2], [4, 2], [4, 1]] : medio && !dos ? [[4, 2], [4, 1]] : [[4, 1], [4, 2]] }
    case 'bypass': return [[3, 1], [4, 1], [2, 1]]
    case 'transferencia': return [[3, 1], [4, 1]]
    case 'generador': return hay('medidor') ? [[4, 1], [4, 2], [1, 2], [2, 2], [0, 2]] : [[3, 0], [4, 0]]
    default: return []
  }
}
const CENTROS: Record<Forma, number[]> = { alta: [44, 168, 296], ancha: [52, 196, 340, 484, 620], montaje: [] }
export const choca = (a: Caja, b: Caja, aire = 0) => a.x < b.x + b.w + aire && b.x < a.x + a.w + aire && a.y < b.y + b.h + aire && b.y < a.y + a.h + aire
export const alPaso = (v: number) => Math.round(v / PASO) * PASO

function solo(e: Esquema, forma: Forma): Map<Id, Caja & { foto: number }> {
  const cols = CENTROS[forma], R = new Map<Id, Caja & { foto: number }>(), libre = new Set(TODOS(cols.length, 9).map(String)), en = new Map<Id, Sitio>(), cuerpos = e.grupos.filter((g) => !g.union && !EN_MEDIO.has(g.clase))
  const orden: Clase[] = ['panel', 'calle', 'inversor', 'medidor', 'bateria', 'transferencia', 'bypass', 'tablero', 'carga', 'generador', 'monitoreo']
  const toma = (g: Grupo, s: Sitio) => { en.set(g.id, s); libre.delete(String(s)); if (g.clase === 'panel') libre.delete(String([1, 0])) }
  for (const g of [...cuerpos].sort((a, b) => (orden.indexOf(a.clase) + 99) % 99 - ((orden.indexOf(b.clase) + 99) % 99))) {
    const s = sitios(g, e, forma).find((q) => libre.has(String(q))); if (s) { toma(g, s); continue }
    // Sin sitio propio: el más cercano a lo que está conectado.
    const v = e.hilos.flatMap((h) => (h.de === g.id ? [en.get(h.a)] : h.a === g.id ? [en.get(h.de)] : [])).find(Boolean) ?? [1, 2]
    toma(g, TODOS(cols.length, 9).filter((q) => libre.has(String(q)) && q[1] > 0).sort((a, b) => Math.hypot(a[0] - v[0], (a[1] - v[1]) * 1.1) - Math.hypot(b[0] - v[0], (b[1] - v[1]) * 1.1))[0]!)
  }
  // Las filas miden lo que su pieza más alta; entre una y otra cabe el símbolo de un cable.
  const filas = [...new Set([...en.values()].map((s) => s[1]))].sort((a, b) => a - b), nC = cuerpos.filter((g) => g.clase === 'carga').length, M = new Map(cuerpos.map((g) => [g.id, medida(g, nC)]))
  /** Si justo encima de esa fila se juntan cables: hace falta sitio para el punto y para el símbolo que le llega. */
  const junta = (f: number) => e.grupos.some((g) => g.union && e.hilos.some((h) => h.de === g.id && h.a !== 'inversor' && en.get(h.a)?.[1] === f))
  let y = 0
  for (const f of filas) {
    if (f && junta(f)) y += 5 * PASO
    const L = cuerpos.filter((g) => en.get(g.id)![1] === f), alto = Math.max(...L.map((g) => M.get(g.id)!.h))
    for (const g of L) { const m = M.get(g.id)!, c = g.clase === 'panel' ? m.w / 2 : cols[en.get(g.id)![0]]!, x = Math.max(0, Math.min(ANCHO[forma] - m.w, c - m.w / 2)); R.set(g.id, { x: Math.floor(x / PASO) * PASO, y: alPaso(y + (f === 0 || g.clase === 'monitoreo' ? 0 : (alto - m.h) / 2)), w: m.w, h: m.h, foto: m.foto }) }
    y += alto + (forma === 'alta' ? 5 : 6) * PASO
  }
  return R
}
/** El hueco libre más cercano a donde se quería. */
export function acomoda(c: Caja, otras: Caja[], ancho: number): P {
  const vale = (x: number, y: number) => x >= 0 && y >= 0 && x + c.w <= ancho && !otras.some((o) => choca({ ...c, x, y }, o, AIRE * PASO))
  for (let r = 0; r < 120; r++) for (let i = -r; i <= r; i++) for (const [dx, dy] of [[i, r], [i, -r], [r, i], [-r, i]] as const) { const x = c.x + dx * PASO, y = c.y + dy * PASO; if (vale(x, y)) return [x, y] }
  return [c.x, c.y]
}
/** Si una tarjeta puede quedarse ahí: dentro del dibujo y sin acercarse a otra más de la cuenta. */
export const cabe = (o: Orden, id: Id, x: number, y: number) => { const t = o.tarjetas.find((q) => q.g.id === id)!; return x >= 0 && y >= 0 && x + t.w <= o.w && !o.tarjetas.some((q) => q !== t && choca({ ...t, x, y }, q, (q.g.union || t.g.union ? 1 : AIRE) * PASO)) }

export function ordena(inst: Instalacion, forma: Forma, disp: Disposicion = {}, e: Esquema = esquema(inst)): Orden {
  const w = ANCHO[forma], S = solo(e, forma), T: Tarjeta[] = []
  const pon = (g: Grupo, c: Caja & { foto: number }) => { const m = disp[g.id], z = m ? { ...c, x: Math.max(0, Math.min(w - c.w, m[0] * PASO)), y: Math.max(0, m[1] * PASO) } : c, [x, y] = acomoda(z, T, w); T.push({ g, ...z, x, y }) }
  // Lo que alguien movió manda; lo demás se aparta.
  const cuerpos = e.grupos.filter((g) => S.has(g.id)); for (const g of [...cuerpos.filter((q) => disp[q.id]), ...cuerpos.filter((q) => !disp[q.id])]) pon(g, S.get(g.id)!)
  // Los puntos donde se juntan cables, en medio de lo que unen.
  for (const g of e.grupos.filter((q) => !S.has(q.id))) {
    const m = medida(g), V = e.hilos.flatMap((h) => (h.de === g.id ? [h.a] : h.a === g.id ? [h.de] : [])).map((id) => T.find((t) => t.g.id === id)).filter((t) => !!t), b = e.hilos.filter((h) => h.de === g.id && h.a !== 'inversor').map((h) => T.find((t) => t.g.id === h.a)).find(Boolean), cx = b ? b.x + b.w / 2 : V.length ? V.reduce((s, t) => s + t.x + t.w / 2, 0) / V.length : w / 2, cy = b ? b.y - 3 * PASO : V.length ? V.reduce((s, t) => s + t.y + t.h / 2, 0) / V.length : 0
    pon(g, { x: alPaso(cx - m.w / 2), y: alPaso(cy - m.h / 2), ...m })
  }
  T.sort((a, b) => a.y - b.y || a.x - b.x)
  const h = Math.max(...T.map((t) => t.y + t.h), 0) + PASO
  const trazos = traza(e, T, w, h); return { w, h: Math.max(h, ...trazos.flatMap((t) => t.pts.map((p) => p[1] + PASO))), tarjetas: T, trazos, e }
}

// ── Los cables ──
/** Por dónde sale un cable de una pieza: el punto del borde, hacia dónde (0 arriba, 1 derecha, 2 abajo, 3 izquierda), lo que cuesta y la borna de verdad, que puede quedar dentro de la foto. */
export interface Borne { x: number; y: number; d: number; c: number; p: P }
export interface Trazar { bornes?: (h: Hilo, t: Tarjeta, otra: Tarjeta) => Borne[] | null; /** Lo que mide un símbolo. */ s?: (h: Hilo) => [number, number]; /** Lo que cuesta ir pegado a otro cable. */ junto?: number; /** Tramos que ya están puestos. */ puestos?: P[][]; /** A qué altura del cable se quiere el símbolo, de 0 a 1. */ donde?: (h: Hilo) => number }
/** La punta de un cable, de la rejilla a su borna. */
function aBorna(p: P[], b: Borne | undefined): P[] {
  if (!b) return p; const v = b.d % 2 === 0 ? 0 : 1, q = p.map((k): P => [k[0], k[1]])
  if (q.length > 2) { q[1]![v] = b.p[v]; q[0] = b.p; return q }
  // Recto de punta a punta: si las dos bornas no están a la misma altura, el salto va en medio.
  if (Math.abs(b.p[v] - q[1]![v]) < 0.5) return [b.p, q[1]!]
  const m = (q[0]![1 - v]! + q[1]![1 - v]!) / 2, en = (k: number): P => (v ? [m, k] : [k, m]); return [b.p, en(b.p[v]), en(q[1]![v]), q[1]!]
}
const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0]
/**
 * Cada cable busca su camino por la rejilla: no cruza tarjetas, dobla lo menos posible y no se monta en otro. Cruzarse en ángulo recto cuesta
 * poco; ir por encima, muchísimo. Primero los que llevan más dentro, que necesitan un tramo recto donde poner su símbolo.
 */
export function traza(e: Esquema, T: Tarjeta[], w: number, h: number, O: Trazar = {}): Trazo[] {
  const G = PASO, M = 1, cols = Math.round(w / G) + 1 + M * 2, filas = Math.ceil(h / G) + 5, N = cols * filas, en = (x: number, y: number) => (y + M) * cols + x + M, fuera = new Int16Array(N).fill(-1), usoH = new Uint8Array(N), usoV = new Uint8Array(N), cerca = new Uint8Array(N)
  T.forEach((t, i) => { for (let y = Math.ceil(t.y / G); y <= Math.floor((t.y + t.h) / G); y++) for (let x = Math.ceil(t.x / G); x <= Math.floor((t.x + t.w) / G); x++) fuera[en(x, y)] = i })
  /** Pegado a una tarjeta se puede pasar, pero se prefiere no hacerlo. */
  const roza = new Uint8Array(N); for (let i = 0; i < N; i++) if (fuera[i]! < 0) for (let d = 0; d < 4; d++) { const j = i + DX[d]! + DY[d]! * cols; if (j >= 0 && j < N && fuera[j]! >= 0) roza[i] = 1 }
  const idx = new Map(T.map((t, i) => [t.g.id, i])), F: Trazo[] = [], puestos: Caja[] = []
  /** Los puntos del borde por donde puede salir un cable, con lo que cuesta alejarse del centro del lado. */
  const puertas = (i: number): [number, number, number][] => {
    const t = T[i]!, R: [number, number, number][] = [], x0 = Math.round(t.x / G), x1 = Math.round((t.x + t.w) / G), y0 = Math.round(t.y / G), y1 = Math.round((t.y + t.h) / G), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, m = t.g.union ? 1 : 2
    if (t.g.union) return [[Math.round(cx), y0, 0], [x1, Math.round(cy), 1], [Math.round(cx), y1, 2], [x0, Math.round(cy), 3]].map(([x, y, d]) => [en(x!, y!), d!, 0])
    for (let x = x0 + m; x <= x1 - m; x++) R.push([en(x, y0), 0, Math.abs(x - cx) * 0.7], [en(x, y1), 2, Math.abs(x - cx) * 0.7])
    for (let y = y0 + m; y <= y1 - m; y++) R.push([en(x1, y), 1, Math.abs(y - cy) * 0.7], [en(x0, y), 3, Math.abs(y - cy) * 0.7])
    return R
  }
  const deBorne = new Map<number, Borne>(), junto = O.junto ?? 1.6
  const salidas = (h: Hilo, i: number, otra: number): [number, number, number][] => { const B = O.bornes?.(h, T[i]!, T[otra]!); return B ? B.map((q) => { const j = en(Math.round(q.x / G), Math.round(q.y / G)); const k = j * 4 + q.d, ya = deBorne.get(k); if (!ya || ya.c > q.c) deBorne.set(k, q); return [j, q.d, q.c] }) : puertas(i) }
  for (const L of O.puestos ?? []) for (let i = 1; i < L.length; i++) { const [a, b] = [L[i - 1]!, L[i]!], v = Math.abs(a[0] - b[0]) < Math.abs(a[1] - b[1]) ? 1 : 0, u = [Math.round(a[v] / G), Math.round(b[v] / G)].sort((x, y) => x - y), f = Math.round(a[1 - v]! / G); for (let q = u[0]!; q <= u[1]!; q++) { const j = v ? en(f, q) : en(q, f); if (j >= 0 && j < N) { if (v) usoV[j] = 1; else usoH[j] = 1 } } }
  const coste = new Float64Array(N * 4), previo = new Int32Array(N * 4)
  const busca = (h: Hilo): { p: P[]; mal: boolean } => {
    const a = idx.get(h.de)!, b = idx.get(h.a)!
    for (const mal of [false, true]) {
      coste.fill(Infinity); previo.fill(-1); const cola = new Monton(), meta = new Map<number, number>()
      deBorne.clear(); const SB = salidas(h, b, a), deB = new Map(deBorne); deBorne.clear(); const SA = salidas(h, a, b), deA = new Map(deBorne)
      for (const [i, d, c] of SB) meta.set(i * 4 + ((d + 2) % 4), c)
      for (const [i, d, c] of SA) { const k = i * 4 + d, x = c + (usoH[i] || usoV[i] ? 40 : 0); coste[k] = x; cola.mete(k, x) }
      let fin = -1, mejor = Infinity
      for (let k = cola.saca(); k >= 0; k = cola.saca()) {
        const base = coste[k]!; if (base >= mejor) break
        const i = k >> 2, d = k & 3, m = meta.get(k); if (m !== undefined && base + m + (usoH[i] || usoV[i] ? 40 : 0) < mejor) { mejor = base + m + (usoH[i] || usoV[i] ? 40 : 0); fin = k }
        if (fuera[i] === b) continue
        for (let q = 0; q < 4; q++) {
          if ((q + 2) % 4 === d) continue; if (fuera[i] === a && q !== d) continue
          const x = (i % cols) + DX[q]!, y = Math.floor(i / cols) + DY[q]!; if (x < 0 || y < 0 || x >= cols || y >= filas) continue
          const j = y * cols + x, f = fuera[j]!; if (f === a) continue; if (f >= 0 && f !== b && !mal) continue
          if (f === b && !meta.has(j * 4 + q)) continue
          const igual = q % 2 ? usoH[j]! : usoV[j]!, cruza = q % 2 ? usoV[j]! : usoH[j]!, c = base + 1 + (q === d ? 0 : 5) + (igual ? 60 : 0) + (cruza ? 9 : 0) + (cerca[j]! ? junto : 0) + (roza[j]! ? 0.9 : 0) + (f >= 0 && f !== b ? 80 : 0) + (x < M || x > cols - 1 - M ? 6 : 0)
          const n = j * 4 + q; if (c < coste[n]!) { coste[n] = c; previo[n] = k; cola.mete(n, c) }
        }
      }
      if (fin < 0) continue
      const L: number[] = []; for (let k = fin; k >= 0; k = previo[k]!) L.push(k); L.reverse()
      for (const k of L) { const i = k >> 2, d = k & 3; if (d % 2) usoH[i] = 1; else usoV[i] = 1; for (let q = 0; q < 4; q++) { const j = i + DX[q]! + DY[q]! * cols; if (j >= 0 && j < N) cerca[j] = 1 } }
      // En un codo el cable ocupa los dos sentidos.
      L.forEach((k, n) => { if (n && (L[n - 1]! & 3) !== (k & 3)) { usoH[L[n - 1]! >> 2] = 1; usoV[L[n - 1]! >> 2] = 1 } })
      const p = L.map((k): P => [((k >> 2) % cols - M) * G, (Math.floor((k >> 2) / cols) - M) * G]); const R = p.filter((q, n) => !n || n === p.length - 1 || !((p[n - 1]![0] === q[0] && q[0] === p[n + 1]![0]) || (p[n - 1]![1] === q[1] && q[1] === p[n + 1]![1]))); return { p: aBorna(aBorna(R, deA.get(L[0]!)).reverse(), deB.get((L.at(-1)! >> 2) * 4 + (((L.at(-1)! & 3) + 2) % 4))).reverse(), mal }
    }
    const [s, t] = [T[a]!, T[b]!]; return { p: [[s.x + s.w / 2, s.y + s.h / 2], [t.x + t.w / 2, t.y + t.h / 2]], mal: true }
  }
  const largo = (h: Hilo) => { const [a, b] = [T[idx.get(h.de)!]!, T[idx.get(h.a)!]!]; return Math.abs(a.x + a.w / 2 - b.x - b.w / 2) + Math.abs(a.y + a.h / 2 - b.y - b.h / 2) }
  for (const h of [...e.hilos].filter((q) => idx.has(q.de) && idx.has(q.a)).sort((p, q) => +llevaSimbolo(q) - +llevaSimbolo(p) || largo(p) - largo(q))) { const { p, mal } = busca(h); F.push({ h, pts: p, simbolo: null, ...(mal && { apretado: true }) }) }
  // El símbolo va en su cable, lo más al centro que se pueda, sin tocar tarjetas ni otros cables.
  for (const f of [...F].sort((a, b) => a.pts.length - b.pts.length)) {
    if (!llevaSimbolo(f.h)) continue
    let mejor: P | null = null, menos = Infinity; const total = mide(f.pts), [s, sh] = O.s?.(f.h) ?? [SIMBOLO, SIMBOLO]
    for (let d = 0; d <= total; d += 2) {
      const [x, y] = enTrazo(f.pts, d), c = { x: x - s / 2, y: y - sh / 2, w: s, h: sh }, m = Math.abs(d / total - (O.donde?.(f.h) ?? 0.5)) * 30 + f.pts.slice(1, -1).reduce((a, q) => a + (Math.abs(q[0] - x) + Math.abs(q[1] - y) < s * 0.7 ? 12 : 0), 0) + T.reduce((a, t) => a + (choca(c, t, 3) ? 900 + /** Si no hay sitio libre, el que menos tape. */ 12 * Math.max(0, Math.min(c.x + s - t.x, t.x + t.w - c.x, c.y + sh - t.y, t.y + t.h - c.y)) : 0), 0) + puestos.reduce((a, t) => a + (choca(c, t, 6) ? 900 : 0), 0) + F.reduce((a, o) => a + (o !== f && pisa(o.pts, c) ? 300 : 0), 0)
      if (m < menos) { menos = m; mejor = [x, y] }
    }
    f.simbolo = mejor; if (mejor) puestos.push({ x: mejor[0] - s / 2, y: mejor[1] - sh / 2, w: s, h: sh }); if (menos >= 900) f.apretado = true
  }
  return F
}
export const mide = (p: P[]) => p.reduce((a, q, i) => (i ? a + Math.abs(q[0] - p[i - 1]![0]) + Math.abs(q[1] - p[i - 1]![1]) : 0), 0)
export function enTrazo(p: P[], d: number): P { for (let i = 1; i < p.length; i++) { const [a, b] = [p[i - 1]!, p[i]!], l = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]); if (d <= l && l) return [a[0] + ((b[0] - a[0]) * d) / l, a[1] + ((b[1] - a[1]) * d) / l]; d -= l } return p.at(-1)! }
/** Si un cable pasa por dentro de una caja. */
export const pisa = (p: P[], c: Caja, aire = 0) => p.some((q, i) => i > 0 && choca({ x: Math.min(q[0], p[i - 1]![0]), y: Math.min(q[1], p[i - 1]![1]), w: Math.abs(q[0] - p[i - 1]![0]) || 0.01, h: Math.abs(q[1] - p[i - 1]![1]) || 0.01 }, c, aire))
/** Montículo de mínimos con lo justo. */
class Monton {
  #k: number[] = []; #v: number[] = []
  mete(k: number, v: number) { const K = this.#k, V = this.#v; let i = K.length; K.push(k); V.push(v); while (i) { const p = (i - 1) >> 1; if (V[p]! <= v) break; K[i] = K[p]!; V[i] = V[p]!; i = p } K[i] = k; V[i] = v }
  saca(): number { const K = this.#k, V = this.#v; if (!K.length) return -1; const r = K[0]!, k = K.pop()!, v = V.pop()!; const n = K.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && V[c + 1]! < V[c]!) c++; if (V[c]! >= v) break; K[i] = K[c]!; V[i] = V[c]!; i = c } K[i] = k; V[i] = v } return r }
}
