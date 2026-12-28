/**
 * Lo que este aparato recuerda de cada visita, por persona: por dónde iba y de qué puesto cuelga cada cosa. No hay trabajo aquí: todo lo anotado va por la cola.
 * Lo de antes de la API 13 (averías sueltas con sus fotos, cambios fuera del catálogo) se pasa a la cola la primera vez que se abre.
 */
import type { Trazo } from '../../lapiz.ts'
import type { Trabajo } from '../../datos/visita.ts'
import type { Api } from '@electsun/contratos'
import { almacen } from './almacen.ts'
import type { Pendiente } from './cola.ts'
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
let T: Todas = {}, leido = false
/** Las que no se pudieron escribir: de esas vale lo de la memoria, no lo del disco. */
const sinEscribir = new Set<string>()
/** Lo escrito, con lo de aquí que no llegó a escribirse. Otra pestaña puede haber anotado otra visita. */
function relee(): Todas {
  let D: Todas; try { D = JSON.parse(localStorage.getItem(CLAVE) ?? '{}') as Todas } catch { return T }
  for (const k of sinEscribir) { const [yo, id] = k.split('|') as [string, string], L = T[yo]?.[id]; if (L) D = { ...D, [yo]: { ...D[yo], [id]: L } } }
  return D
}
function carga() {
  if (leido) return; leido = true; if (!hay()) return
  T = relee()
  if (typeof addEventListener === 'function') addEventListener('storage', (e) => { if (e.key === CLAVE) T = relee() })
  const tope = Date.now() - DIAS * 864e5
  for (const yo of Object.keys(T)) for (const [id, L] of Object.entries(T[yo]!)) if (L.enviada && L.enviada < tope) delete T[yo]![id]
}
/** Lo que no cabe en el aparato se dice: está solo en la memoria. */
export const libretaSinDisco = () => sinEscribir.size > 0
const guarda = (de: string) => { if (!hay()) return; const antes = [...sinEscribir]; sinEscribir.add(de); void escribir(CLAVE, JSON.stringify(T)).then(() => { for (const k of [...antes, de]) sinEscribir.delete(k) }, () => {}) }
export const libretaDe = (yo: string, id: string): Libreta => { carga(); return T[yo]?.[id] ?? {} }
/** Cómo se llama en el servidor una foto hecha en este aparato. */
export const allaDe = (yo: string | null, id: string) => { const N = Object.entries(yo ? (libretaDe(yo, id).nombres ?? {}) : {}); return (f: string) => N.find(([, c]) => c === f)?.[0] ?? f }
export const libretasDe = (yo: string): Record<string, Libreta> => { carga(); return T[yo] ?? {} }
export function anota(yo: string, id: string, f: (l: Libreta) => Libreta) { carga(); if (hay()) T = relee(); T = { ...T, [yo]: { ...T[yo], [id]: f(T[yo]?.[id] ?? {}) } }; guarda(`${yo}|${id}`) }
/** Las fotos que solo están aquí, de cualquiera: al cambiar de cuenta no se tiran. */
export const fotosDeLibreta = () => { carga(); return Object.values(T).flatMap((q) => Object.values(q).flatMap((l) => (l.enviada ? [] : (l.fotos ?? []).map((f) => f.id)))) }

/** Lo que hay que recordar de algo que acaba de entrar en el servidor. Pasa igual con la app abierta que con ella cerrada (`fondo.ts`). `r`: lo que contestó. */
export function anotaSubido(yo: string, p: Pendiente, r: unknown) {
  const id = p.visitaId
  switch (p.tipo) {
    case 'foto': { const f = r as Api.Foto; anota(yo, id, (l) => ({ ...l, nombres: { ...l.nombres, [f.id]: p.foto.clienteId } })); break }
    case 'hallazgo': { const h = r as Api.Hallazgo; if (h.id !== p.hallazgo.clienteId) anota(yo, id, (l) => ({ ...l, puestos: { ...l.puestos, [h.id]: l.puestos?.[p.hallazgo.clienteId] ?? '' } })); break }
    // Lo que contesta la visita entera.
    case 'respuestas': case 'cambios': case 'cambio': case 'quitarCambio': case 'empezar': case 'preparar': case 'enviar': {
      if (r) {
        const v = r as Api.Visita, q = v.llego
        // Lo suyo puede haberse guardado en otra visita: aquí sigue llamándose igual, y el servidor entiende los dos nombres.
        if (v.id !== id || (q && !libretaDe(yo, id).llego)) anota(yo, id, (l) => ({ ...l, ...(v.id !== id ? { alla: v.id } : {}), ...(q ? { llego: l.llego ?? { porque: q.porque, motivo: q.motivo } } : {}) }))
      }
      if (p.tipo === 'enviar') anota(yo, id, (l) => ({ ...l, enviada: Date.now() }))
    }
  }
}

// ── Las imágenes ──
/** La dirección de una foto guardada en el aparato no sobrevive a recargar: se rehace la primera vez que se pide. */
const urls = new Map<string, string>(), pedidas = new Set<string>()
export const ponUrl = (id: string, url: string) => { urls.set(id, url) }
export function urlDe(id: string, otra: string, avisa: () => void): string {
  const u = urls.get(id); if (u) return u
  if (!pedidas.has(id) && typeof indexedDB !== 'undefined') { pedidas.add(id); void almacen.leer(id, '').then((v) => { if (v) { urls.set(id, v); avisa() } }).catch(() => {}) }
  return otra
}
