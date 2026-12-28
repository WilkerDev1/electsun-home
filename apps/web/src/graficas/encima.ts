/**
 * Lo que las capas ponen encima de los sistemas, dicho con dos piezas: rutas (una línea con paradas numeradas) y marcas (una etiqueta pegada
 * a su sistema). Los dos mapas pintan estas piezas sin saber de qué capa son: una capa nueva es otra entrada en `pantallas/capasMapa.ts`.
 */
import type { Grupo } from './grupos.ts'
import { traza, type Paso } from './ruta.ts'

/** Una etiqueta pequeña. La silueta la hace en SVG y las calles, en un lienzo; las medidas son estas. */
export interface Etiqueta { forma: 'pildora' | 'hoja'; t: string; fondo: string; borde: string; grueso: number; tinta: string; raya?: boolean; /** Un trazo en 24 × 24, delante del texto. */ icono?: string; op?: number }
export interface Ruta { id: string; pasos: Paso[]; color: string; /** Las iniciales. Sin ellas, es la de quien mira. */ ini?: string; nombre?: string }
export interface Marca { /** El sistema. */ id: string; /** Lo que dice cuando está sola. */ t: string; hueca?: boolean; /** Lo mismo, con palabras. */ dice: string }
/** A qué lado del punto. Las rutas van arriba a la derecha: cada capa tiene su sitio y no se pisan. */
export type Lado = 'ne' | 'se' | 'no'
export interface Marcas { id: string; lado: Lado; /** Mancha alrededor, para ver la zona de lejos. */ halo?: string; M: Marca[]; /** Varias en un punto, con palabras. */ varias: (n: number) => string; pinta: (t: string, hueca: boolean) => Etiqueta }
export interface Encima { /** Se ven los propios sistemas. Si no, solo un punto donde haya algo de otra capa. */ sistemas: boolean; rutas: Ruta[]; marcas: Marcas[] }

const ancho = (t: string) => [...t].reduce((a, c) => a + (c === ' ' ? 3 : /[A-ZÁÉÍÓÚÑ×]/.test(c) ? 7.9 : /[,.]/.test(c) ? 3.4 : 6.5), 0)
export const anDe = (e: Etiqueta) => Math.max(17, Math.round(9 + ancho(e.t) + (e.icono ? 14 : 0)))
export interface Rotulo { g: Grupo; lado: Lado; /** Si ya hay otra en ese lado, encima de ella. */ piso: number; e: Etiqueta }
/** El centro de la etiqueta, desde el centro de un punto de radio `r`. Crece hacia fuera: nunca tapa la cuenta del grupo, y en un punto pequeño las de cada lado no se pisan. */
export function sitioDe({ lado, piso, e }: Pick<Rotulo, 'lado' | 'piso' | 'e'>, r: number): [number, number] {
  const x = Math.max(r * 0.8 - 8.5, 1) + anDe(e) / 2, y = Math.max(r * 0.8, 10) + piso * 19; return [lado === 'no' ? -x : x, lado === 'se' ? y : -y]
}
/** Lo que ocupa, para que los nombres no le caigan encima. */
export const cajaDeRotulo = (q: Rotulo, r: number): [number, number, number, number] => { const [x, y] = sitioDe(q, r), a = anDe(q.e) / 2 + 1; return [x - a, y - 11, x + a, y + 10] }
export interface Tramo { a: Grupo; b: Grupo; pasada: boolean; color: string; /** Lo que se aparta a su derecha, en px: dos técnicos por el mismo camino son dos líneas. */ aparta: number }
export interface Armado { T: Tramo[]; R: Rotulo[]; H: { g: Grupo; color: string }[]; /** Dónde hay algo, y cómo se dice: «parada 2, visita mañana». */ dice: Map<Grupo, string> }

