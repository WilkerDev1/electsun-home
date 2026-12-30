/** Quién está dentro, para la puerta de la app. La lógica está en `sesion.ts`; esto la une a la tienda y a la cola. */
import type { Api } from '@electsun/contratos'
import { mirando, negar, ponMirando } from '../../ui/mirar.ts'
import { tomaCodigo } from './acceso.ts'
import { fuenteApi } from './api.ts'
import { ponVozPropia } from './voz.ts'
import { purgarCopias } from './copias.ts'
import type { Corte } from '../../ui/reintento.ts'
import { corteDe, ErrorDatos } from './fuente.ts'
import { alCargar, dejarDeMirar } from './mirar.ts'
import { siguePor } from '../../ui/dejada.ts'
import { olvidaErrores } from '../../ui/errores.ts'
import { crearAvisos } from './problemas.ts'
import { abrirSesion, cerrarPendientes, dejarSesion, limpiar, mismoAcceso, recuperarSesion, reentrar, soltarSesion } from './sesion.ts'
import { crearSubidas } from './subidas.ts'
import { ponReloj } from './relojes.ts'
import { ponPedido } from './vinculo.ts'
import { alPublicar, arrancar, parar, publicar, red } from './tienda.ts'
import { conArchivos } from '../../nativo/archivos.ts'
import { quedaPorSubir, subeCerrada } from '../../nativo/puente.ts'

// Antes que nada: la dirección dice si se está mirando como otro, y de eso depende lo que se lea y se guarde.
alCargar()
/** En el navegador, la API está donde la app; dentro de la de Android, en la dirección con la que se construyó. */
export const fuente = conArchivos(fuenteApi(import.meta.env.VITE_API ?? '/api'))
ponVozPropia(fuente.propia)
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

// La app de Android sube lo que quede con ella cerrada (`subir.ts`). Se le dice en cuanto cambia y no al ocultarse: Android no avisa antes de cerrar.
if (subeCerrada && !mirando) {
  const L = [subidas.cola, avisos.cola]; let dicho: boolean | null = null, fila: Promise<unknown> = Promise.resolve()
  const di = () => {
    if (!L.every((c) => c.leida())) return
    // Con la sesión vencida no hay nada que intentar hasta que se dé la clave.
    const queda = L.some((c) => { const e = c.estado(); return e.pendientes.length > 0 && !e.vencida }); if (queda === dicho) return
    dicho = queda; fila = fila.then(() => quedaPorSubir(queda))
  }
  for (const c of L) c.escuchar(di)
}

export interface Entrada { fase: 'abriendo' | 'fuera' | 'dentro'; usuario: Api.Usuario | null; /** El servidor dejó de aceptar la sesión: se pide la clave encima de lo que hay. */ vencida: boolean; /** Además, hasta darla no se enseña nada. */ bloqueada: boolean; /** Es la demostración: se puede entrar sin clave. */ demo: boolean; /** El WhatsApp de la empresa, si lo hay y ya se sabe. */ whatsapp: string | null; /** Llegó con el enlace para poner su clave. `sin`: la dirección ya no trae el código. */ acceso: 'pone' | 'sin' | null; /** Le quitaron el acceso: lo que dijo el servidor. */ sinAcceso?: string | null; /** Cuántos enlaces de clave llegaron con la app abierta. */ vez?: number; /** Mirando como otro y sin poder preguntar. */ sinMirar?: boolean }
// Lo primero de todo: antes de que nada mire la dirección, el código sale de ella.
const llega = typeof location === 'undefined' ? { es: false, codigo: null } : tomaCodigo(location, history)
let codigo = llega.codigo
let E: Entrada = { fase: 'abriendo', usuario: null, vencida: false, bloqueada: false, demo: false, whatsapp: null, acceso: !llega.es ? null : codigo ? 'pone' : 'sin' }
const oyen = new Set<() => void>()
const pon = (n: Partial<Entrada>) => { E = { ...E, ...n }; oyen.forEach((f) => f()) }
export const leeEntrada = () => E
export const oyeEntrada = (f: () => void) => { oyen.add(f); return () => { oyen.delete(f) } }

