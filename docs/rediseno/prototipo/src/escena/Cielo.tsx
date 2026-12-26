import { cielos } from '../../../tokens'
import { azar, sol } from '../datos/modelo.ts'
import { trazo } from '../formas'
const hex = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16))
export function coloresCielo(h: number, nubes = 0) {
  const a = h > 12.8 || h < 6 ? sol(h).altura : sol(h).altura + 6, i = Math.max(1, cielos.findIndex((c) => c.altura >= a)), x = cielos[i - 1]!, y = cielos[i]!, k = Math.min(1, Math.max(0, (a - x.altura) / (y.altura - x.altura)))
  return x.colores.map((c, j) => { const p = hex(c), q = hex(y.colores[j]!), r = p.map((v, n) => v + (q[n]! - v) * k), l = (r[0]! + r[1]! + r[2]!) / 3; return `rgb(${r.map((v) => Math.round(v + (l * 1.02 - v) * nubes * 0.5)).join(',')})` })
}
const NUBE = trazo('nube', 'nube', 0, 50)
/** Cielo del héroe: degradado por la altura del sol, nubes con la forma del sistema y estrellas. Se funde con el fondo de la página. */
export function Cielo({ h, nubes, hasta = 'var(--fondo)', corte = 100 }: { h: number; nubes: number; hasta?: string; corte?: number }) {
  const c = coloresCielo(h, nubes), noche = Math.min(1, Math.max(0, (-1 - sol(h).altura) / 9))
  return (
    <div aria-hidden className="cielo" style={{ background: `linear-gradient(180deg, ${c[0]} 0%, ${c[1]} ${corte * 0.42}%, ${c[2]} ${corte * 0.74}%, ${hasta} ${corte}%)` }}>
      {noche > 0 && <svg className="estrellas" viewBox="0 0 400 300" preserveAspectRatio="xMidYMin slice" style={{ opacity: noche }}>{Array.from({ length: 46 }, (_, i) => <circle key={i} cx={azar(i) * 400} cy={azar(i + 90) * 210} r={0.4 + azar(i + 40) * 0.8} fill="#DCE8FF" opacity={0.25 + 0.6 * azar(i + 7)} style={i % 5 === 0 ? { animation: `brilla ${2.5 + azar(i) * 3}s ease-in-out infinite` } : undefined} />)}</svg>}
      <svg className="nubes" viewBox="0 0 400 300" preserveAspectRatio="xMidYMin slice" style={{ opacity: (0.35 + nubes * 0.6) * (1 - noche * 0.82) }}>{([[52, 92, 0.9, 11], [344, 66, 1.15, 14], [300, 176, 0.66, 9], [92, 196, 0.5, 12]] as const).map(([x, y, s, t], i) => <g key={i} transform={`translate(${x} ${y}) scale(${s})`}><path d={NUBE} fill="#fff" opacity={0.6 - i * 0.09} style={{ animation: `nada ${t}s ease-in-out infinite` }} /></g>)}</svg>
    </div>
  )
}
