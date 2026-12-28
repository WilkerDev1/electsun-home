import type { PointerEvent } from 'react'
import type { Tono } from '../datos/ficha.ts'
import { TONO_SUCESO } from './tono.ts'
/** La cabeza de una marca: se toca y abre su alerta. Quien no ve la gráfica la tiene igual en los renglones de arriba. */
export const AsaSuceso = ({ x, g, t, tenue, toca }: { x: number; g: Tono; t: string; tenue?: boolean; toca: () => void }) => {
  const calla = (e: PointerEvent) => e.stopPropagation()
  return <g className="asa-s" opacity={tenue ? 0.5 : 1} onPointerDown={calla} onPointerUp={calla} onClick={(e) => { e.stopPropagation(); toca() }}><title>{t}</title><rect x={x - 18} y="0" width="36" height="32" fill="transparent" /><circle cx={x} cy="9" r="5.5" fill={TONO_SUCESO[g]} stroke="var(--fondo-celda, var(--celda))" strokeWidth="2" /></g>
}
