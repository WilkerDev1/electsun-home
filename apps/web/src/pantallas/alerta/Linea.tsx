/** Todo lo que le pasó a un sistema, por carriles y en el mismo eje de tiempo que las gráficas. Lo que se amontona va junto con su número y se abre al acercarse. */
import { useMemo, useState, type PointerEvent, type ReactNode } from 'react'
import { usarQuieto } from '../../contexto'
import { CARRILES, claveMomento, eventosDe, horaEnFila, inicioHace, marcasDe, type Carril, type EventoL, type Gravedad } from '../../datos/alerta.ts'
import { zonaDe } from '../../datos/flota.ts'
import { nombreDe } from '../../datos/periodos.ts'
import { NOMBRE_TONO } from '../../graficas/tono.ts'
import { anima, nuevoTramo, useTramo, useZoom } from '../../graficas/useZoom'
import { esDia, sujeta, todo } from '../../graficas/ventana.ts'
import { Ventanita } from '../../graficas/Zoom'
import { Icono } from '../../iconos'
import { useAncho, useMedia } from '../../movimiento'
import { BotonIcono, Carga, Grupo } from '../../ui/base'
import { Elige } from '../campo/comun'
import { abreInforme } from '../cerrada/Cerrada'
import { abreAlerta, ICONO_CARRIL } from './abre.ts'

const PERIODOS = { dia: ['Día', 1], semana: ['Semana', 7], mes: ['Mes', 30], anio: ['Año', 365] } as const satisfies Record<string, [string, number]>
type Periodo = keyof typeof PERIODOS
const ORDEN = Object.keys(CARRILES) as Carril[]
const PEOR: Record<Gravedad, number> = { critica: 0, aviso: 1, info: 2 }, peor = (L: EventoL[]) => L.reduce<Gravedad | null>((g, e) => (e.g && (g === null || PEOR[e.g] < PEOR[g]) ? e.g : g), null)