const NADA: Armado = { T: [], R: [], H: [], dice: new Map() }
const PARADA = (r: Ruta, t: string, hecha: boolean): Etiqueta => ({ forma: 'pildora', t: r.ini ? `${r.ini} ${t}` : t, ...(r.ini ? { fondo: 'var(--celda)', borde: r.color, grueso: 2.5, tinta: 'var(--tinta)' } : { fondo: r.color, borde: 'var(--celda)', grueso: 1.5, tinta: 'var(--celda)' }), ...(hecha && { op: 0.55 }) })
/** De cuántas rutas se puede leer la etiqueta en un mismo punto. Con más, se dice cuántas son. */
const LEGIBLES = 2
/** Entre puntos vecinos, la etiqueta que caería sobre otra, o sobre la cuenta de otro punto, se aparta un piso, y no más: suelta no se sabría de quién es. Si no cabe, se queda: al acercarse se separan. */
function acomoda(R: Rotulo[], G: Grupo[], { k, r }: Plano) {
  const de = (q: Rotulo) => { const [a, b, c, d] = cajaDeRotulo(q, r(q.g)), x = q.g.x * k, y = q.g.y * k; return [a + x, b + y, c + x, d + y] as const }, pisa = (p: readonly number[], q: readonly number[]) => Math.max(0, Math.min(p[2]!, q[2]!) - Math.max(p[0]!, q[0]!) - 3) * Math.max(0, Math.min(p[3]!, q[3]!) - Math.max(p[1]!, q[1]!) - 3)
  const puestas: (readonly number[])[] = [], centros = G.map((g) => { const m = Math.min(9, r(g)); return { g, c: [g.x * k - m, g.y * k - m, g.x * k + m, g.y * k + m] as const } })
  for (const q of R) {
    let mejor = q.piso, menos = Infinity; const base = q.piso
    for (let i = 0; i < 2 && menos; i++) { q.piso = base + i; const c = de(q), m = puestas.reduce((a, p) => a + pisa(c, p), 0) + centros.reduce((a, p) => a + (p.g === q.g ? 0 : pisa(c, p.c)), 0); if (m < menos) { menos = m; mejor = q.piso } }
    q.piso = mejor; puestas.push(de(q))
  }
}
/** A qué escala están los puntos (px por unidad) y cuánto mide cada uno: con eso se sabe qué etiquetas se tocan. */
export interface Plano { k: number; r: (g: Grupo) => number; G: Grupo[] }
/** Coloca las capas sobre los puntos que hay a esa escala. `en`: en qué punto cae un sistema; sin él, el filtro lo dejó fuera. */
export function arma(E: Encima | null | undefined, en: (id: string) => Grupo | undefined, plano?: Plano): Armado {
  if (!E || (!E.rutas.length && !E.marcas.length)) return NADA
  const T: Tramo[] = [], R: Rotulo[] = [], H: Armado['H'] = [], dice = new Map<Grupo, string[]>(), di = (g: Grupo, t: string) => { dice.set(g, [...(dice.get(g) ?? []), t]) }
  const P = new Map<Grupo, { r: Ruta; t: string; hecha: boolean }[]>(), N = new Map<Grupo, number>(), num = (g: Grupo) => N.get(g) ?? (N.set(g, N.size), N.size - 1), C = new Map<string, Tramo[]>()
  for (const r of E.rutas) {
    const Z = traza(r.pasos, en)
    for (const q of Z.T) { const t = { ...q, color: r.color, aparta: 0 }, k = [num(q.a), num(q.b)].sort((a, b) => a - b).join(); T.push(t); C.set(k, [...(C.get(k) ?? []), t]) }
    for (const { g, t, hecha } of Z.N) { P.set(g, [...(P.get(g) ?? []), { r, t, hecha }]); di(g, `parada ${t}${r.nombre ? ` de ${r.nombre}` : ''}`) }
  }
  for (const L of C.values()) { const de = [...new Set(L.map((t) => t.color))]; if (de.length > 1) for (const t of L) t.aparta = (de.indexOf(t.color) - (de.length - 1) / 2) * 5 * (num(t.a) < num(t.b) ? 1 : -1) }
  for (const [g, L] of P) {
    if (L.length > LEGIBLES) R.push({ g, lado: 'ne', piso: 0, e: { forma: 'pildora', t: `${L.length} rutas`, fondo: 'var(--celda)', borde: 'var(--tinta)', grueso: 2, tinta: 'var(--tinta)' } })
    else L.forEach((q, piso) => R.push({ g, lado: 'ne', piso, e: PARADA(q.r, q.t, q.hecha) }))
  }
  for (const c of E.marcas) {
    const D = new Map<Grupo, Marca[]>(); for (const m of c.M) { const g = en(m.id); if (g) D.set(g, [...(D.get(g) ?? []), m]) }
    for (const [g, L] of D) {
      if (c.halo) H.push({ g, color: c.halo }); di(g, L.length > 1 ? c.varias(L.length) : L[0]!.dice)
      // Varias en el mismo punto: cuántas. Manda la que ya tiene algo que decir, no la hueca.
      R.push({ g, lado: c.lado, piso: R.filter((q) => q.g === g && q.lado === c.lado).length, e: c.pinta(L.length > 1 ? `×${L.length}` : L[0]!.t, L.every((m) => m.hueca)) })
    }
  }
  // Con muchos técnicos en un punto, cuántas rutas pasan; en la lista de paradas se ve cada una.
  for (const [g, L] of P) if (L.length > LEGIBLES) dice.set(g, [`paradas de ${L.length} rutas`, ...dice.get(g)!.slice(L.length)])
  if (plano) acomoda(R, plano.G, plano)
  return { T, R, H, dice: new Map([...dice].map(([g, L]) => [g, L.join(', ')])) }
}
