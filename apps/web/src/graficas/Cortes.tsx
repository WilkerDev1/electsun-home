import { muelles } from '../../tokens'
import { trozosDe, type ColumnaC, type CorteV } from '../datos/secciones.ts'
import { duracion, num, PONE, SALE } from '../datos/modelo.ts'
import { useAncho, useMuelle, useVisto } from '../movimiento'
import { horaEje } from './comun'
import { elige } from './elige.ts'

/**
 * Cuándo se fue la luz: una columna por día, de la medianoche arriba a la medianoche abajo. Encima, cuánto faltó cada día; a la derecha, a qué horas suele irse.
 * En un año, una columna por mes y en cada hora cuántos hubo. El corte lleva una vena azul si la batería lo cubrió. Un día sin leer queda en blanco.
 */
export function Cortes({ d, cortes, porHora, rejilla, alto, sel, elegir }: { d: ColumnaC[]; cortes: CorteV[]; porHora: number[]; rejilla: number[][] | null; alto: number; /** El corte elegido o, en un año, el mes. */ sel: string | null; elegir: (id: string | null) => void }) {
  const [ref, { w }] = useAncho<HTMLDivElement>(330), [vis, visto] = useVisto<HTMLDivElement>(), k = useMuelle(visto ? 1 : 0, muelles.espacio.lento), n = d.length, IZQ = 42, DER = w > 520 ? 74 : 40, SUBE = alto > 300 ? 56 : 40, BAJA = 22, W = w - IZQ - DER, H = alto - SUBE - BAJA, cw = W / n, a = Math.min(34, cw * (n > 20 ? 0.74 : 0.62)), y = (h: number) => SUBE + (h / 24) * H, X = (i: number) => IZQ + (i + 0.5) * cw
  const topM = Math.max(30, ...d.map((c) => c.min ?? 0)), topH = Math.max(1, ...porHora), topR = Math.max(1, ...(rejilla ?? []).flat()), L = rejilla ? d.map((c) => c.id) : [...cortes].reverse().map((c) => c.id), i0 = sel === null ? null : L.indexOf(sel), eleg = cortes.find((c) => c.id === sel), col = rejilla ? d.findIndex((c) => c.id === sel) : eleg ? d.findIndex((c) => c.k === eleg.k) : -1, cada = n > 20 ? 5 : 1
  const cual = (x: number, z: number) => { const j = Math.floor((x - IZQ) / cw); if (rejilla) return j >= 0 && j < n ? j : null; let m: number | null = null, menos = 1e9; cortes.forEach((c) => trozosDe(c).forEach((q) => { const i = d.findIndex((o) => o.k === q.k), e = i < 0 ? 1e9 : Math.abs(X(i) - x) + Math.abs((y(q.desde) + y(q.hasta)) / 2 - z) * 0.35; if (e < menos) { menos = e; m = L.indexOf(c.id) } })); return menos < Math.max(60, cw * 2.5) ? m : null }
  const dice = rejilla ? d[i0 ?? n - 1] : null, ultimo = eleg ?? cortes[0]
  return <div ref={vis}><div ref={ref} style={{ height: alto }}><svg width={w} height={alto} role="slider" tabIndex={0} className="gs" aria-label="Cortes de luz por día y hora" aria-valuemin={0} aria-valuemax={Math.max(0, L.length - 1)} aria-valuenow={Math.max(0, i0 ?? L.length - 1)} aria-valuetext={dice ? `${dice.largo}: ${num(dice.cortes, 0)} cortes, ${duracion((dice.min ?? 0) / 60)}` : ultimo ? `${ultimo.cuando}, ${ultimo.dura}` : 'Sin cortes'} {...elige(L.length, i0, (i) => elegir(i === null ? null : L[i] ?? null), cual)}>
    <rect x={IZQ - 3} y={y(SALE)} width={W + 6} height={y(PONE) - y(SALE)} rx="10" fill="var(--sol)" opacity=".1" />
    {[0, 6, 12, 18, 24].map((h) => <g key={h}><path d={`M${IZQ} ${y(h)}H${w}`} stroke="var(--rejilla)" /><text x={IZQ - 8} y={y(h) + (h === 24 ? 2 : 4)} textAnchor="end" className="eje">{h === 24 ? '' : horaEje(h)}</text></g>)}
    {d.map((c, i) => { const m = ((c.min ?? 0) / topM) * (SUBE - 20) * k; return <g key={c.id}><g opacity={col < 0 || col === i ? 1 : 0.5} style={{ transition: 'opacity .15s' }}>
      {col === i && <rect x={X(i) - cw / 2} y={0} width={cw} height={alto - 2} rx="9" fill="currentColor" opacity=".07" />}
      {c.min !== null && c.min > 0 && <rect x={X(i) - a / 2} y={SUBE - 8 - Math.max(3, m)} width={a} height={Math.max(3, m)} rx={Math.min(4, a / 3)} fill="var(--fallaViva)" opacity=".85" />}
      {c.min !== null && !rejilla && (c.leido ? c.leido.map((r) => <rect key={r.desde} x={X(i) - a / 2} y={y(r.desde)} width={a} height={y(r.hasta) - y(r.desde)} rx={Math.min(6, a / 3)} fill="var(--calle)" opacity=".2" />) : <rect x={X(i) - a / 2 + 0.75} y={y(0) + 0.75} width={a - 1.5} height={H - 1.5} rx={Math.min(6, a / 3)} fill="none" stroke="var(--calle)" strokeWidth="1.500" strokeDasharray="3 4" opacity=".5" />)}
      {rejilla?.[i]?.map((v, h) => c.min !== null && <rect key={h} x={X(i) - a / 2} y={y(h) + 1} width={a} height={H / 24 - 2} rx={Math.min(4, H / 60)} fill={v ? 'var(--fallaViva)' : 'var(--calle)'} opacity={v ? 0.22 + 0.78 * (v / topR) : 0.16} />)}
      </g>{(cada === 1 || (n - 1 - i) % cada === 0 || col === i) && (col < 0 || col === i || Math.abs(col - i) >= Math.ceil(cada / 2)) && <text x={X(i)} y={alto - 5} textAnchor="middle" className="eje" fontWeight={col === i || (c.k === 0 && !rejilla) ? 700 : 500}>{c.t}</text>}</g> })}
    {!rejilla && /* Uno que pasó de medianoche sigue en la columna de al lado. */ cortes.flatMap((c) => trozosDe(c).map((q) => ({ ...c, ...q }))).map((c) => { const i = d.findIndex((q) => q.k === c.k); if (i < 0) return null; const h = Math.max(6, (y(c.hasta) - y(c.desde)) * k), on = !eleg || eleg.id === c.id, z = Math.max(9, a); return <g key={`${c.id}${c.k}`} opacity={on ? 1 : 0.45}><rect x={X(i) - z / 2} y={y(c.desde)} width={z} height={h} rx={Math.min(5, h / 2)} fill="var(--fallaViva)" stroke={eleg?.id === c.id ? 'var(--tinta)' : 'none'} strokeWidth="2" opacity={c.cubrio === null ? 0.6 : 1} />{c.cubrio === 'si' && <rect x={X(i) - z / 2 + 2.5} y={y(c.desde) + h / 2 - Math.min(h * 0.22, 4)} width={z - 5} height={Math.min(h * 0.44, 8)} rx="2" fill="var(--bateria)" />}</g> })}
    {porHora.map((v, h) => v > 0 && <rect key={h} x={w - DER + 10} y={y(h) + 1} width={Math.max(3, (v / topH) * (DER - 12) * k)} height={Math.max(2, H / 24 - 2)} rx={Math.min(3, H / 60)} fill="var(--fallaViva)" opacity={0.3 + 0.55 * (v / topH)} />)}
  </svg></div></div>
}
