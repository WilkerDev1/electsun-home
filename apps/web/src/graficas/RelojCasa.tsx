import { muelles } from '../../tokens'
import type { HoraCasa } from '../datos/secciones.ts'
import { num, PONE, SALE } from '../datos/modelo.ts'
import { trazo } from '../formas'
import { useMuelle, useVisto } from '../movimiento'
import { horaEje, Trama, useIds } from './comun'
import { elige } from './elige.ts'
import { fijo } from '../nativo/letra.ts'

const R = 100, R0 = 46, RAD = Math.PI / 180
/** Las doce del día arriba, donde está el sol, y la medianoche abajo. */
const ang = (h: number) => (h - 12) * 15 - 90, en = (h: number, r: number) => `${(Math.cos(ang(h) * RAD) * r).toFixed(2)} ${(Math.sin(ang(h) * RAD) * r).toFixed(2)}`
const cuna = (h: number, r0: number, r1: number, aire = 0.09) => `M${en(h + aire, r0)}L${en(h + aire, r1)}A${r1} ${r1} 0 0 1 ${en(h + 1 - aire, r1)}L${en(h + 1 - aire, r0)}A${r0} ${r0} 0 0 0 ${en(h + aire, r0)}Z`
/** Un día corriente de la casa en un reloj de 24 horas: cuánto gasta a cada una, y quién se lo da, del centro hacia afuera. */
export function RelojCasa({ d, ahora, sel, elegir, calle, bateria, t }: { d: (HoraCasa | null)[]; ahora: number | null; sel: number | null; elegir: (h: number | null) => void; calle: boolean; bateria: boolean; t: number }) {
  const [ref, visto] = useVisto<HTMLDivElement>(), k = useMuelle(visto ? 1 : 0, muelles.espacio.lento), id = useIds(), top = Math.max(0.1, ...d.map((q) => q?.kw ?? 0)), mas = d.findIndex((q) => q?.kw === top), h = sel ?? mas, q = d[h] ?? null, r = (kw: number) => R0 + (kw / top) * (R - R0) * k
  return <div ref={ref} className="reloj-c" style={{ width: t, height: t }}><svg viewBox="-116 -116 232 232" width={t} height={t} role="slider" tabIndex={0} className="gs redondo" aria-label="Consumo por hora" aria-valuemin={0} aria-valuemax={23} aria-valuenow={h} aria-valuetext={`${horaEje(h)}: ${num(q?.kw ?? null)} kilovatios`}
    {...elige(24, sel, elegir, (x, y, c) => { const X = x - c.width / 2, Y = y - c.height / 2, l = Math.hypot(X, Y) / (c.width / 232); return l < 20 || l > 116 ? null : Math.floor((((Math.atan2(Y, X) / RAD + 90) / 15 + 12) % 24 + 24) % 24) }, mas)}>
    <defs><Trama id={id('c')} color="var(--calle)" paso={5} grueso={2.6} /><Trama id={id('s')} color="var(--tinta2)" paso={5} grueso={1.4} giro={-45} /></defs>
    <path d={`M${en(PONE, R + 3)}A${R + 3} ${R + 3} 0 0 1 ${en(SALE + 24, R + 3)}L${en(SALE, R0 - 3)}A${R0 - 3} ${R0 - 3} 0 0 0 ${en(PONE, R0 - 3)}Z`} fill="var(--noche)" />
    {[0.5, 1].map((f) => <circle key={f} r={R0 + (R - R0) * f} fill="none" stroke="var(--rejilla)" />)}
    {d.map((c, i) => { if (!c) return null; const P = [['var(--sol)', c.sol], ...(bateria ? [['var(--bateria)', c.bateria]] : []), ...(calle ? [[`url(#${id('c')})`, c.calle]] : []), ['var(--casa)', c.planta], [`url(#${id('s')})`, c.sin]] as [string, number][]; let s = 0; return <g key={i} opacity={sel === null || sel === i ? 1 : 0.4} style={{ transition: 'opacity .15s' }}>{P.map(([f, v], j) => { const a = r(s), b = r(s + v); s += v; return b - a > 0.3 && <path key={j} d={cuna(i, a, b)} fill={f} /> })}</g> })}
    <path d={cuna(h, R + 4.5, R + 8, 0)} fill="var(--tinta)" />
    {[0, 6, 18].map((x) => <text key={x} x={x === 0 ? 0 : x === 6 ? -R - 4 : R + 4} y={x ? 4 : R + 13} textAnchor={x === 0 ? 'middle' : x === 6 ? 'start' : 'end'} className="eje" style={{ fontSize: `${fijo(12) * (232 / t)}px`, paintOrder: 'stroke', stroke: 'var(--fondo-celda)', strokeWidth: 5 }}>{x === 0 ? '12 am' : horaEje(x)}</text>)}
    <g transform={`translate(0 ${-R - 6})`}><path d={trazo('galleta12', 'galleta12', 0, 8.5)} fill="var(--sol)" stroke="var(--fondo-celda)" strokeWidth="2" /></g>
    {ahora !== null && <path d={`M${en(ahora, R0 - 9)}L${en(ahora, R0 - 3)}`} stroke="var(--tinta)" strokeWidth="3" strokeLinecap="round" />}
  </svg><div className="reloj-m" aria-hidden><b>{num(q?.kw ?? null, (q?.kw ?? 0) < 10 ? 1 : 0)}<small>kW</small></b><span>{horaEje(h)}</span></div></div>
}
