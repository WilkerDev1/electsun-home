import type { NombreSigno } from '../ui/signos'

export type Grupo = 'paneles' | 'bateria' | 'calle' | 'casa' | 'avisos' | 'inversor'
export const GRUPOS: Record<Grupo, { nombre: string; signo: NombreSigno; color: string }> = {
  paneles: { nombre: 'Paneles', signo: 'sol', color: 'var(--sol)' }, bateria: { nombre: 'Batería', signo: 'bateria', color: 'var(--bateria)' }, calle: { nombre: 'Red', signo: 'calle', color: 'var(--calle)' },
  casa: { nombre: 'Consumo', signo: 'casa', color: 'var(--casa)' }, inversor: { nombre: 'Inversor', signo: 'chip', color: 'var(--tinta2)' }, avisos: { nombre: 'Avisos', signo: 'aviso', color: 'var(--fallaViva)' },
}
export const ORDEN = Object.keys(GRUPOS) as Grupo[]
const REGLAS: [RegExp, Grupo][] = [
  [/(^|\.)(alarma|falla)s?\b/, 'avisos'], [/(^|\.)pv\d?\b/, 'paneles'], [/(^|\.)(bateria|cargaBateria|descargaBateria|cargaAC|cargaRed|descarga)\b/, 'bateria'], [/(^|\.)(red|importada|exportada)\b/, 'calle'], [/(^|\.)(carga|respaldo|generador)\b/, 'casa'],
]
/** De qué parte de la planta habla un registro. */
export const grupoDe = (clave: string): Grupo => REGLAS.find(([r]) => r.test(clave))?.[1] ?? 'inversor'
