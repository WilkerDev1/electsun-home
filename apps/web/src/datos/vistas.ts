/**
 * Las vistas personalizadas. Lo que cambio se guarda al momento en el aparato y sube después; sin señal vale lo de aquí, y si
 * mientras tanto se cambió en otro aparato, se juntan los dos. Cada persona tiene sus copias: lo de otra en el mismo aparato
 * no se enseña ni se manda, ni se pierde. Lo que antes solo vivía en el aparato (`bloques-*`, `primero-*`) sube la primera vez.
 *
 * La pantalla compone con `compone` de `@electsun/vistas`, dando `capas` y `disponibles`, y cambia `mio` con las funciones de
 * ese paquete (`pon`, `quita`, `recoge`, `ordena`, `conoce`; en la oficina, además `marca`). Diseño en `docs/personalizar.md`.
 */
import { useEffect, useSyncExternalStore } from 'react'
import type { Api } from '@electsun/contratos'
import { esDeCliente, esDeSistema, papelDe, sumaAntes, type Cambios, type Capas, type Vista } from '@electsun/vistas'
import { ErrorDatos } from '../fuentes/real/fuente.ts'
import { caduca, leer, mandar, oir, quien, retocar, visto } from '../fuentes/real/tienda.ts'
import { conVozPropia } from '../fuentes/real/voz.ts'
import { capaDe, clave, deAqui, guardaCapa, mismaSesion, oye, rechazoDe, recuerda, subeInicio, subePendientes } from '../fuentes/real/vistas.ts'
import { escribe, lee } from '../ui/copiaOrden.ts'
import { mirando, negar } from '../ui/mirar.ts'

export type PlantillaVista = Api.PlantillaVista
export type PlantillasVista = Api.PlantillasVista
export type VistasDePlantilla = Api.VistasDePlantilla
export type DelCliente = Api.DelCliente
/** Qué capa mía se cambia: la de este sistema, o la que vale para todos. */
export type Alcance = 'este' | 'todos'
export interface LaVista {
  /** Las capas tal como están ahora, con lo mío aunque no haya subido. */
  capas: Capas
  /** Lo que se puede ver y añadir. Sin decirlo (aún no llegó), sale de las capas. */
  disponibles: string[] | undefined
  /** Lo mío del alcance que se cambia: sobre esto trabajan `pon`, `quita`, `ordena`… */
  mio: Cambios
  /** Aún no se sabe nada de la cuenta ni hay copia: se ve lo de fábrica. */
  cargando: boolean
  /** Por qué el servidor no aceptó lo último que se cambió; lo de la pantalla volvió a lo de la cuenta. */
  rechazo: string | null
  guarda(c: Cambios): void
  /** Quita lo mío, de este sistema y de todos. Lo de la oficina sigue. Devuelve cómo deshacerlo. */
  original(): () => void
  /** La oficina, en una vista de cliente: la plantilla del sistema, lo ajustado y lo que el cliente cambió. */
  plantilla: { id: string | null; nombre: string | null } | null
  ajuste: { cambios: Cambios; version: number; quien: string | null; cuando: string | null } | null
  delCliente: DelCliente[] | null
}

/**
 * Una vista para quien está dentro. `sistema`: el que se mira, o nulo en el inicio del técnico y de la oficina. `alcance`: qué
 * capa mía se cambia; en lo del cliente, la de esa casa; en la ficha de Electsun, la de todos los sistemas.
 */
export function useVista(vista: Vista, sistema: string | null, alcance: Alcance = esDeCliente(vista) ? 'este' : 'todos'): LaVista {
  const s = esDeSistema(vista) ? sistema : null, yo = mirando ? '' : quien.yo?.id ?? '', rol = quien.yo?.rol
  const n = s ? 'vistaSistema' as const : 'miVista' as const, p = { id: s ? `${s}/${vista}` : vista }
  if (quien.yo) leer(s ? 'vistaSistema' : 'miVista', p, 60_000)
  const S = useSyncExternalStore(oir, () => visto(n, p))
  const deEste = alcance === 'este' && s ? s : null
  const kT = yo ? clave(yo, vista, null) : '', kS = yo && s ? clave(yo, vista, s) : ''
  useSyncExternalStore(oye, () => `${kT && lee(kT)}|${kS && lee(kS)}`)
  const propia = !!rol && (rol === 'administrador' ? 'admin' : rol) === papelDe(vista), aqui = yo && propia ? deAqui(vista) : null
  let todos = capaDe(kT, S?.todos)
  // Sin haber hablado aún con la cuenta, lo ordenado aquí se sigue viendo.
  if (aqui && !S) todos = sumaAntes(todos, aqui.antes)
  const este = s ? capaDe(kS, S?.mio) : {}
  const mio = deEste ? este : todos

  useEffect(() => {
    if (!yo || !S) return
    for (const [k, hay] of [[kT, S.todos], [kS, S.mio]] as const) if (k && hay) recuerda(k, hay)
    if (aqui) {
      guardaCapa(yo, vista, null, sumaAntes(todos, aqui.antes), S.todos)
      escribe(`${aqui.donde}-subido`, yo)
    }
    if (propia && vista === `inicio-${papelDe(vista)}`) subeInicio(yo, papelDe(vista))
    subePendientes(yo)
  })

  const guarda = (c: Cambios) => { if (mirando) return negar(); if (yo) guardaCapa(yo, vista, deEste, c, (deEste ? S?.mio : S?.todos) ?? undefined) }
  const original = () => {
    const antes = { todos, este }
    if (mirando) { negar(); return () => {} }
    if (!yo) return () => {}
    if (Object.keys(todos).length) guardaCapa(yo, vista, null, {}, S?.todos)
    if (s && Object.keys(este).length) guardaCapa(yo, vista, s, {}, S?.mio ?? undefined)
    return () => {
      if (Object.keys(antes.todos).length) guardaCapa(yo, vista, null, antes.todos, undefined)
      if (s && Object.keys(antes.este).length) guardaCapa(yo, vista, s, antes.este, undefined)
    }
  }
  return {
    capas: { plantilla: S?.plantilla?.cambios ?? null, sistema: S?.sistema?.cambios ?? null, todos, mio: s ? este : null },
    disponibles: S?.disponibles, mio, cargando: !S && !(kT && lee(kT)) && !(kS && lee(kS)), guarda, original,
    rechazo: rechazoDe(deEste ? kS : kT),
    plantilla: S?.plantilla ? { id: S.plantilla.id, nombre: S.plantilla.nombre } : null,
    ajuste: S?.sistema ?? null, delCliente: S?.delCliente ?? null,
  }
}

