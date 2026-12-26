import { color, curvas, elevacion } from '../../../../docs/rediseno/tokens'

/**
 * El aspecto sale de los valores del rediseño, el único sitio donde se escriben: aquí solo se vuelven variables CSS.
 * De día y de noche se cambia con el sol de la planta, no con el reloj de quien mira.
 */
const vars = (t: Record<string, string>) => Object.entries(t).map(([k, v]) => `--${k}:${v}`).join(';')
const claves = Object.keys(color.dia)
export function ponerTema(): void {
  const s = document.createElement('style')
  s.textContent = `${claves.map((k) => `@property --${k}{syntax:'<color>';inherits:true;initial-value:#0000}`).join('')}
:root{color-scheme:light;${vars(color.dia)};${vars(curvas)};--flotando:${elevacion.flotante};transition:${claves.map((k) => `--${k} 700ms cubic-bezier(.34,.88,.34,1)`).join(',')}}
:root[data-noche]{color-scheme:dark;${vars(color.noche)}}
:root[data-arrastre]{transition-duration:150ms}
@media (prefers-reduced-motion:reduce){:root{transition:none}}`
  document.head.prepend(s)
}
export const TINTAS = color
