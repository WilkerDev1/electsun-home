import { useMemo } from 'react'
import { num } from '../datos/modelo.ts'
import { tubo } from '../diagrama/plano'
import { datoCable, datoPieza } from './FichaPieza'
import type { Hilo } from './grupos.ts'
import type { Pieza } from './motor.ts'
import { FILAS, ordena } from './orden.ts'
import { nombreDe } from './pintura.ts'
import { NOMBRE_CLASE, Simbolo, SimboloPanel } from './simbolos'
import { tantosPaneles } from '../ui/van.ts'
import type { Datos } from './useInstalacion'
import { fijo } from '../nativo/letra.ts'

/** Lo que lleva un cable, en una línea: calibre, protección, calibre. */
function lleva(h: Hilo): string {
  const X = h.cables.filter((c) => c.puerto !== 'datos' && c.de !== 'calle' && c.calibre), aLaPar = X.some((c) => X.some((q) => q !== c && q.a === c.a)), v = (x: number) => num(x, x % 1 ? 1 : 0)
  // Un renglón por calibre. Uno detrás de otro, lo que miden juntos; varios a la vez, del más corto al más largo.
  const C = [...new Set(X.map((c) => datoCable({ ...c, largoM: null })))].map((k) => { const l = X.filter((c) => datoCable({ ...c, largoM: null }) === k).map((c) => c.largoM); if (l.some((m) => !m)) return k; const L = l as number[], a = Math.min(...L), b = Math.max(...L); return `${k}, ${!aLaPar ? v(L.reduce((s, m) => s + m, 0)) : a === b ? v(a) : `de ${v(a)} a ${v(b)}`}\u00a0m` }), P = h.pasa.filter((g) => !g.union).map((g) => `${g.piezas.length > 1 ? `${g.piezas.length} × ` : ''}${(g.piezas.length > 1 ? NOMBRE_CLASE[g.clase] : g.piezas[0]!.nombre).toLowerCase()} ${datoPieza(g.piezas[0]!)}`), R = h.ramas.map((p) => p.nombre.toLowerCase())
  const t = [...P, ...R, C.length ? `cable ${C.join(' y ')}` : h.cables.every((c) => c.de === 'calle') ? 'de la distribuidora' : 'cable —'].join('; '); return t[0]!.toUpperCase() + t.slice(1)
}
/** Corta en los espacios y, en un modelo largo, detrás de un guion. */
const parte = (t: string, n: number) => { const L: string[] = ['']; for (const w of t.split(/(?<=[ -])/)) { if (`${L.at(-1)}${w}`.trim().length > n && L.at(-1)) L.push(w); else L[L.length - 1] += w } return L.map((q) => q.trim()) }
const largoDe = (P: [number, number][]) => P.slice(1).reduce((s, b, i) => s + Math.hypot(b[0] - P[i]![0], b[1] - P[i]![1]), 0)
/** «4 × 18 y 4 × 17 paneles». */
const cuantos = (N: number[]) => `${[...new Set(N)].map((k) => `${N.filter((q) => q === k).length} × ${k}`).join(' y ')} paneles`
/**
 * El plano para guardar o imprimir: símbolos normalizados, un número en cada cable y debajo lo que lleva cada uno.
 * Es un solo SVG con el mismo orden que hay en pantalla. Lo que nadie ha anotado sale con «—».
 */
