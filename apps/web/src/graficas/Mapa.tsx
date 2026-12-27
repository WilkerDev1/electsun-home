import { useMemo, useState, type ReactNode } from 'react'
import { muelles } from '../../tokens'
import { enMapa, PROVINCIAS } from '../datos/mapa.ts'
import { type Fuente, type Item, type Parada } from '../datos/flota.ts'
import { trazo, type Forma } from '../formas'
import { useAncho, useMuelle } from '../movimiento'

export const TONO: Record<Fuente, string> = { sol: 'var(--sol)', bateria: 'var(--bateria)', calle: 'var(--calle)' }
export const FORMA_ESTADO: Record<Item['estado'], Forma> = { bien: 'circulo', aviso: 'pentagono', falla: 'estallido', sinluz: 'gema', sindatos: 'circulo' }
const GRAVE: Record<Item['estado'], number> = { falla: 0, sinluz: 1, aviso: 2, sindatos: 3, bien: 4 }
interface Punto { x: Item; f: Fuente | null; kw: number }
const L = 1000, H = 684
/**
 * La flota sobre el país. El color dice con qué corre cada casa ahora (sol, batería o calle) y la forma, si algo va mal.
 * Los puntos que se pisan se apartan solos; al elegir una provincia el mapa se acerca y se separan.
 */
