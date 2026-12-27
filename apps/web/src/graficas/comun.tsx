import { muelles } from '../../tokens'
import { createContext, useContext, useId, type ReactNode } from 'react'
import { useAncho, useMuelle, useVisto } from '../movimiento'
import { vivaDe } from '../datos/app.ts'
import { N, PASO, salePone } from '../datos/modelo.ts'
import { DIA, nochesDe, type Ventana } from './ventana.ts'

/** Hace cuántos días es el que se dibuja, para que sus noches sean las suyas. */
export const Hace = createContext(0)
/** Las noches de cualquier gráfica con horas: el mismo gris y los mismos bordes en todas, con el sol de cada día. `n`: cuántos días seguidos; `k`: hace cuántos fue el primero. */
export function Noches({ v = DIA, n = 1, k, x, y, alto }: { v?: Ventana; n?: number; k?: number; x: (h: number) => number; y: number; alto: number }) {
  const hace = useContext(Hace), k0 = k ?? hace, dia = x(24) - x(0)
  return <g className="noches">{nochesDe(v, n, (i) => salePone(k0 - i), dia).map(([a, b]) => <rect key={a} x={x(a)} y={y} width={Math.max(0, x(b) - x(a))} height={Math.max(0, alto)} rx={Math.min(8, dia / 6)} fill="var(--noche)" />)}</g>
}
/** Lo que se ha de ver de lejos es lo que falla; los sanos, finos y a la misma fuerza. */
export const grosor = (l: { color: string; fina?: boolean }, normal: number) => (l.color === 'var(--fallaViva)' ? normal + 0.8 : l.fina ? normal - 0.4 : normal)
/** Los puntos de una curva entre `a` y `b`. La de hoy acaba en la hora justa de la última lectura, no en el tramo de al lado. */
const puntos = (v: (number | null)[], a: number, b: number): [number, number | null][] => { const l = vivaDe(v), z = l ? l.h * 6 : Infinity, vive = !!l && b >= Math.floor(z), r: [number, number | null][] = []; for (let i = Math.max(0, a); i <= Math.min(b, v.length - 1, vive ? Math.floor(z) : Infinity); i++) r.push([i, v[i] ?? null]); if (vive) r.push([z, l!.v]); return r }

