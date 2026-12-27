/**
 * El montaje: los equipos grandes, sin tarjeta, y cada cable hasta su borna. Puro, como `orden.ts`: de él toma el trazado y las reglas de no tapar nada.
 * `letra` es lo que mide en el plano un píxel de rótulo con todo a la vista: los rótulos se leen siempre igual y a lo pequeño se le hace más sitio.
 */
import type { Clase, Id, Instalacion } from './motor.ts'
import { esquema, type Esquema, type Grupo, type Hilo } from './grupos.ts'
import { escalonDe, suyosDe, type Escalon, type Suyo } from './planta.ts'
import { acomoda, alPaso, ANCHO, choca, EN_MEDIO, llevaSimbolo, medida, MUCHOS, PASO, pisa, SIMBOLO, traza, type Bloque, type Borne, type Caja, type Cuerda, type Disposicion, type Montado, type Orden, type P, type Tarjeta } from './orden.ts'

/** Lo que se sabe de la foto de una pieza. `anclas`: sus bornas, de 0 a 1 dentro del equipo. */
export interface Geo { /** Ancho entre alto. */ prop: number; anclas: Readonly<Record<string, P>>; /** Alto de verdad: un equipo chico se ve chico. */ mm?: number }
/** Nulo: no hay foto, va en tarjeta. */
export type Geos = (g: Grupo) => Geo | null

const arriba = (v: number) => Math.ceil(v / PASO) * PASO
/** Alto en el plano de cada equipo. El inversor y la batería mandan. */
const ALTO: Partial<Record<Clase, { grande: number; mm?: number }>> = { inversor: { grande: 240, mm: 0.315 }, bateria: { grande: 192, mm: 0.215 }, calle: { grande: 236 }, medidor: { grande: 112 }, tablero: { grande: 116 }, generador: { grande: 128 }, monitoreo: { grande: 68 } }
const alto = (g: Grupo, geo: Geo) => { const a = ALTO[g.clase]!; return a.mm && geo.mm ? Math.min(a.grande, Math.max(a.grande * 0.78, geo.mm * a.mm)) : a.grande }
export const separa = (n: number) => Math.min(5.5, 40 / n)
/** El que alimenta la casa entera se dibuja como casa; lo demás que cuelga, en tarjeta: también un circuito suelto que alguien anotó, como un aire. */
const esCasa = (g: Grupo, e: Esquema) => { const L = e.grupos.filter((q) => q.clase === 'carga'); return g === (L.find((q) => q.id === 'casa') ?? L.find((q) => q.piezas[0]!.resto) ?? L[0]) }
const RIEL = 6

