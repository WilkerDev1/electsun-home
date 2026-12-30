/** Los relojes que se conectan solos con este teléfono: sin código y sin preguntarle al servidor. */
import { useEffect, useState } from 'react'
import { alReloj, relojesPuestos, type RelojPuesto } from './puente.ts'

/** Lo último que se supo, para no empezar en blanco al volver a Ajustes. */
let sabido: RelojPuesto[] = []
/** Al día mientras se mira: al abrir, cuando uno llega o se va y al volver a la app. */
export function useRelojesPuestos(): RelojPuesto[] {
  const [L, poner] = useState(sabido)
  useEffect(() => {
    let sigue = true, vez = 0
    // La respuesta que cuenta es la de la última pregunta.
    const mira = () => { const v = ++vez; void relojesPuestos().then((r) => { if (sigue && v === vez) poner((sabido = r ?? [])) }) }
    const alVolver = () => { if (document.visibilityState === 'visible') mira() }
    mira(); const deja = alReloj(mira); document.addEventListener('visibilitychange', alVolver)
    return () => { sigue = false; deja(); document.removeEventListener('visibilitychange', alVolver) }
  }, [])
  return L
}
/** Wear OS le añade al nombre cuatro letras entre paréntesis. */
export const nombreReloj = (n: string) => n.replace(/\s*\([^()]*\)$/, '').trim() || 'Reloj'
