import type { Perfil } from '@electsun/contratos'
import type { Trafico } from '../../../emulador/src/puerto.ts'
import { lecturasDe, type Lectura } from './trama'

/** Una pregunta y lo que pasó con ella. */
export interface Intercambio {
  n: number
  pide: Trafico
  responde: Trafico | null
  /** Milisegundos entre una y otra. */
  ms: number | null
  /** Mismos registros, misma pregunta: sirve para seguirla en el tiempo. */
  bloque: string
  lecturas: Lectura[]
  /** Claves que no valían lo mismo la vez anterior. */
  cambios: ReadonlySet<string>
}
export interface Cinta { n: number; lista: readonly Intercambio[]; previos: ReadonlyMap<string, string> }
export const CINTA_VACIA: Cinta = { n: 0, lista: [], previos: new Map() }
/** Lo que se guarda para mirar atrás. */
export const LARGO = 60
const NADA: ReadonlySet<string> = new Set()
export const huellaDe = (l: Lectura) => `${l.valor}|${l.significa.join()}`

/** Va cosiendo las tramas según pasan por el puerto. */
export function anotar(c: Cinta, tramas: readonly Trafico[], perfil: Perfil | null): Cinta {
  let { n } = c
  const lista = [...c.lista], previos = new Map(c.previos)
  for (const t of tramas) {
    if (t.sentido === 'rx') {
      lista.unshift({ n: ++n, pide: t, responde: null, ms: null, bloque: `${t.funcion}:${t.direccion}+${t.cantidad}`, lecturas: [], cambios: NADA })
      continue
    }
    const abierto = lista[0]
    if (!abierto || abierto.responde) continue // empezó antes de que se mirara
    const lecturas = perfil ? lecturasDe(abierto.pide, t, perfil) : []
    const cambios = new Set<string>()
    for (const l of lecturas) { const h = huellaDe(l), antes = previos.get(l.clave); if (antes !== undefined && antes !== h) cambios.add(l.clave); previos.set(l.clave, h) }
    lista[0] = { ...abierto, responde: t, ms: Math.max(0, Date.parse(t.ts) - Date.parse(abierto.pide.ts)), lecturas, cambios }
  }
  return { n, lista: lista.slice(0, LARGO), previos }
}
