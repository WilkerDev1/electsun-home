/**
 * Vincular un Electsun Link con un sistema, y quitarlo. Nada de esto espera en la cola: el código no se guarda en el aparato,
 * así que sin señal no se puede. Quién puede y sobre qué sistema lo decide el servidor, y lo que conteste se dice tal cual.
 */
import { useSyncExternalStore } from 'react'
import { leePedido, oyePedido } from '../fuentes/real/vinculo.ts'
import { deTs } from '../fuentes/real/adaptar/tiempo.ts'
import { ErrorDatos } from '../fuentes/real/fuente.ts'
import { caduca, falloDe, hora, leer, mandar, quien, retocar } from '../fuentes/real/tienda.ts'
import { FLOTA } from './flota.ts'
import { reloj } from './modelo.ts'
import { fichaDe } from './sistemas.ts'

export { escribirLink, leerEnlace, ponPedido, type Pedido } from '../fuentes/real/vinculo.ts'
export const usePedido = () => useSyncExternalStore(oyePedido, leePedido)

const soyCliente = () => quien.yo?.rol === 'cliente'
/** Quitar un Link es cosa de quien atiende; vincularlo, también del cliente con su sistema. */
export const puedeQuitar = () => !!quien.yo && !soyCliente()
/** Sin https o sin lector en el navegador no hay cámara dentro de la app: se escribe, o se abre el QR con la del teléfono. */
/** Hay cámara que abrir en vivo (pide https). Sin ella, el QR se lee de una foto. */
export const puedeEscanear = () => !!globalThis.navigator?.mediaDevices?.getUserMedia

export interface Candidato { id: string; nombre: string; detalle: string; conLink: boolean }
const llano = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
/** Los sistemas que se pueden elegir, los que no tienen monitoreo primero. */
export function candidatos(q: string, n = 6): { lista: Candidato[]; mas: number } {
  const t = llano(q.trim()), L = FLOTA.filter((x) => !t || llano(`${x.nombre} ${x.cliente} ${x.sector}`).includes(t))
    .sort((a, b) => Number(!a.sinLink) - Number(!b.sinLink) || a.nombre.localeCompare(b.nombre, 'es'))
  return { lista: L.slice(0, n).map((x) => ({ id: x.id, nombre: x.nombre, // Al cliente no se le dice de quién es su propia casa.
    detalle: [soyCliente() ? null : x.cliente, x.sector].filter(Boolean).join(', '), conLink: !x.sinLink })), mas: Math.max(0, L.length - n) }
}

export interface Inversor { id: string; nombre: string; detalle: string; /** El Link que ya lo lee. */ link: string | null }
export interface Destino { id: string; nombre: string; /** Aún no llega su ficha: no se sabe qué tiene puesto. */ falta: 'cargando' | 'fallo' | null; inversores: Inversor[]; links: { linkId: string; inversorId: string | null }[]; /** Cabe otro Link: uno por inversor. */ cabe: boolean }
export function destinoDe(id: string): Destino {
  const f = fichaDe(id), nombre = f?.sistema.nombre ?? FLOTA.find((x) => x.id === id)?.nombre ?? '—'
  if (!f) return { id, nombre, falta: falloDe('fichaSistema', { id }) ? 'fallo' : 'cargando', inversores: [], links: [], cabe: false }
  const m = f.sistema.monitoreo, I = f.sistema.equipos.filter((e) => e.tipo === 'inversor')
  const links = !m ? [] : (m.links ?? [m]).map((l) => ({ linkId: l.linkId, inversorId: l.inversorId ?? (I.length === 1 ? I[0]!.id : null) }))
  return { id, nombre, falta: null, links, cabe: !links.length || links.length < I.length, inversores: I.map((e, i) => ({ id: e.id, nombre: `Inversor ${i + 1}`, detalle: [`${e.marca} ${e.modelo}`.trim(), e.serie && `serie ${e.serie}`].filter(Boolean).join(', '), link: links.find((l) => l.inversorId === e.id)?.linkId ?? null })) }
}

/** Los Links encendidos que aún no son de nadie. Al cliente no se le enseña ninguno. */
export function cercanos(): { linkId: string; inversor: string | null; senal: number | null; simulado: boolean }[] {
  return !quien.yo || soyCliente() ? [] : leer('linksCercanos', {}, 4000) ?? []
}
export const buscaCercanos = () => caduca('linksCercanos')

