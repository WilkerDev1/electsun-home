import { hex, leerPeticion, type Dialecto } from './trama.ts'

export class EscrituraBloqueada extends Error {
  override name = 'EscrituraBloqueada'
}

/**
 * Última puerta antes del cable. Solo deja salir UNA petición de lectura (03 o 04), exacta y dirigida a un equipo concreto.
 * Se comprueba lo que se permite, no lo que se prohíbe: cualquier otra cosa, conocida o no, se queda aquí.
 * No tiene opción para apagarse, a propósito.
 *
 * El ID 0 es difusión en Modbus estándar y no sale nunca. En la trama propia de Luxpower el 0 no es difusión, sino
 * «al equipo que esté en este cable»: el fabricante pregunta así, y ahí se admite, solo con 03 y 04.
 */
export function exigirLectura(trama: Uint8Array, dialectos: readonly Dialecto[]): void {
  for (const d of dialectos) {
    const p = leerPeticion(trama, d)
    if (p && p.id <= 247 && (p.id !== 0 || d === 'lux')) return
  }
  throw new EscrituraBloqueada(`Bloqueado: solo se permiten lecturas 03 y 04 dirigidas a un equipo. Trama: ${hex(trama)}`)
}
