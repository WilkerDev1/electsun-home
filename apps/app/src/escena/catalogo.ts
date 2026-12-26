// Generado por herramientas/escenas.mjs. No editar.
import type { Api } from '@electsun/contratos'
import type { Tramo } from './flujos'
import type { Punto2 } from './paquete'

/** Cajas y puntos en fracción de la imagen, con el origen arriba a la izquierda. */
export interface Edificio {
  nombre: string
  /** Si tiene su propio render. Los demás enseñan la casa y no se ofrecen en el selector. */
  listo: boolean
  /** Carpeta del paquete, servida por la web. */
  ruta: string
  proporcion: number
  /** El edificio sin jardín: [x0, y0, x1, y1]. */
  caja: readonly [number, number, number, number]
  /** Lo más alto del edificio. */
  alero: number
  /** Silueta del techo, de izquierda a derecha. */
  techo: readonly Punto2[]
  /** La pared de los equipos: a donde se acerca la vista. */
  equipos: readonly [number, number, number, number]
  /** Lo más alto de la escena, jardín incluido, por columnas. */
  copas: readonly number[]
  /** Respaldo sin WebGL y primera imagen mientras cargan las capas. */
  dia: number
  noche: number
  /** Tramos de cable a la vista, en el sentido de la app. */
  cables: Partial<Record<Tramo, readonly (readonly Punto2[])[]>>
}
type Render = Omit<Edificio, 'nombre' | 'listo'>
const casa: Render = { ruta: '/escenas/casa', proporcion: 1.2, caja: [0.147,0.335,0.905,0.9], alero: 0.335, techo: [[0.147,0.485],[0.29,0.376],[0.37,0.39],[0.448,0.336],[0.905,0.433]], equipos: [0.545,0.62,0.715,0.79], copas: [1,1,0.6592,0.6464,0.632,0.616,0.4784,0.16,0.152,0.1648,0.1296,0.1344,0.1296,0.12,0.1248,0.1968,0.3712,0.3504,0.3344,0.3392,0.3456,0.3504,0.3552,0.3616,0.3664,0.3728,0.3776,0.3824,0.2112,0.2064,0.1984,0.2,0.1792,0.1776,0.2176,0.2224,0.4304,0.5808,0.6128,1,1], dia: require('../../assets/escenas/casa-dia.webp') as number, noche: require('../../assets/escenas/casa-noche.webp') as number, cables: {"paneles":[[[0.5488,0.609],[0.5485,0.6547],[0.5484,0.6729],[0.5781,0.6815],[0.5931,0.6858],[0.5933,0.6628]]],"bateria":[[[0.5991,0.6644],[0.5988,0.6926],[0.6064,0.6972],[0.6216,0.7067],[0.6212,0.7127]]],"casa":[[[0.6058,0.6663],[0.6055,0.6894],[0.6392,0.6992],[0.6666,0.7071],[0.6675,0.6555],[0.668,0.6246]]],"calle":[[[0.6058,0.6663],[0.6055,0.6894],[0.6324,0.6972],[0.6666,0.7071],[0.6672,0.6733],[0.702,0.6832],[0.6996,0.796]]]} }
export const EDIFICIOS: Record<Api.Escena, Edificio> = {
  casa: { nombre: 'Casa', listo: true, ...casa },
  villa: { nombre: 'Villa', listo: false, ...casa },
  edificio: { nombre: 'Edificio', listo: false, ...casa },
  comercio: { nombre: 'Comercio', listo: false, ...casa },
  fabrica: { nombre: 'Fábrica', listo: false, ...casa },
  finca: { nombre: 'Finca', listo: false, ...casa },
}
