/** Cómo se dice que un archivo no salió, desde donde sea. Lo escucha quien pinta los avisos de la app (`ui/enlaces.tsx`). */
import type { FalloArchivo } from '../nativo/puente.ts'

export type Fallo = Exclude<FalloArchivo, null>
export const DICE_FALLO: Record<Fallo, string> = {
  red: 'Hace falta señal', sesion: 'Hay que volver a entrar', no_existe: 'Ya no está', grande: 'Es demasiado grande',
  sin_visor: 'No hay con qué abrirlo', otro: 'No se pudo',
}
let oye: (f: Fallo, repite?: () => void) => void = () => {}
export const alNoSalir = (f: typeof oye) => { oye = f }
export const noSalio = (f: Fallo, repite?: () => void) => oye(f, repite)
