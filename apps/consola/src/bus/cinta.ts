import type { Perfil } from '@electsun/contratos'
import type { Trafico } from '../../../emulador/src/puerto.ts'
import { grupoDe, type Grupo } from './grupos'
import { lecturasDe, type Lectura } from './trama'

/** Una trama tal como la cuenta el emulador o la ventana del Link, que no sabe de claves y calla con `hex` vacío. */
export type Trama = Omit<Trafico, 'claves' | 'baudios'> & { claves?: string[]; baudios?: number | null }

/** Una pregunta y lo que pasó con ella. */
export interface Intercambio {
  n: number
  pide: Trafico
  responde: Trafico | null
  /** Por qué no sirvió: silencio, ruido o la excepción del equipo. Nulo mientras se espera y cuando fue bien. */
  fallo: string | null
  /** Ya no va a llegar nada más. */
  cerrado: boolean
  /** Hora de la pregunta, y milisegundos que tardó la respuesta. */
  t: number
  ms: number | null
  /** Mismos registros, misma pregunta: sirve para seguirla en el tiempo. */
  bloque: string
  grupos: readonly Grupo[]
  lecturas: Lectura[]
  /** Claves que no valían lo mismo la vez anterior. */
  cambios: ReadonlySet<string>
}
/** Lo último que se sabe de un registro, y cómo ha ido. */
export interface Seguido { lectura: Lectura; n: number; t: number; /** Cuándo cambió por última vez. */ cambio: number; serie: readonly { n: number; t: number; v: number }[] }
/** Una zona del mapa: lo que se pide de una vez. */
export interface Zona { bloque: string; funcion: number; direccion: number; cantidad: number; veces: number; fallos: number; t: number; mal: boolean; /** Cada cuánto vuelve la misma pregunta. */ cadaMs: number | null }
export interface Cinta { n: number; lista: readonly Intercambio[]; seguidos: ReadonlyMap<string, Seguido>; zonas: ReadonlyMap<string, Zona> }
export const CINTA_VACIA: Cinta = { n: 0, lista: [], seguidos: new Map(), zonas: new Map() }
/** Lo que se guarda para mirar atrás, y los puntos de cada gráfica pequeña. */
export const LARGO = 240, SERIE = 40
const NADA: ReadonlySet<string> = new Set()
export const huellaDe = (l: Lectura) => `${l.valor}|${l.significa.join()}`
const DORMIDO = 'el inversor está apagado'
export const dormido = (i: Intercambio) => i.fallo === DORMIDO

const clavesDe = (t: Trama, perfil: Perfil | null) => t.claves ?? (perfil && t.direccion !== null && t.cantidad !== null ? perfil.registros.filter((r) => r.funcion === t.funcion && r.direccion >= t.direccion! && r.direccion + r.palabras <= t.direccion! + t.cantidad!).map((r) => r.clave) : [])

/** Va cosiendo las tramas según pasan por el puerto. */
export function anotar(c: Cinta, tramas: readonly Trama[], perfil: Perfil | null): Cinta {
  let { n } = c
  const lista = [...c.lista], seguidos = new Map(c.seguidos), zonas = new Map(c.zonas)
  const cerrar = (i: Intercambio) => {
    lista[0] = i
    const { funcion, direccion, cantidad } = i.pide
    if (dormido(i) || (funcion !== 3 && funcion !== 4) || direccion === null || cantidad === null) return
    const z = zonas.get(i.bloque)
    zonas.set(i.bloque, { bloque: i.bloque, funcion, direccion, cantidad, veces: (z?.veces ?? 0) + 1, fallos: (z?.fallos ?? 0) + (i.fallo ? 1 : 0), t: i.t, mal: i.fallo !== null, cadaMs: z ? i.t - z.t : null })
  }
  for (const x of tramas) {
    const t: Trafico = { ...x, claves: clavesDe(x, perfil), baudios: x.baudios ?? 0 }, ts = Date.parse(t.ts)
    if (t.sentido === 'rx') {
      const grupos = [...new Set(t.claves.map(grupoDe))]
      lista.unshift({ n: ++n, pide: t, responde: null, fallo: null, cerrado: false, t: ts, ms: null, bloque: `${t.funcion}:${t.direccion}+${t.cantidad}`, grupos, lecturas: [], cambios: NADA })
      if (t.nota) cerrar({ ...lista[0]!, fallo: t.nota, cerrado: true })
      continue
    }
    const abierto = lista[0]
    if (!abierto || abierto.responde || abierto.cerrado) continue // empezó antes de que se mirara
    if (!t.hex) { cerrar({ ...abierto, fallo: t.nota ?? 'silencio', cerrado: true }); continue }
    const lecturas = perfil && !t.nota ? lecturasDe(abierto.pide, t, perfil) : [], cambios = new Set<string>()
    for (const l of lecturas) {
      const s = seguidos.get(l.clave), otra = s !== undefined && huellaDe(s.lectura) !== huellaDe(l)
      if (otra) cambios.add(l.clave)
      seguidos.set(l.clave, { lectura: l, n: abierto.n, t: ts, cambio: otra ? ts : s?.cambio ?? 0, serie: typeof l.valor === 'number' ? [...(s?.serie ?? []).slice(1 - SERIE), { n: abierto.n, t: ts, v: l.valor }] : s?.serie ?? [] })
    }
    cerrar({ ...abierto, responde: t, fallo: t.nota, cerrado: true, ms: Math.max(0, ts - abierto.t), lecturas, cambios })
  }
  return { n, lista: lista.slice(0, LARGO), seguidos, zonas }
}

/** Lo que se sabía justo después de aquel intercambio: para mirar atrás con todo en su sitio. */
export function comoEn(c: Cinta, n: number): Cinta {
  if (n >= c.n) return c
  const lista = c.lista.filter((i) => i.n <= n), seguidos = new Map<string, Seguido>()
  for (const i of lista) for (const l of i.lecturas) if (!seguidos.has(l.clave)) {
    const s = c.seguidos.get(l.clave)
    seguidos.set(l.clave, { lectura: l, n: i.n, t: i.t, cambio: i.cambios.has(l.clave) ? i.t : 0, serie: (s?.serie ?? []).filter((p) => p.n <= n) })
  }
  return { ...c, n, lista, seguidos }
}

/** Cómo va el cable ahora: lo que tarda en contestar, y de cada cien preguntas cuántas salieron bien. */
export function pulso(c: Cinta, cuantos = 40): { ms: number | null; bien: number | null } {
  const u = c.lista.filter((i) => i.cerrado && !dormido(i)).slice(0, cuantos), ms = u.flatMap((i) => (i.ms === null ? [] : [i.ms])).sort((a, b) => a - b)
  return { ms: ms.length ? ms[Math.floor(ms.length / 2)]! : null, bien: u.length ? Math.round((u.filter((i) => !i.fallo).length / u.length) * 100) : null }
}
