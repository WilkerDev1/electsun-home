/**
 * El orden del inicio. Va a la cuenta, para que salga igual en otro aparato, y se queda una copia en este: sin señal vale esa,
 * y lo que se ordenó sin señal sube al volver. Lo de otra persona en el mismo aparato no se enseña ni se manda.
 */
import { useEffect, useMemo, useState } from 'react'
import { caduca, leer, mandar, quien, recibir, visto } from '../fuentes/real/tienda.ts'
import { de, escribe, lee, local, marca, pon, recupera, suya } from '../ui/copiaOrden.ts'
import { mirando, negar } from '../ui/mirar.ts'

export interface Orden { id: string; t: number }
const clave = (papel: string) => `inicio-${papel}`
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
  const yo = mirando ? '' : quien.yo?.id ?? '', P = yo ? leer('preferencias', {}, 60_000) : undefined, [, latir] = useState(0)
  const crudo = suya(papel, yo) ? lee(local(papel)) : null
  const v = useMemo(() => { try { return JSON.parse(crudo ?? 'null') as unknown } catch { return null } }, [crudo])
  useEffect(() => {
    if (!yo) return
    if (recupera(papel, yo)) { latir((k) => k + 1); return envia(papel) }
    const mia = suya(papel, yo); if (mia && de(papel)?.p) return envia(papel)
    if (!P) return
    const s = P[clave(papel)] as { orden?: Orden[] | null } | undefined
    if (s) { const n = s.orden ? JSON.stringify(s.orden) : null; if (!mia || n !== lee(local(papel))) { pon(papel, yo, n, false); latir((k) => k + 1) } }
    else if (mia && lee(local(papel))) { pon(papel, yo, lee(local(papel)), true); envia(papel) }
    else if (!mia) pon(papel, yo, null, false)
  })
  const guarda = (n: Orden[] | null) => { if (mirando) return negar(); const crudo = n ? JSON.stringify(n) : null; if (yo) { pon(papel, yo, crudo, true); esperar.delete(papel); envia(papel) } else escribe(local(papel), crudo); latir((k) => k + 1) }
  return [v, guarda]
}
