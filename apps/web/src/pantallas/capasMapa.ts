/**
 * Las capas del mapa grande, como datos. Cada una dice cómo se dibuja, cuántas cosas tiene y si ese papel la ve; el mapa solo recibe rutas y
 * marcas (`graficas/encima.ts`). Para añadir otra (nubes, rendimiento) basta con otra entrada en `capasDe`.
 */
import { yoId } from '../datos/app.ts'
import { rutasDelEquipo, sinLuzAhora, visitasDelMapa } from '../datos/capas.ts'
import type { Encima, Etiqueta, Marcas, Ruta } from '../graficas/encima.ts'
import { rutaDelDia } from '../graficas/rutaDelDia.ts'
import { escribe, lee } from '../ui/copiaOrden.ts'

export type IdCapa = 'sistemas' | 'rutas' | 'visitas' | 'sinluz'
export interface CapaMapa {
  id: IdCapa; nombre: string; /** Con qué sale en el mapa. Los sistemas llevan su propia leyenda. */ dibujo: Etiqueta[]
  /** Cuántas hay. Nulo: aún no se sabe. */ n: number | null; /** Qué se cuenta, o qué quiere decir. */ dice?: string; /** Cada dibujo, con lo que es. */ leyenda?: { e: Etiqueta; t: string }[]
  /** Como sale la primera vez. */ de: boolean
  rutas?: Ruta[]; marcas?: Marcas; /** Se elige de quién. */ gente?: { id: string; nombre: string; e: Etiqueta; n: number }[]
}

