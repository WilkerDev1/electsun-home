import type { ReactNode } from 'react'
import { num } from '../datos/modelo.ts'
import { nombresDe, nominalBateria, nominalTexto, textoConductor, textoPaneles } from '../datos/app.ts'
import type { Sistema } from '../datos/sistemas.ts'
import type { Circuito } from './circuito'
import { tubo, type Cable, type Plano } from './plano'
import { fijo } from '../nativo/letra.ts'

/** Símbolos de esquema eléctrico (IEC 60617), en una caja de 100 × 100 centrada en 0. */
export const SIM: Record<string, ReactNode> = {
  inversor: <><rect x="-46" y="-46" width="92" height="92" rx="6" className="sf" /><path d="M-46 46 46-46" /><path d="M-32-24h26M-32-14h26" /><path d="M6 24c5-11 10-11 14 0s9 11 14 0" /></>,
  bateria: <><path d="M0-50v26M0 24v26" /><path d="M-32-24h64M-32 8h64" strokeWidth="3" /><path d="M-16-8h32M-16 24h32" strokeWidth="7" /><path d="M24-40h12m-6-6v12" /></>,
  tablero: <><rect x="-46" y="-46" width="92" height="92" rx="6" strokeDasharray="8 6" className="sf" /><path d="M-20-46v24l16 26M-20 8v38" /><path d="m-26-28 12 12m0-12-12 12" /><path d="M22-46v18" /><rect x="13" y="-28" width="18" height="34" className="sf" /><path d="M22 6v14M10 20h24M14 26h16M18 32h8" /></>,
  medidor: <><circle r="42" className="sf" /><path d="M-42-12h84" /><text y="18" textAnchor="middle" fontSize="30" fontWeight="600" stroke="none">kWh</text><path d="m-9-34-9 6 9 6m18-12 9 6-9 6M-18-28h36" strokeWidth="2.200" /></>,
  poste: <><circle cy="-20" r="25" className="sf" /><circle cy="16" r="25" fill="none" /><path d="M0-45v-12M0 41v12" /></>,
  casa: <><path d="M-34 38V-8L0-38l34 30v46Z" className="sf" /><path d="M0-12v32m-10-11L0 20 10 9" /></>,
  generador: <><circle r="42" className="sf" /><text y="6" textAnchor="middle" fontSize="38" fontWeight="600" stroke="none">G</text><path d="M-16 20c5-9 10-9 16 0s11 9 16 0" /></>,
  link: <><rect x="-44" y="-20" width="88" height="52" rx="6" className="sf" /><path d="M-22-20v-14m-10-6a14 14 0 0 1 20 0m-26-8a23 23 0 0 1 32 0" /><path d="M-28 16h12l6-14 12 24 6-10h20" /></>,
}
/** El tramo eléctrico al que pertenece un cable. */
export const deCable = (k: Cable, c: Circuito) => (/^s\d+$/.test(k.tramo) ? c.strings[+k.tramo.slice(1)] : c.T[k.tramo])
/** Cuántos conductores lleva el cable, con su raya y su número, como en un plano. */
/** La raya con el número de conductores, en el primer tramo donde no pise el calibre. */
const Rayas = ({ c, n }: { c: Cable; n: number }) => {
  const T = c.pts.slice(1).map((q, k) => [c.pts[k]!, q] as const).sort((a, b) => Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1]) - Math.hypot(a[1][0] - a[0][0], a[1][1] - a[0][1])), libre = (x: number, y: number) => !c.et || Math.abs(x - c.et[0]) > 116 || Math.abs(y - c.et[1]) > 46
  let P: [number, number] | null = null; for (const [a, b] of T) { if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 34) break; for (const f of [0.24, 0.8, 0.5, 0.1]) { const x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f; if (libre(x, y)) { P = [x, y]; break } } if (P) break }
  if (!P) return null
  const [x, y] = P; return <g><path d={`M${x - 8} ${y + 8}l16-16`} strokeWidth="2.200" /><text x={x + 11} y={y - 7} fontSize="24" fontWeight="600" stroke="none" className="rot">{n}</text></g>
}
/** El mismo circuito como plano: símbolos normalizados, calibres y protecciones. Es un solo SVG, así que se guarda e imprime tal cual. */
export function Unifilar({ p, s, c, sel, alta, refer }: { p: Plano; s: Sistema; c: Circuito; sel: string | null; alta: boolean; refer: (n: SVGSVGElement | null) => void }) {
  const tx = alta ? 29 : 26, N = nombresDe(s), E = (id: string) => s.equipos.find((x) => x.id === id), dato = (x: number, y: number, L: (string | null | undefined)[], ancla: 'start' | 'middle' | 'end' = 'middle') => <text x={x} y={y} textAnchor={ancla} stroke="none" fontSize={fijo(tx)} className="rot">{L.filter(Boolean).map((t, i) => <tspan key={i} x={x} dy={i ? '1.16em' : 0} fontWeight={i ? 500 : 700} opacity={i ? 0.78 : 1}>{t}</tspan>)}</text>
  return <svg ref={refer} viewBox={`0 0 ${p.w} ${p.h}`} className="unifilar" fill="none" stroke="currentColor" strokeWidth="2.800" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label={`Diagrama unifilar de ${s.nombre}`}>
    {p.cables.map((k) => { const t = deCable(k, c); return <g key={k.id} className={sel === k.id || sel === k.tramo ? 'on' : ''}><path d={tubo(k.pts, 3)} strokeWidth={k.id === 'datos' ? 1.8 : 2.8} strokeDasharray={k.id === 'datos' ? '7 6' : undefined} />{k.id !== 'datos' && !/^s[1-9]/.test(k.id) && <Rayas c={k} n={t?.ca ? (c.tri ? 4 : 3) : 2} />}</g> })}
    {p.cuerdas.map((q) => <g key={q.i} className={`${c.strings[q.i]?.string?.caido ? 'mal' : ''} ${sel === `s${q.i}` ? 'on' : ''}`}><rect x={q.x - 8} y={q.y - 4} width={q.w + 16} height={q.h + 8} rx="10" className="sf marco" />{[...Array(Math.min(4, q.n)).keys()].map((i, _, a) => { const w = Math.min(q.w * 0.15, q.h * 0.72), gx = (q.w - 24 - w * a.length) / Math.max(1, a.length - 1), x = q.x + 12 + i * (w + gx), y = q.y + q.h / 2 - w / 2; return <g key={i}><rect x={x} y={y} width={w} height={w} rx="3" className="sf" /><path d={`M${x} ${y}l${w / 2} ${w * 0.42}l${w / 2} ${-w * 0.42}`} strokeWidth="2" />{i < a.length - 1 && <path d={`M${x + w} ${y + w / 2}h${gx}`} strokeDasharray={i === 1 ? '3 7' : undefined} />}</g> })}{dato(q.x, q.y - 12, [`${N[q.i]}, ${textoPaneles(s, q.i)}`], 'start')}</g>)}
    {p.nodos.map((n) => { const id = n.id.startsWith('bateria') ? 'bateria' : n.id, cable = c.T[id === 'tablero' ? 'casa' : id === 'medidor' ? 'calle' : id]?.conductor, w = n.w, h = n.alto, x = n.x + w / 2
      const T: (string | null | undefined)[] = id === 'inversor' ? [E('inversor')!.modelo, `${num(s.planta.inversorKw, 0)} kW`] : id === 'bateria' ? [`${num(s.planta.bateriaKwh / Math.max(1, Math.min(2, E('bateria')!.cantidad)))} kWh`, nominalBateria(s)] : id === 'tablero' ? cable?.proteccion ? [`${cable.proteccion} A`, 'y DPS'] : ['Tablero'] : id === 'medidor' ? [] : id === 'poste' ? ['Red', nominalTexto(s, c.tri).replace(/^.*, | nominales$/g, '')] : id === 'link' ? ['Link'] : [n.nombre]
      const alto = T.length * tx * 1.16, k = Math.min(id === 'inversor' ? 1.7 : 1.15, (w - 14) / 100, (h - alto - 24) / 100), y = n.y + (h - alto) / 2
      return <g key={n.id} className={sel === n.id ? 'on' : ''}><rect x={n.x} y={n.y} width={w} height={h} rx="10" className="sf marco" /><g transform={`translate(${x} ${y}) scale(${Math.max(0.5, k)})`}>{SIM[id]}</g>{T.length > 0 && dato(x, n.y + h - alto + tx * 0.55, T)}</g> })}
    {p.cables.filter((k) => !['datos', 'casa2', 'bateria1', 'acometida'].includes(k.id) && !/^s[1-9]/.test(k.id)).map((k) => { const t = deCable(k, c); if (!t?.conductor || !textoConductor(t.conductor)) return null; const pv = k.id === 's0', inv = p.nodos.find((n) => n.id === 'inversor')!, u = p.cables.filter((q) => /^s\d/.test(q.id)).at(-1)!, [x, y] = pv ? [u.pts.at(-4)![0], inv.y - 22] : alta && c.tri && k.id === 'casa' ? [k.et[0] + 30, k.et[1]] : k.et, tras = k.id === 'casa' && !alta && Math.abs(k.pts[1]![1] - k.pts[0]![1]) < 1
      if (alta && k.id === 'bateria') { const h = k.pts.slice(1).map((q, i) => [k.pts[i]!, q] as const).filter(([a, b]) => Math.abs(a[1] - b[1]) < 1).sort((a, b) => Math.abs(b[1][0] - b[0][0]) - Math.abs(a[1][0] - a[0][0]))[0], X = h ? Math.min(h[0][0], h[1][0]) + 8 : x, Y = (h ? h[0][1] : y) + tx; return <text key="bt" x={X} y={Y} stroke="none" fontSize={fijo(tx - 1)} fontWeight="600" className="cal rot"><tspan x={X}>{t.conductor.calibre}</tspan><tspan x={X} dy="1.1em">{t.conductor.proteccion && `${t.conductor.proteccion} A`}</tspan></text> }
      return <text key={k.id + 't'} stroke="none" x={tras ? x - 14 : x + (pv ? 16 : 0)} y={pv ? y : k.id === 'bateria' ? y + tx * 1.15 : y - 12} textAnchor={pv ? 'start' : tras ? 'end' : 'middle'} fontSize={fijo(tx - 1)} fontWeight="600" className="cal rot">{pv && c.strings.length > 1 ? `${c.strings.length} × ` : ''}{textoConductor(t.conductor)}</text> })}
  </svg>
}
/** Guarda un SVG de la página como PNG al doble de tamaño, con sus colores ya resueltos. */
export async function guardarImagen(svg: SVGSVGElement, nombre: string, fondo: string) {
  const c = svg.cloneNode(true) as SVGSVGElement, A = [svg, ...svg.querySelectorAll('*')], B = [c, ...c.querySelectorAll('*')], P = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'opacity', 'font-size', 'font-weight', 'color', 'stop-color', 'stop-opacity']
  A.forEach((a, i) => { const s = getComputedStyle(a), b = B[i] as SVGElement; b.setAttribute('style', P.map((k) => `${k}:${s.getPropertyValue(k)}`).join(';') + ';font-family:system-ui,sans-serif') })
  const v = svg.viewBox.baseVal, w = v.width || svg.clientWidth, h = v.height || svg.clientHeight; c.setAttribute('width', String(w)); c.setAttribute('height', String(h)); c.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(c)); await img.decode()
  const L = document.createElement('canvas'); L.width = w * 2; L.height = h * 2; const g = L.getContext('2d')!; g.fillStyle = fondo; g.fillRect(0, 0, L.width, L.height); g.drawImage(img, 0, 0, L.width, L.height)
  const b = await new Promise<Blob | null>((r) => L.toBlob(r, 'image/png')); if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
