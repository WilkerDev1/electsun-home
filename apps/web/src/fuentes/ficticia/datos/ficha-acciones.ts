/** La misma puerta que `src/datos/ficha-acciones.ts`, en memoria: lo que se cambia vale hasta recargar. */
import type * as Real from '../../../datos/ficha-acciones.ts'
import { FLOTA } from './flota.ts'
import { TECNICOS } from './negocio.ts'
import { puestosDe } from './ficha.ts'

export type { CambioF, DocFicha, Elegido, Encargado, EquipoConGarantias, GarantiaE, PasaV, TipoDoc, VeDoc } from '../../../datos/ficha-acciones.ts'
export const deLaCasa = () => true
export const deOficina = () => true

export const TIPOS_DOC: Real.TipoDoc[] = ['plano', 'manual', 'garantia', 'contrato', 'permiso', 'factura', 'otro']
export const opcionesVe = (): [Real.VeDoc, string][] => [['todos', 'El cliente también'], ['equipo', 'Oficina y técnico'], ['con_importes', 'Cliente y oficina'], ['oficina', 'Solo oficina']]
export const loVeElCliente = (v: Real.VeDoc) => v === 'todos' || v === 'con_importes'
const papeles = new Map<string, Real.DocFicha[]>(), elegidos = new Map<string, Real.Elegido>(), oyen = new Set<() => void>()
const avisa = () => oyen.forEach((f) => f())
const deMuestra = (): Real.DocFicha[] => [{ id: 'd1', nombre: 'Plano del techo', tipo: 'plano', ve: 'todos', foto: false, bytes: 480_000, hace: '12 ene', por: 'Rafael Peña', editable: true, abre: '#' }, { id: 'd2', nombre: 'Permiso de la distribuidora', tipo: 'permiso', ve: 'oficina', foto: true, bytes: 1_200_000, hace: 'ayer', por: 'Oficina', editable: true, abre: '#' }]
const suyos = (s: string) => papeles.get(s) ?? papeles.set(s, deMuestra()).get(s)!
export const documentosFicha: typeof Real.documentosFicha = (sistema) => ({ L: suyos(sistema), falta: null })
export const oyeElegidos = (f: () => void) => { oyen.add(f); return () => { oyen.delete(f) } }
export const elegidoDe = (s: string) => elegidos.get(s) ?? null
export function elige(s: string, archivo: File) { elegidos.set(s, { archivo, nombre: archivo.name.replace(/\.[^.]+$/, ''), tipo: 'otro', ve: null, clienteId: `${Date.now()}`, subiendo: false, fallo: null, de: '' }); avisa() }
export const escribeElegido: typeof Real.escribeElegido = (s, p) => { const e = elegidos.get(s); if (e) { elegidos.set(s, { ...e, ...p }); avisa() } }
export const suelta = (s: string) => { elegidos.delete(s); avisa() }
export async function sube(s: string) {
  const e = elegidos.get(s); if (!e?.ve || !e.nombre.trim()) return false
  papeles.set(s, [{ id: e.clienteId, nombre: e.nombre.trim(), tipo: e.tipo, ve: e.ve, foto: e.archivo.type.startsWith('image/'), bytes: e.archivo.size, hace: 'hoy', por: null, editable: true, abre: '#' }, ...suyos(s)]); suelta(s); return true
}
export const corregirDocumento: typeof Real.corregirDocumento = async (s, id, c) => { papeles.set(s, suyos(s).map((d) => (d.id === id ? { ...d, ...c } : d))); avisa(); return null }
export const quitarDocumento: typeof Real.quitarDocumento = async (s, id) => { papeles.set(s, suyos(s).filter((d) => d.id !== id)); avisa(); return null }

const encargados = new Map<string, string | null>()
export const encargadoActual: typeof Real.encargadoActual = (s) => { const id = encargados.has(s) ? encargados.get(s)! : TECNICOS[0]!.id; return { id, nombre: TECNICOS.find((t) => t.id === id)?.nombre ?? null } }
export const tecnicosQueHay = () => TECNICOS.map((t) => ({ id: t.id, nombre: t.nombre, ini: t.ini }))
export const visitasAlCambiar: typeof Real.visitasAlCambiar = () => ({ pasan: [], empezadas: [] })
export const cambiarTecnico: typeof Real.cambiarTecnico = async (s, t) => { encargados.set(s, t); avisa(); return null }

const garantias = new Map<string, Real.GarantiaE[]>()
export const garantiasDeEquipos: typeof Real.garantiasDeEquipos = (s, ids) => ids.map((id) => ({ id, serie: null, instalado: null, garantias: garantias.get(`${s}:${id}`) ?? [] }))
export const hoyIso = () => new Date().toISOString().slice(0, 10)
export const fechaCorta = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('es-DO', { day: 'numeric', month: 'short', year: 'numeric' })
export const masAnios = (iso: string | null, n: number) => { const d = iso ? new Date(`${iso}T12:00:00Z`) : new Date(); d.setFullYear(d.getFullYear() + n); return d.toISOString().slice(0, 10) }
export const anotarGarantias: typeof Real.anotarGarantias = async (s, ids, L) => { for (const id of ids) garantias.set(`${s}:${id}`, L); return null }

export const cambiarEdificio: typeof Real.cambiarEdificio = async (s, escena) => { const x = FLOTA.find((q) => q.id === s); if (x) x.escena = escena; avisa(); return null }
export const cambiosDe: typeof Real.cambiosDe = (s) => ({ falta: null, L: puestosDe(FLOTA.find((q) => q.id === s) ?? FLOTA[0]!).length ? [{ id: 'c1', quien: TECNICOS[0]!.nombre, hace: 'ayer', que: 'Breaker', detalle: ['Amperios: 100 A (antes 80 A)'], deshecho: false }] : [] })