export function LineaTiempo({ sistema, titulo = 'Línea de tiempo', inicial = 'mes' }: { sistema: string; titulo?: ReactNode; inicial?: Periodo }) {
  const { ahora, ir } = usarQuieto(), [per, ponPer] = useState<Periodo>(inicial), [paso, ponPaso] = useState(0), [que, ponQue] = useState(''), [g, ponG] = useState(''), [abierto, abrir] = useState<EventoL[] | null>(null)
  const n = PERIODOS[per][1], k0 = n * (paso + 1) - 1, k1 = n * paso, T = n * 24, R = eventosDe(sistema, k0, n), zona = zonaDe(sistema), L = useMemo(() => (R && typeof R === 'object' ? R.L : []).filter((e) => (!que || e.carril === que) && (!g || e.g === g)), [R, que, g])
  const tramo = useMemo(() => nuevoTramo(todo(T)), [T, paso, sistema]), [v, pon] = useTramo(tramo), [ref, { w }] = useAncho<HTMLDivElement>(420), dedo = useMedia('(pointer: coarse)'), chica = w < 560, IZQ = chica ? 34 : 104, W = Math.max(40, w - IZQ - 6), alto = dedo ? 46 : 34, junta = dedo ? 42 : 24, [va, vb] = v, X = (h: number) => IZQ + ((h - va) / (vb - va)) * W, tope = paso ? T : (n - 1) * 24 + ahora, minimo = Math.min(1, T / 24)
  const Z = useZoom<HTMLDivElement>({ v, pon, izq: IZQ, W, total: T, minimo, mirar: () => {}, elegir: () => {}, mirada: null, tope, ahora: tope }), ini = inicioHace(k0, sistema)
  const filas = useMemo(() => { const M = new Map<Carril, { e: EventoL; a: number; b: number }[]>(); for (const e of L) (M.get(e.carril) ?? M.set(e.carril, []).get(e.carril)!).push({ e, a: horaEnFila(e.desde, k0, sistema), b: horaEnFila(e.hasta, k0, sistema) }); return ORDEN.flatMap((c) => (M.has(c) ? [[c, M.get(c)!] as const] : [])) }, [L, k0, sistema])
  const va2 = (p: Periodo, q: number) => { ponPer(p); ponPaso(q); abrir(null) }, nombre = per === 'dia' ? nombreDe('dia', k0).largo : `${nombreDe('dia', k0).medio} – ${nombreDe('dia', k1).medio}`
  const toca = (E: EventoL[], a: number, b: number) => {
    if (E.length === 1) { const e = E[0]!; if (e.alerta) return abreAlerta(sistema, e.alerta); if (e.visita && e.carril === 'visitas') return abreInforme(e.visita); return abrir([e]) }
    // Los que ya no se separan más, en una lista.
    const z = sujeta([a - (b - a) * 0.15 - 0.05, b + (b - a) * 0.15 + 0.05], minimo, T); if (z[1] - z[0] > (vb - va) * 0.7) return abrir(E)
    abrir(null); anima(v, z, pon)
  }
  return <div className="bloque lt"><div className="celda lt-h"><h3 className="subtitulo crece">{titulo}</h3><Grupo bajo nombre="Periodo" v={per} poner={(p) => va2(p, 0)} de={(Object.keys(PERIODOS) as Periodo[]).map((p) => [p, PERIODOS[p][0]] as const)} />
      <div className="hi-n"><BotonIcono n="izquierda" nombre="El periodo anterior" chico claro disabled={n * (paso + 2) > 400} onClick={() => va2(per, paso + 1)} /><b aria-live="polite">{nombre}</b><BotonIcono n="derecha" nombre="El periodo siguiente" chico claro disabled={!paso} onClick={() => va2(per, paso - 1)} /></div>
      <div className="ca-fil" role="group" aria-label="Filtrar"><Elige que="Qué es" v={que} poner={(x) => { ponQue(x); abrir(null) }} de={ORDEN.map((c) => ({ v: c, t: CARRILES[c] }))} /><Elige que="Gravedad" v={g} poner={(x) => { ponG(x); abrir(null) }} de={(Object.keys(PEOR) as Gravedad[]).map((x) => ({ v: x, t: NOMBRE_TONO[x] }))} /></div></div>
    <div className="celda lt-c"><div ref={ref} className="lt-w">{!R ? <div className="lt-0"><Carga t={36} /></div> : typeof R === 'string' ? <div className="lt-0"><Icono n="sindatos" t={26} />{R}</div> : !filas.length ? <div className="lt-0"><Icono n="hecho" t={26} />{que || g ? 'Nada con ese filtro' : 'No pasó nada'}</div>
      : <div ref={Z.ref} className="lt-z" style={{ height: filas.length * alto + 26, touchAction: 'pan-y' }} tabIndex={0} role="group" aria-label={`${nombre}: ${L.length} sucesos`} onKeyDown={(e) => { if (e.target === e.currentTarget) Z.tecla(e) }} {...Z.raton}>
        <svg width={w} height={filas.length * alto + 26} aria-hidden>{filas.map(([c], i) => <rect key={c} x={IZQ} y={i * alto + 3} width={W} height={alto - 6} rx="10" fill="currentColor" opacity=".05" />)}
          {marcasDe(ini + va * 36e5, ini + vb * 36e5, Math.max(2, Math.floor(W / 78)), zona).map((m) => { const x = IZQ + ((m.ms - ini) / 36e5 - va) / (vb - va) * W; return x > IZQ + 4 && x < w - 22 && <g key={m.ms}><path d={`M${x} 0V${filas.length * alto}`} stroke="var(--rejilla)" /><text x={x} y={filas.length * alto + 18} textAnchor="middle" className="eje">{m.t}</text></g> })}
          {tope >= va && tope <= vb && !paso && <path d={`M${X(tope)} 0V${filas.length * alto}`} stroke="var(--tinta)" strokeWidth="1.5" opacity=".35" />}
          {Z.marco && <rect x={X(Math.min(...Z.marco))} y="0" width={Math.abs(X(Z.marco[1]) - X(Z.marco[0]))} height={filas.length * alto} fill="var(--bateria)" opacity=".2" />}</svg>
        {filas.map(([c, E], i) => <div key={c} role="group" aria-label={CARRILES[c]}><span className="lt-n" style={{ top: i * alto, height: alto, width: IZQ - 6 }} title={CARRILES[c]}><Icono n={ICONO_CARRIL[c]} t={18} />{!chica && CARRILES[c]}</span>
          {grupos(E, X, va, vb, junta, IZQ, IZQ + W).map((q) => { const e = q.E[0]!, uno = q.E.length === 1, x0 = Math.max(IZQ, q.x0), x1 = Math.min(IZQ + W, Math.max(q.x1, q.x0 + (uno ? 12 : 26))), t = uno ? `${e.t}, ${[e.cuando, e.lapso].filter(Boolean).join(', ')}` : `${q.E.length} de ${CARRILES[c].toLowerCase()}`
            return <button type="button" key={e.id} className={`lt-e alt-g ${peor(q.E) ?? 'nada'} ${uno ? '' : 'varios'} ${uno && e.abierto ? 'sigue' : ''}`} style={{ left: Math.min(x0, IZQ + W - 12), width: Math.max(12, x1 - x0), top: i * alto + (alto - 24) / 2 }} title={t} aria-label={`${uno && e.g ? `${NOMBRE_TONO[e.g]}: ` : ''}${t}`} onPointerDown={(ev: PointerEvent) => ev.stopPropagation()} onClick={() => toca(q.E, q.a, q.b)}>{uno ? (x1 - x0 > 90 && <span>{e.t}</span>) : q.E.length}</button> })}</div>)}</div>}
      {!esDia(v, T) && <Ventanita v={v} pon={pon} total={T} clase="lt-v" entero="al periodo entero" dice={dice(v, ini, zona)} />}</div>
      {R && typeof R === 'object' && R.faltan > 0 && <p className="mini tinta2">Faltan {R.faltan}, los más antiguos</p>}</div>
    {abierto && <ul className="celda alt-l lt-l">{[...abierto].reverse().slice(0, 30).map((e) => <li key={e.id}><button type="button" onClick={() => (e.alerta ? abreAlerta(sistema, e.alerta) : e.visita ? abreInforme(e.visita) : ir({ id: 'momento', de: sistema, eq: claveMomento(e.desde, sistema) }))}><i className={`lt-p alt-g ${e.g ?? 'nada'}`} /><span className="crece"><b>{e.t}</b><small className="tinta2">{[e.cuando, e.lapso].filter(Boolean).join(', ')}</small></span><Icono n="derecha" t={16} /></button></li>)}</ul>}
  </div>
}
const dice = ([a, b]: [number, number], ini: number, zona: string) => { const de = (h: number) => marcasDe(ini + h * 36e5 - 1, ini + h * 36e5 + (b - a > 36 ? 864e5 : 60_000), 1, zona)[0]?.t ?? ''; return `${de(a)} – ${de(b)}` }
interface Grupo_ { E: EventoL[]; a: number; b: number; x0: number; x1: number }
/** Los que caen casi en el mismo sitio, juntos. Uno largo no se traga a los cortos que pasan dentro: solo se junta con lo que empieza a su lado. */
export function grupos(E: { e: EventoL; a: number; b: number }[], X: (h: number) => number, va: number, vb: number, junta: number, izq: number, der: number): Grupo_[] {
  const R: Grupo_[] = []
  for (const q of E) {
    if (q.b < va || q.a > vb) continue
    const x0 = Math.max(izq, X(q.a)), x1 = Math.min(der, X(q.b)), u = R.at(-1)
    if (u && x0 - u.x0 < junta) { u.E.push(q.e); u.b = Math.max(u.b, q.a); u.x1 = Math.max(u.x1, x1) } else R.push({ E: [q.e], a: q.a, b: q.a, x0, x1 })
  }
  // Un largo acaba donde empieza el siguiente: así los dos se pueden tocar.
  return R.map((g, i) => { const s = R[i + 1]; return s && g.x1 > s.x0 - 3 ? { ...g, x1: Math.max(g.x0 + 12, s.x0 - 3) } : g })
}
