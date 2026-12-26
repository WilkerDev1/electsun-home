import { memo, useMemo, useState, type CSSProperties, type PointerEvent } from 'react'
import { energia, horaDe } from '@/formato'
import type { Jornada } from '@/reloj/sol'
import { Dudoso } from '../bus/Lecturas'
import { di, vatios } from '../palabras'
import { Cifra, useCaja } from '../ui/piezas'
import { Signo } from '../ui/Signo'
import type { NombreSigno } from '../ui/signos'
import { SERIES, trozos, type Dato, type Hoy, type Rato, type Serie } from './leido'

const NOMBRE: Record<Serie, string> = { pv: 'Paneles', carga: 'Casa', red: 'Calle' }, DE: Record<Serie, string> = { pv: 'sol', carga: 'casa', red: 'calle' }
const LIMPIOS = [500, 1000, 2000, 3000, 4000, 5000, 6000, 8000, 10_000, 12_000, 15_000, 20_000, 30_000, 50_000, 100_000]
const redondo = (w: number) => LIMPIOS.find((x) => x >= w) ?? w
const nombreCalle = (w: number | null | undefined) => (!w || Math.abs(w) < 50 ? 'Calle' : w > 0 ? 'Comprando' : 'Mandando')

/** El día leído de verdad: paneles, casa y calle. Donde no se leyó hay un hueco. Al señalar una hora se lee lo de esa hora. */
export const DiaLeido = memo(function DiaLeido({ p, jornada, alto = 132 }: { p: readonly Rato[]; jornada: Jornada; alto?: number }) {
  const [ref, { ancho: W }] = useCaja<HTMLDivElement>(), [mira, mirar] = useState<number | null>(null)
  const g = useMemo(() => {
    const v = p.flatMap((q) => SERIES.flatMap((k) => q[k] ?? [])), arriba = redondo(Math.max(500, ...v)), min = Math.min(0, ...v), abajo = min < -150 ? redondo(-min) : 0, x = (t: number) => ((t * 1000 - jornada.inicio) / 86_400_000) * W, y = (w: number) => 6 + ((arriba - w) / (arriba + abajo)) * (alto - 12)
    const linea = (k: Serie) => trozos(p, k).map((z) => z.map((q, i) => `${i ? 'L' : 'M'}${x(q.t).toFixed(1)} ${y(q.w).toFixed(1)}`).join('') + (z.length === 1 ? 'h.01' : '')).join('')
    return { arriba, abajo, x, y, pv: linea('pv'), carga: linea('carga'), red: linea('red'), area: trozos(p, 'pv').filter((z) => z.length > 1).map((z) => `M${x(z[0]!.t).toFixed(1)} ${y(0).toFixed(1)}${z.map((q) => `L${x(q.t).toFixed(1)} ${y(q.w).toFixed(1)}`).join('')}L${x(z.at(-1)!.t).toFixed(1)} ${y(0).toFixed(1)}Z`).join('') }
  }, [p, jornada, W, alto])
  const minuto = (q: Rato) => (q.t * 1000 - jornada.inicio) / 60_000, u = p.at(-1), cerca = mira === null ? null : p.reduce<Rato | null>((m, q) => (!m || Math.abs(minuto(q) - mira) < Math.abs(minuto(m) - mira) ? q : m), null)
  const q = mira === null ? (u?.punta ? u : null) : cerca && Math.abs(minuto(cerca) - mira) <= 8 ? cerca : null, donde = mira ?? (u ? minuto(u) : 0), X = (donde / 1440) * W
  const senala = (e: PointerEvent<HTMLInputElement>) => { const c = e.currentTarget.getBoundingClientRect(); mirar(Math.max(0, Math.min(1439, ((e.clientX - c.left) / c.width) * 1440))) }
  const dicho = (k: Serie) => { const w = q?.[k]; return w === null || w === undefined ? null : `${di(vatios(w))}$` }
  return (
    <div className="dia-leido">
      <dl className="leyenda">{SERIES.map((k) => <div key={k} data-de={DE[k]}><dt><i aria-hidden />{k === 'red' ? nombreCalle(q?.red) : NOMBRE[k]}</dt><dd>{q && q[k] !== null ? <Cifra c={vatios(q[k]!)} /> : <b>—</b>}</dd></div>)}</dl>
      <div className="lienzo-dia" ref={ref} style={{ height: alto }}>
        {W ? (
          <svg width={W} height={alto} aria-hidden>
            <rect className="noche" width={(jornada.sale / 1440) * W} height={alto} /><rect className="noche" x={(jornada.pone / 1440) * W} width={W - (jornada.pone / 1440) * W} height={alto} />
            <path className="raya" d={`M0 ${g.y(g.arriba)}H${W}`} /><path className="raya cero" d={`M0 ${g.y(0)}H${W}`} />{g.abajo ? <path className="raya" d={`M0 ${g.y(-g.abajo)}H${W}`} /> : null}
            <path className="area" d={g.area} /><path data-de="calle" d={g.red} /><path data-de="casa" d={g.carga} /><path data-de="sol" d={g.pv} />
            {p.length ? <path className="aguja-dia" d={`M${X.toFixed(1)} 0V${alto}`} data-quieta={mira === null || undefined} /> : null}
            {q ? SERIES.map((k) => (q[k] === null ? null : <circle key={k} data-de={DE[k]} cx={g.x(q.t)} cy={g.y(q[k]!)} r="4.5" />)) : null}
          </svg>
        ) : null}
        <small className="tope">{di(vatios(g.arriba))}</small>{g.abajo ? <small className="tope fondo">{di(vatios(g.abajo))} a la calle</small> : null}
        {p.length ? null : <p className="nada-aun">Sin lecturas hoy</p>}
        {mira !== null ? <b className="hora-dia" style={{ left: X } as CSSProperties}>{horaDe(mira)}</b> : null}
        <input type="range" min={0} max={1439} step={5} value={Math.round(donde)} disabled={!p.length} aria-label="Hora del día" aria-valuetext={`${horaDe(donde)}: ${SERIES.map((k) => `${(k === 'red' ? nombreCalle(q?.red) : NOMBRE[k]).toLowerCase()} ${dicho(k) ?? 'sin lectura'}`).join(', ')}`}
          onChange={(e) => mirar(Number(e.target.value))} onPointerMove={(e) => { if (e.pointerType === 'mouse' || e.buttons) senala(e) }} onPointerDown={senala} onPointerLeave={() => mirar(null)} onPointerUp={(e) => { if (e.pointerType !== 'mouse') mirar(null) }} onPointerCancel={() => mirar(null)} onBlur={() => mirar(null)} />
      </div>
      <div className="horas-dia" aria-hidden>{[360, 720, 1080].map((h) => <small key={h} style={{ left: `${(h / 1440) * 100}%` }}>{horaDe(h).replace(':00', '')}</small>)}</div>
    </div>
  )
})

