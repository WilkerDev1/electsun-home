/** Los relojes que se conectan solos con este teléfono, y cómo se juntan con los de la cuenta: cada reloj sale una vez. */
import { useCallback, useEffect, useState } from 'react'
import type { MiReloj } from '../datos/relojes.ts'
import { alReloj, relojesPuestos, type RelojPuesto } from './puente.ts'

/** Lo último que se supo, para no empezar en blanco al volver a Ajustes. */
let sabido: RelojPuesto[] = []
/** Al día mientras se mira: al abrir, cuando uno llega o se va y al volver a la app. Lo segundo vuelve a preguntar. */
export function useRelojesPuestos(): [RelojPuesto[], () => void] {
  const [L, poner] = useState(sabido), [vez, otra] = useState(0)
  useEffect(() => {
    let sigue = true, n = 0
    // La respuesta que cuenta es la de la última pregunta.
    const mira = () => { const v = ++n; void relojesPuestos().then((r) => { if (sigue && v === n) poner((sabido = r ?? [])) }) }
    const alVolver = () => { if (document.visibilityState === 'visible') mira() }
    mira(); const deja = alReloj(mira); document.addEventListener('visibilitychange', alVolver)
    return () => { sigue = false; deja(); document.removeEventListener('visibilitychange', alVolver) }
  }, [vez])
  return [L, useCallback(() => otra((v) => v + 1), [])]
}
/** Wear OS le añade al nombre cuatro letras entre paréntesis. */
export const nombreReloj = (n: string) => n.replace(/\s*\([^()]*\)$/, '').trim() || 'Reloj'

/** Un reloj, venga de donde venga. `puesto`: su número en este teléfono. `cuenta`: el de su sesión propia, con la que sigue por wifi. */
export interface UnReloj { id: string; nombre: string; estado: string; bien: boolean; quitado: boolean; puesto: string | null; cuenta: string | null }
const suelto = (r: MiReloj | undefined) => (!r || r.visto === 'Sin usar todavía' ? { estado: 'Sin conexión', bien: false } : r.visto === 'En uso' ? { estado: 'Por wifi', bien: true } : { estado: `Visto ${r.visto}`, bien: false })
export function juntaRelojes(P: RelojPuesto[], cuenta: MiReloj[]): UnReloj[] {
  const de = new Map(cuenta.map((r) => [r.id, r])), suyos = new Set(P.map((p) => p.vinculo))
  return [
    ...P.map((p) => {
      const r = p.vinculo ? de.get(p.vinculo) : undefined, e = p.quitado ? { estado: 'Quitado', bien: false } : p.conectado ? { estado: 'Conectado a este teléfono', bien: true } : suelto(r)
      return { id: p.id, nombre: nombreReloj(p.nombre), ...e, quitado: !!p.quitado, puesto: p.id, cuenta: r?.id ?? null }
    }),
    ...cuenta.filter((r) => !suyos.has(r.id)).map((r) => ({ id: r.id, nombre: r.nombre, ...suelto(r), quitado: false, puesto: null, cuenta: r.id })),
  ]
}