// ── La oficina. Necesita señal: lo que ve otro no se cambia a ciegas. ──
/** Puede ajustar lo que ve un cliente desde la pantalla de ese cliente. Un técnico que mira, no. */
export const puedeAjustar = () => mirando?.como === 'cliente' && !mirando.sinDinero
/** Mirando como cliente todo se pide como él; lo de la oficina, con la voz de quien está dentro. Fuera de ahí, como siempre. */
const conLaSuya: typeof conVozPropia = (n, p) => (mirando ? conVozPropia(n, p) : mandar(n, p as never))
/** Hecho, o por qué no. `cambiada`: alguien lo tocó antes; ya se volvió a pedir, para enseñar lo suyo. */
export type Hecho<T = void> = { ok: T } | { mal: string; cambiada: boolean }
async function intenta<T>(f: () => Promise<T>, despues: () => void): Promise<Hecho<T>> {
  if (mirando && !puedeAjustar()) { negar(); return { mal: 'Solo estás mirando', cambiada: false } }
  const sigue = mismaSesion()
  try { const ok = await f(); if (sigue()) despues(); return { ok } } catch (e) {
    const x = e instanceof ErrorDatos ? e : null, cambiada = x?.codigo === 'version_vieja'
    if (cambiada && sigue()) despues()
    return { mal: x?.message ?? 'No se pudo guardar', cambiada }
  }
}
const otraVez = () => { caduca('vistaSistema'); caduca('plantillasVista') }
/** Lo que ve el cliente de ese sistema. `version`: la de `ajuste` sobre la que se trabajó. */
export const guardaAjuste = (sistema: string, vista: Vista, cambios: Cambios, version: number) => intenta(async () => {
  const sigue = mismaSesion(), r = await conLaSuya('guardarVistaSistema', { id: `${sistema}/${vista}`, entrada: { cambios, version } })
  // Mirando, lo que hay en memoria es lo que ve el cliente: no se le mezcla lo de la oficina.
  if (sigue() && !mirando) retocar('vistaSistema', { id: `${sistema}/${vista}` }, (v) => ({ ...v, sistema: r }))
  return r.version
}, otraVez)
export function usePlantillas(): PlantillasVista | undefined {
  leer('plantillasVista')
  return useSyncExternalStore(oir, () => visto('plantillasVista', {}))
}
export const crearPlantilla = (nombre: string, vistas: VistasDePlantilla) => intenta(() => conLaSuya('crearPlantillaVista', { entrada: { nombre, vistas } }), otraVez)
export const cambiarPlantilla = (id: string, cambio: { nombre?: string; vistas?: VistasDePlantilla }, version: number) => intenta(() => conLaSuya('editarPlantillaVista', { id, entrada: { ...cambio, version } }), otraVez)
/** Dice cuántos sistemas la usaban. */
export const borrarPlantilla = (id: string) => intenta(async () => (await conLaSuya('borrarPlantillaVista', { id })).sistemas, otraVez)
export const aplicarPlantilla = (plantillaId: string | null, sistemas: string[]) => intenta(async () => (await conLaSuya('asignarPlantillaVista', { entrada: { plantillaId, sistemas } })).sistemas, otraVez)

/** Lo que la oficina necesita para ajustar una vista de un cliente: la plantilla que usa, lo ajustado y lo que él cambió. */
export interface ParaAjustar { plantilla: { id: string; nombre: string; cambios: Cambios } | null; ajuste: { cambios: Cambios; version: number }; delCliente: DelCliente[] }
export const traeParaAjustar = (sistema: string, vista: Vista) => intenta(async (): Promise<ParaAjustar> => {
  const v = await conLaSuya('vistaSistema', { id: `${sistema}/${vista}` }), p = v.plantilla
  return { plantilla: p?.id ? { id: p.id, nombre: p.nombre ?? '', cambios: p.cambios } : null, ajuste: { cambios: v.sistema?.cambios ?? {}, version: v.sistema?.version ?? 0 }, delCliente: v.delCliente ?? [] }
}, () => {})
export const traePlantillas = () => intenta(() => conLaSuya('plantillasVista'), () => {})
/** A cuáles se les puede poner una plantilla. */
export const sistemasDePlantilla = () => intenta(async () => (await conLaSuya('sistemas')).map((s) => ({ id: s.id, nombre: s.nombre })), () => {})
