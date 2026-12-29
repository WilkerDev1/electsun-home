import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { marcasDe, relojS, type PruebaA, type SerieA } from '../datos/alerta.ts'
import { num } from '../datos/modelo.ts'
import { useAncho } from '../movimiento'
import { escala, franja, Limites, useIds } from './comun'

/** El color de cada lectura es el mismo que en Análisis. */
const COLOR: Record<string, string> = { 'red.tension': 'var(--casa)', 'red.2.tension': 'var(--calle)', 'red.potencia': 'var(--calle)', 'carga.potencia': 'var(--casa)', 'pv.potencia': 'var(--solTrazo)', 'bateria.soc': 'var(--bateria)', 'bateria.potencia': 'var(--bateria)', 'bateria.temperatura': 'var(--solTrazo)', 'inversor.temperatura': 'var(--solTrazo)' }
export const colorRato = (s: SerieA, p: PruebaA) => (p.malas.includes(s.id) ? 'var(--g)' : p.malas.length ? 'var(--calle)' : COLOR[s.id] ?? 'var(--casa)')
const DEC: Record<string, number> = { V: 1, kW: 2, A: 1, '%': 0, '°C': 1 }
export const decDe = (u: string) => DEC[u] ?? 1
/** El punto más cercano a un momento. Lejos de todos, nada: ahí no se leyó. */
export function valorA(s: SerieA, ms: number): number | null {
  if (!s.t.length) return null
  let a = 0, b = s.t.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (s.t[m]! <= ms) a = m; else b = m }
  const i = Math.abs(s.t[a]! - ms) <= Math.abs(s.t[b]! - ms) ? a : b, paso = s.t.length > 1 ? (s.t.at(-1)! - s.t[0]!) / (s.t.length - 1) : 60_000
  return Math.abs(s.t[i]! - ms) > Math.max(30_000, paso * 3) ? null : s.v[i]!
}
/**
 * Un rato cualquiera, de minutos a meses, con lo que se leyó: lo normal en verde, el límite con su raya, lo que duró la alerta sombreado y los puntos de los que habla el texto.
 * Donde no hay lecturas queda en blanco. La raya que se lleva con el dedo la comparten todas las de la misma ficha.
 */