export function Mapa({ puntos, sel, elegir, provincia, ponerProvincia, ruta, rotulos, encuadre, margen = [0, 0, 0, 0] }: { puntos: Punto[]; sel?: string | null; elegir: (id: string) => void; provincia: string | null; ponerProvincia: (p: string | null) => void; ruta?: Parada[]; rotulos?: boolean; /** Provincias que tienen que caber: el mapa se acerca a ellas. */ encuadre?: string[]; margen?: [number, number, number, number] }) {
  const [ref, { w, h }] = useAncho<HTMLDivElement>(360), [sobre, pasar] = useState<string | null>(null), [ma, md, mb, mi] = margen, aw = Math.max(80, w - mi - md), ah = Math.max(80, (h || 260) - ma - mb)
  const caja = useMemo(() => {
    const p = PROVINCIAS.filter((q) => (provincia ? q.nombre === provincia : encuadre?.includes(q.nombre))); if (!p.length) return [18, 6, 968, 680] as const
    const n = p.flatMap((r) => [...r.trazo.matchAll(/-?\d+(?:\.\d+)?/g)].map((q) => +q[0])), X = n.filter((_, i) => i % 2 === 0), Y = n.filter((_, i) => i % 2); return [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)] as const
  }, [provincia, encuadre?.join()]) // eslint-disable-line
  const k0 = Math.min(aw / (caja[2] - caja[0] + (provincia ? 60 : 0)), ah / (caja[3] - caja[1] + (provincia ? 60 : 0)), 5), k = useMuelle(k0, muelles.espacio.lento, 0.0005), cx = useMuelle((caja[0] + caja[2]) / 2, muelles.espacio.lento, 0.05), cy = useMuelle((caja[1] + caja[3]) / 2, muelles.espacio.lento, 0.05)
  const X = (x: number) => mi + aw / 2 + (x - cx) * k, Y = (y: number) => ma + ah / 2 + (y - cy) * k
  // Reparto sin solapes a la escala de destino.
  const sitios = useMemo(() => {
    const p = puntos.map((q) => ({ ...enMapa(q.x.lat, q.x.lon), r: (q.x.estado === 'bien' ? 4.5 + Math.min(5.5, Math.sqrt(q.x.kwp || 1) * 0.55) : 9.5) + 1.6 })), o = p.map((q) => ({ ...q }))
    for (let n = 0; n < 90; n++) { for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) { const a = p[i]!, b = p[j]!, dx = (b.x - a.x) * k0 || 0.01 * (i - j), dy = (b.y - a.y) * k0 || 0.01, d = Math.hypot(dx, dy), m = a.r + b.r; if (d < m) { const e = ((m - d) / 2 / d / k0) * 0.9; a.x -= dx * e; a.y -= dy * e; b.x += dx * e; b.y += dy * e } } for (let i = 0; i < p.length; i++) { p[i]!.x += (o[i]!.x - p[i]!.x) * 0.03; p[i]!.y += (o[i]!.y - p[i]!.y) * 0.03 } }
    return p
  }, [puntos, k0])
  const R = ruta?.map((p) => { const i = puntos.findIndex((q) => q.x.id === p.item.id); return i < 0 ? null : sitios[i]! }).filter(Boolean) as { x: number; y: number }[] | undefined, cuenta = useMemo(() => { const c: Record<string, number> = {}; for (const q of puntos) c[q.x.provincia] = (c[q.x.provincia] ?? 0) + 1; return c }, [puntos])
  return <div ref={ref} className="mapa" data-cerca={!!provincia}>
    <svg width={w} height={h || 260} role="group" aria-label="Mapa de sistemas"><g transform={`translate(${X(0)} ${Y(0)}) scale(${k})`}>{PROVINCIAS.map((p) => <path key={p.nombre} d={p.trazo} className={`prov ${cuenta[p.nombre] ? 'hay' : ''} ${provincia === p.nombre ? 'on' : ''}`} strokeWidth={2.4 / k} onClick={() => ponerProvincia(provincia === p.nombre ? null : cuenta[p.nombre] ? p.nombre : null)}><title>{`${p.nombre}: ${cuenta[p.nombre] ?? 0}`}</title></path>)}</g>
      {R && R.length > 1 && <path d={`M${R.map((p) => `${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join('L')}`} fill="none" stroke="var(--tinta)" strokeWidth="2.500" strokeDasharray=".1 7" strokeLinecap="round" className="corre" style={{ ['--paso' as string]: -7.1, ['--dur' as string]: '.9s' }} />}
      {[...puntos.keys()].sort((a, b) => +(puntos[a]!.x.estado !== 'bien') - +(puntos[b]!.x.estado !== 'bien') || +(puntos[a]!.x.id === sel) - +(puntos[b]!.x.id === sel)).map((i) => { const { x, f, kw } = puntos[i]!, s = sitios[i]!, r = s.r - 1.6, on = sel === x.id, malo = x.estado === 'falla' || x.estado === 'sinluz'; return (
        <g key={x.id} className={`pin ${provincia && x.provincia !== provincia ? 'lejos' : ''}`} role="button" tabIndex={on || (!sel && i === 0) ? 0 : -1} aria-label={`${[x.nombre, x.sector].filter(Boolean).join(', ')}${x.asunto ? `: ${x.asunto}` : ''}`} aria-pressed={on} transform={`translate(${X(s.x)} ${Y(s.y)})`} onClick={() => elegir(x.id)} onPointerEnter={() => pasar(x.id)} onPointerLeave={() => pasar(null)}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); elegir(x.id) } else if (e.key.startsWith('Arrow')) { e.preventDefault(); const d = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]!; let m = -1, mejor = 1e9; sitios.forEach((q, j) => { const dx = q.x - s.x, dy = q.y - s.y, a = dx * d[0]! + dy * d[1]!, l = Math.abs(dx * d[1]!) + Math.abs(dy * d[0]!); if (j !== i && a > 0 && a + l * 2 < mejor) { mejor = a + l * 2; m = j } }); if (m >= 0) { elegir(puntos[m]!.x.id); const g = (e.currentTarget.parentNode as SVGElement).querySelector<SVGGElement>(`[data-id="${puntos[m]!.x.id}"]`); requestAnimationFrame(() => g?.focus()) } } }} data-id={x.id}>
          <circle r={Math.max(15, r + 6)} fill="transparent" />{malo && <circle r={r} fill="var(--fallaViva)" className="late" opacity=".5" />}{on && <circle r={r + 6} fill="none" stroke="var(--tinta)" strokeWidth="2.500" />}
          <path className="pin-f" d={trazo(FORMA_ESTADO[x.estado], FORMA_ESTADO[x.estado], 0, r + (malo ? 2 : 0))} fill={x.estado === 'falla' ? 'var(--fallaViva)' : f ? TONO[f] : 'var(--celda)'} stroke={x.estado === 'sinluz' ? 'var(--fallaViva)' : x.estado === 'sindatos' ? 'var(--tinta2)' : x.estado === 'aviso' ? 'var(--tinta)' : 'var(--celda)'} strokeWidth={x.estado === 'bien' ? 1.6 : 2.4} strokeDasharray={x.estado === 'sindatos' ? '2.5 2.5' : undefined} opacity={x.estado === 'bien' && f === 'sol' ? 0.62 + 0.38 * Math.min(1, kw / (x.kwp || 1) / 0.6) : 1} /></g>) })}</svg>
    {rotulos && (() => { /* Ningún rótulo pisa un punto con problema, y sin acercarse van los seis más graves. */ const cajas: number[][] = puntos.flatMap((q, i) => { const s = sitios[i]!; return q.x.estado === 'bien' || q.x.estado === 'sindatos' ? [] : [[X(s.x) - s.r, Y(s.y) - s.r, X(s.x) + s.r, Y(s.y) + s.r]] }), fuera: ReactNode[] = [], turno = [...puntos.keys()].filter((i) => { const q = puntos[i]!; return sobre === q.x.id || sel === q.x.id || (provincia ? q.x.provincia === provincia : q.x.estado !== 'bien' && k0 > 0.34) }).sort((i, j) => +(puntos[j]!.x.id === sobre) - +(puntos[i]!.x.id === sobre) || +(puntos[j]!.x.id === sel) - +(puntos[i]!.x.id === sel) || GRAVE[puntos[i]!.x.estado] - GRAVE[puntos[j]!.x.estado]).slice(0, provincia ? undefined : 6)
      for (const i of turno) { const q = puntos[i]!, s = sitios[i]!, an = q.x.nombre.length * 7.2 + 18, x = X(s.x), y = Y(s.y), pone = ([[x + s.r + 6, y - 11], [x - s.r - 6 - an, y - 11], [x - an / 2, y - s.r - 28], [x - an / 2, y + s.r + 5]] as const).find(([a, b]) => a > 4 && a + an < w - 4 && b > 2 && b + 22 < h - 2 && !cajas.some((c) => a < c[2]! && a + an > c[0]! && b < c[3]! && b + 22 > c[1]!)); if (!pone) continue; cajas.push([pone[0], pone[1], pone[0] + an, pone[1] + 22]); fuera.push(<span key={q.x.id} className={`mapa-r ${sobre === q.x.id || sel === q.x.id ? 'on' : ''}`} style={{ left: pone[0], top: pone[1], minWidth: an }}>{q.x.nombre}</span>) }
      return fuera })()}
  </div>
}
export { H as ALTO_MAPA }
