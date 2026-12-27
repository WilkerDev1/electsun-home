/** Las cuentas del equipo (técnicos, oficina y administradores): las ven la oficina y los administradores, y solo estos las cambian. */
import type { Api } from '@electsun/contratos'
import { cuandoFue, deTs } from '../fuentes/real/adaptar/tiempo.ts'
import { ErrorDatos } from '../fuentes/real/fuente.ts'
import { caduca, hora, leer, mandar, quien } from '../fuentes/real/tienda.ts'
import { reloj } from './modelo.ts'
import { cuando } from './negocio.ts'

export const HAY_CUENTAS = true
export type Rol = 'tecnico' | 'administrador'
/** Lo que se elige y se enseña. La oficina y el administrador son el mismo rol: cambia quién da y quita accesos. */
export type Clase = 'tecnico' | 'oficina' | 'administrador'
export interface Cuenta {
  id: string; nombre: string; correo: string; telefono: string | null; rol: Rol; clase: Clase; provincias: string[]
  /** Sin acceso: no entra ni se le asigna nada. */
  fuera: boolean
  /** Ya puso su clave alguna vez. */
  conClave: boolean
  /** En pocas palabras: si entra, y cuándo lo hizo por última vez. */
  estado: string
  /** La cuenta con la que se está mirando. */
  yo: boolean
}
export interface Datos { nombre: string; correo: string; telefono: string; clase: Clase; provincias: string[] }
export interface Pendiente { porSoltar: number; confirmadas: number; enCurso: number; sistemas: number }
export interface Enlace { url: string; vence: string }
export interface Cambio { id: string; soltadas: number; enCurso: number }

const fue = (ts: string) => cuandoFue(deTs(ts, hora.zona), hora.dia)
/** «desde hoy», «desde el 24 dic». */
const desde = (ts: string) => (deTs(ts, hora.zona).dia === hora.dia ? 'hoy' : fue(ts))
const estadoDe = (c: Api.CuentaEquipo) => (c.sinAccesoDesde ? `Sin acceso desde ${desde(c.sinAccesoDesde)}` : c.clavePuesta ? (c.ultimaEntrada ? `Entró ${fue(c.ultimaEntrada)}` : 'Aún no ha entrado') : c.enlaceVence ? 'Con enlace, aún sin clave' : 'Aún no ha puesto su clave')
const claseDe = (c: Api.CuentaEquipo): Clase => (c.rol === 'tecnico' ? 'tecnico' : c.daAccesos ? 'administrador' : 'oficina')
const deApi = (c: Api.CuentaEquipo): Cuenta => ({ id: c.id, nombre: c.nombre, correo: c.correo, telefono: c.telefono, rol: c.rol, clase: claseDe(c), provincias: c.provincias, fuera: !!c.sinAccesoDesde, conClave: !!c.clavePuesta, estado: estadoDe(c), yo: c.id === quien.yo?.id })

/** Nulo: aún no llega, o quien mira no es de la oficina. */
export function cuentas(): Cuenta[] | null {
  if (quien.yo?.rol !== 'administrador') return null
  return leer('cuentas', {}, 30_000)?.map(deApi) ?? null
}
/** Si quien mira da y quita accesos. Sale de su cuenta, que se vuelve a pedir: si le bajan a oficina, deja de verlo. */
export const daAccesos = () => cuentas()?.some((c) => c.yo && c.clase === 'administrador') ?? false
const porque = (e: unknown) => (e instanceof ErrorDatos && e.estado === 0 ? 'Hace falta señal para esto.' : e instanceof Error ? e.message : 'No se pudo. Prueba otra vez.')
/** Lo que cambia cuando cambia el equipo: las listas de técnicos, sus visitas y los huecos. */
const cambiaron = () => { caduca('cuentas'); caduca('tecnicos'); caduca('flota'); caduca('semana'); caduca('huecos') }

export async function guardaCuenta(id: string | null, d: Datos): Promise<Cambio | { mal: string }> {
  const rol: Rol = d.clase === 'tecnico' ? 'tecnico' : 'administrador'
  const entrada = { nombre: d.nombre.trim(), correo: d.correo.trim().toLowerCase(), telefono: d.telefono.trim() || null, rol, daAccesos: d.clase === 'administrador', provincias: rol === 'tecnico' ? d.provincias : [] }
  try {
    if (!id) { const c = await mandar('crearCuenta', { entrada }); cambiaron(); return { id: c.id, soltadas: 0, enCurso: 0 } }
    const r = await mandar('editarCuenta', { id, entrada }); cambiaron(); return { id, soltadas: r.soltadas, enCurso: r.enCurso }
  } catch (e) { cambiaron(); return { mal: porque(e) } }
}
/** Lo que la oficina sí cambia de un técnico, sin tocar su cuenta. Solo se manda lo que cambió. */
export async function guardaZona(id: string, d: { telefono?: string | null; provincias?: string[] }): Promise<Cambio | { mal: string }> {
  try { await mandar('editarTecnico', { id, entrada: d }); cambiaron(); return { id, soltadas: 0, enCurso: 0 } } catch (e) { cambiaron(); return { mal: porque(e) } }
}
/** Un enlace de un solo uso (72 h) para poner la clave. El anterior deja de valer. No se guarda: solo lo tiene quien lo pidió. */
export async function enlaceDe(id: string): Promise<Enlace | string> {
  try {
    const r = await mandar('accesoCuenta', { id }), t = deTs(r.vence, hora.zona); caduca('cuentas')
    return { url: r.enlace, vence: `${cuando(t.dia - hora.dia).toLowerCase()} a las ${reloj(t.h)}` }
  } catch (e) { caduca('cuentas'); return porque(e) }
}
/** Lo que tiene entre manos, para decirlo antes de quitarle el acceso. */
export async function pendienteDe(id: string): Promise<Pendiente | string> {
  try { return await mandar('pendienteDeCuenta', { id }) } catch (e) { return porque(e) }
}
export async function ponAcceso(id: string, activo: boolean): Promise<Cambio | { mal: string }> {
  try { const r = await mandar('activarCuenta', { id, entrada: { activo } }); cambiaron(); return { id, soltadas: r.soltadas, enCurso: r.enCurso } } catch (e) { cambiaron(); return { mal: porque(e) } }
}
export const mensajeEquipo = (q: Enlace) => `Con este enlace pones tu clave y entras a la app de Electsun: ${q.url}\nVale hasta ${/^(hoy|mañana)/.test(q.vence) ? '' : 'el '}${q.vence} y se usa una sola vez.`
/** Solo cifras y con código de país, para `tel:` y WhatsApp. */
export const marcable = (t: string | null) => { const c = t?.replace(/\D/g, ''); return !c ? '' : c.length === 10 ? `1${c}` : c }
