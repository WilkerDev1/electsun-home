/** «Algo va mal»: el botón, si su hoja está abierta (`pantallas/problemas/Contar.tsx`) y la foto lista para mandar. */
import { useSyncExternalStore } from 'react'
import { BotonIcono } from './base'

/** `roto`: se abre desde la pantalla que se rompió. */
export type Como = 'menu' | 'roto'
let abierto: Como | null = null
const oyen = new Set<() => void>()
const pon = (a: Como | null) => { abierto = a; oyen.forEach((f) => f()) }
export const abreProblema = (como: Como = 'menu') => pon(como)
export const cierraProblema = () => pon(null)
export const useProblemaAbierto = () => useSyncExternalStore((f) => { oyen.add(f); return () => { oyen.delete(f) } }, () => abierto)
/** Para las cabeceras sin menú. */
export const BotonProblema = () => <BotonIcono n="chat" nombre="Reportar problema" onClick={() => abreProblema()} />

/** La foto o captura, de 1600 px como mucho y en JPEG: cabe en el aparato y sube con poca señal. Nulo: no es una imagen que se pueda leer. */
export async function encoge(archivo: Blob): Promise<Blob | null> {
  try {
    const i = await createImageBitmap(archivo), k = Math.min(1, 1600 / Math.max(i.width, i.height))
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(i.width * k)); c.height = Math.max(1, Math.round(i.height * k))
    const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height); i.close()
    return await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.82))
  } catch { return null }
}
