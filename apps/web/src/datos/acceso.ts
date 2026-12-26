/** Darle a un cliente su entrada a la app: su correo, y un enlace de un solo uso para que ponga la clave. */
import { deTs } from '../fuentes/real/adaptar/tiempo.ts'
import { caduca, hora, mandar, quien } from '../fuentes/real/tienda.ts'
import { ErrorDatos } from '../fuentes/real/fuente.ts'
import { telefonoDe } from './app.ts'
import type { Item } from './flota.ts'
import { reloj } from './modelo.ts'
import { cuando } from './negocio.ts'
import { fichaDe } from './sistemas.ts'

export interface Acceso { /** Con el que entra. Nulo: le falta, y sin él no hay cuenta. */ correo: string | null; /** Ya puso su clave. */ entra: boolean; /** Quien mira puede darle un enlace: con la clave puesta, solo la oficina. */ puede: boolean }
/** Nulo: aún no llega la ficha, o quien mira no lo lleva. */
export function accesoDe(x: Item): Acceso | null {
  const s = fichaDe(x.id)?.sistema; if (!s || s.cuenta === undefined || quien.yo?.rol === 'cliente') return null
  const entra = !!s.cuenta?.clavePuesta; return { correo: s.cuenta?.correo ?? null, entra, puede: !entra || quien.yo?.rol === 'administrador' }
}
export interface Enlace { url: string; /** «martes a las 7:30 pm». */ vence: string }
const motivo = (e: unknown) => (e instanceof ErrorDatos && e.estado === 0 ? 'Hace falta señal para esto.' : e instanceof Error ? e.message : 'No se pudo. Prueba otra vez.')
/** Anota el correo si faltaba y pide el enlace. El anterior deja de valer. Lo que vuelve no se guarda: solo lo tiene quien lo pidió. */
export async function daAcceso(x: Item, correo?: string): Promise<Enlace | string> {
  try {
    if (correo) { await mandar('editarSistema', { id: x.id, entrada: { cliente: { correo: correo.trim().toLowerCase() } } }); caduca('fichaSistema', x.id); caduca('sistema', x.id) }
    const r = await mandar('crearAcceso', { id: x.id }), t = deTs(r.vence, hora.zona); return { url: r.enlace, vence: `${cuando(t.dia - hora.dia).toLowerCase()} a las ${reloj(t.h)}` }
  } catch (e) { caduca('fichaSistema', x.id); return motivo(e) }
}
export const correoVale = (t: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(t.trim())
export const mensajeDe = (q: Enlace) => `Hola. Con este enlace pones tu clave y entras a la app de Electsun para ver tu sistema: ${q.url}\nVale hasta ${/^(hoy|mañana)/.test(q.vence) ? '' : 'el '}${q.vence} y se usa una sola vez.`
/** Abre WhatsApp con el mensaje escrito; sin teléfono, se elige a quién. */
export const mandaEnlace = (x: Item, q: Enlace) => { open(`https://wa.me/${telefonoDe(x) ?? ''}?text=${encodeURIComponent(mensajeDe(q))}`, '_blank', 'noopener') }
/** Falso: el navegador no deja copiar, y el enlace se enseña para copiarlo a mano. Sin https no hay portapapeles. */
export const copia = async (t: string): Promise<boolean> => { try { await navigator.clipboard.writeText(t); return true } catch { return false } }
