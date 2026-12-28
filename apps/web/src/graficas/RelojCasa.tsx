import { muelles } from '../../tokens'
import type { HoraCasa } from '../datos/secciones.ts'
import { luna, num, PONE, SALE } from '../datos/modelo.ts'
import { trazo } from '../formas'
import { useMuelle, useVisto } from '../movimiento'
import { horaEje, Trama, useIds } from './comun'
import { elige } from './elige.ts'
import { horaEn, useGira } from './gira.ts'
import { fijo } from '../nativo/letra.ts'

const R = 100, R0 = 46, LADO = 232, /** Por donde va el sol, y de noche la luna. */ RC = R + 6, RAD = Math.PI / 180
/** Las doce del día arriba, donde está el sol, y la medianoche abajo. */
const ang = (h: number) => (h - 12) * 15 - 90, en = (h: number, r: number) => `${(Math.cos(ang(h) * RAD) * r).toFixed(2)} ${(Math.sin(ang(h) * RAD) * r).toFixed(2)}`
const cuna = (h: number, r0: number, r1: number, aire = 0.09) => `M${en(h + aire, r0)}L${en(h + aire, r1)}A${r1} ${r1} 0 0 1 ${en(h + 1 - aire, r1)}L${en(h + 1 - aire, r0)}A${r0} ${r0} 0 0 0 ${en(h + aire, r0)}Z`
/** Un trozo del camino del sol, de una hora a otra. */
const camino = (a: number, b: number) => `M${en(a, RC)}A${RC} ${RC} 0 ${b - a > 12 ? 1 : 0} 1 ${en(b, RC)}`
/** La luna con la parte que tiene hoy iluminada: creciendo, por la derecha. */
function Luna({ h, r }: { h: number; r: number }) {
  const { luz, crece } = luna(h), k = (r * Math.abs(1 - 2 * luz)).toFixed(2)
  return <><circle r={r} fill="#2F4573" stroke="var(--fondo-celda)" strokeWidth="2" /><path d={`M0 ${-r}A${r} ${r} 0 0 1 0 ${r}A${k} ${r} 0 0 ${luz < 0.5 ? 0 : 1} 0 ${-r}Z`} fill="#E6EEFB" transform={crece ? undefined : 'scale(-1 1)'} /><circle r={r} fill="none" stroke="#8FA3C8" strokeWidth=".8" /></>
}
/** Un día corriente de la casa en un reloj de 24 horas: cuánto gasta a cada una, y quién se lo da, del centro hacia afuera. */
export function RelojCasa({ d, ahora, sel, elegir, calle, bateria, t }: { d: (HoraCasa | null)[]; ahora: number | null; sel: number | null; elegir: (h: number | null) => void; calle: boolean; bateria: boolean; t: number }) {
  const [ref, visto] = useVisto<HTMLDivElement>(), k = useMuelle(visto ? 1 : 0, muelles.espacio.lento), id = useIds(), top = Math.max(0.1, ...d.map((q) => q?.kw ?? 0)), mas = d.findIndex((q) => q?.kw === top), h = sel ?? mas, q = d[h] ?? null, r = (kw: number) => R0 + (kw / top) * (R - R0) * k, dia = ahora !== null && ahora >= SALE && ahora < PONE
  useGira(ref, sel, elegir, { de: LADO, hueco: R0 - 8, fuera: 130 })
  return <div ref={ref} className="reloj-c" style={{ width: t, height: t }}><svg viewBox="-116 -116 232 232" width={t} height={t} role="slider" tabIndex={0} className="gs redondo" aria-label="Consumo por hora" aria-valuemin={0} aria-valuemax={23} aria-valuenow={h} aria-valuetext={`${horaEje(h)}: ${num(q?.kw ?? null)} kilovatios`}
    {...elige(24, sel, elegir, (x, y, c) => { const X = x - c.width / 2, Y = y - c.height / 2, l = Math.hypot(X, Y) / (c.width / LADO); return l < 20 || l > 116 ? null : Math.floor(horaEn(X, Y)) % 24 }, mas, true)}>
    <defs><Trama id={id('c')} color="var(--calle)" paso={5} grueso={2.6} /><Trama id={id('s')} color="var(--tinta2)" paso={5} grueso={1.4} giro={-45} /></defs>
    <path d={`M${en(PONE, R + 3)}A${R + 3} ${R + 3} 0 0 1 ${en(SALE + 24, R + 3)}L${en(SALE, R0 - 3)}A${R0 - 3} ${R0 - 3} 0 0 0 ${en(PONE, R0 - 3)}Z`} fill="var(--noche)" />
    {[0.5, 1].map((f) => <circle key={f} r={R0 + (R - R0) * f} fill="none" stroke="var(--rejilla)" />)}
    {d.map((c, i) => { if (!c) return null; const P = [['var(--sol)', c.sol], ...(bateria ? [['var(--bateria)', c.bateria]] : []), ...(calle ? [[`url(#${id('c')})`, c.calle]] : []), ['var(--casa)', c.planta], [`url(#${id('s')})`, c.sin]] as [string, number][]; let s = 0; return <g key={i} opacity={sel === null || sel === i ? 1 : 0.4} style={{ transition: 'opacity .15s' }}>{P.map(([f, v], j) => { const a = r(s), b = r(s + v); s += v; return b - a > 0.3 && <path key={j} d={cuna(i, a, b)} fill={f} /> })}</g> })}
    <path d={camino(SALE, PONE)} fill="none" stroke="var(--sol)" strokeOpacity=".3" strokeWidth="2.4" strokeLinecap="round" />{dia && <path d={camino(SALE, ahora)} fill="none" stroke="var(--sol)" strokeWidth="2.4" strokeLinecap="round" />}
    <path d={cuna(h, R + 4.5, R + 8, 0)} fill="var(--tinta)" />
    {[0, 6, 18].map((x) => <text key={x} x={x === 0 ? 0 : x === 6 ? -R - 4 : R + 4} y={x ? 4 : R + 23} textAnchor={x === 0 ? 'middle' : x === 6 ? 'start' : 'end'} className="eje" style={{ fontSize: `${fijo(12) * (232 / t)}px`, paintOrder: 'stroke', stroke: 'var(--fondo-celda)', strokeWidth: 5 }}>{x === 0 ? '12 am' : horaEje(x)}</text>)}
    {ahora !== null && <g transform={`translate(${en(ahora, RC)})`}>{dia ? <path d={trazo('galleta12', 'galleta12', 0, 8.5)} fill="var(--sol)" stroke="var(--fondo-celda)" strokeWidth="2" /> : <Luna h={ahora} r={7.5} />}</g>}
  </svg><div className="reloj-m" aria-hidden><b>{num(q?.kw ?? null, (q?.kw ?? 0) < 10 ? 1 : 0)}<small>kW</small></b><span>{horaEje(h)}</span></div></div>
}
