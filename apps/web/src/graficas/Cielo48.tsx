import type { HoraV } from '../datos/secciones.ts'
import { num, reloj, sol } from '../datos/modelo.ts'
import { Clima } from '../dibujos/clima'
import { useAncho } from '../movimiento'
import { area, horaEje, linea, Noches, redondo, Trama, useIds } from './comun'
import { elige } from './elige.ts'

const mezcla = (a: number[], b: number[], k: number) => a.map((x, i) => Math.round(x + (b[i]! - x) * k)), DIA = [[104, 187, 238], [176, 194, 211]], NOCHE = [[18, 34, 74], [46, 58, 86]], ALBA = [255, 158, 92]
/** El color del cielo a esa hora: de noche a día según la altura del sol, y más gris cuantas más nubes. */
function cielo(h: number, nubes: number) {
  const z = sol(((h % 24) + 24) % 24).altura, k = Math.max(0, Math.min(1, (z + 7) / 17)), base = mezcla(mezcla(NOCHE[0]!, NOCHE[1]!, nubes), mezcla(DIA[0]!, DIA[1]!, nubes), k), alba = Math.max(0, 1 - Math.abs(z - 1) / 9) * 0.86 * (1 - nubes * 0.6)
  return `rgb(${mezcla(base, ALBA, alba).join()})`
}
/**
 * El cielo de las próximas horas y, debajo, lo que dará el techo. Arriba, el color de cada hora con sus nubes y la lluvia cayendo; en medio, la temperatura; abajo,
 * lo que se espera del techo con su margen contra lo que la casa suele gastar a esa hora. Un solo cursor para todo.
 */
