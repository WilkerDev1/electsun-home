/**
 * Quién está dentro y qué pasa con lo del teléfono cuando eso cambia. Sin React: las pantallas usan `useSesion`.
 *
 * - Salir borra las copias de clientes, sistemas y visitas. Lo pendiente se queda para su dueño.
 * - Salir sin señal deja apuntado el cierre en el servidor, que se hace al volver la red.
 * - Una sesión vencida no echa a nadie: se pide la clave sobre la misma pantalla y nada sale hasta darla. Si al abrir la
 *   app no queda nada por subir, además no se enseña nada antes de darla.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import type { Api } from '@electsun/contratos'
import { almacen } from './almacen'
import { claseDeFallo, type crearCola } from './cola'
import { borrarCopias, escribir } from './copias'
import type { Fuente } from './fuente'

export const SESION = 'electsun.sesion', QUIEN = 'electsun.usuario', POR_CERRAR = 'electsun.porCerrar'
export interface Partes { fuente: Fuente; cola: ReturnType<typeof crearCola> }

/** Los clientes no dejan nada pendiente: la cola es de técnicos y administración. */
export const duenoDe = (u: Api.Usuario) => (u.rol === 'cliente' ? null : u.id)
export async function quienEra(): Promise<Api.Usuario | null> {
  try { return JSON.parse((await AsyncStorage.getItem(QUIEN)) ?? 'null') as Api.Usuario | null } catch { return null }
}
const recordar = (u: Api.Usuario) => AsyncStorage.setItem(QUIEN, JSON.stringify(u)).catch(() => {})

// ── Cierres que el servidor aún no sabe ────────────────────────────────────
async function porCerrar(): Promise<string[]> {
  try { return JSON.parse((await AsyncStorage.getItem(POR_CERRAR)) ?? '[]') as string[] } catch { return [] }
}
let fila: Promise<void> = Promise.resolve()
/** Cierra las sesiones apuntadas. La que no llega se queda; si el servidor ya no la conoce, se da por cerrada. */
export function cerrarPendientes(fuente: Pick<Fuente, 'cerrarSesion'>): Promise<void> {
  const tanda = async () => {
    for (const t of await porCerrar()) {
      try { await fuente.cerrarSesion(t) } catch (e) { if (claseDeFallo(e) === 'red') continue }
      await AsyncStorage.setItem(POR_CERRAR, JSON.stringify((await porCerrar()).filter((x) => x !== t)))
    }
  }
  return (fila = fila.then(tanda, tanda))
}

// ── Entrar y salir ─────────────────────────────────────────────────────────
export async function abrirSesion({ fuente, cola }: Partes, s: Api.Sesion): Promise<void> {
  const antes = await quienEra()
  // Otra persona en este teléfono no hereda nada de la anterior.
  if (antes && antes.id !== s.usuario.id) await limpiar(cola)
  fuente.ponerToken(s.token)
  await Promise.all([AsyncStorage.setItem(SESION, s.token).catch(() => {}), recordar(s.usuario)])
  cola.sesion(duenoDe(s.usuario))
}

export async function dejarSesion({ fuente, cola }: Partes): Promise<void> {
  const token = await AsyncStorage.getItem(SESION).catch(() => null)
  // Se apunta antes de intentarlo: aunque se cierre la app a medias, el servidor acabará enterándose.
  if (token) await escribir(POR_CERRAR, JSON.stringify([...(await porCerrar()), token])).catch(() => {})
  cola.sesion(null); fuente.ponerToken(null)
  await Promise.all([SESION, QUIEN].map((k) => AsyncStorage.removeItem(k).catch(() => {})))
  await limpiar(cola)
  void cerrarPendientes(fuente)
}

/** «Entrar de nuevo» tras vencer: se supone la misma persona, así que sus copias se quedan hasta que entre alguien. */
export async function soltarSesion({ fuente, cola }: Partes): Promise<void> {
  cola.sesion(null); fuente.ponerToken(null)
  await AsyncStorage.removeItem(SESION).catch(() => {})
}

async function limpiar(cola: Partes['cola']): Promise<void> {
  await borrarCopias().catch(() => {})
  await almacen.vaciar(await cola.fotosEnEspera()).catch(() => {})
}

/** Con la sesión vencida: la misma persona da su clave y todo sigue donde estaba. */
export async function reentrar(partes: Partes, correo: string, clave: string): Promise<Api.Usuario> {
  const s = await partes.fuente.pedir('entrar', { entrada: { correo, clave } })
  await abrirSesion(partes, s)
  return s.usuario
}

/** Al abrir la app. `bloqueada`: vencida y sin nada por subir, así que primero la clave. */
export async function recuperarSesion({ fuente, cola }: Partes): Promise<{ usuario: Api.Usuario | null; vencida: boolean; bloqueada?: boolean }> {
  const token = await AsyncStorage.getItem(SESION).catch(() => null)
  if (!token) return { usuario: null, vencida: false }
  fuente.ponerToken(token)
  try {
    const u = await fuente.pedir('yo')
    await recordar(u); cola.sesion(duenoDe(u))
    return { usuario: u, vencida: false }
  } catch (e) {
    const quien = await quienEra(), clase = claseDeFallo(e)
    // Sin señal no se echa a nadie: el técnico abre la app en azoteas. Solo cierra la sesión el servidor.
    if (quien && clase === 'red') { cola.sesion(duenoDe(quien)); return { usuario: quien, vencida: false } }
    if (quien && clase === 'sesion') {
      const porSubir = duenoDe(quien) ? await cola.porSubirDe(quien.id) : 0
      cola.sesion(duenoDe(quien)); cola.vencer()
      return { usuario: quien, vencida: true, bloqueada: !porSubir }
    }
    fuente.ponerToken(null)
    return { usuario: null, vencida: false }
  }
}
