/**
 * Lo que ofrece el binario de Android a las pantallas (`capa` 1; la tabla está en `docs/app-android.md`). Una función por orden, y nada más.
 * En el navegador cada una hace lo que ya se hacía, o nada: quien entra por la web no nota que esto existe.
 *
 * El binario es Tauri: las órdenes van al complemento `electsun` y sus avisos llegan por un canal. Si una orden no está o falla, se sigue como en el navegador.
 */
export interface Capa { capa: number; version: string; paquete: string; canal: 'pruebas' | 'estable' }
/** De qué color es lo que hay debajo de las barras del sistema: sobre `claro`, los iconos van oscuros. */
export type Fondo = 'claro' | 'oscuro'
export type Vibra = 'toque' | 'paso' | 'umbral' | 'confirma' | 'rechaza' | 'largo'
/** El dedo haciendo el gesto de atrás. Con los tres botones de abajo solo llega `hecho`. */
export interface GestoAtras { fase: 'empieza' | 'avanza' | 'cancela' | 'hecho'; borde: 'izq' | 'der'; p: number }
/** Lo que tapa el sistema por cada lado, en px de CSS. `teclado` se cuenta desde abajo e incluye la barra de gestos; 0 si no está. */
export interface Bordes { arriba: number; abajo: number; izq: number; der: number; teclado: number }
/** Lo nuevo que hay: de qué capa es y su versión. */
export interface Novedad { que: 'pantallas' | 'binario'; version: string }

interface Tripas { invoke: (orden: string, con?: object) => Promise<unknown>; transformCallback: (f: (x: unknown) => void) => number }
const PIEZA = 'electsun', tripas = () => (globalThis as { __TAURI_INTERNALS__?: Tripas }).__TAURI_INTERNALS__
/** Las pantallas van dentro de la app de Android. No cambia mientras están abiertas. */
export const esApp = !!tripas()

async function pide<T>(orden: string, con: object | undefined, si: T): Promise<T> {
  const t = tripas(); if (!t) return si
  try { return ((await t.invoke(`plugin:${PIEZA}|${orden}`, con)) ?? si) as T } catch { return si }
}
/** Un canal de Tauri: los mensajes llevan su número y se entregan en orden, aunque lleguen cambiados. */
function canal<T>(t: Tripas, f: (x: T) => void) {
  let toca = 0; const antes = new Map<number, T>()
  const id = t.transformCallback((x) => { const m = x as { index?: number; message?: T }; if (typeof m?.index !== 'number' || !('message' in m)) return; antes.set(m.index, m.message as T); while (antes.has(toca)) { const q = antes.get(toca)!; antes.delete(toca++); f(q) } })
  return { toJSON: () => `__CHANNEL__:${id}`, __TAURI_TO_IPC_KEY__: () => `__CHANNEL__:${id}` }
}
function oye<T>(event: string, f: (x: T) => void) {
  const t = tripas(); if (!t) return () => {}
  let sigue = true; void pide('registerListener', { event, handler: canal<T>(t, (x) => { if (sigue) f(x) }) }, null); return () => { sigue = false }
}

export const capa = () => pide<Capa | null>('capa', undefined, null)
/** Las pantallas arrancaron bien: el paquete se queda. */
export const listo = () => pide('listo', undefined, null)
export const barras = (fondo: Fondo) => pide('barras', { fondo }, null)
export const vibra = (tipo: Vibra) => pide('vibra', { tipo }, null)
/** Si las pantallas tienen algo que cerrar o adonde volver. Si no, el gesto es del sistema, con su animación de salir. */
export const atras = (atiende: boolean) => pide('atras', { atiende }, null)
export const alAtras = (f: (g: GestoAtras) => void) => oye('atras', f)
export const alBordes = (f: (b: Bordes) => void) => oye('bordes', f)

const almacen = () => { try { return globalThis.localStorage ?? null } catch { return null } }
/** La sesión. En el teléfono, cifrada con su llave; en el navegador, donde siempre. */
export const secreto = {
  lee: (clave: string): Promise<string | null> => (tripas() ? pide<string | null>('secreto_lee', { clave }, null) : Promise.resolve(almacen()?.getItem(clave) ?? null)),
  guarda: async (clave: string, valor: string) => { if (tripas()) await pide('secreto_guarda', { clave, valor }, null); else try { almacen()?.setItem(clave, valor) } catch { /* lleno o cerrado: vale mientras esté abierta */ } },
  borra: async (clave: string) => { if (tripas()) await pide('secreto_borra', { clave }, null); else try { almacen()?.removeItem(clave) } catch { /* igual */ } },
}
export const actualiza = {
  /** Lo nuevo que hay, o nulo. En el navegador se actualiza solo al recargar. */
  mira: () => pide<Novedad | null>('actualiza_mira', undefined, null),
  instala: () => pide('actualiza_instala', undefined, null),
}