// Mirando, la clave no se pide encima: se vuelve a cargar y, con la sesión vencida, se sale a la ficha.
fuente.alVencer(() => { if (mirando) { if (E.fase === 'dentro') location.reload() } else if (E.fase === 'dentro' && !E.vencida) { colas.vencer(); pon({ vencida: true }) } })
const dentro = (usuario: Api.Usuario) => { siguePor(usuario); arrancar(fuente, usuario); pon({ fase: 'dentro', usuario, vencida: false, bloqueada: false, sinAcceso: null }) }

/** Con la sesión de quien está dentro, pero preguntando como a quien se mira. Lo suyo en el aparato no se toca. */
async function abrirMirando() {
  const { como, sistema } = mirando!, r = await recuperarSesion(partes), rol = r.usuario?.rol
  if (r.vencida || !(rol === 'administrador' || (rol === 'tecnico' && como === 'cliente'))) return dejarDeMirar()
  ponMirando({ como, sistema, sinDinero: rol === 'tecnico' && como === 'cliente' })
  fuente.mirar(`${como}:${sistema}`, negar)
  try { dentro(await fuente.pedir('yo', { senal: limite() })) } catch (e) {
    if (e instanceof ErrorDatos && e.estado > 0 && e.estado < 500) return dejarDeMirar()
    pon({ fase: 'dentro', usuario: r.usuario, sinMirar: true })
  }
}
export async function abrir() {
  if (mirando) return abrirMirando()
  void purgarCopias().catch(() => {}); void cerrarPendientes(fuente)
  const r = await recuperarSesion(partes)
  if (!r.usuario) return pon({ fase: 'fuera' })
  dentro(r.usuario)
  if (r.vencida) pon({ vencida: true, bloqueada: !!r.bloqueada })
}
/**
 * Por qué no se pudo entrar. `clave` y `correo`: lo que se escribió. `espera`: demasiados intentos, hasta cuándo si se sabe.
 * `corte`: no se llegó a comprobar nada, porque falla el teléfono o Electsun; se puede volver a probar tal cual.
 */
