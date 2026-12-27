/**
 * El orden del inicio. Va a la cuenta, para que salga igual en otro aparato, y se queda una copia en este: sin señal vale esa,
 * y lo que se ordenó sin señal sube al volver. Lo de otra persona en el mismo aparato no se enseña ni se manda.
 */
import { useEffect, useMemo, useState } from 'react'
import { caduca, leer, mandar, quien, recibir, visto } from '../fuentes/real/tienda.ts'

export interface Orden { id: string; t: number }
interface De { /** De quién es la copia. */ u: string; /** Aún no ha llegado al servidor. */ p: boolean }
const local = (papel: string) => `panel-${papel}`, marca = (papel: string) => `panel-${papel}-de`, clave = (papel: string) => `inicio-${papel}`
/** Lo que no cupo en el almacén. Vale mientras esté abierta: lo que se lee después de escribir es siempre lo escrito. */
const sinSitio = new Map<string, string | null>()
const lee = (k: string) => { if (sinSitio.has(k)) return sinSitio.get(k)!; try { return localStorage.getItem(k) } catch { return null } }
const escribe = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); sinSitio.delete(k) } catch { sinSitio.set(k, v) } }
const de = (papel: string): De | null => { try { return JSON.parse(lee(marca(papel)) ?? 'null') as De | null } catch { return null } }
/** Una copia sin marca es de antes de guardarse en la cuenta: es de quien la ordenó en este aparato. */
const suya = (papel: string, yo: string) => { const m = de(papel); return !m || m.u === yo }
const yendo = new Set<string>(), esperar = new Map<string, number>()
function envia(papel: string) {
  const yo = quien.yo?.id; if (!yo || yendo.has(papel) || Date.now() < (esperar.get(papel) ?? 0)) return
  const crudo = lee(local(papel)); let orden: Orden[] | null = null
  try { orden = JSON.parse(crudo ?? 'null') as Orden[] | null } catch { escribe(local(papel), null); return escribe(marca(papel), null) }
  const entrada = { orden }; yendo.add(papel)
  mandar('guardarPreferencia', { id: clave(papel), entrada }).then(() => {
    yendo.delete(papel); if (quien.yo?.id !== yo) return
    if (lee(local(papel)) !== crudo) return envia(papel)
    escribe(marca(papel), JSON.stringify({ u: yo, p: false })); recibir('preferencias', {}, { ...visto('preferencias', {}), [clave(papel)]: entrada }); caduca('preferencias')
  }, () => { yendo.delete(papel); esperar.set(papel, Date.now() + 30_000) })
}
/** Lo guardado (sin comprobar) y cómo guardarlo. Nulo: el de fábrica. */
export function useOrdenInicio(papel: string): [unknown, (v: Orden[] | null) => void] {
  const yo = quien.yo?.id ?? '', P = yo ? leer('preferencias', {}, 60_000) : undefined, [, latir] = useState(0)
  const crudo = suya(papel, yo) ? lee(local(papel)) : null
  const v = useMemo(() => { try { return JSON.parse(crudo ?? 'null') as unknown } catch { return null } }, [crudo])
  useEffect(() => {
    if (!yo) return
    const mia = suya(papel, yo); if (mia && de(papel)?.p) return envia(papel)
    if (!P) return
    const s = P[clave(papel)] as { orden?: Orden[] | null } | undefined
    if (s) { const n = s.orden ? JSON.stringify(s.orden) : null; if (!mia || n !== lee(local(papel))) { escribe(local(papel), n); escribe(marca(papel), JSON.stringify({ u: yo, p: false })); latir((k) => k + 1) } }
    else if (mia && lee(local(papel))) { escribe(marca(papel), JSON.stringify({ u: yo, p: true })); envia(papel) }
    else if (!mia) { escribe(local(papel), null); escribe(marca(papel), null) }
  })
  const guarda = (n: Orden[] | null) => { escribe(local(papel), n ? JSON.stringify(n) : null); if (yo) { escribe(marca(papel), JSON.stringify({ u: yo, p: true })); esperar.delete(papel); envia(papel) } latir((k) => k + 1) }
  return [v, guarda]
}
