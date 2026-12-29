/**
 * Qué llega de cada sistema según lo elegido, con la misma cuenta del servidor (`apps/api/src/avisos/decidir.ts`; las compara
 * `pruebas/avisos.test.ts`). Hace falta aquí para enseñar un grupo antes de guardarlo y lo cambiado sin señal. Sin React ni datos.
 */
import type { AvisosDeSistema, Criterio, Grupo, MisAvisos, Modo, Nivel, Noche, Regla, SistemaAvisa, Tema } from '../datos/avisos.ts'
import type { NombreIcono } from '../iconos'

export const NIVELES: [Nivel, string, NombreIcono][] = [['todo', 'Todo', 'suena'], ['importante', 'Importante', 'campana'], ['grave', 'Solo grave', 'alerta'], ['nada', 'Nada', 'campanano']]
export const NIVEL = Object.fromEntries(NIVELES.map(([k, t, n]) => [k, { t, n }])) as Record<Nivel, { t: string; n: NombreIcono }>
export const MODOS: [Modo, string, NombreIcono][] = [['suena', 'Suena', 'suena'], ['calla', 'Sin sonido', 'campanacalla'], ['no', 'No llega', 'campanano']]
export const MODO = Object.fromEntries(MODOS.map(([k, t, n]) => [k, { t, n }])) as Record<Modo, { t: string; n: NombreIcono }>
export const TEMA: Record<Tema, { t: string; n: NombreIcono }> = {
  fallas: { t: 'Fallas graves', n: 'alerta' }, apagones: { t: 'Apagones', n: 'sinluz' }, bateria: { t: 'Batería baja', n: 'bateria' }, conexion: { t: 'Sin datos', n: 'sindatos' }, otros: { t: 'Avisos menores', n: 'termometro' },
  visitas: { t: 'Visitas', n: 'visita' }, cotizaciones: { t: 'Cotizaciones', n: 'factura' }, solicitudes: { t: 'Solicitudes', n: 'ayuda' },
}
export const TIPOS: { v: SistemaAvisa['tipo']; t: string }[] = [{ v: 'hibrido', t: 'Híbridos' }, { v: 'inyeccion', t: 'De red' }, { v: 'aislado', t: 'Aislados' }]
/** Lo del trabajo no es de ningún sistema: se elige en lo general. */
export const esDeTrabajo = (t: Tema) => t === 'visitas' || t === 'cotizaciones' || t === 'solicitudes'

const CUANTO: Record<Modo, number> = { no: 0, calla: 1, suena: 2 }
/** Los niveles son los que manda el servidor: aquí no se repite su tabla. */
const deNivel = (A: MisAvisos, n: Nivel, t: Tema): Modo => A.niveles[n][t] ?? 'no'
export const modoDe = (A: MisAvisos, r: Regla, t: Tema): Modo => r.cambios[t] ?? deNivel(A, r.nivel, t)
export const temasDe = (A: MisAvisos, general: boolean): Tema[] => A.temas.map((q) => q.tema).filter((t) => general || !esDeTrabajo(t))
/** Los temas que se apartan de su nivel. */
export const apartados = (A: MisAvisos, r: Regla, general = false): Tema[] => temasDe(A, general).filter((t) => modoDe(A, r, t) !== deNivel(A, r.nivel, t))
/** Con un modo distinto en un tema; si es el de su nivel, deja de estar apartado. */
export function conModo(A: MisAvisos, r: Regla, t: Tema, m: Modo): Regla {
  const { [t]: _, ...cambios } = r.cambios
  return { ...r, cambios: deNivel(A, r.nivel, t) === m ? cambios : { ...cambios, [t]: m } }
}
/** Otro nivel es ese nivel entero. Lo del trabajo se queda: no depende de él, salvo en «Nada». */
export const conNivel = (r: Regla, nivel: Nivel): Regla => ({ ...r, nivel, cambios: nivel === 'nada' ? {} : Object.fromEntries(Object.entries(r.cambios).filter(([t]) => esDeTrabajo(t as Tema))) })
/** Las fallas avisan menos que antes. El servidor pide decirlo dos veces. `antes` nula: sonaban. */
export const callaFallas = (A: MisAvisos, r: Regla, antes: Regla | null) => CUANTO[modoDe(A, r, 'fallas')] < CUANTO[antes ? modoDe(A, antes, 'fallas') : 'suena']

