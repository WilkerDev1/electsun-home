/**
 * La copia en este aparato del orden del inicio. Hay una por papel, con su dueño. Si entra otra persona y la anterior no ha subido,
 * se aparta con su nombre hasta que vuelva: lo de otro no se enseña ni se manda, pero tampoco se pierde.
 */
import { mirando } from './mirar.ts'

export interface De { /** De quién es la copia. */ u: string; /** Aún no ha llegado al servidor. */ p: boolean }
export const local = (papel: string) => `panel-${papel}`, marca = (papel: string) => `panel-${papel}-de`
const apartada = (papel: string, u: string) => `panel-${papel}-espera-${u}`
/** Lo que no cupo en el almacén. Vale mientras esté abierta: lo que se lee después de escribir es siempre lo escrito. */
const sinSitio = new Map<string, string | null>()
export const lee = (k: string) => { if (mirando) return null; if (sinSitio.has(k)) return sinSitio.get(k)!; try { return localStorage.getItem(k) } catch { return null } }
export const escribe = (k: string, v: string | null) => { if (mirando) return; try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); sinSitio.delete(k) } catch { sinSitio.set(k, v) } }
/** Las claves que empiezan así, también las que no cupieron en el aparato. */
export const claves = (prefijo: string): string[] => {
  let enSitio: string[] = []
  try { enSitio = Object.keys(localStorage) } catch { /* sin almacén, lo que haya en memoria */ }
  return [...new Set([...enSitio, ...sinSitio.keys()])].filter((k) => k.startsWith(prefijo) && lee(k) !== null)
}
export const de = (papel: string): De | null => { try { return JSON.parse(lee(marca(papel)) ?? 'null') as De | null } catch { return null } }
/** Una copia sin marca es de antes de guardarse en la cuenta: es de quien la ordenó en este aparato. */
export const suya = (papel: string, yo: string) => { const m = de(papel); return !m || m.u === yo }

/** Pone la copia de `yo`. La de otro que aún no haya subido queda apartada; la suya de antes ya no vale. */
export function pon(papel: string, yo: string, orden: string | null, pendiente: boolean) {
  const m = de(papel)
  // Nulo también es un orden: volvió al de fábrica y hay que decírselo al servidor.
  if (m && m.p && m.u !== yo) escribe(apartada(papel, m.u), lee(local(papel)) ?? 'null')
  escribe(apartada(papel, yo), null); escribe(local(papel), orden); escribe(marca(papel), JSON.stringify({ u: yo, p: pendiente }))
}
/** Si `yo` dejó algo sin subir cuando entró otra persona, vuelve a ser la copia. Dice si había algo. */
export function recupera(papel: string, yo: string) {
  const espera = lee(apartada(papel, yo)); if (espera === null) return false
  pon(papel, yo, espera === 'null' ? null : espera, true); return true
}