export const linea = (v: (number | null)[], x: (i: number) => number, y: (v: number) => number, a = 0, b = v.length - 1) => { let d = '', dentro = false; for (const [i, q] of puntos(v, a, b)) { if (q === null) { dentro = false; continue } d += `${dentro ? 'L' : 'M'}${x(i).toFixed(1)} ${y(q).toFixed(1)}`; dentro = true } return d }
export const area = (v: (number | null)[], x: (i: number) => number, y: (v: number) => number, a = 0, b = v.length - 1) => { let d = '', ini = -1, ant = 0; for (const [i, q] of [...puntos(v, a, b), [N, null] as const]) { if (q === null) { if (ini >= 0) d += `L${x(ant).toFixed(1)} ${y(0).toFixed(1)}L${x(ini).toFixed(1)} ${y(0).toFixed(1)}Z`; ini = -1; continue } if (ini < 0) { d += `M${x(i).toFixed(1)} ${y(q).toFixed(1)}`; ini = i } else d += `L${x(i).toFixed(1)} ${y(q).toFixed(1)}`; ant = i } return d }
/** Las rayas de límite. El rótulo va a la derecha; el que quedaría encima de otro pasa a la izquierda. */
export function Limites({ L = [], y, izq, der }: { L?: { v: number; t: string }[]; y: (v: number) => number; izq: number; der: number }) {
  const alto = (v: number) => y(v) + (y(v) < 24 ? 15 : -6), puestos: number[] = []
  return <>{L.map((l) => { const a = alto(l.v), pisa = puestos.some((q) => Math.abs(q - a) < 16); if (!pisa) puestos.push(a); return <g key={l.t}><path d={`M${izq} ${y(l.v)}H${der}`} stroke="var(--fallaViva)" strokeWidth="1.800" strokeDasharray="7 5" /><text x={pisa ? izq + 4 : der - 4} y={a} textAnchor={pisa ? 'start' : 'end'} className="eje" style={{ opacity: 0.9 }}>{l.t}</text></g> })}</>
}
/** Trama a 45°: lo estimado y lo que viene de la calle. */
/** Entre qué valores se movió lo que cada punto resume: un pico de una sola lectura se ve aunque la línea sea la media. */
export const franja = (a: (number | null)[], b: (number | null)[], x: (i: number) => number, y: (v: number) => number) => { let d = '', T: number[] = []; const cierra = () => { if (T.length > 1) d += `M${T.map((i) => `${x(i).toFixed(1)} ${y(b[i]!).toFixed(1)}`).join('L')}L${T.reverse().map((i) => `${x(i).toFixed(1)} ${y(a[i]!).toFixed(1)}`).join('L')}Z`; T = [] }; for (let i = 0; i < a.length; i++) if (a[i] === null || a[i] === undefined || b[i] === null || b[i] === undefined) cierra(); else T.push(i); cierra(); return d }
export const Trama = ({ id, color, paso = 6, grueso = 2, giro = 45 }: { id: string; color: string; paso?: number; grueso?: number; giro?: number }) => <pattern id={id} width={paso} height={paso} patternUnits="userSpaceOnUse" patternTransform={`rotate(${giro})`}><rect width={grueso} height={paso} fill={color} /></pattern>
/** A los lados de la hora, cuando la raya se lleva con el dedo. `x`: a cuánto del centro. */
export const Asas = ({ x, color = 'var(--sobreFlotante)' }: { x: number; color?: string }) => <path d={`M${3.5 - x} -4l-4 4 4 4M${x - 3.5} -4l4 4-4 4`} fill="none" stroke={color} strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" opacity=".7" />
export const useIds = () => { const b = useId().replace(/[^a-z0-9]/gi, ''); return (s: string) => b + s }
export const horaEje = (h: number) => (h % 24 === 0 ? '12 am' : h === 12 ? '12 pm' : `${h % 12} ${h < 12 ? 'am' : 'pm'}`)
/** Escala con cortes redondos que siempre incluye el cero si los datos lo cruzan: [abajo, arriba, cortes]. */
export const escala = (a: number, b: number, n = 3): [number, number, number[]] => { const p = redondo((b - a || 1) / n), lo = Math.floor(a / p + 1e-6) * p, hi = Math.max(lo + p, Math.ceil(b / p - 1e-6) * p); return [lo, hi, Array.from({ length: Math.round((hi - lo) / p) + 1 }, (_, i) => +(lo + i * p).toFixed(6))] }
export const redondo = (x: number) => { const p = 10 ** Math.floor(Math.log10(x || 1)), n = x / p; return (n <= 1 ? 1 : n <= 1.5 ? 1.5 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 3 ? 3 : n <= 4 ? 4 : n <= 5 ? 5 : n <= 6 ? 6 : n <= 8 ? 8 : n <= 9 ? 9 : 10) * p }

