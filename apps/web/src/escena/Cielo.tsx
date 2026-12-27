import { cielos, color } from '../../tokens'
import { azar, sol } from '../datos/modelo.ts'
import { trazo } from '../formas'
const hex = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16))
const mezcla = (a: string, b: string, k: number) => { const p = hex(a), q = hex(b); return `rgb(${p.map((v, i) => Math.round(v + (q[i]! - v) * k)).join(',')})` }
/** Cuánto ha oscurecido abajo, de 0 a 1. Va y viene alrededor del momento en que la escena pasa a ser de noche, para que al arrastrar la hora no salte. */
export const oscuridad = (h: number) => Math.min(1, Math.max(0, (1 - sol(h).altura) / 3.2))
/** El suelo de una escena en tarjeta: de la hora que se mira, como el cielo, no del tema de la app. */
export const suelo = (h: number) => mezcla('#DCE9F2', '#0C1626', oscuridad(h))
/** El de una escena a todo el ancho: si la hora y el tema van juntos, es el propio fondo de la página y no se nota dónde acaba. */
const pagina = (h: number) => mezcla(color.dia.fondo, color.noche.fondo, oscuridad(h))
export function coloresCielo(h: number, nubes = 0) {
  const a = h > 12.8 || h < 6 ? sol(h).altura : sol(h).altura + 6, i = Math.max(1, cielos.findIndex((c) => c.altura >= a)), x = cielos[i - 1]!, y = cielos[i]!, k = Math.min(1, Math.max(0, (a - x.altura) / (y.altura - x.altura)))
  return x.colores.map((c, j) => { const p = hex(c), q = hex(y.colores[j]!), r = p.map((v, n) => v + (q[n]! - v) * k), l = (r[0]! + r[1]! + r[2]!) / 3; return `rgb(${r.map((v) => Math.round(v + (l * 1.02 - v) * nubes * 0.5)).join(',')})` })
}
const NUBE = trazo('nube', 'nube', 0, 50)
/** Cielo del héroe: degradado por la altura del sol, nubes con la forma del sistema y estrellas. */
export function Cielo({ h, nubes, hasta = pagina(h), corte = 100, ancho }: { h: number; nubes: number; hasta?: string; corte?: number; ancho?: number }) {
  // En un cielo ancho las estrellas no crecen: salen más.
  const V = ancho ? Math.max(400, Math.round(ancho / 1.25)) : 400
  const c = coloresCielo(h, nubes), noche = Math.min(1, Math.max(0, (-1 - sol(h).altura) / 9))
  return (
    <div aria-hidden className="cielo" style={{ background: `linear-gradient(180deg, ${c[0]} 0%, ${c[1]} ${corte * 0.42}%, ${c[2]} ${corte * 0.74}%, ${hasta} ${corte}%)` }}>
      {noche > 0 && <svg className="estrellas" viewBox={`0 0 ${V} 300`} preserveAspectRatio="xMidYMin slice" style={{ opacity: noche }}>{Array.from({ length: Math.min(120, Math.round((46 * V) / 400)) }, (_, i) => <circle key={i} cx={azar(i) * V} cy={azar(i + 90) * 210} r={0.4 + azar(i + 40) * 0.8} fill="#DCE8FF" opacity={0.25 + 0.6 * azar(i + 7)} />)}</svg>}
      <div className="nubes" style={{ opacity: (0.35 + nubes * 0.6) * (1 - noche * 0.82) }}>{([[13, 92, 90, 11], [86, 66, 115, 14], [75, 176, 66, 9], [23, 196, 50, 12]] as const).map(([x, y, s, t], i) => <svg key={i} viewBox="-50 -50 100 100" style={{ left: `${x}%`, top: y, width: s, height: s, opacity: 0.6 - i * 0.09, animationDuration: `${t}s` }}><path d={NUBE} fill="#fff" /></svg>)}</div>
    </div>
  )
}