const motivo = (e: unknown) => (e instanceof ErrorDatos && e.estado === 0 ? 'Hace falta señal para esto.' : e instanceof Error ? e.message : 'No se pudo. Prueba otra vez.')
const cambio = (sistema: string) => { for (const n of ['fichaSistema', 'sistema', 'alertas', 'ahora', 'instalacion', 'escaneos'] as const) caduca(n, sistema); caduca('flota'); caduca('linksCercanos') }
/** Devuelve el motivo si no se pudo. */
export async function vincula(sistema: string, q: { linkId: string; codigo: string; metodo: 'qr' | 'wifi' | 'manual'; inversor?: string }): Promise<string | null> {
  try { await mandar('vincular', { id: sistema, entrada: { linkId: q.linkId, codigo: q.codigo, metodo: q.metodo, ...(q.inversor && { inversorId: q.inversor }) } }) } catch (e) { return motivo(e) }
  cambio(sistema); return null
}
export async function desvincula(sistema: string, linkId: string): Promise<string | null> {
  try { await mandar('desvincular', { id: sistema, consulta: { link: linkId } }) } catch (e) { cambio(sistema); return motivo(e) }
  cambio(sistema); return null
}

/** Una dirección de un Link que lee varios en el cable, y el inversor que se ha dicho que es. */
export interface Direccion { idModbus: number; inversorId: string | null; detectado: string | null }
export const direccionesDe = (sistema: string, linkId: string): Direccion[] => (fichaDe(sistema)?.sistema.monitoreo?.links ?? [])
  .flatMap((l) => (l.linkId === linkId && l.idModbus ? [{ idModbus: l.idModbus, inversorId: l.inversorId, detectado: l.inversorDetectado }] : [])).sort((a, b) => a.idModbus - b.idModbus)
/** Dice qué inversor es cada dirección. Va la lista entera: la que no se nombra queda sin dueño. */
export async function asignaDirecciones(sistema: string, linkId: string, canales: { idModbus: number; inversorId: string }[]): Promise<string | null> {
  try {
    const monitoreo = await mandar('decirCanales', { id: sistema, consulta: { link: linkId }, entrada: { canales } })
    retocar('fichaSistema', { id: sistema }, (f) => ({ ...f, sistema: { ...f.sistema, monitoreo } }))
  } catch (e) { cambio(sistema); return motivo(e) }
  cambio(sistema); return null
}

export interface Marcha { /** El equipo que el Link dice que lee; con varios en el cable, cuántos van. Nulo: aún ninguno. */ detectado: string | null; /** La hora de su primera lectura aquí; con varios, cuántos van. Nulo: ninguna. */ lectura: string | null; /** Todos han dicho qué son, o han mandado su lectura. */ detectados: boolean; leidos: boolean; enLinea: boolean; /** No coincide con la ficha: lo que dice el servidor. */ distinto: string | null; /** Sin sol el inversor duerme: hasta el día no habrá lectura. */ duerme: boolean }
export function marchaDe(sistema: string, linkId: string): Marcha {
  const m = fichaDe(sistema)?.sistema.monitoreo, varias = m?.links?.filter((q) => q.linkId === linkId) ?? [], L = varias.length ? varias : m?.linkId === linkId ? [m] : [], n = L.length
  const a = leer('alertas', { id: sistema }, 60_000)?.find((q) => q.codigo === 'equipo.distinto' && !q.hasta)
  const E = L.flatMap((l) => l.inversorDetectado ?? []), T = L.flatMap((l) => l.ultimaLectura ?? []).sort(), t = T.length ? deTs(T.at(-1)!, hora.zona) : null
  const detectados = !!n && E.length === n, leidos = !!n && T.length === n, van = (k: number) => (k ? `${k} de ${n}` : null), modelos = [...new Set(E)]
  return { detectados, leidos, detectado: !detectados ? van(E.length) : n === 1 ? E[0]! : modelos.length === 1 ? `${n} × ${modelos[0]}` : modelos.join(', '), lectura: !leidos ? van(T.length) : reloj(t!.h), enLinea: L.some((l) => l.enLinea), distinto: n && a ? a.tecnico ?? a.titulo : null, duerme: fichaDe(sistema)?.sistema.situacion.tono === 'descanso' }
}
/** Mientras se espera la primera lectura, se vuelve a preguntar. */
export function miraMarcha(sistema: string) { caduca('fichaSistema', sistema); caduca('alertas', sistema) }
