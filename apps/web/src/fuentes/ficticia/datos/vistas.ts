/** La misma puerta que `src/datos/vistas.ts`: en la demostración del diseñador no hay cuenta, todo se queda en el navegador. */
import { useSyncExternalStore } from 'react'
import { disponiblesDe, esDeCliente, esDeSistema, type Cambios, type Vista } from '@electsun/vistas'
import type * as Real from '../../../datos/vistas.ts'
import { escribe, lee } from '../../../ui/copiaOrden.ts'
import { mirando, negar } from '../../../ui/mirar.ts'
import { FLOTA } from './flota.ts'

export type { Alcance, DelCliente, Hecho, LaVista, ParaAjustar, PlantillasVista, PlantillaVista, VistasDePlantilla } from '../../../datos/vistas.ts'
const oyen = new Set<() => void>(), oye = (f: () => void) => { oyen.add(f); return () => { oyen.delete(f) } }
const trae = <T>(k: string, nada: T): T => { try { return (JSON.parse(lee(`vista:demo:${k}`) ?? 'null') as T | null) ?? nada } catch { return nada } }
const pon = (k: string, v: unknown) => { escribe(`vista:demo:${k}`, JSON.stringify(v)); oyen.forEach((f) => f()) }
export const puedeAjustar: typeof Real.puedeAjustar = () => mirando?.como === 'cliente' && !mirando.sinDinero
const todo = (): Real.PlantillasVista => trae('plantillas', { plantillas: [], ajustados: [] })
const ajuste = (s: string, v: Vista) => trae<{ cambios: Cambios; version: number }>(`ajuste:${v}:${s}`, { cambios: {}, version: 0 })

export const useVista: typeof Real.useVista = (vista, sistema, alcance = esDeCliente(vista) ? 'este' : 'todos') => {
  const s = esDeSistema(vista) ? sistema : null, deEste = alcance === 'este' && s ? s : null
  useSyncExternalStore(oye, () => `${lee(`vista:demo:${vista}:todos`)}|${lee(`vista:demo:${vista}:${s}`)}|${lee('vista:demo:plantillas')}|${lee(`vista:demo:ajuste:${vista}:${s}`)}`)
  const todos = trae<Cambios>(`${vista}:todos`, {}), este = s ? trae<Cambios>(`${vista}:${s}`, {}) : {}
  const p = s && esDeCliente(vista) ? todo().plantillas.find((q) => q.sistemas.includes(s)) : undefined, a = s && esDeCliente(vista) ? ajuste(s, vista) : null
  const plantilla = p?.vistas[vista as keyof Real.VistasDePlantilla] ?? null
  const guarda = (c: Cambios) => { if (mirando) return negar(); pon(`${vista}:${deEste ?? 'todos'}`, c) }
  return {
    capas: { plantilla, sistema: a?.cambios ?? null, todos, mio: s ? este : null },
    disponibles: esDeCliente(vista) ? [...disponiblesDe(vista, 'cliente', [plantilla, a?.cambios])] : undefined,
    mio: deEste ? este : todos, cargando: false, rechazo: null, guarda,
    original() {
      if (mirando) { negar(); return () => {} }
      pon(`${vista}:todos`, {}); if (s) pon(`${vista}:${s}`, {})
      return () => { pon(`${vista}:todos`, todos); if (s) pon(`${vista}:${s}`, este) }
    },
    plantilla: p ? { id: p.id, nombre: p.nombre } : null,
    ajuste: a && { ...a, quien: null, cuando: null },
    delCliente: null,
  }
}
export const guardaAjuste: typeof Real.guardaAjuste = async (sistema, vista, cambios, version) => {
  if (ajuste(sistema, vista).version !== version) return { mal: 'Alguien lo cambió mientras tanto.', cambiada: true }
  pon(`ajuste:${vista}:${sistema}`, { cambios, version: version + 1 })
  return { ok: version + 1 }
}
export const usePlantillas: typeof Real.usePlantillas = () => { useSyncExternalStore(oye, () => lee('vista:demo:plantillas')); return todo() }
export const crearPlantilla: typeof Real.crearPlantilla = async (nombre, vistas) => {
  const T = todo(), n: Real.PlantillaVista = { id: `p${Date.now()}`, nombre, vistas, version: 1, quien: null, cuando: new Date().toISOString(), sistemas: [] }
  pon('plantillas', { ...T, plantillas: [...T.plantillas, n] })
  return { ok: n }
}
export const cambiarPlantilla: typeof Real.cambiarPlantilla = async (id, cambio, version) => {
  const T = todo(), p = T.plantillas.find((q) => q.id === id)
  if (!p || p.version !== version) return { mal: 'Alguien lo cambió mientras tanto.', cambiada: true }
  const n = { ...p, ...cambio, version: version + 1 }
  pon('plantillas', { ...T, plantillas: T.plantillas.map((q) => (q.id === id ? n : q)) })
  return { ok: n }
}
export const borrarPlantilla: typeof Real.borrarPlantilla = async (id) => {
  const T = todo(), n = T.plantillas.find((q) => q.id === id)?.sistemas.length ?? 0
  pon('plantillas', { ...T, plantillas: T.plantillas.filter((q) => q.id !== id) })
  return { ok: n }
}
export const aplicarPlantilla: typeof Real.aplicarPlantilla = async (plantillaId, sistemas) => {
  const T = todo()
  pon('plantillas', { ...T, plantillas: T.plantillas.map((q) => ({ ...q, sistemas: [...q.sistemas.filter((s) => !sistemas.includes(s)), ...(q.id === plantillaId ? sistemas : [])] })) })
  return { ok: sistemas.length }
}
export const traeParaAjustar: typeof Real.traeParaAjustar = async (sistema, vista) => {
  const p = todo().plantillas.find((q) => q.sistemas.includes(sistema)), a = ajuste(sistema, vista), suyo = { quien: 'El cliente', todos: trae<Cambios>(`${vista}:todos`, {}), mio: trae<Cambios>(`${vista}:${sistema}`, {}) }
  return { ok: { plantilla: p ? { id: p.id, nombre: p.nombre, cambios: p.vistas[vista as keyof Real.VistasDePlantilla] ?? {} } : null, ajuste: a, delCliente: [suyo.todos, suyo.mio].some((c) => Object.keys(c).some((k) => k !== 'conocidas')) ? [suyo] : [] } }
}
export const traePlantillas: typeof Real.traePlantillas = async () => ({ ok: todo() })
export const sistemasDePlantilla: typeof Real.sistemasDePlantilla = async () => ({ ok: FLOTA.map((x) => ({ id: x.id, nombre: x.nombre })) })
