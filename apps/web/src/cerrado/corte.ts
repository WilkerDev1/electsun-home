/**
 * El corte mientras nadie lo haya revisado: ni tablas, ni orden, ni esperas, ni textos. Entra al compilar en lugar de `src/datos/corte.ts` (`vite.config.ts`).
 * Exporta lo mismo, y todo contesta que no hay corte y que nada se puede tocar. `pruebas/corte-cerrado.test.ts` comprueba que las dos coinciden.
 */
import type * as De from '../datos/corte.ts'

export type { Corte, Donde, EstadoCorte, Hecho, Maniobra, PasoC, PlanCorte, Previo, Prueba, SitioId, Vivo } from '../datos/corte.ts'
export const REVISADO: typeof De.REVISADO = null
export const MANIOBRAS: De.Maniobra[] = []
export const ANTES: typeof De.ANTES = []
export const CERO: typeof De.CERO = { V: 0, A: 0 }
/** Lo que sí hace falta saber: qué preguntas se dejan para otra visita. */
export const TOCAN: ReadonlySet<string> = new Set(['terminales_ok', 'bornes_ok', 'reapriete_hecho', 'bornes_calle', 'protector', 'rs485', 'apriete', 'fusible_3', 'mc4_3'])
export const EN_VIVO = new Set(['string_voc', 'string_aislamiento', 'voc_3'])
export const tocaAlgo: typeof De.tocaAlgo = (campo) => TOCAN.has(campo)

const nada = () => [], nulo = () => null, no = () => false, vacio = () => ''
export const planDe: typeof De.planDe = nulo, stringDe: typeof De.stringDe = nulo, marca: typeof De.marca = nulo, minutosDe: typeof De.minutosDe = nulo, quedaEspera: typeof De.quedaEspera = nulo
export const sitiosDe: typeof De.sitiosDe = nada, dondes: typeof De.dondes = nada, vivoCerca: typeof De.vivoCerca = nada, pasosFicha: typeof De.pasosFicha = nada, serie: typeof De.serie = nada, conTension: typeof De.conTension = nada, pasosDelCorte: typeof De.pasosDelCorte = nada, vivosDe: typeof De.vivosDe = nada
/** Nada consta en cero. */
export const enCero: typeof De.enCero = no, probado: typeof De.probado = no, previosHechos: typeof De.previosHechos = no, esCero: typeof De.esCero = no, faltaDespues: typeof De.faltaDespues = () => true
/** Lo impide todo: sin un plan revisado no hay con qué decir que un borne se puede tocar. */
export const pide: typeof De.pide = (_c, k) => [...k.sitios], impide: typeof De.impide = (_c, k) => [...k.sitios]
export const nombreDe: typeof De.nombreDe = vacio, diceCero: typeof De.diceCero = vacio, diceTension: typeof De.diceTension = vacio, nombraVivos: typeof De.nombraVivos = vacio
export const sitioDe: typeof De.sitioDe = () => ({ corte: '', eq: '', nombre: '', en: '', puntas: '', u: 'CA', espera: false })
export const voltios: typeof De.voltios = () => ({ calle: null, bat: null, strings: [] })
export const esString = (d: De.Donde): d is `s${number}` => /^s\d/.test(d)
export const unidadDe: typeof De.unidadDe = (d) => (esString(d) ? 'A' : 'V')
export const estadoCorte: typeof De.estadoCorte = () => 'puesto', hayCorte = (_: De.EstadoCorte): _ is Exclude<De.EstadoCorte, 'puesto' | 'encendido'> => false
export const alAbrir = <T extends De.Hecho>(t: T, ..._: unknown[]): T => t, alPrevio = alAbrir, alCerrar = alAbrir, corteHecho = alAbrir
export const alProbar = <T extends De.Hecho>(t: T, _: De.Prueba): T => t, alVolver = <T extends De.Hecho>(t: T, _: string): T => t
export const mayus = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
export const lista = (N: string[]) => (N.length < 2 ? (N[0] ?? '') : `${N.slice(0, -1).join(', ')} y ${N.at(-1)}`)
