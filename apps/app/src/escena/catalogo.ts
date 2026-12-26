// Generado por herramientas/escenas.mjs. No editar.
import type { Api } from '@electsun/contratos'
import type { Tramo } from './flujos'
import type { Punto2 } from './paquete'

export interface Edificio {
  nombre: string
  /** Carpeta del paquete, servida por la web. */
  ruta: string
  proporcion: number
  /** Altura del alero, de 0 a 1: ahí nace la curva del día. */
  alero: number
  /** Respaldo sin WebGL. */
  dia: number
  noche: number
  /** Cables a la vista, en el sentido de la app. */
  cables: Partial<Record<Tramo, readonly Punto2[]>>
}
export const EDIFICIOS: Record<Api.Escena, Edificio> = {
  casa: { nombre: 'Casa', ruta: '/escenas/prueba', proporcion: 1.3333, alero: 0.17, dia: require('../../assets/escenas/prueba-dia.webp') as number, noche: require('../../assets/escenas/prueba-noche.webp') as number, cables: {"paneles":[[0.25,0.4492],[0.25,0.651],[0.4941,0.5768],[0.502,0.5612],[0.502,0.5391]],"bateria":[[0.5078,0.5404],[0.5078,0.5807],[0.4941,0.612],[0.4883,0.6413]],"casa":[[0.5127,0.5716],[0.5996,0.5508],[0.6201,0.543],[0.6299,0.5306],[0.6309,0.5176]],"calle":[[0.6494,0.4766],[0.6885,0.4635],[0.6963,0.4831],[0.6963,0.6745]]} },
  villa: { nombre: 'Villa', ruta: '/escenas/prueba', proporcion: 1.3333, alero: 0.17, dia: require('../../assets/escenas/prueba-dia.webp') as number, noche: require('../../assets/escenas/prueba-noche.webp') as number, cables: {"paneles":[[0.25,0.4492],[0.25,0.651],[0.4941,0.5768],[0.502,0.5612],[0.502,0.5391]],"bateria":[[0.5078,0.5404],[0.5078,0.5807],[0.4941,0.612],[0.4883,0.6413]],"casa":[[0.5127,0.5716],[0.5996,0.5508],[0.6201,0.543],[0.6299,0.5306],[0.6309,0.5176]],"calle":[[0.6494,0.4766],[0.6885,0.4635],[0.6963,0.4831],[0.6963,0.6745]]} },
  edificio: { nombre: 'Edificio', ruta: '/escenas/prueba', proporcion: 1.3333, alero: 0.17, dia: require('../../assets/escenas/prueba-dia.webp') as number, noche: require('../../assets/escenas/prueba-noche.webp') as number, cables: {"paneles":[[0.25,0.4492],[0.25,0.651],[0.4941,0.5768],[0.502,0.5612],[0.502,0.5391]],"bateria":[[0.5078,0.5404],[0.5078,0.5807],[0.4941,0.612],[0.4883,0.6413]],"casa":[[0.5127,0.5716],[0.5996,0.5508],[0.6201,0.543],[0.6299,0.5306],[0.6309,0.5176]],"calle":[[0.6494,0.4766],[0.6885,0.4635],[0.6963,0.4831],[0.6963,0.6745]]} },
  comercio: { nombre: 'Comercio', ruta: '/escenas/prueba', proporcion: 1.3333, alero: 0.17, dia: require('../../assets/escenas/prueba-dia.webp') as number, noche: require('../../assets/escenas/prueba-noche.webp') as number, cables: {"paneles":[[0.25,0.4492],[0.25,0.651],[0.4941,0.5768],[0.502,0.5612],[0.502,0.5391]],"bateria":[[0.5078,0.5404],[0.5078,0.5807],[0.4941,0.612],[0.4883,0.6413]],"casa":[[0.5127,0.5716],[0.5996,0.5508],[0.6201,0.543],[0.6299,0.5306],[0.6309,0.5176]],"calle":[[0.6494,0.4766],[0.6885,0.4635],[0.6963,0.4831],[0.6963,0.6745]]} },
  fabrica: { nombre: 'Fábrica', ruta: '/escenas/prueba', proporcion: 1.3333, alero: 0.17, dia: require('../../assets/escenas/prueba-dia.webp') as number, noche: require('../../assets/escenas/prueba-noche.webp') as number, cables: {"paneles":[[0.25,0.4492],[0.25,0.651],[0.4941,0.5768],[0.502,0.5612],[0.502,0.5391]],"bateria":[[0.5078,0.5404],[0.5078,0.5807],[0.4941,0.612],[0.4883,0.6413]],"casa":[[0.5127,0.5716],[0.5996,0.5508],[0.6201,0.543],[0.6299,0.5306],[0.6309,0.5176]],"calle":[[0.6494,0.4766],[0.6885,0.4635],[0.6963,0.4831],[0.6963,0.6745]]} },
  finca: { nombre: 'Finca', ruta: '/escenas/prueba', proporcion: 1.3333, alero: 0.17, dia: require('../../assets/escenas/prueba-dia.webp') as number, noche: require('../../assets/escenas/prueba-noche.webp') as number, cables: {"paneles":[[0.25,0.4492],[0.25,0.651],[0.4941,0.5768],[0.502,0.5612],[0.502,0.5391]],"bateria":[[0.5078,0.5404],[0.5078,0.5807],[0.4941,0.612],[0.4883,0.6413]],"casa":[[0.5127,0.5716],[0.5996,0.5508],[0.6201,0.543],[0.6299,0.5306],[0.6309,0.5176]],"calle":[[0.6494,0.4766],[0.6885,0.4635],[0.6963,0.4831],[0.6963,0.6745]]} },
}
