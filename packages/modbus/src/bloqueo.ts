import { FUNCIONES_LECTURA } from '@electsun/contratos'
import { crcCorrecto, hex, leerPeticion, type Dialecto, type Funcion } from './trama.ts'
import { exigirPermitido, type Pariente } from './vedados.ts'

export class EscrituraBloqueada extends Error {
  override name = 'EscrituraBloqueada'
}

/**
 * Una petición Modbus TCP que, vista por un equipo RTU detrás de una pasarela transparente, contendría otra cosa que una lectura.
 * Depende solo del número de transacción y del contenido: el Maestro salta los que caen aquí.
 */
export function ambigua(trama: Uint8Array): boolean {
  for (let i = 0; i < trama.length - 3; i++) {
    for (let fin = i + 4; fin <= trama.length; fin++) {
      const t = trama.subarray(i, fin)
      if (crcCorrecto(t) && !FUNCIONES_LECTURA.includes(t[1] as Funcion)) return true
    }
  }
  return false
}

/**
 * Última puerta antes del cable. Solo deja salir UNA petición de lectura (03 o 04), exacta y dirigida a un equipo concreto.
 * Se comprueba lo que se permite, no lo que se prohíbe: cualquier otra cosa, conocida o no, se queda aquí.
 * No tiene opción para apagarse, a propósito.
 *
 * El ID 0 es difusión en Modbus estándar y no sale nunca. En la trama propia de Luxpower el 0 no es difusión, sino
 * «al equipo que esté en este cable»: el fabricante pregunta así, y ahí se admite, solo con 03 y 04.
 *
 * Tampoco sale una lectura que roce una zona vedada (`vedados.ts`). Aquí solo hay bytes: las que son de una sola familia las para el
 * Maestro, que sabe con quién habla, o quien diga aquí de qué `familia` es.
 */
export function exigirLectura(trama: Uint8Array, dialectos: readonly Dialecto[], familia: Pariente = null): void {
  for (const d of dialectos) {
    const p = leerPeticion(trama, d)
    if (p && p.id <= 247 && (p.id !== 0 || d === 'lux') && (d !== 'tcp' || !ambigua(trama))) return exigirPermitido(p, familia)
  }
  throw new EscrituraBloqueada(`Bloqueado: solo se permiten lecturas 03 y 04 dirigidas a un equipo. Trama: ${hex(trama)}`)
}
