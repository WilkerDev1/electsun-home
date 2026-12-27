/** El prototipo no da acceso a nadie: el botón no sale. */
import type { Item } from './flota.ts'
export interface Acceso { correo: string | null; entra: boolean; puede: boolean }
export interface Enlace { url: string; vence: string }
export const accesoDe = (_x: Item): Acceso | null => null, correoVale = (_t: string) => false, mandaEnlace = (_x: Item, _q: Enlace) => {}
export const daAcceso = async (_x: Item, _correo?: string): Promise<Enlace | string> => '', copia = async (_t: string): Promise<boolean> => false
export const mensajeDe = (q: Enlace) => q.url
