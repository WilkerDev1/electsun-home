/** La misma puerta que `src/datos/preferencias.ts`: en la demostración del diseñador, el orden se queda en el navegador. */
import { useMemo, useState } from 'react'
import type * as Real from '../../../datos/preferencias.ts'
import { mirando, negar } from '../../../ui/mirar.ts'

export type { Orden } from '../../../datos/preferencias.ts'
export const useOrdenInicio: typeof Real.useOrdenInicio = (papel) => {
  const k = `panel-${papel}`, [, latir] = useState(0), crudo = (() => { try { return mirando ? null : localStorage.getItem(k) } catch { return null } })()
  const v = useMemo(() => { try { return JSON.parse(crudo ?? 'null') as unknown } catch { return null } }, [crudo])
  return [v, (n) => { if (mirando) return negar(); try { n ? localStorage.setItem(k, JSON.stringify(n)) : localStorage.removeItem(k) } catch { /* sin almacén */ } latir((x) => x + 1) }]
}
