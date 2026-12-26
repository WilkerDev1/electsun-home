/**
 * Lo que este aparato recuerda de cada visita, por persona: por dónde iba y de qué puesto cuelga cada cosa. No hay trabajo aquí: todo lo anotado va por la cola.
 * Lo de antes de la API 13 (averías sueltas con sus fotos, cambios fuera del catálogo) se pasa a la cola la primera vez que se abre.
 */
import type { Trazo } from '../../lapiz.ts'
import type { Trabajo } from '../../datos/visita.ts'
import { almacen } from './almacen.ts'
import { escribir } from './copias.ts'

export interface FotoSuelta { id: string; campo: string; rotulo: string; tomada: number }
type Extra = Pick<Trabajo, 'abiertoMs' | 'paso' | 'hallazgos' | 'cambios'>
export interface Libreta extends Partial<Extra> {
  /** Lo marcado encima de esas fotos. */
  marcas?: Record<string, Trazo[]>
  /** Las fotos de las averías sueltas esperan a que la avería suba, al enviar. */
  fotos?: FotoSuelta[]
  /** A qué puesto pertenece una foto que no es de ninguna pregunta. */
  campos?: Record<string, string>
  /** De qué puesto cuelga una avería suelta: el servidor sabe el equipo, no el puesto. */
  puestos?: Record<string, string>
  /** El identificador del servidor → el que le puso el aparato. */
  nombres?: Record<string, string>
  /** Con qué nombre la tiene el servidor, si lo de aquí se guardó en una visita aparte. */
  alla?: string
  /** La oficina la canceló o se la dio a otro mientras se hacía. Se dice hasta que se da por leído. */
  llego?: { porque: 'cancelada' | 'reasignada'; motivo: string | null; visto?: boolean }
  /** Cuándo se envió. A las dos semanas se tira. */
  enviada?: number
}
const CLAVE = 'electsun.libreta', DIAS = 14
type Todas = Record<string, Record<string, Libreta>>
const hay = () => typeof localStorage !== 'undefined'
let T: Todas = {}, leido = false, mal = false
function carga() {
  if (leido) return; leido = true; if (!hay()) return
  try { T = JSON.parse(localStorage.getItem(CLAVE) ?? '{}') as Todas } catch { return }
  const tope = Date.now() - DIAS * 864e5
  for (const yo of Object.keys(T)) for (const [id, L] of Object.entries(T[yo]!)) if (L.enviada && L.enviada < tope) delete T[yo]![id]
}
/** Lo que no cabe en el aparato se dice: está solo en la memoria. */
export const libretaSinDisco = () => mal
const guarda = () => { if (hay()) void escribir(CLAVE, JSON.stringify(T)).then(() => { mal = false }, () => { mal = true }) }
export const libretaDe = (yo: string, id: string): Libreta => { carga(); return T[yo]?.[id] ?? {} }
export const libretasDe = (yo: string): Record<string, Libreta> => { carga(); return T[yo] ?? {} }
export function anota(yo: string, id: string, f: (l: Libreta) => Libreta) { carga(); T = { ...T, [yo]: { ...T[yo], [id]: f(T[yo]?.[id] ?? {}) } }; guarda() }
/** Las fotos que solo están aquí, de cualquiera: al cambiar de cuenta no se tiran. */
export const fotosDeLibreta = () => { carga(); return Object.values(T).flatMap((q) => Object.values(q).flatMap((l) => (l.enviada ? [] : (l.fotos ?? []).map((f) => f.id)))) }

// ── Las imágenes ──
/** La dirección de una foto guardada en el aparato no sobrevive a recargar: se rehace la primera vez que se pide. */
const urls = new Map<string, string>(), pedidas = new Set<string>()
export const ponUrl = (id: string, url: string) => { urls.set(id, url) }
export function urlDe(id: string, otra: string, avisa: () => void): string {
  const u = urls.get(id); if (u) return u
  if (!pedidas.has(id) && typeof indexedDB !== 'undefined') { pedidas.add(id); void almacen.leer(id, '').then((v) => { if (v) { urls.set(id, v); avisa() } }).catch(() => {}) }
  return otra
}
