import { anDe, sitioDe, type Etiqueta, type Rotulo } from './encima.ts'

/** Una etiqueta en SVG, con su centro en `x`, `y`. La misma en la silueta y en la lista de capas. */
export function Etiq({ e, x = 0, y = 0 }: { e: Etiqueta; x?: number; y?: number }) {
  const an = anDe(e), hoja = e.forma === 'hoja', tx = e.icono ? 7 : 0
  return <g className="pin-o" transform={`translate(${x} ${y})`} opacity={e.op}>
    <rect x={-an / 2} y="-8.500" width={an} height="17" rx={hoja ? 4.5 : 8.5} fill={e.fondo} stroke={e.borde} strokeWidth={e.grueso} strokeDasharray={e.raya ? '3 2.5' : undefined} />
    {hoja && <path d={`M${-an / 4} -11v4.500M${an / 4} -11v4.500`} stroke={e.borde} strokeWidth="2" strokeLinecap="round" />}
    {e.icono && <path d={e.icono} transform={`translate(${-an / 2 + 4} -6.500) scale(.54)`} fill="none" stroke={e.tinta} strokeWidth="2.600" strokeLinecap="round" strokeLinejoin="round" />}
    <text x={tx} y="4" textAnchor="middle" fill={e.tinta}>{e.t}</text></g>
}
/** La de un punto de la silueta, en su lado. `r`: lo que mide el punto. */
export const etiqueta = (q: Rotulo, r: number) => { const [x, y] = sitioDe(q, r); return <Etiq e={q.e} x={x} y={y} /> }
