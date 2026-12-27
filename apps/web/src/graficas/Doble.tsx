import { muelles } from '../../tokens'
import type { TramoE } from '../datos/secciones.ts'
import { num } from '../datos/modelo.ts'
import { useAncho, useMuelle, useVisto } from '../movimiento'
import { redondo, Trama, useIds } from './comun'
import { elige } from './elige.ts'

/** Un rectángulo con las esquinas redondeadas solo por arriba o solo por abajo. */
const punta = (x: number, y: number, a: number, h: number, r: number, sube: boolean) => { const q = Math.min(r, h, a / 2); return sube ? `M${x} ${y + h}V${y + q}Q${x} ${y} ${x + q} ${y}H${x + a - q}Q${x + a} ${y} ${x + a} ${y + q}V${y + h}Z` : `M${x} ${y}V${y + h - q}Q${x} ${y + h} ${x + q} ${y + h}H${x + a - q}Q${x + a} ${y + h} ${x + a} ${y + h - q}V${y}Z` }
/**
 * Hacia arriba, lo producido contra lo esperado; hacia abajo, lo gastado y de dónde salió. Las dos con la misma escala, así una barra más larga que la otra
 * dice sola si sobró o faltó. Lo que no se midió queda en blanco.
 */
export function Doble({ d, alto, sel, elegir, calle, bateria, nombre = 'Producido y gastado', tinte }: { /** Para otra pareja: qué es y el color de cada lado; el de abajo va a rayas. */ nombre?: string; tinte?: { arriba: string }; d: Pick<TramoE, 'id' | 't' | 'largo' | 'pv' | 'casa' | 'origen' | 'esperado'>[]; alto: number; sel: number | null; elegir: (i: number | null) => void; calle: boolean; bateria: boolean }) {
  const [ref, { w }] = useAncho<HTMLDivElement>(330), [vis, visto] = useVisto<HTMLDivElement>(), k = useMuelle(visto ? 1 : 0, muelles.espacio.lento), id = useIds(), n = d.length, IZQ = 36, paso = (w - IZQ - 4) / n, a = Math.min(40, paso * 0.72), H = alto - 12 - 22
  const arriba = redondo(Math.max(0.5, ...d.map((x) => Math.max(x.pv ?? 0, x.esperado ?? 0)))), abajo = redondo(Math.max(0.5, ...d.map((x) => x.casa ?? 0))), u = H / (arriba + abajo), cero = 12 + arriba * u, r = Math.min(7, a / 2.6), cada = n > 20 ? 5 : 1, m = d[sel ?? n - 1]!
  const X = (i: number) => IZQ + i * paso + (paso - a) / 2, largo = (i: number) => Math.min(1, k * (1 + (0.5 * (n - i)) / n))
  return <div ref={vis}><div ref={ref} style={{ height: alto }}><svg width={w} height={alto} role="slider" tabIndex={0} className="gs" aria-label={nombre} aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={sel ?? n - 1} aria-valuetext={`${m.largo}: ${num(m.pv)} y ${num(m.casa)} kilovatios hora`} {...elige(n, sel, elegir, (x) => Math.floor((x - IZQ) / paso))}>
    <defs><Trama id={id('e')} color="currentColor" paso={5} grueso={1.3} /><Trama id={id('c')} color="var(--calle)" paso={6} grueso={3} /><Trama id={id('s')} color="var(--tinta2)" paso={6} grueso={1.6} giro={-45} /></defs>
    {[arriba, arriba / 2, 0, -abajo].map((v) => <g key={v}><path d={`M${IZQ} ${cero - v * u}H${w}`} stroke={v ? 'var(--rejilla)' : 'var(--linea)'} strokeWidth={v ? 1 : 1.5} /><text x={IZQ - 8} y={cero - v * u + 4} textAnchor="end" className="eje">{v < 0 && abajo * u < 15 ? '' : num(Math.abs(v), Math.abs(v) % 1 ? 1 : 0)}</text></g>)}
    {d.map((x, i) => {
      const on = sel === null || sel === i, z = largo(i), P = [['var(--sol)', x.origen?.sol ?? 0], ...(bateria ? [['var(--bateria)', x.origen?.bateria ?? 0]] : []), ...(calle ? [[`url(#${id('c')})`, x.origen?.calle ?? 0]] : []), ['var(--casa)', x.origen?.planta ?? 0], [`url(#${id('s')})`, x.origen?.sin ?? 0]].filter(([, v]) => (v as number) * u > 0.6) as [string, number][]; let y = cero + 2
      return <g key={x.id}><g opacity={on ? 1 : 0.38} style={{ transition: 'opacity .15s' }}>
        {sel === i && <rect x={IZQ + i * paso} y="6" width={paso} height={alto - 28} rx="10" fill="currentColor" opacity=".06" />}
        {x.esperado ? <><path d={punta(X(i), cero - x.esperado * u, a, x.esperado * u - 1, r, true)} fill={`url(#${id('e')})`} opacity=".26" /><path d={`M${X(i)} ${cero - x.esperado * u}h${a}`} stroke="currentColor" strokeWidth="1.500" opacity=".5" /></> : null}
        {x.pv !== null && <path d={punta(X(i), cero - Math.max(2, x.pv * u * z), a, Math.max(2, x.pv * u * z) - 1, r, true)} fill={tinte?.arriba ?? 'var(--sol)'} />}
        {x.casa !== null && (x.origen ? P.map(([c, v], j) => { const h = Math.max(1, v * u * z - (j < P.length - 1 ? 1.5 : 0)), t = <path key={j} d={j === P.length - 1 ? punta(X(i), y, a, h, r, false) : `M${X(i)} ${y}h${a}v${h}h${-a}Z`} fill={c} opacity={j ? 1 : 0.62} />; y += h + 1.5; return t }) : <path d={punta(X(i), y, a, Math.max(2, x.casa * u * z), r, false)} fill={tinte ? `url(#${id('c')})` : 'var(--casa)'} />)}
        </g>{(i % cada === 0 || sel === i || (n > 20 && i === n - 1 && i % cada > 2)) && (sel === null || sel === i || Math.abs(sel - i) >= Math.ceil(cada / 2)) && <text x={IZQ + (i + 0.5) * paso} y={alto - 5} textAnchor="middle" className="eje" fontWeight={sel === i ? 700 : 500}>{x.t}</text>}
      </g>
    })}
  </svg></div></div>
}
