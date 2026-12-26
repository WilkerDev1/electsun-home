import type { Perfil } from '@electsun/contratos'
import { detalle } from '../../emulador/src/detalle.ts'
import type { Imagen } from '../../emulador/src/imagen.ts'
import type { Operacion } from '../../emulador/src/operacion.ts'
import type { Detalle } from '../src/datos'

/** Lo que la consola recibe de una planta, sin levantar su puerto. */
export const verDetalle = (operacion: Operacion, imagen: Imagen, perfil: Perfil): Detalle =>
  detalle({ operacion, imagen, perfil, puerto: null, lector: { activo: false }, link: null, salida: null, cambiandoA: null, equipos: { inversor: {}, bateria: null, paneles: [] } } as unknown as Parameters<typeof detalle>[0])
