/** Quién está dentro, para la puerta de la app. La lógica está en `sesion.ts`; esto la une a la tienda y a la cola. */
import type { Api } from '@electsun/contratos'
import { fuenteApi } from './api.ts'
import { purgarCopias } from './copias.ts'
import { ErrorDatos } from './fuente.ts'
import { abrirSesion, cerrarPendientes, dejarSesion, recuperarSesion, reentrar, soltarSesion } from './sesion.ts'
import { crearSubidas } from './subidas.ts'
import { alPublicar, arrancar, parar, publicar, red } from './tienda.ts'

export const fuente = fuenteApi('/api')
/** Lo hecho sin señal: visitas, fotos y borradores salen de aquí en cuanto se puede. */
export const subidas = crearSubidas(fuente)
const partes = { fuente, cola: subidas.cola }
// En cuanto se vuelve a hablar con el servidor sale lo que esperaba: no a la siguiente vuelta del reintento, que puede tardar un minuto.
let estabaSin = false
alPublicar(() => { const sin = red.sinDesde !== null; if (estabaSin && !sin && subidas.cola.estado().pendientes.length) void subidas.cola.vaciar(); estabaSin = sin })

export interface Entrada { fase: 'abriendo' | 'fuera' | 'dentro'; usuario: Api.Usuario | null; /** El servidor dejó de aceptar la sesión: se pide la clave encima de lo que hay. */ vencida: boolean; /** Además, hasta darla no se enseña nada. */ bloqueada: boolean; /** Es la demostración: se puede entrar sin clave. */ demo: boolean }
let E: Entrada = { fase: 'abriendo', usuario: null, vencida: false, bloqueada: false, demo: false }
const oyen = new Set<() => void>()
const pon = (n: Partial<Entrada>) => { E = { ...E, ...n }; oyen.forEach((f) => f()) }
export const leeEntrada = () => E
export const oyeEntrada = (f: () => void) => { oyen.add(f); return () => { oyen.delete(f) } }

fuente.alVencer(() => { if (E.fase === 'dentro' && !E.vencida) { subidas.cola.vencer(); pon({ vencida: true }) } })
const dentro = (usuario: Api.Usuario) => { arrancar(fuente, usuario); pon({ fase: 'dentro', usuario, vencida: false, bloqueada: false }) }

export async function abrir() {
  void purgarCopias().catch(() => {}); void cerrarPendientes(fuente)
  const r = await recuperarSesion(partes)
  if (!r.usuario) return pon({ fase: 'fuera' })
  dentro(r.usuario)
  if (r.vencida) pon({ vencida: true, bloqueada: !!r.bloqueada })
}
/** Lo que se le dice a quien no pudo entrar. */
const porque = (e: unknown) => (e instanceof ErrorDatos ? (e.estado === 0 ? 'No hay conexión.' : e.message) : 'Algo falló. Prueba otra vez.')
/** Devuelve el motivo si no se pudo. */
export async function entrar(correo: string, clave: string): Promise<string | null> {
  try {
    if (E.vencida && E.usuario) { const u = await reentrar(partes, correo, clave); if (u.id === E.usuario.id) { pon({ vencida: false, bloqueada: false }); publicar() } else { parar(); dentro(u) } return null }
    const s = await fuente.pedir('entrar', { entrada: { correo, clave } }); await abrirSesion(partes, s); dentro(s.usuario); return null
  } catch (e) { return porque(e) }
}
/** Se pregunta al enseñar el formulario. Sin respuesta clara, no es la demostración. */
export const mirarDemo = async () => { if (!E.demo && (await fuente.hayDemo().catch(() => false))) pon({ demo: true }) }
/** Entra sin clave con uno de los papeles de la demostración. Fuera de ella el servidor no deja. */
export async function entrarDemo(rol: Api.Rol): Promise<string | null> {
  try {
    const s = await fuente.pedir('entrarDemo', { entrada: { rol } }), misma = E.vencida && E.usuario?.id === s.usuario.id; await abrirSesion(partes, s)
    if (misma) { pon({ vencida: false, bloqueada: false }); publicar() } else { if (E.vencida) parar(); dentro(s.usuario) }
    return null
  } catch (e) { return porque(e) }
}
export async function salir() { parar(); await dejarSesion(partes); pon({ fase: 'fuera', usuario: null, vencida: false, bloqueada: false }) }
/** Desde la sesión vencida: entrar con otra cuenta. */
export async function otraCuenta() { parar(); await soltarSesion(partes); pon({ fase: 'fuera', usuario: null, vencida: false, bloqueada: false }) }
