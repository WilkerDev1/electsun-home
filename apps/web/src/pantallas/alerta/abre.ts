/** La hoja de una alerta se abre igual desde cualquier sitio. Aquí solo está cuál; la pinta `Hoja.tsx`. */
import { useSyncExternalStore } from 'react'
import type { Carril } from '../../datos/alerta.ts'
import type { NombreIcono } from '../../iconos'
/** La cara de cada carril, igual en la ficha y en la línea de tiempo. */
export const ICONO_CARRIL: Record<Carril, NombreIcono> = { red: 'poste', inversor: 'inversor', bateria: 'bateria', strings: 'panel', conexion: 'link', visitas: 'llave', cambios: 'recoger', papeles: 'documento' }
export interface Cual { sistema: string; id: string }
let abierta: Cual | null = null; const oyen = new Set<() => void>()
const pon = (q: Cual | null) => { abierta = q; oyen.forEach((f) => f()) }
export const abreAlerta = (sistema: string, id: string) => pon({ sistema, id })
export const cierraAlerta = () => pon(null)
export const useAbierta = () => useSyncExternalStore((f) => { oyen.add(f); return () => { oyen.delete(f) } }, () => abierta)
