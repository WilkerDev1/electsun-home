/**
 * «Ver como»: mirar un sistema como lo ve otro. Aquí solo se sabe si se está mirando; quién manda qué lo decide la API (la
 * cabecera `ver-como`). Mirando no se cambia nada ni se escribe nada en el aparato: lo que llega no es de quien está dentro.
 */
export type Como = 'cliente' | 'tecnico'
export interface Mirando { como: Como; sistema: string; /** Un técnico mirando como cliente: el dinero no le llega. */ sinDinero: boolean }
/** Se pone al cargar la página, por la dirección, y no cambia mientras dure: entrar y salir vuelven a cargarla. */
export let mirando: Mirando | null = null
export const ponMirando = (m: Mirando | null) => { mirando = m }

/** La dirección de un documento para abrirlo sin bajarlo; mirando ya trae su consulta. */
export const paraVer = (url: string) => `${url}${url.includes('?') ? '&' : '?'}ver=1`

export const SOLO_MIRAS = 'Solo estás mirando'
let dice: (t: string) => void = () => {}
export const alNegar = (f: (t: string) => void) => { dice = f }
/** Lo que se quiso cambiar no se hace, y se dice. Un momento después: así gana al «Guardado» que la pantalla suelte de paso. */
export const negar = () => { setTimeout(() => dice(SOLO_MIRAS), 0) }

/** Como qué puede mirar quien está dentro. Quien ya está mirando no encadena otra. */
export const puedeVerComo = (papel: 'cliente' | 'tecnico' | 'admin'): readonly Como[] => (mirando || papel === 'cliente' ? [] : papel === 'admin' ? ['cliente', 'tecnico'] : ['cliente'])
export const NOMBRE_COMO: Record<Como, string> = { cliente: 'cliente', tecnico: 'técnico' }

/** A dónde se puede ir mirando. Como cliente, sus pantallas; como técnico, la ficha de esa planta y nada más. Nulo: ahí no. */
export function encierra<V extends { id: string; de?: string }>(v: V): V | { id: 'sistema'; de: string } | null {
  if (mirando?.como !== 'tecnico') return v
  if (v.id === 'inicio') return { id: 'sistema', de: mirando.sistema }
  return ['sistema', 'taller', 'momento', 'alerta'].includes(v.id) && v.de === mirando.sistema ? v : null
}