/** Los strings: tantas columnas como dejen los paneles más grandes, y encima de cada fila cabe su rótulo entero. */
function strings(g: Grupo, serie: (id: Id) => number, ancho: number, z: number): Tarjeta {
  const S = g.piezas.map((p) => ({ id: p.id, n: Math.max(1, serie(p.id)) })), k = S.length, max = Math.max(...S.map((s) => s.n)), /** Con muchos, sus rótulos solo salen de cerca y no se les guarda sitio. */ rot = k > MUCHOS ? 8 : 26 * z, hueco = k > MUCHOS ? 7 : 7 * z, gx = 26, tope = k > 6 ? 176 : 150, holgada = 138 * z, corta = k > MUCHOS ? 60 : 98 * z
  const de = (c: number) => { const f = Math.ceil(k / c), cw = (ancho - gx * (c - 1)) / c; return { c, f, cw, pw: Math.min(k * max < 15 ? 38 : 33, cw / max, Math.max(12, (tope - (f - 1) * hueco) / f - rot) / 2.1) } }
  const C = Array.from({ length: k }, (_, i) => de(i + 1)), vale = C.filter((q) => q.cw >= corta || q.c === 1), { c, f, pw } = vale.reduce((a, q) => (q.pw * 1.18 > a.pw ? q : a)), larga = pw * Math.min(...S.map((s) => s.n)) >= holgada * 1.02 && k < 5, etiqueta = larga ? holgada : corta
  const col = Math.max(max * pw, etiqueta) + gx, ph = pw * 2.1, paso = rot + ph + hueco, cuerdas: Cuerda[] = S.map((s, i) => ({ id: s.id, n: i, paneles: s.n, pw, x: (i % c) * col, y: rot + Math.floor(i / c) * paso, w: s.n * pw, h: ph })), abajo = rot + (f - 1) * paso + ph, w = arriba(c * col - gx + (f > 1 ? 14 : 0)), h = arriba(abajo + 8 + RIEL * Math.min(k, 8))
  return { g, x: 0, y: 0, w, h, foto: 0, m: { que: 'strings', unidades: [], cuerdas, etiqueta, larga } }
}
/** Unas tiras de paneles dentro de una caja: tantas columnas como dejen los paneles más grandes sin pasar de `alto`. */
function tiras(S: { id: Id; n: number }[], ancho: number, alto: number, /** Sitio para su número, a la izquierda. */ mg = 0): { w: number; h: number; cuerdas: Cuerda[] } {
  const k = S.length, max = Math.max(1, ...S.map((s) => s.n)), gx = 10, gy = 3, de = (c: number) => { const f = Math.ceil(k / c), pw = Math.min(26, ((ancho - gx * (c - 1)) / c - mg) / max), ph = Math.max(5, Math.min(pw * 2.1, (alto - gy * (f - 1)) / f)); return { c, f, pw: Math.min(pw, ph / 1.5), ph } }
  const q = Array.from({ length: Math.min(k, 6) }, (_, i) => de(i + 1)).reduce((a, b) => (b.pw * b.ph > a.pw * a.ph * 1.08 ? b : a)), col = mg + max * q.pw + gx
  return { w: q.c * col - gx, h: q.f * (q.ph + gy) - gy, cuerdas: S.map((s, i) => ({ id: s.id, n: i, paneles: s.n, pw: q.pw, x: (i % q.c) * col + mg, y: Math.floor(i / q.c) * (q.ph + gy), w: s.n * q.pw, h: q.ph })) }
}
const AIRE_B = 7
/** Hasta cuántos strings llevan su número y se tocan de uno en uno en el dibujo. Con más, se toca el bloque y se elige en la lista. */
export const SUELTOS = 12
/** Cuántas columnas lleva la cuadrícula: apaisada, que el lienzo lo es. */
export const cuadros = (n: number) => Math.min(8, Math.max(3, Math.ceil(Math.sqrt(n * 2.6))))
/** El campo por bloques: uno solo, uno por inversor en fila, o una cuadrícula. Encima de cada bloque cabe su rótulo. */
function campo(g: Grupo, serie: (id: Id) => number, esc: Escalon, suyos: Suyo[] | null, ancho: number, z: number): Tarjeta {
  const numeros = esc === 'bloque' && g.piezas.length <= SUELTOS
  const B: { id: Id | null; k: number; S: Id[] }[] = esc === 'bloque' || !suyos ? [{ id: null, k: 0, S: g.piezas.map((p) => p.id) }] : suyos.map((q) => ({ id: q.inv, k: q.k, S: q.strings })), n = B.length, fila = esc === 'columnas' || n === 1 ? n : cuadros(n), filas = Math.ceil(n / fila), rot = 28 * z, gx = esc === 'columnas' ? 22 : 12
  const bw = Math.min(esc === 'bloque' ? 520 : esc === 'columnas' ? 236 : 150 * z, (ancho - gx * (fila - 1)) / fila), alto = filas > 1 ? Math.max(30, 176 / filas - 10) : esc === 'bloque' ? 112 : 104, T = B.map((b) => tiras(b.S.map((id) => ({ id, n: Math.max(1, serie(id)) })), bw - AIRE_B * 2, alto, numeros ? 30 * z : 0)), w = Math.max(...T.map((t) => t.w)) + AIRE_B * 2, h = Math.max(...T.map((t) => t.h)) + AIRE_B * 2, col = (esc === 'columnas' ? bw : w) + gx
  const bloques: Bloque[] = B.map((b, i) => { const t = T[i]!, x = (i % fila) * col + (esc === 'columnas' ? (bw - w) / 2 : 0), y = rot + Math.floor(i / fila) * (rot + h + 4); return { id: b.id, k: b.k, x, y, w, h, cuerdas: t.cuerdas.map((c) => ({ ...c, x: c.x + x + (w - t.w) / 2, y: c.y + y + (h - t.h) / 2 })) } })
  return { g, x: 0, y: 0, w: arriba(fila * col - gx), h: arriba(filas * (rot + h + 4) - 4), foto: 0, m: { que: 'campo', unidades: [], bloques, cuerdas: bloques.flatMap((b) => b.cuerdas), ...(numeros && { etiqueta: 30 * z }) } }
}
/** Varios inversores en fila, cada uno debajo de sus paneles, y la canaleta que los junta. */
function fila(g: Grupo, geo: Geo, pan: Tarjeta, z: number): Tarjeta {
  const B = pan.m!.bloques!, bw = B.length > 1 ? B[1]!.x - B[0]!.x - 18 : pan.w, h = Math.min([0, 0, 176, 156, 140, 128][B.length] ?? 128, alto(g, geo), bw / geo.prop), w = h * geo.prop, baja = 16 * z, by = h + baja, x = (b: Bloque) => b.x + (b.w - w) / 2, u = B.map((b) => ({ x: x(b), y: 0, w, h }))
  return { g, x: 0, y: 0, w: pan.w, h: arriba(by + 14), foto: h, m: { que: 'foto', unidades: u, bandeja: { x: Math.max(0, u[0]!.x - 6), y: by, w: pan.w - Math.max(0, u[0]!.x - 6), h: 14 } } }
}
function pieza(g: Grupo, e: Esquema, inst: Instalacion, geos: Geos, z: number, zona: number, esc: Escalon = 'paneles', suyos: Suyo[] | null = null, pan?: Tarjeta): Tarjeta {
  if (g.clase === 'inversor' && esc === 'columnas' && pan) { const geo = geos(g); if (geo) return fila(g, geo, pan, z) }
  if (g.clase === 'panel' && esc !== 'paneles') { const serie = new Map(inst.strings.map((s) => [s.id, s.enSerie])), de = new Map(g.piezas.map((p) => [p.id, serie.get(p.string ?? '') ?? 1])); return campo(g, (id) => de.get(id) ?? 1, esc, suyos, zona, z) }
  if (g.clase === 'panel') { const serie = new Map(inst.strings.map((s) => [s.id, s.enSerie])); return strings(g, (id) => serie.get(g.piezas.find((p) => p.id === id)!.string ?? '') ?? 1, zona, z) }
  const geo = geos(g), base = { g, x: 0, y: 0, foto: 0 }
  const planta = g.clase === 'generador' && e.grupos.some((q) => q.clase === 'calle' || q.clase === 'transferencia')
  if (g.clase === 'carga' && geo && esCasa(g, e)) { const h = Math.min(150, 248 / geo.prop), w = h * geo.prop, bw = arriba(w), bh = arriba(h); return { ...base, w: bw, h: bh, foto: h, m: { que: 'casa', unidades: [{ x: (bw - w) / 2, y: bh - h, w, h }] } } }
  if (g.clase === 'carga' || !geo || !ALTO[g.clase]) { const m = g.clase === 'carga' ? { w: 104, /** Con la letra crecida el nombre va en dos líneas y el enchufe, pequeño. */ h: z > 1.15 ? 104 : 88, foto: z > 1.15 ? 20 : 30 } : medida(g, 1), k = Math.max(1, z); return { ...base, w: arriba(m.w * k), h: arriba(m.h * k), foto: m.foto, m: { que: 'carta', unidades: [] } } }
  const n = Math.min(3, g.piezas.length)
  if (g.clase === 'bateria') {
    // Juntas caben en su sitio; de cada una baja su cable a uno común.
    const hueco = n > 1 ? 22 : 0, h = Math.min(alto(g, geo), (zona - hueco * n) / n / geo.prop), w = h * geo.prop, bw = arriba(n * (w + hueco)), bh = arriba(h) + (n > 1 ? arriba(15 * z) : 0), y = arriba(h) - h
    return { ...base, w: bw, h: bh, foto: h, m: { que: 'foto', unidades: Array.from({ length: n }, (_, i) => ({ x: i * (w + hueco) + (n > 1 && (geo.anclas.inversor?.[0] ?? 1) < 0.06 ? 12 : 0), y, w, h })) } }
  }
  // Varios inversores: el primero entero y los demás asomando detrás, del lado por donde no salen cables.
  const v = g.clase === 'inversor' ? n - 1 : 0, h = alto(g, geo) * (v ? 0.94 : planta ? 0.8 : 1), w = h * geo.prop, bw = arriba(w + v * 26), bh = arriba(h + v * 10), x = v * 26 + (bw - w - v * 26) / 2
  return { ...base, w: bw, h: bh, foto: h, m: { que: 'foto', unidades: Array.from({ length: v + 1 }, (_, i) => ({ x: x - i * 26, y: bh - h - i * 10, w, h })) } }
}

