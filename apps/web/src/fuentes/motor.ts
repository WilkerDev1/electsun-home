/** Lo único, además de `src/datos/`, que cambia entre la app y la fuente ficticia: la hora, quién está dentro y cuándo repintar. */
import { useSyncExternalStore } from 'react'
import { decir } from '../datos/negocio.ts'
import type { Estado } from '../datos/sistemas.ts'
import { alNegar, encierra, mirando, type Como } from '../ui/mirar.ts'
import { tomaCodigo } from './real/acceso.ts'
import { entrarDemo, leeEntrada, llegaAcceso, oyeEntrada } from './real/entrada.ts'
import { ponReloj, tomaReloj } from './real/relojes.ts'
import { ponPedido, tomaVinculo } from './real/vinculo.ts'
import { prefijo, sinPrefijo, verComo as entraAVer } from './real/mirar.ts'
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
/**
 * Un enlace de fuera con la app de Android abierta. Vincular y poner la clave se leen como al cargar la página con esa dirección
 * (sin tocar la de ahora) y queda dicho; lo demás es una pantalla y devuelve que no.
 */
export function atiendeEnlace(d: URL): boolean {
  const nada = { replaceState: () => {} }, v = tomaVinculo(d, nada)
  // Con un número para que la hoja que ya estuviera abierta empiece de cero.
  if (v) { ponPedido({ ...v, vez: Date.now() }); return true }
  const r = tomaReloj(d, nada)
  if (r) { ponReloj({ ...r, vez: Date.now() }); return true }
  const a = tomaCodigo(d, nada)
  if (a.es) llegaAcceso(a.codigo)
  return a.es
}
/** Una dirección mal copiada («%zz») no tumba la pantalla: se queda como vino y no será ninguna. */
const descifra = (t: string) => { try { return decodeURIComponent(t) } catch { return t } }
/** Las direcciones de la app: `/`, `/sistemas`, `/sistemas/<id>/<equipo>` y `/<pantalla>/<elegido>`. Se pueden compartir. */
const leeDir = (ruta: string): Ver => { const [a, de, eq] = sinPrefijo(ruta).split('/').filter(Boolean).map(descifra); return !a ? { id: 'inicio' } : a === 'sistemas' && de ? { id: 'sistema', de, eq } : { id: a, de, eq } }
/** Mirando como otro hay sitios a los que no se va: la dirección que los pida se queda en la planta. */
export const verDe = (d: { pathname: string }): Ver => encierra(leeDir(d.pathname)) ?? { id: 'sistema', de: mirando!.sistema }
export const dirDe = (v: Ver) => { const r = (v.id === 'inicio' ? [] : v.id === 'sistema' ? ['sistemas', v.de, v.eq] : [v.id, v.de, v.eq]).filter((q): q is string => !!q).map(encodeURIComponent).join('/'); return r ? `${prefijo()}/${r}` : prefijo() || '/' }
export { alFallar, decir } from '../datos/negocio.ts'
export { dejarDeMirar } from './real/mirar.ts'
alNegar((t) => decir(t))
/** Ver esta planta como la ve otro. `ajusta`: con lo del cliente ya abierto para colocarlo. Devuelve por qué no, si no se puede. */
export function verComo(como: Como, sistema: string, ajusta = false): string | null {
  if (!navigator.onLine || red.sinDesde !== null) return 'Hace falta señal para ver como otro'
  entraAVer(como, sistema, ajusta)
  return null
}
/** Hay barra de demostración con hora y estado a elegir. */
export const demo = false