export function Cielo48({ d, alto, sel, elegir }: { d: HoraV[]; alto: number; sel: number | null; elegir: (i: number | null) => void }) {
  const [ref, { w }] = useAncho<HTMLDivElement>(330), id = useIds(), n = d.length, IZQ = 36, W = w - IZQ - 4, cw = W / n, x = (i: number) => IZQ + (i + 0.5) * cw, C = Math.min(62, Math.max(46, alto * 0.17)), T0 = C + 34, T1 = T0 + Math.max(34, alto * 0.17), P0 = T1 + 26, P1 = alto - 24
  const temp = d.map((q) => q.temp), hayT = temp.filter((v): v is number => v !== null), tmin = Math.min(...hayT), tmax = Math.max(...hayT), yt = (v: number) => T1 - ((v - tmin) / Math.max(1, tmax - tmin)) * (T1 - T0), top = redondo(Math.max(0.5, ...d.map((q) => Math.max(q.alto ?? 0, q.kwh ?? 0, q.casa ?? 0)))), y = (v: number) => P1 - (v / top) * (P1 - P0), mm = Math.max(3, ...d.map((q) => q.mm ?? 0))
  const cadaI = Math.max(2, Math.ceil(46 / cw)), cadaH = cw * 3 > 34 ? 3 : 6, i = sel ?? 0, m = d[i]!, manana = d.findIndex((q) => q.q === 24)
  const extremos = [...new Set([temp.indexOf(tmax), temp.indexOf(tmin)])].filter((q) => q >= 0), banda = !d.some((q) => q.alto !== null && q.bajo !== null) ? '' : linea(d.map((q) => q.alto), x, y) + linea([...d].reverse().map((q) => q.bajo), (j) => x(n - 1 - j), y).replace('M', 'L') + 'Z', hayKwh = d.some((q) => q.kwh !== null), sobra = d.map((q) => (q.kwh !== null && q.casa !== null ? Math.max(q.kwh, q.casa) : null))
  return <div ref={ref} style={{ height: alto, position: 'relative' }}><svg width={w} height={alto} role="slider" tabIndex={0} className="gs" aria-label="El cielo y tu techo, hora a hora" aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={i} aria-valuetext={`${reloj(m.q)}: ${num(m.temp, 0)} grados, ${num(m.kwh)} kilovatios hora`} {...elige(n, sel, elegir, (X) => Math.floor((X - IZQ) / cw), 0)}>
    <defs><linearGradient id={id('k')} x1={IZQ} x2={IZQ + W} y1="0" y2="0" gradientUnits="userSpaceOnUse">{d.flatMap((q, j) => [0.25, 0.75].map((z) => <stop key={`${j}${z}`} offset={(j + z) / n} stopColor={cielo(q.q + z, q.nubes ?? 0.3)} />))}</linearGradient><clipPath id={id('c')}><rect x={IZQ} y="0" width={W} height={C} rx="16" /></clipPath><Trama id={id('t')} color="var(--sol)" paso={5} grueso={1.5} /><linearGradient id={id('s')} x1="0" y1={P0} x2="0" y2={P1} gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="var(--sol)" stopOpacity=".62" /><stop offset="1" stopColor="var(--sol)" stopOpacity=".14" /></linearGradient><clipPath id={id('g')}><path d={area(d.map((q) => q.casa), x, y)} /></clipPath></defs>
    <g clipPath={`url(#${id('c')})`}><rect x={IZQ} y="0" width={W} height={C} fill={`url(#${id('k')})`} />{sel !== null && <rect x={IZQ + i * cw} y="0" width={cw} height={C} fill="#fff" opacity=".28" />}</g>
    {d.map((q, j) => (q.mm ?? 0) > 0.05 && Array.from({ length: Math.max(1, Math.round(((q.mm ?? 0) / mm) * 4)) }, (_, g) => <path key={`${j}-${g}`} d={`M${x(j) + cw * (g % 2 ? -0.16 : 0.26)} ${C + 5 + g * 5}l-1.500 4`} stroke="var(--bateria)" strokeWidth={Math.min(2.6, cw * 0.24)} strokeLinecap="round" />))}
    <clipPath id={id('n')}><rect x={IZQ} y="0" width={W} height={alto} /></clipPath><g clipPath={`url(#${id('n')})`}><Noches v={[d[0]!.q, d[0]!.q + n]} n={3} k={0} x={(q) => IZQ + (q - d[0]!.q) * cw} y={C + 6} alto={P1 - C - 6} /></g>
    {manana > 0 && <path d={`M${IZQ + manana * cw} ${C + 6}V${P1}`} stroke="var(--linea)" strokeWidth="1.500" strokeDasharray="2 5" strokeLinecap="round" />}
    <path d={linea(temp, x, yt)} fill="none" stroke="var(--tinta)" strokeWidth="2.400" strokeLinecap="round" strokeLinejoin="round" />
    {extremos.map((j) => <text key={j} x={Math.max(IZQ + 12, Math.min(w - 16, x(j)))} y={yt(temp[j]!) + (temp[j] === tmax ? -8 : 17)} textAnchor="middle" className="eje fuerte" opacity={sel !== null && Math.abs(sel - j) < 3 ? 0 : 1}>{num(temp[j], 0)}°</text>)}
    {hayKwh && <>{[top, top / 2, 0].map((v) => <g key={v}><path d={`M${IZQ} ${y(v)}H${w}`} stroke={v ? 'var(--rejilla)' : 'var(--linea)'} /><text x={IZQ - 8} y={y(v) + 4} textAnchor="end" className="eje">{num(v, v % 1 ? 1 : 0)}</text></g>)}
      <path d={area(sobra, x, y)} fill={`url(#${id('s')})`} /><path d={banda} fill={`url(#${id('t')})`} opacity=".7" /><path d={linea(d.map((q) => q.kwh), x, y)} fill="none" stroke="var(--solTrazo)" strokeWidth="2.400" strokeLinejoin="round" strokeLinecap="round" />
      <path d={linea(d.map((q) => q.casa), x, y)} fill="none" stroke="var(--celda)" strokeWidth="5" opacity=".6" /><path d={linea(d.map((q) => q.casa), x, y)} fill="none" stroke="var(--casa)" strokeWidth="2" strokeLinejoin="round" strokeDasharray="6 4" /></>}
    {d.map((q, j) => q.q % cadaH === 0 && x(j) < w - 14 && x(j) > IZQ + 12 && (sel === null || Math.abs(x(j) - x(i)) > 40) && <text key={q.q} x={IZQ + j * cw} y={alto - 6} textAnchor="middle" className="eje" fontWeight={q.q === 24 ? 700 : 500}>{q.q === 24 ? 'Mañana' : horaEje(q.q % 24)}</text>)}
    {sel !== null && <><path d={`M${x(i)} ${C + 4}V${P1}`} stroke="var(--tinta)" strokeWidth="1.500" opacity=".35" />{m.temp !== null && <circle cx={x(i)} cy={yt(m.temp)} r="4.500" fill="var(--tinta)" stroke="var(--celda)" strokeWidth="2" />}{m.kwh !== null && <circle cx={x(i)} cy={y(m.kwh)} r="5" fill="var(--sol)" stroke="var(--celda)" strokeWidth="2.500" />}
      <g transform={`translate(${Math.max(IZQ + 32, Math.min(w - 34, x(i)))} ${alto - 11})`}><rect x="-32" y="-11" width="64" height="22" rx="11" fill="var(--flotante)" /><text textAnchor="middle" y="4.500" fontSize="12" fontWeight="600" fill="var(--sobreFlotante)">{reloj(m.q)}</text></g></>}
  </svg><div className="c48" aria-hidden style={{ height: C }}>{d.map((q, j) => j % cadaI === Math.floor(cadaI / 2) && q.cielo && x(j) < w - 20 && <span key={q.q} style={{ left: x(j) }}><Clima c={q.cielo} t={Math.min(38, C * 0.68)} /></span>)}</div></div>
}
