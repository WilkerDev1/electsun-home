import { useEffect, useMemo, useRef, useState } from 'react'
import { usar } from '../contexto'
import { fraccionDia, horaDe, N, reloj, sol } from '../datos/modelo.ts'
import { trazo } from '../formas'
import { area, linea, Noches, useIds } from '../graficas/comun'
import { quieto, useAncho } from '../movimiento'
import { BotonIcono } from '../ui/base'
import { fijo } from '../nativo/letra.ts'

/** El día bajo el diagrama. El sol es el tirador: al llevarlo, todo el circuito vuelve a esa hora. */
export function Tiempo({ compacto }: { compacto?: boolean }) {
  const { h, ahora, mirada, mirar, dia, sistema: s, estado, fin } = usar(), [ref, { w }] = useAncho<HTMLDivElement>(500), [toca, tocar] = useState(false), id = useIds(), alto = compacto ? 46 : 58, corte = Math.round(fin * 6), M = 16, x = (q: number) => M + (q / 24) * (w - 2 * M)
  const [pv, casa] = useMemo(() => { const top = Math.max(0.1, ...dia.esperado.map((v) => v ?? 0), ...dia.casa.map((v) => v ?? 0)) * 1.12, y = (v: number) => alto - 3 - (v / top) * (alto - 12), X = (i: number) => x(horaDe(i)); return [area(dia.pv, X, y, 0, corte), linea(dia.casa, X, y, 0, corte)] }, [dia, w, corte, alto]) // eslint-disable-line
  const cual = useRef(h); cual.current = h
  useEffect(() => { if (!toca) return; let id2 = 0, antes = performance.now(), q = cual.current >= fin - 0.1 ? 0.1 : cual.current; const paso = (t: number) => { if (t - antes > 45) { q += ((t - antes) / 1000) * (24 / 14); antes = t; if (q >= fin) { mirar(null); tocar(false); return } mirar(q) } id2 = requestAnimationFrame(paso) }; id2 = requestAnimationFrame(paso); return () => cancelAnimationFrame(id2) }, [toca]) // eslint-disable-line
  const lleva = (cx: number, c: DOMRect) => { tocar(false); const q = ((cx - c.left - M) / (w - 2 * M)) * 24; mirar(q >= fin - 0.12 ? null : Math.max(0.05, q)) }, noche = sol(h).altura < -0.6, alta = Math.max(0, Math.sin(Math.min(1, Math.max(0, fraccionDia(h))) * Math.PI))
  return <div className="tiempo dg-ui"><BotonIcono n={toca ? 'pausa' : 'tocar'} nombre={toca ? 'Parar' : 'Pasar el día'} chico claro onClick={() => (quieto() ? mirar(h > 1 && mirada !== null ? null : 7.5) : tocar(!toca))} />
    <div ref={ref} className="tiempo-p" style={{ height: alto }}><svg width={w} height={alto} role="slider" tabIndex={0} aria-label="Hora del diagrama" aria-valuemin={0} aria-valuemax={24} aria-valuenow={+h.toFixed(1)} aria-valuetext={reloj(h)} style={{ display: 'block', overflow: 'visible', touchAction: 'none', cursor: 'grab' }}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); lleva(e.clientX, e.currentTarget.getBoundingClientRect()) }} onPointerMove={(e) => e.buttons && lleva(e.clientX, e.currentTarget.getBoundingClientRect())}
      onKeyDown={(e) => { const p = { ArrowLeft: -0.25, ArrowRight: 0.25, PageUp: 2, PageDown: -2 }[e.key]; if (p) { e.preventDefault(); e.stopPropagation(); const q = Math.max(0.05, (mirada ?? ahora) + p); mirar(q >= fin ? null : q) } if (e.key === 'Home') mirar(0.05); if (e.key === 'End') mirar(null) }}>
      <defs><linearGradient id={id('g')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--sol)" stopOpacity=".75" /><stop offset="1" stopColor="var(--sol)" stopOpacity=".12" /></linearGradient></defs>
      <rect x="0" y="0" width={w} height={alto} rx="14" fill="currentColor" opacity=".05" /><clipPath id={id('c')}><rect width={w} height={alto} rx="14" /></clipPath><g clipPath={`url(#${id('c')})`}><Noches x={(q) => (q <= 0 ? 0 : q >= 24 ? w : x(q))} y={0} alto={alto} /></g><path d={pv} fill={`url(#${id('g')})`} /><path d={casa} fill="none" stroke="var(--casa)" strokeWidth="1.800" strokeLinejoin="round" opacity=".8" />
      {[6, 12, 18].map((q) => <text key={q} x={x(q)} y="13" textAnchor="middle" className="eje" style={{ fontSize: fijo(12, 1.3) }}>{Math.abs(q - h) < (compacto ? 2.6 : 1.4) ? '' : q === 12 ? '12 pm' : q < 12 ? `${q} am` : `${q - 12} pm`}</text>)}
      {fin < 23.9 && <rect x={x(fin)} y="0" width={Math.max(0, w - x(fin))} height={alto} rx="14" fill="var(--fondo-celda, var(--celda))" opacity=".55" />}
      <path d={`M${x(h)} 0V${alto}`} stroke="currentColor" strokeWidth="1.500" opacity=".35" />
      <g transform={`translate(${x(h)} ${alto - 13 - alta * (alto - 28)})`}><circle r="17" fill={noche ? '#CFE2FF' : '#FFE2A8'} opacity=".5" /><path d={noche ? trazo('circulo', 'circulo', 0, 10) : trazo('galleta12', 'galleta12', 0, 12, h * 0.7)} fill={noche ? '#DCE7F8' : '#F7A230'} stroke={noche ? '#5A78AC' : '#fff'} strokeWidth="2.500" /></g>
    </svg></div>
    <button type="button" className={`tiempo-h ${mirada === null ? '' : 'mirando'}`} onClick={() => { tocar(false); mirar(null) }} aria-label={mirada === null ? `Ahora, ${reloj(h)}` : `${reloj(h)}. Volver a ahora`}><b>{reloj(h)}</b><small>{mirada === null ? (s.tipo && estado === 'sindatos' ? 'sin datos' : 'ahora') : 'Volver'}</small></button></div>
}
