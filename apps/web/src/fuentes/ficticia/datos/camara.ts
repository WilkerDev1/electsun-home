/** El gemelo ficticio de `src/datos/camara.ts`: el prototipo dibuja una imagen de ejemplo en vez de abrir la cámara. */
import type { CamaraV } from '../../../datos/camara.ts'
export const CAMARA = false
const NADA: CamaraV = { video: { current: null }, estado: 'abriendo', linterna: false, luz: () => {}, toma: () => Promise.resolve(null), deArchivo: () => Promise.resolve(null) }
export const useCamara = () => NADA
export const useEscaner = (_hecho: (serie: string) => void, _largo?: number, _soloQr?: boolean) => ({ video: NADA.video, estado: 'abriendo' as const })
export const deArchivo = (f: File): Promise<string | null> => Promise.resolve(URL.createObjectURL(f))
export const qrDeFoto = (_f: File): Promise<string | null> => Promise.resolve(null)
