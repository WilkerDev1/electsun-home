/** Ir a una fecha: los meses con un punto en cada día en el que pasó algo, del color de lo más grave. */
import { useMemo, useState } from 'react'
import { haceDias, mesDe, nombreDia, type DiasL, type Gravedad } from '../../datos/alerta.ts'
import { BotonIcono } from '../../ui/base'
import { peorDe } from './tira.ts'

export function Calendario({ sistema, dias, primero, en, ir }: { sistema: string; dias: DiasL['dias']; primero: number; /** El día por el que se va. */ en: number; ir: (k: number) => void }) {
  const atras = haceDias(primero, sistema), [n, pon] = useState(() => { let i = 0; while (mesDe(i).k < en && i < 240) i++; return i }), m = mesDe(n), antes = m.k < atras
  const P = useMemo(() => { const M = new Map<number, { n: number; g: Gravedad | null }>(); for (const d of dias) { const q = M.get(d.k); M.set(d.k, { n: (q?.n ?? 0) + d.n, g: peorDe(q?.g ?? null, d.g) }) } return M }, [dias])
  return <div className="cal"><div className="cal-h"><BotonIcono n="izquierda" nombre="El mes anterior" chico claro disabled={!antes} onClick={() => pon(n + 1)} /><b aria-live="polite">{m.t}</b><BotonIcono n="derecha" nombre="El mes siguiente" chico claro disabled={!n} onClick={() => pon(n - 1)} /></div>
    <div className="cal-d" role="group" aria-label={m.t}>{['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => <small key={d} aria-hidden>{d}</small>)}{Array.from({ length: m.dias }, (_, i) => { const k = m.k - i, q = P.get(k); return <button type="button" key={i} style={i ? undefined : { gridColumnStart: m.hueco + 1 }} disabled={k < 0 || k > atras} aria-current={k === en ? 'date' : undefined} aria-label={`${nombreDia(k)}${q ? `, ${q.n}` : ''}`} onClick={() => ir(k)}>{i + 1}{q && <i className={`alt-g ${q.g ?? 'neutra'}`} />}</button> })}</div></div>
}
