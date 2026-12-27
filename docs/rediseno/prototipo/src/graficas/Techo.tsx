import { muelles } from '../../../tokens'
import type { DiaV } from '../datos/secciones.ts'
import { num } from '../datos/modelo.ts'
import { Clima } from '../dibujos/clima'
import { useAncho, useMuelle, useVisto } from '../movimiento'
import { redondo, Trama, useIds } from './comun'
import { elige } from './elige.ts'

/**
 * El techo, de la semana pasada a la que viene, con hoy en medio. Lo que ya fue es una barra llena con la raya de lo que se había dicho; lo que viene, un tubo entre
 * lo menos y lo más que se espera. Así se ve de una vez cuánto creerle al pronóstico.
 */
export function Techo({ d, alto, sel, elegir }: { d: DiaV[]; alto: number; sel: number | null; elegir: (i: number | null) => void }) {
  const [ref, { w }] = useAncho<HTMLDivElement>(330), [vis, visto] = useVisto<HTMLDivElement>(), k = useMuelle(visto ? 1 : 0, muelles.espacio.lento), id = useIds(), n = d.length, IZQ = 34, cw = (w - IZQ - 2) / n, a = Math.min(38, cw * 0.66), apretado = cw < 27, PIE = apretado ? 58 : 84, H = alto - PIE - 10, top = redondo(Math.max(1, ...d.map((q) => Math.max(q.alto ?? 0, q.fue ?? 0, q.dicho ?? 0)))), y = (v: number) => 10 + (1 - v / top) * H, X = (i: number) => IZQ + (i + 0.5) * cw, hoy = d.findIndex((q) => q.en === 0), m = d[sel ?? Math.max(0, hoy)]!, R = Math.min(9, a / 2.4), ic = Math.min(32, cw * 0.96)
  return <div ref={vis}><div ref={ref} style={{ height: alto, position: 'relative' }}><svg width={w} height={alto} role="slider" tabIndex={0} className="gs" aria-label="Lo que dio el techo y lo que se espera" aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={sel ?? Math.max(0, hoy)} aria-valuetext={`${m.largo}: ${m.en < 0 ? `${num(m.fue, 0)}, se dijo ${num(m.dicho, 0)}` : `entre ${num(m.bajo, 0)} y ${num(m.alto, 0)}`} kilovatios hora`} {...elige(n, sel, elegir, (x) => Math.floor((x - IZQ) / cw), Math.max(0, hoy))}>
    <defs><Trama id={id('t')} color="var(--sol)" paso={5} grueso={1.8} /></defs>
    {[top, top / 2, 0].map((v) => <g key={v}><path d={`M${IZQ} ${y(v)}H${w}`} stroke={v ? 'var(--rejilla)' : 'var(--linea)'} strokeWidth={v ? 1 : 1.5} /><text x={IZQ - 8} y={y(v) + 4} textAnchor="end" className="eje">{num(v, 0)}</text></g>)}
    {hoy >= 0 && <rect x={IZQ + hoy * cw + 1} y="2" width={cw - 2} height={alto - 4} rx={Math.min(14, cw / 2.4)} fill="var(--sol)" opacity=".16" />}
    {d.map((q, i) => { const on = sel === null || sel === i, x = X(i) - a / 2, llena = q.fue !== null, h = Math.max(2, (y(0) - y(q.fue ?? 0)) * k); return <g key={q.id}><g opacity={on ? 1 : 0.42} style={{ transition: 'opacity .15s' }}>
      {q.alto !== null && q.bajo !== null && <><rect x={x} y={y(q.alto * k)} width={a} height={Math.max(4, y(0) - y(q.alto * k) - 1)} rx={R} fill="var(--sol)" opacity=".16" /><rect x={x} y={y(q.alto * k)} width={a} height={Math.max(4, y(q.bajo * k) - y(q.alto * k))} rx={R} fill={`url(#${id('t')})`} />{q.kwh !== null && <path d={`M${x} ${y(q.kwh * k)}h${a}`} stroke="var(--solTrazo)" strokeWidth="2.500" strokeLinecap="round" />}</>}
      {llena && <rect x={x} y={y(0) - h} width={a} height={h - 1} rx={R} fill="var(--sol)" />}
      {q.dicho !== null && <path d={`M${x - 3} ${y(q.dicho)}h${a + 6}`} stroke="var(--tinta)" strokeWidth="2.500" strokeLinecap="round" />}
      </g><text x={X(i)} y={alto - PIE + 22} textAnchor="middle" className="eje" fontWeight={q.en === 0 || sel === i ? 700 : 500}>{apretado && q.en !== 0 ? q.t[0] : q.t}</text>
      {q.max !== null && !apretado && <text x={X(i)} y={alto - 8} textAnchor="middle" className="eje fuerte">{q.max}°</text>}</g> })}
  </svg><div className="c48" aria-hidden style={{ top: 'auto', bottom: apretado ? 8 : 20, height: ic }}>{d.map((q, i) => q.cielo && <span key={q.id} style={{ left: X(i) }}><Clima c={q.cielo} t={ic} /></span>)}</div></div></div>
}