// ── Cómo se dibuja cada una ──
const VISITA = 'var(--string8)', ICONO_SINLUZ = 'M9 4v4m6-4v4M7 8h10v3a5 5 0 0 1-8.300 3.700M12 16v2.500a2 2 0 0 0 2 2h1M3.500 3.500l17 17'
const hoja = (t: string, hueca: boolean): Etiqueta => ({ forma: 'hoja', t, borde: hueca ? VISITA : 'var(--celda)', grueso: hueca ? 2 : 1.5, fondo: hueca ? 'var(--celda)' : VISITA, tinta: hueca ? 'var(--tinta)' : 'var(--celda)', ...(hueca && { raya: true }) })
const apagon = (t: string): Etiqueta => ({ forma: 'pildora', t, fondo: 'var(--fallaCaja)', borde: 'var(--fallaViva)', grueso: 2, tinta: 'var(--sobreFalla)', icono: ICONO_SINLUZ })
const parada = (color: string, t: string, ini?: string): Etiqueta => (ini ? { forma: 'pildora', t: `${ini} ${t}`, fondo: 'var(--celda)', borde: color, grueso: 2.5, tinta: 'var(--tinta)' } : { forma: 'pildora', t, fondo: color, borde: 'var(--celda)', grueso: 1.5, tinta: 'var(--celda)' })
/** Los de los strings: se distinguen entre sí, también con daltonismo, y ninguno se confunde con una fuente ni con una falla. El octavo es el de las visitas. */
const COLORES = [1, 7, 3, 4, 2, 6, 5].map((n) => `var(--string${n})`)
/** Las iniciales de cada uno, distintas: si dos coinciden, una letra más del nombre y, si ni así, un número. */
export function siglasDe(N: string[]): string[] {
  const P = N.map((n) => n.split(/\s+/).filter((p) => /^\p{L}/u.test(p))), corta = P.map((p) => p.slice(0, 2).map((q) => q[0]!.toUpperCase()).join('') || '?'), larga = P.map((p, i) => (p[0] ? `${p[0].slice(0, 2)}${p[1]?.[0]?.toUpperCase() ?? ''}` : corta[i]!)), veces = (L: string[], x: string) => L.filter((q) => q === x).length
  return corta.map((c, i) => (veces(corta, c) < 2 ? c : veces(larga, larga[i]!) < 2 ? larga[i]! : `${c}${corta.slice(0, i + 1).filter((q) => q === c).length}`))
}
/** «40 min», «3 h», «2 d»: lo que cabe en una etiqueta. */
export const cuantoLleva = (h: number | null) => (h === null ? '—' : h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${Math.floor(h)} h` : `${Math.floor(h / 24)} d`)
const cuando = (d: number) => (d === 0 ? 'hoy' : d === 1 ? 'mañana' : `en ${d} días`), cuantos = (n: number, uno: string, mas: string) => `${n} ${n === 1 ? uno : mas}`

/** Las que ve ese papel, en el orden de la lista. */
export function capasDe(papel: string, ahora: number, sistemas: number): CapaMapa[] {
  const L: CapaMapa[] = [{ id: 'sistemas', nombre: 'Sistemas', dibujo: [], n: sistemas, de: true }]; if (papel !== 'tecnico' && papel !== 'admin') return L
  if (papel === 'tecnico') {
    const r = rutaDelDia(papel, ahora), n = r?.pasos.length ?? 0
    L.push({ id: 'rutas', nombre: r ? `Tu ruta ${r.cuando}` : 'Tu ruta', dibujo: [parada('var(--tinta)', '1')], n, dice: r ? cuantos(n, 'parada', 'paradas') : undefined, de: true, rutas: r ? [{ id: 'mia', pasos: r.pasos, color: 'var(--tinta)' }] : [] })
  } else {
    const E = rutasDelEquipo(ahora, papel), S = siglasDe((E ?? []).map((t) => t.nombre)), color = (i: number) => COLORES[i % COLORES.length]!
    L.push({
      id: 'rutas', nombre: 'Rutas de hoy', dibujo: [parada(COLORES[0]!, '1', S[0] ?? 'AB')], n: E && E.length, dice: E?.length ? cuantos(E.length, 'técnico', 'técnicos') : undefined, de: false,
      rutas: (E ?? []).map((t, i) => ({ id: t.id, nombre: t.nombre, ini: S[i]!, color: color(i), pasos: t.paradas.map((p, k) => ({ id: p.sistema, n: k + 1, hecha: p.hecha, pasada: p.hecha || p.curso })) })),
      gente: (E ?? []).map((t, i) => ({ id: t.id, nombre: t.nombre, e: { ...parada(color(i), '', S[i]!), t: S[i]! }, n: t.paradas.length })),
    })
  }
  const V = visitasDelMapa(ahora, papel), puestas = V?.L.filter((v) => v.dia !== null).length ?? 0, sin = V?.falta ? '—' : (V?.L.length ?? 0) - puestas, dia = hoja(String(V?.L.find((v) => v.n !== null)?.n ?? 15), false), espera = hoja('?', true)
  L.push({
    id: 'visitas', nombre: 'Visitas', dibujo: [dia], n: V && (V.falta && !V.L.length ? null : V.L.length), leyenda: V ? [{ e: dia, t: `${puestas} con fecha` }, { e: espera, t: sin === 1 ? '1 espera fecha' : `${sin} esperan fecha` }] : undefined, de: false,
    marcas: { id: 'visitas', lado: 'se', varias: (n) => `${n} visitas`, pinta: hoja, M: (V?.L ?? []).map((v) => ({ id: v.sistema, t: v.n === null ? '?' : String(v.n), hueca: v.dia === null, dice: v.dia === null ? 'espera fecha de visita' : `visita ${cuando(v.dia)}` })) },
  })
  const A = sinLuzAhora(ahora)
  L.push({
    id: 'sinluz', nombre: 'Sin red eléctrica', dibujo: [apagon('')], n: A && A.length, dice: 'Según nuestros sistemas', de: false,
    marcas: { id: 'sinluz', lado: 'no', halo: 'var(--fallaViva)', varias: (n) => `${n} sin red eléctrica`, pinta: apagon, M: (A ?? []).map((q) => ({ id: q.sistema, t: cuantoLleva(q.horas), dice: `sin red eléctrica${q.horas === null ? '' : ` hace ${cuantoLleva(q.horas)}`}` })) },
  })
  return L
}

// ── Lo que se eligió ──
/** Solo lo que se tocó: lo demás sigue como sale de fábrica. `sin`: los técnicos apagados, así uno nuevo sale. */
export interface Gusto { v: Partial<Record<IdCapa, boolean>>; sin: string[] }
/** En este aparato y de esta cuenta: lo de otra persona no se le pone a nadie. */
const clave = (papel: string) => `mapa-capas-${papel}-${yoId()}`
export function gustoDe(papel: string): Gusto {
  try { const g = JSON.parse(lee(clave(papel)) ?? 'null') as Partial<Gusto> | null; return { v: g?.v && typeof g.v === 'object' ? g.v : {}, sin: Array.isArray(g?.sin) ? g.sin : [] } } catch { return { v: {}, sin: [] } }
}
export const guardaGusto = (papel: string, g: Gusto) => escribe(clave(papel), JSON.stringify(g))
/** Una sin nada que enseñar sale apagada, pero no se olvida lo que se eligió. */
export const encendida = (c: CapaMapa, g: Gusto) => c.n !== 0 && (g.v[c.id] ?? c.de)
/** Lo que se le da al mapa. Cada capa mira solo su interruptor. */
export function encimaDe(C: CapaMapa[], g: Gusto): Encima {
  const V = C.filter((c) => encendida(c, g))
  return { sistemas: V.some((c) => c.id === 'sistemas'), rutas: V.flatMap((c) => c.rutas ?? []).filter((r) => !g.sin.includes(r.id)), marcas: V.flatMap((c) => c.marcas ?? []) }
}
