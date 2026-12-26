import { EDIFICIOS } from '@/escena/catalogo'
import type { EscenaProps } from '@/escena/tipos'

/** La casa sin WebGL: la foto de día o la de noche. */
export const EscenaFija = ({ escena, ancho, etiqueta, apagada, luces = true, noche }: EscenaProps & { noche?: boolean }) => {
  const ed = EDIFICIOS[escena], f = noche ?? document.documentElement.dataset.noche !== undefined
  return <img src={String(f ? ed.noche : ed.dia)} alt={etiqueta} width={ancho} height={ancho / ed.proporcion} style={{ display: 'block', opacity: apagada ? 0.6 : 1, filter: luces ? undefined : 'brightness(.5) saturate(.6)' }} />
}