/** El borde por el que sale una borna. Por el costado, solo si está pegada a él. */
const ladosDe = ([x, y]: P): [number, number][] => (x >= 0.92 && y < 0.97 ? [[1, 0]] : x <= 0.06 && y < 0.97 ? [[3, 0]] : y >= 0.78 ? [[2, 0]] : y <= 0.12 ? [[0, 0], [1, 9], [3, 9]] : [[1, x > 0.5 ? 0 : 4], [3, x > 0.5 ? 4 : 0], [2, 6]])
/** La borna de una unidad, en el borde de su tarjeta y por cada lado que se pueda. */
function sale(t: Tarjeta, u: Caja, a: P, extra = 0, lados = ladosDe(a)): Borne[] {
  const p: P = [t.x + u.x + a[0] * u.w, t.y + u.y + a[1] * u.h], dentro = (v: number, a0: number, b0: number) => Math.max(a0 + PASO, Math.min(b0 - PASO, alPaso(v)))
  return lados.map(([d, c]) => ({ d, c: c + extra, p, x: d === 1 ? t.x + t.w : d === 3 ? t.x : dentro(p[0], t.x, t.x + t.w), y: d === 2 ? t.y + t.h : d === 0 ? t.y : dentro(p[1], t.y, t.y + t.h) }))
}
const PUERTO: Record<string, string> = { red: 'calle', respaldo: 'casa', generador: 'generador', bateria: 'bateria' }
const DE_TABLERO: P[] = [[0.2, 1], [0.59, 1], [0.92, 1]]

/** Los puntos de un cable corridos a un lado: los de un mazo van parejos y no se cruzan al doblar. */
export function corrido(p: P[], o: number): P[] {
  if (!o) return p; const N = p.slice(1).map((b, i): P => { const a = p[i]!, l = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l] })
  return p.map((q, i): P => { const a = N[i - 1] ?? N[i]!, b = N[i] ?? a, recto = a[0] === b[0] && a[1] === b[1]; return [q[0] + o * (recto ? a[0] : a[0] + b[0]), q[1] + o * (recto ? a[1] : a[1] + b[1])] })
}
/** De dónde baja el mazo de los strings, medido en el plano. */
const mazoX = (t: Tarjeta, inv: Tarjeta | undefined, geo: Geo | null) => alPaso(Math.max(t.x + 24, Math.min(t.x + t.w - 24, inv?.m?.que === 'foto' && geo ? entraEn(inv, geo) : inv ? inv.x + inv.w / 2 : t.x + t.w / 2)))
/** Por dónde se mete detrás del inversor: un poco a la izquierda de sus bornas, para subir a ellas desde abajo. */
const entraEn = (t: Tarjeta, geo: Geo) => { const u = t.m!.unidades[0]!, a = geo.anclas.paneles ?? [0.4, 0.95]; return alPaso(t.x + u.x + a[0] * u.w - (a[1] >= 0.78 ? 16 : 0)) }

export interface Tendido extends Orden { /** Cada string por su cable, de sus paneles a la borna. */ mazo: { id: Id; pts: P[]; ancho: number }[]; /** Los de cada batería hasta donde se juntan. */ ramales: { h: Id; pts: P[] }[] }

