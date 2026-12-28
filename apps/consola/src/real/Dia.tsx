import { memo, useMemo, useRef, useState, type CSSProperties } from 'react'
import { energia, horaDe } from '@/formato'
import type { Jornada } from '@/sol'
import { Dudoso } from '../bus/Lecturas'
import { di, vatios } from '../palabras'
import { Cifra, useCaja } from '../ui/piezas'
import { Signo } from '../ui/Signo'
import type { NombreSigno } from '../ui/signos'
import { SERIES, trozos, type Dato, type Hoy, type Rato, type Serie } from './leido'
import { useZoom } from './useZoom'
import { cadaHora, DIA, esDia, inicial, type Ventana } from './ventana'

const NOMBRE: Record<Serie, string> = { pv: 'Paneles', carga: 'Consumo', red: 'Red' }, DE: Record<Serie, string> = { pv: 'sol', carga: 'casa', red: 'calle' }
const LIMPIOS = [500, 1000, 2000, 3000, 4000, 5000, 6000, 8000, 10_000, 12_000, 15_000, 20_000, 30_000, 50_000, 100_000]
const redondo = (w: number) => LIMPIOS.find((x) => x >= w) ?? w
const nombreCalle = (w: number | null | undefined) => (!w || Math.abs(w) < 50 ? 'Red' : w > 0 ? 'Importando' : 'Exportando')

/** Una hora corta: «9 am», «9:30 am». */
const corta = (h: number) => horaDe(Math.round(h * 60) % 1440).replace(':00', '')

