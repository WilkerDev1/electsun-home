/**
 * Las funciones en prueba (`@electsun/contratos`, `funciones.ts`): cuáles están apagadas y los interruptores de Ajustes. Las pantallas
 * preguntan aquí antes de enseñar algo de una; la API ya no manda sus datos. Lo último sabido se recuerda en el aparato, para que sin
 * señal se vea igual. Sin haber preguntado nunca, apagadas: así vienen.
 */
import { encendida as deRegistro, paginaApagada as pagina, tarjetaApagada as tarjeta, EN_PRUEBA, type Api, type Funcion } from '@electsun/contratos'
import { leer, mandar, recibir, refrescar } from '../fuentes/real/tienda.ts'
import preguntas from '../../../../docs/preguntas-jefe.md?raw'
import { preguntasDe as deTabla } from '../ui/preguntas.ts'

export type { Funcion }
const CLAVE = 'electsun.funciones'
let sabidas: readonly Funcion[] = (() => {
  try { const v = JSON.parse(localStorage.getItem(CLAVE) ?? 'null') as unknown; if (Array.isArray(v)) return v as Funcion[] } catch { /* sin memoria: como vienen */ }
  return EN_PRUEBA.map((f) => f.id)
})()

export function apagadas(): readonly Funcion[] {
  const v = leer('funciones', {}, 10_000)?.apagadas
  if (v && v.join() !== sabidas.join()) {
    sabidas = v
    try { localStorage.setItem(CLAVE, JSON.stringify(v)) } catch { /* sin sitio */ }
    // Cambió: lo que se ve se pide otra vez, que la API ya contesta distinto.
    queueMicrotask(refrescar)
  }
  return sabidas
}
/** ¿Lo dijo ya el servidor (o su copia)? Antes de saberlo no se echa a nadie de una pantalla. */
export const conocidas = () => leer('funciones', {}, 10_000) !== undefined
export const encendida = (f: Funcion) => deRegistro(f, apagadas())
export const paginaApagada = (id: string) => pagina(id, apagadas())
export const tarjetaApagada = (id: string) => tarjeta(id, apagadas())

export interface Interruptor extends Api.AjusteFuncion { preguntas: string[] }
/** Solo para quien da accesos; los demás reciben un 403 y no lo piden. */
export function interruptores(): Interruptor[] | undefined {
  return leer('ajustesFunciones', {}, 10_000)?.funciones.map((f) => ({ ...f, preguntas: deTabla(preguntas, f.id) }))
}
export async function cambiaFunciones(funciones: Funcion[], encendidas: boolean): Promise<void> {
  const v = await mandar('cambiarFunciones', { entrada: { funciones, encendida: encendidas } })
  recibir('ajustesFunciones', {}, v)
  recibir('funciones', {}, { apagadas: v.funciones.filter((f) => !f.encendida).map((f) => f.id) })
}
