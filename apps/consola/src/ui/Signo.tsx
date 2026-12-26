import type { ColorTema } from '@electsun/tokens'
import { SIGNOS, type NombreSigno } from './signos'

/** Un signo propio de la consola, con la misma caja y el mismo color que los de la app. */
export const Signo = ({ n, tamano = 20, color = 'tinta' }: { n: NombreSigno; tamano?: number; color?: ColorTema }) => (
  <svg width={`${tamano / 16}rem`} height={`${tamano / 16}rem`} viewBox="0 0 256 256" aria-hidden style={{ flex: 'none' }}><path d={SIGNOS[n]} fill={`var(--${color})`} /></svg>
)