export function monta(inst: Instalacion, disp: Disposicion, geos: Geos, letra = 1, e: Esquema = esquema(inst)): Tendido {
  const cuerpos = e.grupos.filter((g) => !g.union && !EN_MEDIO.has(g.clase)), de = (c: Clase) => cuerpos.filter((g) => g.clase === c), hay = (c: Clase) => de(c).length > 0, red = hay('calle'), dos = de('tablero').length > 1, by = hay('bypass'), lleno = dos || by, conPlanta = hay('generador') && (red || hay('transferencia'))
  // Un bypass o un segundo tablero piden su columna: el lienzo se ensancha y nada se aprieta. Lo de la derecha se cuenta desde su borde.
  const hueco = alPaso(90 * (letra - 1)), suyos = suyosDe(inst), esc = escalonDe(de('panel')[0]?.piezas.length ?? 0, de('inversor')[0]?.piezas.length ?? 0, !!suyos && hay('inversor') && !!geos(de('inversor')[0]!)), enFila = esc === 'columnas'
  let W = ANCHO.montaje + (conPlanta || hay('transferencia') ? hueco : 0) + (by ? 112 : 0) + (dos ? 208 : 0) + (conPlanta ? 72 : 0) + (hay('transferencia') ? 32 : 0) + 0, M = new Map<Id, Tarjeta>(), haz = (g: Grupo | undefined, zona = 0) => { if (!g) return undefined; const t = pieza(g, e, inst, geos, letra, zona, esc, suyos, M.get('panel')); M.set(g.id, t); return t }
  const nBat = Math.min(3, de('bateria')[0]?.piezas.length ?? 0), batF = enFila && nBat ? haz(de('bateria')[0], nBat > 2 ? 270 : 210) : undefined, lado = batF ? batF.w + 44 : 0, /** Lo que pide la derecha de la fila: tablero, casa, calle y sus rótulos. */ derFila = 450 + (lleno ? 200 : 0) + (hay('transferencia') ? 80 : 0) + hueco + alPaso(180 * (letra - 1))
  // En fila, el lienzo da a cada inversor lo que necesita para leerse, haya o no baterías y bypass al lado.
  if (enFila) { const n = de('inversor')[0]!.piezas.length; W = Math.max(W + 120, derFila + lado + n * (n < 3 ? 210 : n < 4 ? 180 : 150)) }
  // En cuadrícula cada bloque es pequeño: con más ancho caben más grandes y el dibujo llena mejor el suyo.
  if (esc === 'cuadricula') W += 40 * Math.min(8, Math.max(0, de('inversor')[0]!.piezas.length - 6))
  const pan = haz(de('panel')[0], enFila ? W - derFila - lado : W - (conPlanta ? 440 + hueco : 312) - hueco), inv = haz(de('inversor')[0]), cx = !nBat ? 240 : nBat > 2 && !lleno ? 400 : 352, wInv = inv?.w ?? 160, xInv = enFila ? 8 + lado + wInv / 2 : Math.min(cx, cx + 88 - wInv / 2), bat = batF ?? haz(de('bateria')[0], xInv - wInv / 2 - 28)
  for (const g of cuerpos) if (!M.has(g.id)) haz(g)
  // Arriba el techo y la calle; abajo, en el mismo suelo, lo que cuelga del inversor.
  const techo = pan ? pan.h : 0, hInv = inv?.h ?? 240, /** La casa y su tablero quedan por debajo del cable que baja del medidor. */ yTr = (conPlanta ? 112 : 88) + arriba(44 * letra), suelo = Math.max((pan ? techo + arriba(28 * letra + 16) : 40) + hInv, 408 + alPaso((lleno ? (enFila ? Math.min(90, (W - ANCHO.montaje) * 0.1) : (W - ANCHO.montaje) * 0.42) : 0) + 200 * (letra - 1)), hay('transferencia') ? yTr + M.get(de('transferencia')[0]!.id)!.h + 24 + 120 : 0), yInv = suelo - hInv
  const en = new Map<Id, P>(), pon = (t: Tarjeta | undefined, x: number, y: number) => { if (t) en.set(t.g.id, [x - t.w / 2, y]) }, la = (c: Clase) => { const g = de(c)[0]; return g && M.get(g.id) }
  pon(pan, enFila ? xInv : Math.max(8 + (pan?.w ?? 0) / 2, Math.min(cx, W - (conPlanta ? 424 + hueco : 304) - hueco - (pan?.w ?? 0) / 2)), 0); pon(inv, xInv, yInv)
  if (bat) pon(bat, Math.max(8 + bat.w / 2, Math.min(enFila ? 8 + bat.w / 2 : cx > 352 ? 160 : by && nBat < 2 ? 64 : 136, xInv - wInv / 2 - 28 - bat.w / 2)), suelo - bat.h + (nBat > 1 ? arriba(15 * letra) : 0))
  const casa = cuerpos.find((g) => esCasa(g, e)), tCasa = casa && M.get(casa.id)!, bypass = la('bypass'), T = de('tablero').map((g) => M.get(g.id)!), tP = dos ? T.find((t) => e.hilos.some((h) => h.de === t.g.id && h.a === casa?.id)) ?? T[0] : T[0], tR = T.find((t) => t !== tP), col = xInv + wInv / 2 + (lleno ? 98 : 88) + 44 * (letra - 1)
  pon(la('monitoreo'), col + (enFila && by ? 112 : 0), Math.max(8, yInv - 8)); pon(tCasa, W - 24 - (tCasa?.w ?? 0) / 2, suelo + 36 - (tCasa?.h ?? 0)); pon(tP, W - (nBat ? 336 : 368), suelo - (tP?.h ?? 0))
  // Con un tablero de respaldo aparte, el suyo va entre el inversor y el principal, y a su lado lo que alimenta.
  pon(bypass, col, suelo - 80 * letra - (bypass?.h ?? 0)); pon(tR, col + (by ? 104 : 0), suelo - (tR?.h ?? 0)); for (const g of de('carga')) if (g !== casa) pon(M.get(g.id), col + (by ? 104 : 0) + 136, suelo - 8 - M.get(g.id)!.h)
  pon(la('calle'), W - 192 - hueco, 0); pon(la('medidor'), W - 68, 148); pon(la('transferencia'), W - 344 - hueco, yTr); pon(la('generador'), conPlanta ? W - 336 - hueco : W - 144, conPlanta ? 8 : 88)
  for (const t of M.values()) if (!en.has(t.g.id)) { const v = e.hilos.flatMap((h) => (h.de === t.g.id ? [en.get(h.a)] : h.a === t.g.id ? [en.get(h.de)] : [])).find(Boolean) ?? [W / 2, suelo]; en.set(t.g.id, [v[0], v[1]]) }
  // Lo que sobre a la izquierda se quita del lienzo, y todo lo demás sale más grande. Si la batería tiene su borna de ese lado, por ahí baja su cable con su breaker.
  const margen = bat?.m?.que === 'foto' && (geos(bat.g)?.anclas.inversor?.[0] ?? 1) <= 0.06 ? 16 + arriba((SIMBOLO / 2) * letra) : 16, sobra = en.size ? Math.max(0, alPaso(Math.min(...[...en].map(([id, p]) => p[0])) - margen)) : 0; if (sobra) { W -= sobra; for (const p of en.values()) p[0] -= sobra }
  const derecha = en.size ? Math.max(...[...en].map(([id, p]) => p[0] + M.get(id)!.w)) + 16 : W; if (derecha < W - 40) W = alPaso(derecha)
  const O = [...M.values()], P0: Tarjeta[] = []
  /** Por donde bajan los strings no se pone nada, que el mazo es ancho, ni debajo del inversor, donde están sus bornas. */
  const pasillo = (): Caja[] => { const a = P0.find((t) => t.g.clase === 'panel'), b = P0.find((t) => t.g.clase === 'inversor'), pie = b ? [{ x: b.x, y: b.y + b.h, w: b.w, h: 40 * letra }] : []; if (!a || !b || b.y < a.y + a.h) return pie; const n = a.m!.que === 'campo' ? 1 : a.m!.cuerdas!.length, w = Math.max(28 * letra, n * separa(n) + 8), x = mazoX(a, b, geos(b.g)), x1 = b.m?.que === 'foto' ? entraEn(b, geos(b.g)!) : x; return [{ x: Math.min(x, x1) - w / 2, y: a.y + a.h, w: Math.abs(x1 - x) + w, h: b.y - a.y - a.h }, ...pie] }
  /** Lo que el inversor está haciendo se lee encima y puede ser más ancho que él. */
  const dice = (): Caja[] => { const b = P0.find((t) => t.g.clase === 'inversor'), w = 132 * letra; return b?.m?.que === 'foto' ? [{ x: b.x + b.m.unidades[0]!.x + b.m.unidades[0]!.w / 2 - w / 2, y: b.y + b.h * 0.6, w, h: b.h * 0.28 }] : [] }
  const coloca = (t: Tarjeta) => { const m = disp[t.g.id], p = en.get(t.g.id)!, z = { ...t, x: Math.max(0, Math.min(W - t.w, m ? m[0] * PASO : alPaso(p[0]))), y: Math.max(0, m ? m[1] * PASO : alPaso(p[1])) }, [x, y] = acomoda(z, m ? P0 : [...P0, ...pasillo(), ...(t.g.clase === 'monitoreo' ? dice() : [])], W); P0.push({ ...z, x, y }) }
  const orden: Clase[] = ['inversor', 'panel', 'bateria', 'calle', 'medidor', 'carga', 'tablero'], pos = (t: Tarjeta) => (orden.indexOf(t.g.clase) + 99) % 99
  for (const t of [...O.filter((q) => disp[q.g.id]), ...O.filter((q) => !disp[q.g.id]).sort((a, b) => pos(a) - pos(b))]) coloca(t)
  const busca = (id: Id) => P0.find((t) => t.g.id === id)
  for (const g of e.grupos.filter((q) => q.union)) {
    // El punto donde se juntan cables, en el hueco más cercano al medio de lo que une.
    const V = e.hilos.flatMap((h) => (h.de === g.id ? [h.a] : h.a === g.id ? [h.de] : [])).map(busca).filter((t) => !!t), m = medida(g), x = V.reduce((s, t) => s + t.x + t.w / 2, 0) / (V.length || 1), y = V.reduce((s, t) => s + t.y + t.h / 2, 0) / (V.length || 1), z = { g, x: alPaso(x - m.w / 2), y: alPaso(y - m.h / 2), ...m }, [a, b] = acomoda(z, P0, W); P0.push({ ...z, x: a, y: b })
  }
  P0.sort((a, b) => a.y - b.y || a.x - b.x)
  const h0 = Math.max(...P0.map((t) => t.y + t.h), 0) + PASO, invT = P0.find((t) => t.g.clase === 'inversor'), panT = P0.find((t) => t.g.clase === 'panel'), gInv = invT ? geos(invT.g) : null, /** Cuántos cables bajan juntos: uno por string si se ven de uno en uno; de un bloque baja uno solo. */ N = panT?.m!.que === 'campo' ? 1 : panT?.m!.cuerdas!.length ?? 0, sep = separa(N), cola = !enFila && invT?.m?.que === 'foto' && gInv ? colaPv(invT, gInv, N) : null
  const px = enFila && panT && invT ? panT.x + panT.m!.bloques![0]!.x + panT.m!.bloques![0]!.w / 2 : panT ? mazoX(panT, invT, gInv) : 0
  const bornes = (h: Hilo, t: Tarjeta, otra: Tarjeta): Borne[] | null => {
    if (t.g.union) return null
    if (t.m!.que === 'strings' || t.m!.que === 'campo') return [{ x: px, y: t.y + t.h, d: 2, c: 0, p: [px, t.y + t.h] }]
    if (t.m!.que === 'carta') return null
    if (t.m!.que === 'casa') { const u = t.m!.unidades[0]!, X = t.x + u.x, Y = t.y + u.y, L = (x: number, y: number, d: number, c: number): Borne => ({ x: d === 3 ? t.x : d === 1 ? t.x + t.w : alPaso(X + x * u.w), y: d === 0 ? t.y : d === 2 ? t.y + t.h : alPaso(Y + y * u.h), d, c, p: [X + x * u.w, Y + y * u.h] }); return [L(0.1, 0.84, 3, 0), L(0.06, 0.7, 3, 2), L(0.95, 0.8, 1, 8), L(0.5, 0.2, 0, 10), L(0.5, 0.96, 2, 6)] }
    const geo = geos(t.g)!, U = t.m!.unidades, u = U[0]!, A = geo.anclas, bj = t.m!.bandeja
    // Varios inversores en fila: todo entra y sale por su canaleta.
    if (bj) { const y = t.y + bj.y + bj.h / 2, L = t.x + bj.x, R = L + bj.w, ult = U.at(-1)!; if (otra.g.clase === 'panel') return [{ x: alPaso(t.x + u.x + u.w / 2), y: t.y, d: 0, c: 0, p: [t.x + u.x + u.w / 2, t.y + u.y + 4] }]; if (otra.g.clase === 'monitoreo') return sale(t, ult, [0.97, 0.3], 0, [[1, 0]]); const iz: Borne = { x: t.x, y: alPaso(y), d: 3, c: 0, p: [L, y] }, de: Borne = { x: t.x + t.w, y: alPaso(y), d: 1, c: 0, p: [R, y] }, bajo = (k: number, c: number): Borne => ({ x: alPaso(L + bj.w * k), y: t.y + t.h, d: 2, c, p: [L + bj.w * k, t.y + bj.y + bj.h] }); return otra.g.clase === 'bateria' ? [iz, bajo(0.06, 2)] : h.a === t.g.id ? [bajo(0.8, 0), bajo(0.6, 2), de, bajo(0.94, 3)] : [de, bajo(0.94, 2), bajo(0.7, 4)] }
    switch (t.g.clase) {
      case 'inversor': {
        if (otra.g.clase === 'panel') return cola ? Array.from({ length: Math.floor(u.w / PASO) - 1 }, (_, i) => alPaso(t.x + u.x) + (i + 1) * PASO).map((x) => ({ x, y: t.y, d: 0, c: Math.abs(x - cola.x) * 0.5, p: [x, t.y + 10] })) : null
        if (otra.g.clase === 'monitoreo') return [0.5, 0.42, 0.34, 0.58, 0.66].flatMap((y, i): Borne[] => [...sale(t, u, [0.97, y], i * 1.5, [[1, 0]]), ...sale(t, u, [0.03, y], 6 + i * 1.5, [[3, 0]])])
        const p = h.cables.map((c) => c.puerto && PUERTO[c.puerto]).find(Boolean) ?? (otra.g.clase === 'bateria' ? 'bateria' : 'casa'), a = A[p] ?? A.casa ?? [0.6, 0.95]; return sale(t, u, a)
      }
      case 'bateria': { const a = A.inversor ?? [1, 0.8]; if (U.length < 2) return sale(t, u, a); const p: P = [t.x + t.w, t.y + t.h]; return [1, 2].map((d) => ({ x: p[0], y: p[1], d, c: 0, p })) }
      case 'medidor': return sale(t, u, (otra.g.clase === 'calle' ? A.calle : A.casa) ?? [0.5, 1])
      case 'calle': return sale(t, u, A.casa ?? [0.99, 0.56])
      case 'tablero': { const suya = (h.a === t.g.id ? A.calle : A.casa) ?? [0.5, 1]; return [...sale(t, u, suya), ...DE_TABLERO.flatMap((a, i) => sale(t, u, a, 7 + i)), ...sale(t, u, [0.3, 0], 16), ...sale(t, u, [0.65, 0], 16)] }
      default: return sale(t, u, A.inversor ?? [0.5, 1])
    }
  }
  const ramales: Tendido['ramales'] = [], batT = P0.find((t) => t.g.clase === 'bateria')
  if (batT?.m?.que === 'foto' && batT.m.unidades.length > 1) { const a = geos(batT.g)!.anclas.inversor ?? [1, 0.8], f = batT.x + batT.w, y = batT.y + batT.h, h = e.hilos.find((q) => q.de === batT.g.id || q.a === batT.g.id); if (h) for (const u of batT.m.unidades) { const p: P = [batT.x + u.x + a[0] * u.w, batT.y + u.y + a[1] * u.h], x = a[0] >= 0.06 && u === batT.m.unidades.at(-1) ? f : batT.x + (a[0] < 0.06 ? u.x - 8 : u.x + u.w + 10); ramales.push({ h: h.id, pts: [...(a[1] <= 0.04 && a[0] > 0.06 ? [p, [p[0], batT.y + u.y - 6], [x, batT.y + u.y - 6]] as P[] : [p, [x, p[1]]] as P[]), [x, y], [f, y]].filter((q, i, L) => !i || q[0] !== L[i - 1]![0] || q[1] !== L[i - 1]![1]) as P[] }) } }
  if (invT?.m?.bandeja && gInv) { const bj = invT.m.bandeja, y = invT.y + bj.y + bj.h / 2, a = gInv.anclas.red ?? gInv.anclas.calle ?? gInv.anclas.casa ?? [0.6, 0.95], h = e.hilos.find((q) => q.de === invT.g.id); if (h) for (const u of invT.m.unidades) { const x = invT.x + u.x + a[0] * u.w; ramales.push({ h: h.id, pts: [[x, invT.y + u.y + a[1] * u.h], [x, y], [invT.x + bj.x + bj.w, y]] }) } }
  const grueso = (h: Hilo) => (h.de === 'panel' && N > 1 ? Math.max(SIMBOLO, N * sep + 12) : SIMBOLO) * letra
  const trazos = traza(e, P0, W, h0, { bornes, s: (h) => [grueso(h), SIMBOLO * letra], junto: 3.4, donde: (h) => (h.de === 'panel' ? 0.5 : h.a === 'inversor' && h.de !== 'bateria' ? 0.72 : 0.3), puestos: [...(cola ? [cola.ocupa] : []), ...ramales.filter((r) => !enFila || e.hilos.find((h) => h.id === r.h)?.de !== 'inversor').map((r) => r.pts.slice(-2))] })
  const mz = trazos.find((t) => t.h.de === 'panel' && t.h.a === 'inversor'), mazo: Tendido['mazo'] = !panT || !mz ? [] : enFila && invT ? enColumnas(panT, invT, gInv, P0.filter((t) => t !== panT && t !== invT)) : panT.m!.que === 'campo' ? tiende(panT, mz.pts, px, sep, cola).map((q) => ({ ...q, ancho: 7 })) : tiende(panT, mz.pts, px, sep, cola)
  const h = Math.max(h0, ...trazos.flatMap((t) => t.pts.map((p) => p[1] + PASO)), ...(cola ? [cola.y + PASO] : [])); return { w: W, h: arriba(h), tarjetas: P0, trazos, e, mazo, ramales }
}
/** Lo que mide un píxel de rótulo en el plano con todo a la vista, si el dibujo cabe en `aw` por `ah`. Más letra pide más plano, así que se prueba. */
export function letraPara(inst: Instalacion, disp: Disposicion, geos: Geos, aw: number, ah: number, e?: Esquema): number {
  let v = 1; for (let i = 0; i < 6; i++) { const o = monta(inst, disp, geos, v, e), pide = Math.max(1, o.w / aw, o.h / ah); if (pide <= v + 0.03) return v; v = Math.min(1.8, Math.ceil(pide * 20 - 0.4) / 20); if (v >= 1.8) return v } return v
}
/** Lo que hacen los cables de los strings por detrás del inversor: bajan, asoman por debajo y suben a sus bornas. */
interface Cola { x: number; y: number; ocupa: P[]; de: (x: number, j: number, o: number) => P[] }
function colaPv(t: Tarjeta, geo: Geo, n: number): Cola {
  const u = t.m!.unidades[0]!, a = geo.anclas.paneles ?? [0.4, 0.95], ax = t.x + u.x + a[0] * u.w, ay = t.y + u.y + a[1] * u.h, x = entraEn(t, geo), y = t.y + t.h + 12, paso = Math.min(4, 22 / n), fin = (j: number) => ax + ((n - 1) / 2 - j) * paso
  return { x, y: y + 6, ocupa: [[x, y], [ax, y]], de: (X, j, o) => (a[1] < 0.78 ? [[X + o, ay], [fin(j), ay]] : [[X + o, y + 6 - (j * 6) / n], [fin(j), y + 6 - (j * 6) / n], [fin(j), ay]]) }
}
/** El camino a escuadra más corto entre dos puntos sin pasar por nada, probando solo por los bordes de lo que estorba. Nulo si no hay. */
function rodea(a: P, b: P, estorba: Caja[]): P[] | null {
  const orden = (L: number[]) => [...new Set(L)].filter((v) => v >= 4).sort((p, q) => p - q), X = orden([a[0], b[0], ...estorba.flatMap((c) => [c.x - 4, c.x + c.w + 4])]), Y = orden([a[1], b[1], ...estorba.flatMap((c) => [c.y - 4, c.y + c.h + 4])]), n = X.length, N = n * Y.length, en = (p: P) => Y.indexOf(p[1]) * n + X.indexOf(p[0]), punto = (i: number): P => [X[i % n]!, Y[Math.floor(i / n)]!]
  const coste = new Float64Array(N * 2).fill(Infinity), previo = new Int32Array(N * 2).fill(-1), hecho = new Uint8Array(N * 2), fin = en(b); coste[en(a) * 2 + 1] = 0; if (a[0] < 4 || a[1] < 4) return null
  for (;;) {
    let k = -1; for (let i = 0; i < N * 2; i++) if (!hecho[i] && coste[i]! < (k < 0 ? Infinity : coste[k]!)) k = i
    if (k < 0) return null
    if (k >> 1 === fin) { const L: P[] = []; for (let q = k; q >= 0; q = previo[q]!) L.push(punto(q >> 1)); return L.reverse().filter((p, i, T) => !i || i === T.length - 1 || !((T[i - 1]![0] === p[0] && p[0] === T[i + 1]![0]) || (T[i - 1]![1] === p[1] && p[1] === T[i + 1]![1]))) }
    hecho[k] = 1; const i = k >> 1, p = punto(i)
    for (const [d, v] of [[i % n ? -1 : 0, 0], [i % n < n - 1 ? 1 : 0, 0], [i >= n ? -n : 0, 1], [i < N - n ? n : 0, 1]] as const) if (d) { const q = punto(i + d), j = (i + d) * 2 + v, c = coste[k]! + Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) + ((k & 1) === v ? 0 : 60); if (c < coste[j]! && !estorba.some((e) => pisa([p, q], e))) { coste[j] = c; previo[j] = k } }
  }
}
/** Un cable por inversor, de su bloque a él. Si alguien los movió, cada uno dobla a su altura; si hay algo en medio, lo rodea. */
function enColumnas(pan: Tarjeta, inv: Tarjeta, geo: Geo | null, otras: Tarjeta[]): Tendido['mazo'] {
  const B = pan.m!.bloques!, U = inv.m!.unidades, a = geo?.anclas.paneles ?? [0.4, 0.95], alReves = inv.y + inv.h <= pan.y
  return B.map((b, i) => {
    const u = U[i]!, x = pan.x + b.x + b.w / 2, X = inv.x + u.x + u.w / 2, y0 = alReves ? pan.y + b.y : pan.y + b.y + b.h, y1 = inv.y + u.y, m = y0 + (((alReves ? inv.y + inv.h : y1) - y0) * (i + 1)) / (B.length + 1), borna: P = [inv.x + u.x + a[0] * u.w, y1 + a[1] * u.h], id = b.id ?? `bloque${i}`
    // Con el inversor más arriba que los paneles, el cable sale por arriba y le entra por debajo.
    const fin: P[] = alReves ? [borna] : [[X, y1 + 14], [borna[0], y1 + 14], borna], cx = alReves ? borna[0] : X, medio: P[] = Math.abs(x - cx) < 2 ? [] : [[x, m], [cx, m]], suyo: P[] = [[x, alReves ? y0 + 2 : y0 - 2], ...medio, ...fin]
    const estorba = [...otras.map((t) => ({ x: t.x - 6, y: t.y - 6, w: t.w + 12, h: t.h + 12 })), ...B.filter((q) => q !== b).map((q) => ({ x: pan.x + q.x + 1, y: pan.y + q.y + 1, w: q.w - 2, h: q.h - 2 }))]
    if (!estorba.some((c) => pisa(suyo, c))) return { id, ancho: 6, pts: suyo }
    const otro = rodea([x, y0 + (alReves ? -6 : 6)], [cx, alReves ? inv.y + inv.h + 6 : y1 - 6], [...estorba, { x: inv.x + 1, y: inv.y + 1, w: inv.w - 2, h: inv.h - 2 }, { x: pan.x + b.x + 1, y: pan.y + b.y + 1, w: b.w - 2, h: b.h - 2 }])
    return { id, ancho: 6, pts: otro ? [suyo[0]!, ...otro, ...fin] : suyo }
  })
}
/** Cada string baja por su lado hasta el mazo, y el mazo sigue junto. Los de más lejos, por debajo: ninguno cruza a otro. */
function tiende(t: Tarjeta, pts: P[], px: number, sep: number, cola: Cola | null): Tendido['mazo'] {
  const C = t.m!.que === 'campo' ? [{ id: 'panel', x: px - t.x - 1, y: t.m!.bloques!.at(-1)!.y, w: 2, h: t.m!.bloques!.at(-1)!.h, n: 0, pw: 0, paneles: 0 }] : t.m!.cuerdas!, n = C.length, ult = Math.max(...C.map((c) => c.y)), abajo = ult + C[0]!.h, bajada = C.map((c, i) => { const fila = Math.round((ult - c.y) / 1), sola = fila < 1; return { c, i, x: sola ? c.x + c.w / 2 : Math.max(...C.filter((q) => q.x === c.x).map((q) => q.x + q.w)) + 6 + C.filter((q) => q.x === c.x && q.y > c.y && q.y < ult).length * 5, sola } }).sort((a, b) => a.x - b.x), y0 = t.y + abajo, y1 = t.y + t.h, alto = y1 - y0 - 6
  const izq = bajada.filter((b) => t.x + b.x < px).length, fondo = Math.max(1, izq, n - izq), fin = pts.at(-1)!
  return bajada.map(({ c, x, sola }, j) => {
    const o = (j - (n - 1) / 2) * sep, lejos = j < izq ? izq - j : j - izq + 1, y = y0 + 6 + ((lejos - 0.5) / fondo) * alto, X = t.x + x, cuerpo = corrido(pts, o)
    const sube: P[] = sola ? [[X, y0 - 2]] : [[t.x + c.x + c.w - 3, t.y + c.y + c.h * 0.4], [X, t.y + c.y + c.h * 0.4]]
    return { id: c.id, ancho: Math.min(5, sep - 0.5), pts: [...sube, [X, y], [cuerpo[0]![0], y], ...cuerpo.slice(1, cola ? -1 : undefined), ...(cola ? cola.de(fin[0], j, o) : [])] as P[] }
  }).map((q) => ({ ...q, pts: q.pts.filter((p, i, L) => !i || Math.abs(p[0] - L[i - 1]![0]) + Math.abs(p[1] - L[i - 1]![1]) > 0.4) }))
}