const FILAS: [Exclude<keyof Hoy, 'deducido'>, string, NombreSigno, string][] = [['producido', 'Producido', 'sol', 'sol'], ['gastado', 'Gastado', 'casa', 'casa'], ['comprado', 'Comprado', 'calle', 'calle'], ['vendido', 'Vendido', 'calle', 'calle'], ['cargado', 'Cargado', 'bateria', 'bateria'], ['usado', 'Usado', 'bateria', 'bateria']]
/** Lo de hoy en seis números. El gasto es una cuenta, y se dice con «≈». */
export function Totales({ h, hayBateria }: { h: Hoy; hayBateria: boolean }) {
  const cifra = (d: Dato | null, cerca: boolean) => (d ? <Dudoso si={!d.verificado}>{cerca ? <i className="cerca" title="Calculado">≈</i> : null}<Cifra c={energia(Number(d.valor))} /></Dudoso> : <b className="palabra nada">—</b>)
  return <dl className="totales">{FILAS.filter(([k]) => hayBateria || (k !== 'cargado' && k !== 'usado')).map(([k, nombre, n, de]) => <div key={k} data-de={de} data-vieja={h[k]?.viejo || undefined}><dt><Signo n={n} t={14} />{nombre}</dt><dd>{cifra(h[k], k === 'gastado' && h.deducido)}</dd></div>)}</dl>
}