export interface Mal { que: 'clave' | 'correo' | 'espera' | 'otro' | Corte; t: string; hasta?: number | null }
export function malDe(e: unknown): Mal {
  if (!(e instanceof ErrorDatos)) return { que: 'otro', t: 'Algo falló. Prueba otra vez.' }
  const corte = corteDe(e) ?? (e.estado >= 500 ? 'servidor' : null)
  if (corte) return { que: corte, t: corte === 'internet' ? 'Sin internet' : 'Electsun no responde' }
  if (e.estado === 429) return { que: 'espera', t: 'Demasiados intentos.', hasta: e.espera ? Date.now() + e.espera * 1000 : null }
  if (e.codigo === 'credenciales') return { que: 'clave', t: e.message }
  if (e.estado === 400) return { que: 'correo', t: 'Revisa el correo.' }
  return { que: 'otro', t: e.message }
}
export const esCorte = (m: Mal | null): Corte | null => (m && (m.que === 'internet' || m.que === 'servidor') ? m.que : null)
/** Lo que se espera a la entrada antes de decir que algo falla y volver a probar. */
const limite = () => AbortSignal.timeout(20_000)
/** La que se quedó sin respuesta no dice de quién es la culpa: se pregunta por algo que Electsun contesta aunque su base esté caída. */
const deQuien = async (e: unknown): Promise<Mal> => (e instanceof ErrorDatos && e.codigo === 'sin_respuesta' && (await mirarServicio()) === null ? { que: 'servidor', t: 'Electsun no responde' } : malDe(e))
/** Devuelve el motivo si no se pudo. */
export async function entrar(correo: string, clave: string): Promise<Mal | null> {
  try {
    if (E.vencida && E.usuario) { const u = await reentrar(partes, correo, clave); if (mismoAcceso(u, E.usuario)) { pon({ usuario: u, vencida: false, bloqueada: false, sinAcceso: null }); publicar() } else { ponPedido(null); ponReloj(null); parar(); dentro(u) } return null }
    const s = await fuente.pedir('entrar', { entrada: { correo, clave }, senal: limite() }); await abrirSesion(partes, s); dentro(s.usuario); return null
  } catch (e) {
    // Le quitaron el acceso: lo que quedaba a la vista ya no es suyo. Lo que tenía por subir se guarda, por si se lo devuelven.
    if (E.vencida && e instanceof ErrorDatos && e.codigo === 'sin_acceso' && correo.trim().toLowerCase() === E.usuario?.correo.toLowerCase()) { await limpiar(colas); pon({ bloqueada: true, sinAcceso: e.message }) }
    return deQuien(e)
  }
}
/** Al abrir el enlace, antes de escribir nada: si vale y de quién es. El código va en el cuerpo, nunca en la dirección. */
export async function mirarAcceso(): Promise<{ nombre: string | null } | { gastado: true } | { corte: Corte }> {
  if (!codigo) return { gastado: true }
  try { return { nombre: (await fuente.pedir('mirarAcceso', { entrada: { codigo }, senal: limite() })).nombre } } catch (e) {
    if (e instanceof ErrorDatos && e.estado === 410) { codigo = null; return { gastado: true } }
    const corte = esCorte(await deQuien(e)); if (corte) return { corte }
    // Sin poder saberlo (demasiados intentos, por ejemplo) se deja seguir: al guardar se verá.
    return { nombre: null }
  }
}
/** Pone la clave con el código del enlace y entra. Quien estuviera dentro en este aparato sale. Devuelve el motivo si no se pudo; `gastado`: ese enlace ya no va a servir. */
export async function ponerClave(clave: string): Promise<{ mal: Mal; gastado: boolean } | null> {
  if (!codigo) return { mal: { que: 'otro', t: 'Abre otra vez el enlace que te mandaron.' }, gastado: true }
  try {
    const s = await fuente.pedir('usarAcceso', { entrada: { codigo, clave } }); codigo = null
    if (E.fase === 'dentro') parar()
    await abrirSesion(partes, s); dejarEnlace(); dentro(s.usuario); return null
  } catch (e) { const gastado = e instanceof ErrorDatos && e.estado === 410; if (gastado) codigo = null; return { mal: malDe(e), gastado } }
}
/** Otro enlace de clave con la app ya abierta (en Android): como al abrir la página con él. */
export const llegaAcceso = (c: string | null) => { codigo = c; pon({ acceso: c ? 'pone' : 'sin', vez: (E.vez ?? 0) + 1 }) }
/** Deja la página del enlace y sigue como siempre. */
export const dejarEnlace = () => { codigo = null; history.replaceState(null, '', '/'); pon({ acceso: null }) }
/** Se pregunta al enseñar la entrada: si Electsun atiende, si es la demostración y a qué WhatsApp escribir. Devuelve quién falla, o nulo si contestó. */
export async function mirarServicio(): Promise<Corte | null> {
  try { const r = await fuente.pedir('soporte', { senal: limite() }); pon({ demo: !!r.demo, whatsapp: r.whatsapp?.replace(/\D/g, '') || null }); return null } catch (e) { return esCorte(malDe(e)) }
}
/** Entra sin clave con uno de los papeles de la demostración. Fuera de ella el servidor no deja. */
export async function entrarDemo(rol: Api.Rol): Promise<Mal | null> {
  try {
    const s = await fuente.pedir('entrarDemo', { entrada: { rol } }), misma = E.vencida && !!E.usuario && mismoAcceso(E.usuario, s.usuario); await abrirSesion(partes, s)
    if (misma) { pon({ vencida: false, bloqueada: false, sinAcceso: null }); publicar() } else { if (E.vencida) parar(); dentro(s.usuario) }
    return null
  } catch (e) { return malDe(e) }
}
export async function salir() { if (mirando) return negar(); ponPedido(null); ponReloj(null); siguePor(null); parar(); olvidaErrores(); await dejarSesion(partes); pon({ fase: 'fuera', usuario: null, vencida: false, bloqueada: false, sinAcceso: null }) }
/** Desde la sesión vencida: entrar con otra cuenta. */
export async function otraCuenta() { if (mirando) return negar(); ponPedido(null); ponReloj(null); siguePor(null); parar(); olvidaErrores(); await soltarSesion(partes); pon({ fase: 'fuera', usuario: null, vencida: false, bloqueada: false, sinAcceso: null }) }