export function PlanoSvg({ D, titulo, refer }: { D: Datos; titulo: string; refer: (n: SVGSVGElement | null) => void }) {
  const o = useMemo(() => ordena(D.inst, 'ancha', D.disp, D.e), [D.inst, D.disp, D.e]), M = 28, L = o.trazos.filter(({ h }) => h.cables.some((c) => c.puerto !== 'datos')), G = (id: string) => D.e.grupos.find((g) => g.id === id)!, n = (id: string) => (G(id).union ? 'Derivación' : nombreDe(G(id)))
  let y = 0; const F = L.map(({ h }, i) => { const t = parte(lleva(h), 84), f = { i: i + 1, y, a: `${n(h.de)} a ${n(h.a).toLowerCase()}`, t }; y += 22 + t.length * 18 + 8; return f }), s = D.inst.servicio, W = o.w + M * 2, alto = o.h + 78 + 26 + y + M
  const equipo = (p: Pieza) => { const q = D.inst.equipos.find((e) => e.id === p.equipo); return p.clase === 'inversor' ? q?.modelo : p.clase === 'bateria' ? q?.modelo : p.clase === 'medidor' || p.clase === 'tablero' ? (p.amperios ? datoPieza(p) : null) : null }
  return <div className="dj-imprime" aria-hidden><svg ref={refer} viewBox={`0 0 ${W} ${alto}`} width={W} height={alto} fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" fontSize="14">
    <text x={M} y={M + 14} fontSize="22" fontWeight="700" stroke="none" className="rot">{titulo}</text>{s?.voltaje && <text x={W - M} y={M + 14} textAnchor="end" stroke="none" className="rot">{s.voltaje} V, {s.fases === 3 ? 'trifásica' : 'fase dividida'}{s.amperios ? `, ${num(s.amperios, 0)} A` : ''}</text>}
    <g transform={`translate(${M} 66)`}>
      {o.trazos.map(({ h, pts }) => <path key={h.id} d={tubo(pts, 3)} strokeDasharray={h.cables.every((c) => c.puerto === 'datos') ? '5 4' : undefined} />)}
      {o.tarjetas.map((t) => { if (t.g.union) return <circle key={t.g.id} cx={t.x + t.w / 2} cy={t.y + t.h / 2} r="4" className="rot" stroke="none" />
        const P = t.g.piezas, k = Math.min(58, t.foto), d = t.g.clase === 'panel' ? null : equipo(P[0]!), nom = [nombreDe(t.g), ...(d ? parte(d, Math.floor(t.w / 8)) : [])]
        return <g key={t.g.id} transform={`translate(${t.x} ${t.y})`}><rect width={t.w} height={t.h} rx="6" className="sf" strokeWidth="1.300" />
          {t.g.clase === 'panel' && P.length > FILAS ? <><g transform="translate(14 14)">{Array.from({ length: Math.min(P.length, 10) }, (_, i) => <g key={i} transform={`translate(${i * ((t.w - 28) / Math.min(P.length, 10))} 0)`}><SimboloPanel w={(t.w - 28) / Math.min(P.length, 10) - 3} h={t.h - 66} /></g>)}</g><text x={t.w / 2} y={t.h - 26} textAnchor="middle" stroke="none" fontWeight="700" className="rot">{P.length} strings</text><text x={t.w / 2} y={t.h - 9} textAnchor="middle" stroke="none" fontSize="12.5" className="rot">{cuantos(P.map((p) => D.inst.strings.find((q) => q.id === p.string)?.enSerie ?? 0))}</text></>
            : t.g.clase === 'panel' ? P.map((p, i) => { const f = P.length, alto = (t.h - 12) / f, m = D.inst.strings.find((q) => q.id === p.string)?.enSerie ?? 0, l = Math.min(30, alto - 4); return <g key={p.id} transform={`translate(10 ${6 + i * alto})`}><g transform={`translate(0 ${(alto - l) / 2})`}><SimboloPanel w={l * 0.8} h={l} /></g><text x={l * 0.8 + 10} y={alto / 2 + 5} stroke="none" className="rot">{p.nombre}, {tantosPaneles(m)}</text></g> })
            : <><g transform={`translate(${t.w / 2 - k / 2} ${Math.max(4, (t.h - nom.length * 16 - k) / 2 - 2)})`}><Simbolo clase={t.g.clase} de={P[0]} t={k} /></g>{nom.map((q, i) => <text key={i} x={t.w / 2} y={t.h - 7 - (nom.length - 1 - i) * 16} textAnchor="middle" stroke="none" fontSize={fijo(i ? 12.5 : 14, 1.2)} fontWeight={i ? 500 : 700} className="rot">{q}</text>)}</>}</g> })}
      {L.map((q, i) => { const c = q.simbolo ?? (() => { const S = q.pts.slice(1).map((b, j) => [q.pts[j]!, b] as const).sort((a, b) => Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1]) - Math.hypot(a[1][0] - a[0][0], a[1][1] - a[0][1]))[0]!; return [(S[0][0] + S[1][0]) / 2, (S[0][1] + S[1][1]) / 2] })(), r = q.simbolo || largoDe(q.pts) > 26 ? 11 : 7.5; return <g key={q.h.id} transform={`translate(${c[0]} ${c[1]})`}><circle r={r} className="sf" strokeWidth="1.500" /><text y={r * 0.4} textAnchor="middle" stroke="none" fontSize={fijo(r > 8 ? 13 : 10.5)} fontWeight="700" className="rot">{i + 1}</text></g> })}
    </g>
    <g transform={`translate(${M} ${o.h + 78 + 26})`}>{F.map((f) => <g key={f.i} transform={`translate(0 ${f.y})`}><circle cx="11" cy="9" r="11" strokeWidth="1.300" /><text x="11" y="13.500" textAnchor="middle" stroke="none" fontSize={fijo(13, 1.2)} fontWeight="700" className="rot">{f.i}</text><text x="34" y="14" stroke="none" fontWeight="700" className="rot">{f.a}</text>{f.t.map((t, i) => <text key={i} x="34" y={32 + i * 18} stroke="none" className="rot">{t}</text>)}</g>)}</g>
  </svg></div>
}
