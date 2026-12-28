import type { Grupo } from './grupos.ts'
import type { Trazada } from './ruta.ts'

/** El número de cada parada en la silueta, arriba a la derecha de su punto. `radio`: lo que mide el punto. */
export const numeros = (N: Trazada['N'], radio: (g: Grupo) => number) => N.map(({ g, t, an, hecha }) => { const r = radio(g) * 0.8; return <g key={t} className="pin-o" opacity={hecha ? 0.55 : 1}><rect x={r - an / 2} y={-r - 8.5} width={an} height="17" rx="8.500" /><text x={r} y={4 - r} textAnchor="middle">{t}</text></g> })
