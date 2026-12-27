/** Lo único, además de `src/datos/`, que cambia entre la app y la fuente ficticia: la hora, quién está dentro y cuándo repintar. */
import { useSyncExternalStore } from 'react'
import type { Estado } from '../datos/sistemas.ts'
import { entrarDemo, leeEntrada, oyeEntrada } from './real/entrada.ts'
import { hora, oir, red, refrescar, seguir } from './real/tienda.ts'

export type Papel = 'cliente' | 'tecnico' | 'admin'
/** Qué se está viendo. `de`: sistema de la flota, o lo elegido en una lista; `eq`: equipo. */
export interface Ver { id: string; de?: string; eq?: string }
export interface Motor {
  /** Hora de lo que se ve. Distinta en cada publicación. */
  ahora: number; papel: Papel; estado: Estado
  /** Hora del último contacto con el servidor; nula si hay conexión. */
  sinRed: number | null
}
const PAPEL = { cliente: 'cliente', tecnico: 'tecnico', administrador: 'admin' } as const
let foto: Motor | null = null, de = -1, quien: unknown = null
const lee = (): Motor => {
  const u = leeEntrada().usuario
  if (!foto || de !== hora.version || quien !== u) { de = hora.version; quien = u; foto = { ahora: hora.h, papel: PAPEL[u?.rol ?? 'tecnico'], estado: 'normal', sinRed: red.sinDesde === null ? null : hora.h } }
  return foto
}
const oye = (f: () => void) => { const a = oir(f), b = oyeEntrada(f); return () => { a(); b() } }
export const useMotor = () => useSyncExternalStore(oye, lee)
/** La hora, el papel y el estado los pone el servidor. */
export const ponerAhora = (_h: number) => {}, ponerPapel = (_p: Papel) => {}, ponerEstado = (_e: Estado) => {}
export { refrescar, seguir }
export { abrir, dejarEnlace, entrar, mirarAcceso, mirarServicio, otraCuenta, ponerClave, salir, type Entrada, type Mal } from './real/entrada.ts'
export const entrarComo = (p: Papel) => entrarDemo(p === 'admin' ? 'administrador' : p)
export const useEntrada = () => useSyncExternalStore(oyeEntrada, leeEntrada)
/** Una dirección mal copiada («%zz») no tumba la pantalla: se queda como vino y no será ninguna. */
const descifra = (t: string) => { try { return decodeURIComponent(t) } catch { return t } }
/** Las direcciones de la app: `/`, `/sistemas`, `/sistemas/<id>/<equipo>` y `/<pantalla>/<elegido>`. Se pueden compartir. */
export const verDe = (d: { pathname: string }): Ver => { const [a, de, eq] = d.pathname.split('/').filter(Boolean).map(descifra); return !a ? { id: 'inicio' } : a === 'sistemas' && de ? { id: 'sistema', de, eq } : { id: a, de, eq } }
export const dirDe = (v: Ver) => '/' + (v.id === 'inicio' ? [] : v.id === 'sistema' ? ['sistemas', v.de, v.eq] : [v.id, v.de, v.eq]).filter((q): q is string => !!q).map(encodeURIComponent).join('/')
export { alFallar, decir } from '../datos/negocio.ts'
/** Hay barra de demostración con hora y estado a elegir. */
export const demo = false