/** Minigráfica: lo medido relleno, lo esperado en puntos y la hora mirada marcada. */
export function Chispa({ v, esperado, color, relleno = color, alto = 44, hasta = N, marca, barras, min0 = true, className }: { v: (number | null)[]; esperado?: (number | null)[]; color: string; relleno?: string; alto?: number; hasta?: number; marca?: number | null; barras?: boolean; min0?: boolean; className?: string }) {
  const [ref, { w }] = useAncho<HTMLDivElement>(140), id = useIds(), n = v.length
  const lleno = v.filter((x): x is number => x !== null), top = Math.max(0.01, ...lleno, ...(esperado ?? []).map((q) => q ?? 0)), piso = min0 ? Math.min(0, ...lleno) : Math.min(...lleno), x = (i: number) => (i / (n - 1)) * (w - 4) + 2, y = (q: number) => 3 + (1 - (q - piso) / (top - piso || 1)) * (alto - 6)
  const im = marca === null || marca === undefined || (marca * 60) / PASO > hasta + 1 ? null : Math.round((marca * 60) / PASO), vm = im === null ? null : v[Math.min(n - 1, im)]
  return (
    <div ref={ref} style={{ width: '100%', height: alto }} className={className}>
      <svg width={w} height={alto} aria-hidden style={{ display: 'block', overflow: 'visible' }}>
        <defs><linearGradient id={id('g')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={relleno} stopOpacity=".5" /><stop offset="1" stopColor={relleno} stopOpacity=".04" /></linearGradient></defs>
        {barras ? (() => { const g = 4, k = Math.floor(n / g), a = (w - 2) / k; return Array.from({ length: k }, (_, j) => { const t = v.slice(j * g, j * g + g), q = t.some((z) => z === null) ? null : t.reduce<number>((s, z) => s + z!, 0) / g, pas = j * g < hasta; const h = q === null ? 3 : Math.max(3, (Math.abs(q) / Math.max(top, -piso)) * (alto - 4)); return <rect key={j} x={1 + j * a} y={alto - h} width={Math.max(1.5, a - 2)} height={h} rx={Math.min(2, a / 3)} fill={pas ? color : 'currentColor'} opacity={pas ? (q === null ? 0.25 : 1) : 0.13} /> }) })() : <>
          {n === N && <Noches x={(h) => x(h * 6)} y={0} alto={alto} />}
          {esperado && <path d={linea(esperado, x, y)} fill="none" stroke="currentColor" strokeWidth="1.500" strokeDasharray="1 4" strokeLinecap="round" opacity=".5" />}
          <path d={area(v, x, y, 0, Math.min(n - 1, hasta))} fill={`url(#${id('g')})`} />
          <path d={linea(v, x, y, 0, Math.min(n - 1, hasta))} fill="none" stroke={color} strokeWidth="2.200" strokeLinejoin="round" strokeLinecap="round" />
        </>}
        {im !== null && vm !== null && vm !== undefined && !barras && <circle cx={x(im)} cy={y(vm)} r="4.500" fill={color} stroke="var(--fondo-celda, var(--celda))" strokeWidth="2.500" />}
      </svg>
    </div>
  )
}
/** Barra ondulada de M3: onda de 40 de largo y 3 de alto; el resto recto, separado 4, con su punto final. */
export function Onda({ v, color = 'var(--sol)', pista = 'color-mix(in srgb, currentColor 16%, transparent)', grueso = 6, onda = 3, marca }: { v: number | null; color?: string; pista?: string; grueso?: number; onda?: number; marca?: number }) {
  const [ref, { w }] = useAncho<HTMLDivElement>(240), [vis, visto] = useVisto<HTMLDivElement>(), k = useMuelle(visto ? Math.min(1, Math.max(0, v ?? 0)) : 0, muelles.espacio.lento), L = 40, m = 10 + onda, fin = grueso / 2 + k * (w - grueso)
  let d = `M${grueso / 2} ${m}`; for (let x = 0; x <= w + L; x += 2) d += `L${(x + grueso / 2).toFixed(1)} ${(m + Math.sin((x / L) * Math.PI * 2) * onda * Math.min(1, k * 8)).toFixed(2)}`
  const id = useIds()
  return <div ref={(n) => { (ref as { current: HTMLDivElement | null }).current = n; (vis as { current: HTMLDivElement | null }).current = n }} style={{ height: m * 2, width: '100%' }}><svg width={w} height={m * 2} style={{ display: 'block', overflow: 'visible' }} aria-hidden>
    <clipPath id={id('c')}><rect x={0} y={0} width={Math.max(0, fin)} height={m * 2} /></clipPath>
    {fin + grueso + 4 < w && <path d={`M${fin + grueso + 4} ${m}H${w - grueso / 2}`} stroke={pista} strokeWidth={grueso} strokeLinecap="round" />}
    {v !== null && <g clipPath={`url(#${id('c')})`}><path d={d} fill="none" stroke={color} strokeWidth={grueso} strokeLinecap="round" strokeLinejoin="round" className="ondea" style={{ ['--l' as string]: `-${L}px` }} /></g>}
    {marca !== undefined && <path d={`M${marca * w} ${m - 9}v18`} stroke="currentColor" strokeWidth="2.500" strokeLinecap="round" />}
  </svg></div>
}
/** Medidor de arco hecho de rayas finas; `zonas` pinta los límites en el borde. */
export function Arco({ v, color = 'var(--sol)', n = 44, alto = 96, children, abre = 180, grosor = 18 }: { v: number | null; color?: string; n?: number; alto?: number; children?: ReactNode; abre?: number; grosor?: number }) {
  const [ref, visto] = useVisto<HTMLDivElement>(), k = useMuelle(visto ? Math.min(1, Math.max(0, v ?? 0)) : 0, muelles.espacio.lento), R = 96, ini = -90 - abre / 2
  const bajo = R * Math.sin(((abre - 180) / 2) * (Math.PI / 180)), H = R + 4 + Math.max(4, bajo + 4)
  return <div ref={ref} style={{ position: 'relative', height: alto, width: '100%' }}><svg viewBox={`-100 -100 200 ${H}`} style={{ width: '100%', height: '100%', display: 'block' }} aria-hidden>{Array.from({ length: n }, (_, i) => { const t = i / (n - 1), a = ((ini + t * abre) * Math.PI) / 180, on = v !== null && t <= k + 0.001 && k > 0; return <path key={i} d={`M${Math.cos(a) * (R - grosor)} ${Math.sin(a) * (R - grosor)}L${Math.cos(a) * R} ${Math.sin(a) * R}`} stroke={on ? color : 'currentColor'} opacity={on ? 1 : 0.17} strokeWidth="4" strokeLinecap="round" /> })}</svg><div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center' }}>{children}</div></div>
}
