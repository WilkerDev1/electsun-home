import { useState } from 'react'
import { muelles } from '../../../tokens'
import { useAncho, useMuelle, useVisto } from '../movimiento'
import { Trama, useIds } from './comun'
import { elige } from './elige.ts'

/**
 * El camino hasta recuperar lo que costó el sistema. Lo ahorrado de verdad va lleno y con su línea entera; lo que falta, a rayas, al paso de este último año.
 * La meta es una línea con su cifra. Se recorre con el dedo, el ratón o las flechas.
 */
export function Camino({ medido, hoy, fin, costo, alto, pesos, fecha, nombre }: { /** Años desde que se encendió y lo ahorrado hasta ahí. */ medido: { a: number; v: number }[]; hoy: number; fin: number; costo: number; alto: number; pesos: (v: number) => string; /** Del año contado desde el principio a «mar 2029». */ fecha: (a: number) => string; nombre: string }) {
  const [ref, { w }] = useAncho<HTMLDivElement>(330), [vis, visto] = useVisto<HTMLDivElement>(), k = useMuelle(visto ? 1 : 0, muelles.espacio.lento), id = useIds(), [sel, elegir] = useState<number | null>(null)
  const ya = fin <= hoy, tope = Math.max(hoy, fin) * 1.02, total = medido.at(-1)!.v, techo = Math.max(costo, total) * 1.02, ARR = 34, ABA = 24, H = alto - ARR - ABA, M = 10, X = (a: number) => M + (a / tope) * (w - M * 2), Y = (v: number) => ARR + H - (v / techo) * H, PASOS = 60
  const en = (a: number) => { if (a >= hoy) return ya ? total : total + ((costo - total) * (a - hoy)) / (fin - hoy); const i = Math.max(1, medido.findIndex((q) => q.a >= a)), p = medido[i - 1]!, z = medido[i] ?? p; return z.a === p.a ? z.v : p.v + ((z.v - p.v) * (a - p.a)) / (z.a - p.a) }
  const L = medido.map((q, i) => `${i ? 'L' : 'M'}${X(q.a)} ${Y(q.v * k)}`).join(''), sig = ya ? '' : `M${X(hoy)} ${Y(total * k)}L${X(fin)} ${Y(costo * k)}`, s = sel === null ? null : (sel / PASOS) * tope
  const anios = Array.from({ length: Math.ceil(tope) + 1 }, (_, i) => i).filter((a) => a > 0 && a < tope - tope * 0.03 && (tope < 9 || a % 2 === 0)), dice = (a: number) => `${fecha(a)}: ${a > hoy ? '≈ ' : ''}${pesos(en(a))}`, der = s !== null && X(s) > w - 150
  return <div ref={vis}><div ref={ref} style={{ height: alto, position: 'relative' }}><svg width={w} height={alto} role="slider" tabIndex={0} className="gs" aria-label={nombre} aria-valuemin={0} aria-valuemax={PASOS} aria-valuenow={sel ?? Math.round((hoy / tope) * PASOS)} aria-valuetext={dice(s ?? hoy)} {...elige(PASOS + 1, sel, elegir, (x) => Math.round(((x - M) / (w - M * 2)) * PASOS), Math.round((hoy / tope) * PASOS))}>
    <defs><Trama id={id('t')} color="var(--sol)" paso={7} grueso={2.2} /></defs>
    <path d={`M0 ${Y(costo)}H${w}`} stroke="currentColor" strokeWidth="2" strokeDasharray="2 6" strokeLinecap="round" opacity=".6" /><text x={2} y={Y(costo) - 11} className="eje fuerte">Lo que costó, {pesos(costo)}</text>
    {!ya && <path d={`${sig}V${Y(0)}H${X(hoy)}Z`} fill={`url(#${id('t')})`} opacity=".42" />}<path d={`${L}V${Y(0)}H${X(0)}Z`} fill="var(--sol)" opacity=".9" />
    {!ya && <path d={sig} stroke="var(--sol)" strokeWidth="3" strokeDasharray="1 7" strokeLinecap="round" fill="none" />}
    <path d={`M0 ${Y(0)}H${w}`} stroke="currentColor" opacity=".25" />{anios.map((a) => <g key={a}><path d={`M${X(a)} ${Y(0)}v5`} stroke="currentColor" opacity=".4" /><text x={X(a)} y={alto - 4} textAnchor="middle" className="eje">{a} {a === 1 ? 'año' : 'años'}</text></g>)}
    <circle cx={X(hoy)} cy={Y(total * k)} r="7" fill="var(--sol)" stroke="var(--fondo-celda)" strokeWidth="3.5" />{!ya && <circle cx={X(fin)} cy={Y(costo * k)} r="7.5" fill="var(--fondo-celda)" stroke="currentColor" strokeWidth="3" />}
    {s !== null && <g><path d={`M${X(s)} ${ARR - 6}V${Y(0)}`} stroke="currentColor" strokeWidth="1.500" /><circle cx={X(s)} cy={Y(en(s))} r="5" fill="currentColor" /></g>}
  </svg>{s !== null && <span className="globo cm-g" style={{ left: der ? undefined : X(s) + 8, right: der ? w - X(s) + 8 : undefined, top: Math.max(ARR + 2, Y(en(s)) - 46), transform: 'none' }}>{fecha(s)} <b>{s > hoy ? '≈ ' : ''}{pesos(en(s))}</b></span>}</div></div>
}
