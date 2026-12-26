import { existsSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import type { Perfil } from '@electsun/contratos'
import type { AjustesPuerto } from '@electsun/modbus'
import { guardarJson, leerJson, type Opciones } from './conexion.ts'
import type { Oido } from './escuchar.ts'

export type Veredicto = 'silencio' | 'ocupado' | 'ruido'
export interface Escucha { destino: string; ts: string; segundos: number; ajustes: AjustesPuerto | null; veredicto: Veredicto }
const archivoEscucha = (o: Opciones) => join(o.carpeta, 'escucha.json')
export const veredicto = (r: Oido): Veredicto => (r.tramas ? 'ocupado' : r.bytes >= 8 ? 'ruido' : 'silencio')
/** El atajo de udev y el puerto al que apunta son el mismo cable. */
const cable = (destino: string) => { try { return realpathSync(destino) } catch { return destino } }
export const anotarEscucha = (o: Opciones, e: Escucha) => guardarJson(archivoEscucha(o), { ...e, destino: cable(e.destino) })

/** Menos no basta: un módulo Wi-Fi puede pasar un rato callado entre pregunta y pregunta. */
export const MINIMO_ESCUCHA = 60
const CADUCA = 2 * 3600_000
/** La última vez que se escuchó este cable, si fue hace poco. */
export function ultimaEscucha(o: Opciones, destino: string, ahora = Date.now()): Escucha | null {
  const e = existsSync(archivoEscucha(o)) ? leerJson<Escucha>(archivoEscucha(o)) : null
  return e && cable(e.destino) === cable(destino) && ahora - Date.parse(e.ts) <= CADUCA ? e : null
}
export const HABLA_OTRO = 'En este cable hay alguien hablando: aquí solo se escucha. Preguntar a la vez que él mezcla las respuestas.'

/** Por qué todavía no se puede preguntar por este cable, o null si ya se escuchó y estaba callado. */
export function faltaEscuchar(o: Opciones, destino: string, perfil: Perfil): string | null {
  const orden = `Primero: pnpm lab escuchar --perfil ${perfil.id}`
  const e = ultimaEscucha(o, destino)
  if (!e) return `Todavía no se ha escuchado este cable. ${orden}`
  if (e.veredicto === 'ocupado') return HABLA_OTRO
  if (e.veredicto === 'ruido' && !o.preguntar) return 'En este cable hay señal que no se entiende. Revisa A y B y vuelve a escuchar. Si sigue igual y decides preguntar, añade --preguntar.'
  return e.segundos < MINIMO_ESCUCHA ? `Se escuchó solo ${e.segundos} s. ${orden}` : null
}