/** El día leído de verdad: paneles, casa y calle. Donde no se leyó hay un hueco. Al señalar una hora se lee lo de esa hora, y se acerca con dos dedos. */
export const DiaLeido = memo(function DiaLeido({ p, jornada, alto = 132 }: { p: readonly Rato[]; jornada: Jornada; alto?: number }) {
  const [ref, { ancho: W }] = useCaja<HTMLDivElement>(), [mira, mirar] = useState<number | null>(null), barra = useRef<HTMLInputElement>(null)
  // Mientras nadie la acerque ni la aleje, se ve el tramo leído si es corto, y crece con él. Al cambiar de día, otra vez.
  const [puesta, poner] = useState<{ dia: string; v: Ventana } | null>(null), v = useMemo(() => (puesta?.dia === jornada.dia ? puesta.v : inicial(p, jornada.inicio)), [puesta, p, jornada])
  const hora = (q: Rato) => (q.t * 1000 - jornada.inicio) / 3_600_000, u = p.at(-1), tope = u ? hora(u) : 24
  const Z = useZoom<HTMLDivElement>({ v, pon: (x) => poner({ dia: jornada.dia, v: x }), ancho: W, mirar, mirada: mira, tope })
  const X = (h: number) => ((h - v[0]) / (v[1] - v[0])) * W, dentro = (h: number) => h >= v[0] && h <= v[1]
  const g = useMemo(() => {
    const cerca = p.filter((q) => dentro(hora(q))), w = (cerca.length ? cerca : p).flatMap((q) => SERIES.flatMap((k) => q[k] ?? [])), arriba = redondo(Math.max(500, ...w)), min = Math.min(0, ...w), abajo = min < -150 ? redondo(-min) : 0
    const x = (t: number) => X((t * 1000 - jornada.inicio) / 3_600_000), y = (q: number) => 6 + ((arriba - q) / (arriba + abajo)) * (alto - 12)
    const linea = (k: Serie) => trozos(p, k).map((z) => z.map((q, i) => `${i ? 'L' : 'M'}${x(q.t).toFixed(1)} ${y(q.w).toFixed(1)}`).join('') + (z.length === 1 ? 'h.01' : '')).join('')
    return { arriba, abajo, y, pv: linea('pv'), carga: linea('carga'), red: linea('red'), area: trozos(p, 'pv').filter((z) => z.length > 1).map((z) => `M${x(z[0]!.t).toFixed(1)} ${y(0).toFixed(1)}${z.map((q) => `L${x(q.t).toFixed(1)} ${y(q.w).toFixed(1)}`).join('')}L${x(z.at(-1)!.t).toFixed(1)} ${y(0).toFixed(1)}Z`).join('') }
  }, [p, jornada, W, alto, v]) // eslint-disable-line react/exhaustive-deps
  const cerca = mira === null ? null : p.reduce<Rato | null>((m, q) => (!m || Math.abs(hora(q) - mira) < Math.abs(hora(m) - mira) ? q : m), null), q = mira === null ? (u?.punta ? u : null) : cerca && Math.abs(hora(cerca) - mira) <= 8 / 60 ? cerca : null, donde = mira ?? Math.min(24, Math.max(0, u ? tope : 0))
  const dicho = (k: Serie) => { const w = q?.[k]; return w === null || w === undefined ? null : di(vatios(w)) }, paso = cadaHora(v, W || 300), horas = Array.from({ length: Math.floor(v[1] / paso) - Math.ceil(v[0] / paso) + 1 }, (_, i) => (Math.ceil(v[0] / paso) + i) * paso).filter((h) => X(h) >= 16 && X(h) <= W - (esDia(v) ? 16 : 74))
  const noche = (a: number, b: number) => { const x0 = Math.max(0, X(a)), x1 = Math.min(W, X(b)); return x1 > x0 ? <rect className="noche" x={x0} width={x1 - x0} height={alto} /> : null }
  return (
    <div className="dia-leido">
      <dl className="leyenda">{SERIES.map((k) => <div key={k} data-de={DE[k]}><dt><i aria-hidden />{k === 'red' ? nombreCalle(q?.red) : NOMBRE[k]}</dt><dd>{q && q[k] !== null ? <Cifra c={vatios(q[k]!)} /> : <b>—</b>}</dd></div>)}</dl>
      <div className="lienzo-dia" ref={ref} style={{ height: alto }}>
        {W ? (
          <svg width={W} height={alto} aria-hidden>
            {noche(0, jornada.sale / 60)}{noche(jornada.pone / 60, 24)}
            <path className="raya" d={`M0 ${g.y(g.arriba)}H${W}`} /><path className="raya cero" d={`M0 ${g.y(0)}H${W}`} />{g.abajo ? <path className="raya" d={`M0 ${g.y(-g.abajo)}H${W}`} /> : null}
            <path className="area" d={g.area} /><path data-de="calle" d={g.red} /><path data-de="casa" d={g.carga} /><path data-de="sol" d={g.pv} />
            {p.length && dentro(donde) ? <path className="aguja-dia" d={`M${X(donde).toFixed(1)} 0V${alto}`} data-quieta={mira === null || undefined} /> : null}
            {q && dentro(hora(q)) ? SERIES.map((k) => (q[k] === null ? null : <circle key={k} data-de={DE[k]} cx={X(hora(q))} cy={g.y(q[k]!)} r="4.5" />)) : null}
            {Z.marco ? <rect className="marco" x={X(Math.min(...Z.marco))} width={Math.abs(X(Z.marco[1]) - X(Z.marco[0]))} height={alto} /> : null}
          </svg>
        ) : null}
        <small className="tope">{di(vatios(g.arriba))}</small>{g.abajo ? <small className="tope fondo">{di(vatios(g.abajo))} a la red</small> : null}
        {p.length ? null : <p className="nada-aun">Sin lecturas hoy</p>}
        {mira !== null && dentro(mira) ? <b className="hora-dia" style={{ left: X(mira) } as CSSProperties}>{horaDe(Math.floor(mira * 60))}</b> : null}
        <input ref={barra} type="range" min={0} max={1439} step={5} value={Math.round(donde * 60)} disabled={!p.length} aria-label="Hora del día" aria-keyshortcuts="+ - 0" aria-valuetext={`${horaDe(Math.floor(donde * 60) % 1440)}: ${SERIES.map((k) => `${(k === 'red' ? nombreCalle(q?.red) : NOMBRE[k]).toLowerCase()} ${dicho(k) ?? 'sin lectura'}`).join(', ')}`}
          onChange={(e) => { const h = Math.min(tope, Number(e.target.value) / 60); mirar(h); Z.sigue(h) }} onKeyDown={Z.tecla} onBlur={() => mirar(null)} />
        {p.length ? <div className="toca" ref={Z.ref} {...Z.raton} onPointerDown={(e) => { Z.raton.onPointerDown(e); if (e.pointerType === 'mouse') { e.preventDefault(); barra.current?.focus({ preventScroll: true }) } }} /> : null}
      </div>
      <div className="horas-dia">{horas.map((h) => <small key={h} aria-hidden style={{ left: X(h) }}>{corta(h)}</small>)}{esDia(v) ? null : <button type="button" className="tramo" onClick={() => { Z.lleva(DIA); mirar(null) }} aria-label={`Se ve de ${corta(v[0])} a ${corta(v[1])}. Volver al día entero`}><i aria-hidden><em style={{ left: `${(v[0] / 24) * 100}%`, width: `${Math.max(9, ((v[1] - v[0]) / 24) * 100)}%` }} /></i><Signo n="cerrar" t={14} /></button>}</div>
    </div>
  )
})

const FILAS: [Exclude<keyof Hoy, 'deducido'>, string, NombreSigno, string][] = [['producido', 'Producido', 'sol', 'sol'], ['gastado', 'Consumido', 'casa', 'casa'], ['comprado', 'Importado', 'calle', 'calle'], ['vendido', 'Exportado', 'calle', 'calle'], ['cargado', 'Cargado', 'bateria', 'bateria'], ['usado', 'Usado', 'bateria', 'bateria']]
/** Lo de hoy en seis números. El gasto es una cuenta, y se dice con «≈». */
export function Totales({ h, hayBateria }: { h: Hoy; hayBateria: boolean }) {
  const cifra = (d: Dato | null, cerca: boolean) => (d ? <Dudoso si={!d.verificado}>{cerca ? <i className="cerca" title="Calculado">≈</i> : null}<Cifra c={energia(Number(d.valor))} /></Dudoso> : <b className="palabra nada">—</b>)
  return <dl className="totales">{FILAS.filter(([k]) => hayBateria || (k !== 'cargado' && k !== 'usado')).map(([k, nombre, n, de]) => <div key={k} data-de={de} data-vieja={h[k]?.viejo || undefined}><dt><Signo n={n} t={14} />{nombre}</dt><dd>{cifra(h[k], k === 'gastado' && h.deducido)}</dd></div>)}</dl>
}
