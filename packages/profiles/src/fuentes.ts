import { readFileSync } from 'node:fs'

/**
 * De dónde salió cada registro y con qué permiso. De lo que no es nuestro se tomaron hechos (qué hay en cada dirección), no código ni tablas:
 * por eso puede salir aquí un proyecto GPL. La licencia es la anotada en `docs/investigacion`; nula, no tiene o no la dice.
 */
export interface Fuente {
  /** Vale para todo lo que empiece así. */
  empieza: string
  nombre: string
  clase: 'propio' | 'fabricante' | 'abierto' | 'foro'
  licencia: string | null
  /** El documento lleva esa marca: se señala, y no sale de aquí. */
  confidencial?: true
}
export const FUENTES = JSON.parse(readFileSync(new URL('../fuentes.json', import.meta.url), 'utf8')) as readonly Fuente[]
export const fuenteDe = (f: string): Fuente | undefined => FUENTES.find((x) => f.startsWith(x.empieza))

/** Qué cambió en cada versión de un perfil, de la más nueva a la más vieja. Lo cuenta `historia.ts`; la primera no tiene con qué compararse. */
export interface Version { version: string; fecha: string; registros: number; nuevos: string[]; quitados: string[]; cambiados: string[]; /** Vistos por primera vez en un equipo real. */ vistos: string[] }
export const HISTORIA = JSON.parse(readFileSync(new URL('../historia.json', import.meta.url), 'utf8')) as Readonly<Record<string, readonly Version[]>>
