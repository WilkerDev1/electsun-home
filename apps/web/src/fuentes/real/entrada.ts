/** Quién está dentro, para la puerta de la app. La lógica está en `sesion.ts`; esto la une a la tienda y a la cola. */
import type { Api } from '@electsun/contratos'
import { tomaCodigo } from './acceso.ts'
import { fuenteApi } from './api.ts'
import { purgarCopias } from './copias.ts'
import { ErrorDatos } from './fuente.ts'
import { olvidaErrores } from '../../ui/errores.ts'
import { crearAvisos } from './problemas.ts'
import { abrirSesion, cerrarPendientes, dejarSesion, limpiar, mismoAcceso, recuperarSesion, reentrar, soltarSesion } from './sesion.ts'
import { crearSubidas } from './subidas.ts'
import { ponPedido } from './vinculo.ts'
import { alPublicar, arrancar, parar, publicar, red } from './tienda.ts'

export const fuente = fuenteApi('/api')
/** Lo hecho sin señal: visitas, fotos y borradores salen de aquí en cuanto se puede. */
export const subidas = crearSubidas(fuente)
/** Lo que se cuenta de la app sale por su lado: un aviso que no entra no frena una visita. */
export const avisos = crearAvisos(fuente)
/** La sesión es de las dos colas. Lo que decide si se pide la clave antes de enseñar nada es solo el trabajo. */
const colas: typeof subidas.cola = {
  ...subidas.cola,
  sesion: (id) => { subidas.cola.sesion(id); avisos.cola.sesion(id) },
  vencer: () => { subidas.cola.vencer(); avisos.cola.vencer() },
  porSubirDe: (id) => subidas.cola.porSubirDe(id),
  fotosEnEspera: async () => new Set([...(await subidas.cola.fotosEnEspera()), ...(await avisos.cola.fotosEnEspera())]),
}
const partes = { fuente, cola: colas }
const vaciaAvisos = () => { if (avisos.cola.estado().pendientes.length) void avisos.cola.vaciar() }
if (typeof addEventListener === 'function') addEventListener('online', vaciaAvisos)
// En cuanto se vuelve a hablar con el servidor sale lo que esperaba: no a la siguiente vuelta del reintento, que puede tardar un minuto.
let estabaSin = false
alPublicar(() => { const sin = red.sinDesde !== null; if (estabaSin && !sin) { if (subidas.cola.estado().pendientes.length) void subidas.cola.vaciar(); vaciaAvisos() } estabaSin = sin })

export interface Entrada { fase: 'abriendo' | 'fuera' | 'dentro'; usuario: Api.Usuario | null; /** El servidor dejó de aceptar la sesión: se pide la clave encima de lo que hay. */ vencida: boolean; /** Además, hasta darla no se enseña nada. */ bloqueada: boolean; /** Es la demostración: se puede entrar sin clave. */ demo: boolean; /** Llegó con el enlace para poner su clave. `sin`: la dirección ya no trae el código. */ acceso: 'pone' | 'sin' | null; /** Le quitaron el acceso: lo que dijo el servidor. */ sinAcceso?: string | null }
// Lo primero de todo: antes de que nada mire la dirección, el código sale de ella.
const llega = typeof location === 'undefined' ? { es: false, codigo: null } : tomaCodigo(location, history)
let codigo = llega.codigo
let E: Entrada = { fase: 'abriendo', usuario: null, vencida: false, bloqueada: false, demo: false, acceso: !llega.es ? null : codigo ? 'pone' : 'sin' }
const oyen = new Set<() => void>()
const pon = (n: Partial<Entrada>) => { E = { ...E, ...n }; oyen.forEach((f) => f()) }
export const leeEntrada = () => E
export const oyeEntrada = (f: () => void) => { oyen.add(f); return () => { oyen.delete(f) } }

fuente.alVencer(() => { if (E.fase === 'dentro' && !E.vencida) { colas.vencer(); pon({ vencida: true }) } })
const dentro = (usuario: Api.Usuario) => { arrancar(fuente, usuario); pon({ fase: 'dentro', usuario, vencida: false, bloqueada: false, sinAcceso: null }) }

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
    if (E.vencida && E.usuario) { const u = await reentrar(partes, correo, clave); if (mismoAcceso(u, E.usuario)) { pon({ usuario: u, vencida: false, bloqueada: false, sinAcceso: null }); publicar() } else { ponPedido(null); parar(); dentro(u) } return null }
    const s = await fuente.pedir('entrar', { entrada: { correo, clave } }); await abrirSesion(partes, s); dentro(s.usuario); return null
  } catch (e) {
    // Le quitaron el acceso: lo que quedaba a la vista ya no es suyo. Lo que tenía por subir se guarda, por si se lo devuelven.
    if (E.vencida && e instanceof ErrorDatos && e.codigo === 'sin_acceso' && correo.trim().toLowerCase() === E.usuario?.correo.toLowerCase()) { await limpiar(colas); pon({ bloqueada: true, sinAcceso: e.message }) }
    return porque(e)
  }
}
/** Pone la clave con el código del enlace y entra. Quien estuviera dentro en este aparato sale. Devuelve el motivo si no se pudo; `gastado`: ese enlace ya no va a servir. */
export async function ponerClave(clave: string): Promise<{ mal: string; gastado: boolean } | null> {
  if (!codigo) return { mal: 'Abre otra vez el enlace que te mandaron.', gastado: true }
  try {
    const s = await fuente.pedir('usarAcceso', { entrada: { codigo, clave } }); codigo = null
    if (E.fase === 'dentro') parar()
    await abrirSesion(partes, s); dejarEnlace(); dentro(s.usuario); return null
  } catch (e) { const gastado = e instanceof ErrorDatos && e.estado === 410; if (gastado) codigo = null; return { mal: porque(e), gastado } }
}
/** Deja la página del enlace y sigue como siempre. */
export const dejarEnlace = () => { codigo = null; history.replaceState(null, '', '/'); pon({ acceso: null }) }
/** El WhatsApp de la empresa, para pedir otro enlace. Nulo: no hay, o no hay señal. */
export const soporte = async (): Promise<string | null> => fuente.pedir('soporte').then((r) => r.whatsapp?.replace(/\D/g, '') || null, () => null)
/** Se pregunta al enseñar el formulario. Sin respuesta clara, no es la demostración. */
export const mirarDemo = async () => { if (!E.demo && (await fuente.pedir('soporte').then((r) => !!r.demo, () => false))) pon({ demo: true }) }
/** Entra sin clave con uno de los papeles de la demostración. Fuera de ella el servidor no deja. */
export async function entrarDemo(rol: Api.Rol): Promise<string | null> {
  try {
    const s = await fuente.pedir('entrarDemo', { entrada: { rol } }), misma = E.vencida && !!E.usuario && mismoAcceso(E.usuario, s.usuario); await abrirSesion(partes, s)
    if (misma) { pon({ vencida: false, bloqueada: false, sinAcceso: null }); publicar() } else { if (E.vencida) parar(); dentro(s.usuario) }
    return null
  } catch (e) { return porque(e) }
}
export async function salir() { ponPedido(null); parar(); olvidaErrores(); await dejarSesion(partes); pon({ fase: 'fuera', usuario: null, vencida: false, bloqueada: false, sinAcceso: null }) }
/** Desde la sesión vencida: entrar con otra cuenta. */
export async function otraCuenta() { ponPedido(null); parar(); olvidaErrores(); await soltarSesion(partes); pon({ fase: 'fuera', usuario: null, vencida: false, bloqueada: false, sinAcceso: null }) }
