/** La maqueta las enseña todas, y sin interruptores. */
import type { Interruptor, Funcion } from '../../../datos/funciones.ts'

export type { Funcion, Interruptor }
export const apagadas = (): readonly Funcion[] => []
export const conocidas = () => true
export const encendida = (_: Funcion) => true
export const paginaApagada = (_: string) => false
export const tarjetaApagada = (_: string) => false
export const interruptores = (): Interruptor[] | undefined => undefined
export async function cambiaFunciones(_: Funcion[], __: boolean): Promise<void> {}