export const recoge = (c: Criterio, s: SistemaAvisa) => (c.de === 'lista' ? c.sistemas.includes(s.id)
  : (c.tipo === undefined || c.tipo === s.tipo) && (c.provincia === undefined || c.provincia === s.provincia) && (c.tecnicoId === undefined || c.tecnicoId === s.tecnico))
export function decide(A: MisAvisos, s: SistemaAvisa): AvisosDeSistema {
  const propia = A.sistemas.find((q) => q.sistemaId === s.id)?.regla ?? null, mio = A.mios.sistemas.some((q) => q.id === s.id), G = A.grupos.filter((g) => recoge(g.criterio, s))
  const [de, R]: [AvisosDeSistema['de'], Regla[]] = propia ? ['sistema', [propia]] : mio ? ['mios', [A.mios.regla]] : G.length ? ['grupo', G.map((g) => g.regla)] : ['general', [A.general]]
  const mas = (t: Tema) => R.map((r) => modoDe(A, r, t)).reduce((a, b) => (CUANTO[b] > CUANTO[a] ? b : a))
  return { mio, propia, de, grupos: G.map(({ id, nombre }) => ({ id, nombre })), modos: Object.fromEntries(temasDe(A, true).map((t) => [t, esDeTrabajo(t) ? modoDe(A, A.general, t) : mas(t)])), noche: !A.noche || R.some((r) => r.noche) }
}

/** Un cambio de los que se guardan. `seguro`: ya dijo que sí a callar las fallas. */
export type Cambio = { seguro?: boolean } & (
  | { que: 'general'; d: { general?: Regla; mios?: Regla; noche?: Noche | null; pausa?: string | null } }
  | { que: 'sistema'; id: string; nombre: string; d: { regla?: Regla | null; mio?: boolean } }
  /** `d` nulo lo borra. */
  | { que: 'grupo'; id: string; nuevo?: boolean; d: { nombre: string; criterio: Criterio; regla: Regla } | null })

const porNombre = (a: { nombre: string }, b: { nombre: string }) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true })
/** Lo elegido con ese cambio encima. */
export function aplica(A: MisAvisos, c: Cambio, S: SistemaAvisa[]): MisAvisos {
  if (c.que === 'general') return { ...A, ...(c.d.general && { general: c.d.general }), ...(c.d.mios && { mios: { ...A.mios, regla: c.d.mios } }), ...(c.d.noche !== undefined && { noche: c.d.noche }), ...(c.d.pausa !== undefined && { pausa: c.d.pausa }) }
  if (c.que === 'sistema') {
    const { id, nombre, d } = c, otros = A.sistemas.filter((q) => q.sistemaId !== id), casas = A.mios.sistemas.filter((q) => q.id !== id)
    return { ...A, sistemas: d.regla === undefined ? A.sistemas : d.regla ? [...otros, { sistemaId: id, nombre, regla: d.regla }].sort(porNombre) : otros, mios: d.mio === undefined ? A.mios : { ...A.mios, sistemas: d.mio ? [...casas, { id, nombre }].sort(porNombre) : casas } }
  }
  if (!c.d) return { ...A, grupos: A.grupos.filter((g) => g.id !== c.id) }
  const g: Grupo = { ...c.d, id: c.id, cuantos: S.filter((s) => recoge(c.d!.criterio, s)).length }
  return { ...A, grupos: A.grupos.some((q) => q.id === c.id) ? A.grupos.map((q) => (q.id === c.id ? g : q)) : [...A.grupos, g] }
}
/** Dos cambios de lo mismo van en uno. Nulo: se anulan (un grupo que nació y murió sin salir de aquí). */
export function junta(a: Cambio, b: Cambio): Cambio | null {
  const seguro = a.seguro || b.seguro ? { seguro: true } : {}
  if (a.que === 'grupo' && b.que === 'grupo') return a.nuevo && !b.d ? null : { ...a, ...b, ...(a.nuevo && { nuevo: true }), ...seguro }
  return { ...a, ...b, d: { ...a.d, ...b.d }, ...seguro } as Cambio
}
export const deLoMismo = (a: Cambio, b: Cambio) => a.que === b.que && (a.que === 'general' || a.id === (b as { id: string }).id)