// ── Lo que se lee ──
export interface Aviso { id: Id; /** Centro. */ x: number; y: number; w: number; h: number }
const PASAN = new Set<Clase>(['medidor', 'bypass', 'transferencia', 'tablero', 'transformador'])
/** Los cables por los que pasa lo mismo: uno detrás de otro, con piezas en medio que no reparten. La cifra se dice una vez. */
export function tramos(e: Esquema): Hilo[][] {
  const R: Hilo[][] = [], ya = new Set<Id>(), G = new Map(e.grupos.map((g) => [g.id, g])), de = (id: Id) => e.hilos.filter((h) => h.de === id || h.a === id)
  for (const h of e.hilos) {
    if (ya.has(h.id) || h.de === 'panel' || G.get(h.de)!.clase === 'monitoreo') continue
    const L: Hilo[] = [], cola = [h]; for (let q = cola.pop(); q; q = cola.pop()) { if (ya.has(q.id)) continue; ya.add(q.id); L.push(q); for (const id of [q.de, q.a]) { const g = G.get(id)!, D = de(id); if (D.length === 2 && (g.union || PASAN.has(g.clase))) cola.push(...D) } }
    R.push(L)
  }
  return R
}
/** Lo que ocupa cada equipo, sin el aire de su tarjeta. */
export const cuerposDe = (o: Orden): Caja[] => o.tarjetas.flatMap((t) => (t.g.union ? [] : t.m!.que === 'carta' ? [t] : t.m!.que === 'campo' ? t.m!.bloques!.map((c) => ({ x: t.x + c.x, y: t.y + c.y, w: c.w, h: c.h })) : t.m!.que === 'strings' ? t.m!.cuerdas!.map((c) => ({ x: t.x + c.x, y: t.y + c.y, w: c.w, h: c.h })) : [...t.m!.unidades, ...(t.m!.bandeja ? [t.m!.bandeja] : [])].map((u) => ({ x: t.x + u.x, y: t.y + u.y, w: u.w, h: u.h }))))
export const simbolosDe = (o: Tendido, letra: number): Aviso[] => o.trazos.flatMap((t) => (t.simbolo && llevaSimbolo(t.h) ? [{ id: t.h.id, x: t.simbolo[0], y: t.simbolo[1], w: (t.h.de === 'panel' && !o.tarjetas.some((q) => q.m?.que === 'campo') ? Math.max(SIMBOLO, o.mazo.length > 1 ? o.mazo.length * separa(o.mazo.length) + 12 : 0) : SIMBOLO) * letra, h: SIMBOLO * letra }] : []))
export { choca, MUCHOS, type Montado }
export const CON_FOTO: Partial<Record<Clase, string>> = { calle: 'poste', medidor: 'medidor', tablero: 'tablero', generador: 'generador', monitoreo: 'electsun-link', inversor: 'inversor-hibrido', bateria: 'bateria-pared' }