export function Rato({ S, p, u, zona, desde, hasta, alto, mira, mirar, nombre, conEje = true }: { S: SerieA[]; p: PruebaA; u: string; zona: string; /** Lo que duró. */ desde: number; hasta: number; alto: number; mira: number | null; mirar: (ms: number | null) => void; nombre: string; conEje?: boolean }) {
  const [ref, { w }] = useAncho<HTMLDivElement>(340), id = useIds(), IZQ = 38, DER = 8, B = conEje ? 22 : 8, W = Math.max(20, w - IZQ - DER), [a0, b0] = [p.desde, Math.max(p.hasta, p.desde + 1000)], X = (ms: number) => IZQ + ((ms - a0) / (b0 - a0)) * W, tension = u === 'V', nodo = useRef<SVGSVGElement>(null), [baja, bajar] = useState(false), /** Dónde se dejó la raya. */ puesta = useRef<number | null>(null), va = useRef<number | null>(null)
  const Q = S.flatMap((s) => [s.v, s.min ?? [], s.max ?? []].flat()).filter((v): v is number => v !== null), lim = p.limite && (u === '%' || u === '°C') ? p.limite : null
  // La tensión se mira de cerca, que un salto de 2 V no se ve en una escala de 130; lo demás, desde cero.
  const min = tension ? 4 : u === '°C' ? 10 : 1, lo0 = Math.min(...Q, lim?.v ?? Infinity), hi0 = Math.max(...Q, lim?.v ?? -Infinity), falta = Math.max(0, min - (hi0 - lo0)) / 2
  const [lo, hi, marcas] = u === '%' ? [0, 100, [0, 50, 100]] as const : tension || u === '°C' ? escala(lo0 - falta, hi0 + falta, 3) : escala(Math.min(0, lo0), Math.max(hi0, u === 'kW' ? 0.5 : 1), 3), Y = (v: number) => 10 + (1 - (v - lo) / (hi - lo || 1)) * (alto - 10 - B), decE = marcas.every((v) => Number.isInteger(v)) ? 0 : 1
  const ancha = (s: SerieA) => p.malas.length > 0 && !p.malas.includes(s.id)
  /** Se corta donde falta: un hueco no se une con una recta. */
  const traza = (s: SerieA) => { let d = '', antes = 0; const paso = s.t.length > 1 ? (s.t.at(-1)! - s.t[0]!) / (s.t.length - 1) : 0; s.v.forEach((v, i) => { const t = s.t[i]!; if (v === null) { antes = 0; return } d += `${antes && t - antes <= Math.max(90_000, paso * 6) ? 'L' : 'M'}${X(t).toFixed(1)} ${Y(v).toFixed(1)}`; antes = t }); return d }
  const lee = (x: number) => { const r = nodo.current!.getBoundingClientRect(); va.current = Math.min(b0, Math.max(a0, a0 + ((x - r.left - IZQ) / W) * (b0 - a0))); mirar(va.current) }
  // Con el dedo de lado se lee, y la raya se queda; hacia abajo, la hoja se desplaza y la raya vuelve a donde estaba.
  useEffect(() => () => mirar(null), []) // eslint-disable-line
  const tecla = (e: KeyboardEvent) => { const d = { ArrowLeft: -1, ArrowRight: 1, PageDown: -10, PageUp: 10 }[e.key]; if (!d) return; e.preventDefault(); mirar(Math.min(b0, Math.max(a0, (mira ?? desde) + (d * (b0 - a0)) / 80))) }
  const raton = { onPointerDown: (e: PointerEvent) => { bajar(true); lee(e.clientX) }, onPointerMove: (e: PointerEvent) => { if (e.pointerType === 'mouse' || baja) lee(e.clientX) }, onPointerUp: () => { bajar(false); puesta.current = va.current }, onPointerCancel: () => { bajar(false); mirar(puesta.current) }, onPointerLeave: (e: PointerEvent) => { if (e.pointerType === 'mouse') mirar(puesta.current) } }
  const P = p.puntos.filter((q) => S.some((s) => s.id === q.id)), x0 = X(Math.max(a0, desde)), x1 = X(Math.min(b0, hasta)), E = marcasDe(a0, b0, Math.max(2, Math.floor(W / 82)), zona)
  return <div ref={ref} className="traza rato" style={{ height: alto }}><svg ref={nodo} width={w} height={alto} role="slider" tabIndex={0} aria-label={nombre} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((((mira ?? desde) - a0) / (b0 - a0)) * 100)} aria-valuetext={`${relojS(mira ?? desde, zona)}: ${S.map((s) => `${s.nombre} ${num(valorA(s, mira ?? desde), decDe(u))} ${u}`).join(', ')}`} style={{ display: 'block', touchAction: 'pan-y', cursor: 'crosshair' }} {...raton} onKeyDown={tecla}>
    <clipPath id={id('m')}><rect x={IZQ - 1} y="0" width={W + 2} height={alto - B + 1} /></clipPath>
    <g clipPath={`url(#${id('m')})`}>{tension && p.banda && <rect x={IZQ} y={Y(Math.min(hi, p.banda.max))} width={W} height={Math.max(0, Y(Math.max(lo, p.banda.min)) - Y(Math.min(hi, p.banda.max)))} fill="var(--bien)" opacity=".1" />}
      <rect x={x0 - 1} y="6" width={Math.max(2, x1 - x0 + 2)} height={alto - 6 - B} rx="3" fill="var(--g)" opacity=".2" /></g>
    {marcas.map((v) => <g key={v}><path d={`M${IZQ} ${Y(v)}H${w - DER}`} stroke="var(--rejilla)" /><text x={IZQ - 7} y={Y(v) + 4} textAnchor="end" className="eje">{num(v, decE)}</text></g>)}
    {lim && <Limites L={[lim]} y={Y} izq={IZQ} der={w - DER} />}
    <g clipPath={`url(#${id('m')})`}>{[...S].sort((q, r) => +ancha(r) - +ancha(q)).map((s) => <g key={s.id}>{s.min && s.max && <path d={franja(s.min, s.max, (i) => X(s.t[i]!), Y)} fill={colorRato(s, p)} opacity={ancha(s) ? 0.1 : 0.24} />}<path d={traza(s)} fill="none" stroke={colorRato(s, p)} strokeWidth={ancha(s) ? 1.6 : p.malas.includes(s.id) ? 3 : 2.2} opacity={ancha(s) ? 0.6 : 1} strokeLinejoin="round" strokeLinecap="round" /></g>)}
      {mira !== null && <path d={`M${X(mira)} 4V${alto - B}`} stroke="var(--tinta)" strokeWidth="1.5" opacity=".4" />}
      {mira !== null && S.map((s) => { const v = valorA(s, mira); return v !== null && <circle key={s.id} cx={X(mira)} cy={Y(v)} r="4" fill={colorRato(s, p)} stroke="var(--fondo-celda, var(--celda))" strokeWidth="2" /> })}</g>
    {P.map((q, i) => { const izq = P.length > 1 ? i === 0 : X(q.t) > w - 90, x = X(q.t); return <g key={`${q.id}${q.t}`}><circle cx={x} cy={Y(q.v)} r="5" fill="var(--g)" stroke="var(--fondo-celda, var(--celda))" strokeWidth="2" /><text x={x + (izq ? -9 : 9)} y={Y(q.v) + (Y(q.v) < 22 ? 14 : 4)} textAnchor={izq ? 'end' : 'start'} className="eje rato-p">{num(q.v, decDe(u))} {u}</text></g> })}
    {conEje && E.map((m) => X(m.ms) > IZQ + 14 && X(m.ms) < w - 22 && !(mira !== null && Math.abs(X(m.ms) - X(mira)) < 74) && <text key={m.ms} x={X(m.ms)} y={alto - 5} textAnchor="middle" className="eje" fontWeight={m.dia ? 700 : undefined}>{m.t}</text>)}
    {conEje && mira !== null && <g transform={`translate(${Math.min(w - 44, Math.max(IZQ + 8, X(mira)))} ${alto - 10})`} style={{ pointerEvents: 'none' }}><rect x="-43" y="-10" width="86" height="20" rx="10" fill="var(--flotante)" /><text textAnchor="middle" y="4" fontSize="12" fontWeight="600" fill="var(--sobreFlotante)">{b0 - a0 > 3 * 864e5 ? marcasDe(mira - 1, mira + 864e5, 1, zona)[0]?.t : relojS(mira, zona)}</text></g>}
  </svg></div>
}
