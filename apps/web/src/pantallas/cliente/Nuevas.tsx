/** Las tarjetas que se pueden poner donde se quiera: histórico, récords, comparar, huella, cortes, consumo por hora, autonomía y la gráfica propia. Las mismas para el cliente y en la ficha. */
import type { ConfigGrafica } from '@electsun/vistas'
import { useId, useMemo, useState, type ReactNode } from 'react'
import { usar, usarQuieto, useResumen } from '../../contexto'
import { reservaDe, siSeVaLaLuz, usoDe } from '../../datos/bateria.ts'
import { historialDe, huellaDe, type BarraH, type HistorialE } from '../../datos/historial.ts'
import { diasLeidos } from '../../datos/inicio.ts'
import { duracion, num } from '../../datos/modelo.ts'
import { lecturasDia, pistaDe, serie } from '../../datos/parametros.ts'
import { nombreDe } from '../../datos/periodos.ts'
import { medidasDe, mejorDia, type MedidaP } from '../../datos/propias.ts'
import { faltaCalle, relojDeCasa, vistaCalle } from '../../datos/secciones.ts'
import { nuevoPeriodo, rotulos } from '../../graficas/Columnas'
import { Cortes } from '../../graficas/Cortes'
import { SinDias } from '../../graficas/DiasCliente'
import type { Cual } from '../../graficas/EntraSale'
import { LadoALado } from '../../graficas/LadoALado'
import { cuadra, enfrenta, nombreSolo, type Dato } from '../../graficas/propia.ts'
import { aprox, recordesDe } from '../../graficas/records.ts'
import { Seguida, useJuntas, useSeguidas, type CurvaS } from '../../graficas/Seguida'
import { Traza } from '../../graficas/Traza'
import { horaFina, valorFinal, valorSuelto } from '../../graficas/ventana.ts'
import { Carga, Grupo, Llena } from '../../ui/base'
import { Huella } from '../../ui/Huella'
import { HistorialEnergia } from '../sistema/HistorialEnergia'
import { Lee } from './comun'
import { Horas } from './Horas'

const DICE = { cargando: '', sinred: 'Sin conexión', fallo: 'No se pudo cargar', nada: 'Sin lecturas todavía' } as const
/** Lo que no está se dice en su sitio, sin que la tarjeta cambie de tamaño. */
const Nada = ({ que, alto = 120 }: { que: keyof typeof DICE | string; alto?: number }) => <div className="nv-0" style={{ minHeight: alto }}>{que === 'cargando' ? <Carga t={40} /> : <span className="etiqueta tinta2">{DICE[que as 'nada'] ?? que}</span>}</div>
const kwh = (v: number) => (v >= 100_000 ? `${num(v / 1000, 1)} MWh` : `${num(v, v >= 100 ? 0 : 1)} kWh`)
/** La gráfica: en el tablero, lo que sobre; en una página, su alto. */
const Hasta = ({ libre, alto, min = 90, children }: { libre?: boolean | undefined; alto: number; min?: number; children: (h: number) => ReactNode }) => (libre ? <div className="hueco"><Llena min={min}>{children}</Llena></div> : <>{children(alto)}</>)

/** Lo de siempre, por barras. Empieza por el año; con pocas semanas, por el mes. */
export function CeldaHistorico() { const { sistema: s } = usarQuieto(); return <HistorialEnergia nombre={s.nombre} de={diasLeidos(s) > 45 ? 'anio' : 'mes'} suelta /> }

/** El mejor día y, entre los meses enteros, el que más de cada cosa. */
export function CeldaRecords() {
  const { sistema: s } = usarQuieto(), h = historialDe(s, 'total', 0), dia = mejorDia(s), E = typeof h === 'string' ? null : h
  // El de ahora no ha acabado y el primero empezó a medias: ninguno de los dos se puede llamar el que menos ni el que más.
  const d = E ? E.d.slice(1, -1) : [], cual: Cual[] = s.tipo === 'aislado' ? ['sol', 'casa'] : ['sol', 'casa', 'red'], R = recordesDe(d, cual), top = Math.max(1, ...R.map((q) => q.v)), anios = /^\d{4}$/.test(E?.d[0]?.corto ?? '')
  return <div className="celda nv-rec"><div className="cabeza"><h2>Récords</h2></div>{!E ? <Nada que={h as string} /> : !dia && !R.length ? <Nada que="Aún sin un mes entero" /> : <>
    {dia && <div className="nv-dia"><span className="cifra-l">{num(dia.kwh, dia.kwh >= 100 ? 0 : 1)}<span className="u">kWh</span></span><span className="etiqueta tinta2">el mejor día, {dia.cuando}</span></div>}
    {R.length > 0 && <ul>{R.map((q) => <li key={q.t} data-que={q.c}><span><small className="tinta2">{q.t}</small><b>{d[q.i]!.largo}</b></span><i><em style={{ width: `${Math.max(3, (q.v / top) * 100)}%` }} /></i><b>{q.ca && '≈ '}{kwh(q.v)}</b></li>)}</ul>}
    {R.length > 0 && anios && <small className="etiqueta tinta2">Por años</small>}</>}</div>
}
const DATO: Record<Dato, [string, string]> = { sol: ['Producido', 'var(--sol)'], casa: ['Consumido', 'var(--casa)'], comprado: ['Comprado', 'var(--calle)'], vendido: ['Vendido', 'var(--calle)'] }
/** Este mes contra el anterior, o contra el mismo de hace un año, con los mismos días. */
export function CeldaComparar({ libre }: { libre?: boolean }) {
  const { sistema: s } = usarQuieto(), [con, ponCon] = useState<'mes' | 'anio'>('mes'), h0 = historialDe(s, 'mes', 0), hechosDe = (d: BarraH[]) => d.filter((q) => !q.futuro).length - 1
  // El día 1 no hay nada que comparar aún: se mira el mes que acaba de cerrar.
  const base = typeof h0 !== 'string' && hechosDe(h0.d) < 1 ? 1 : 0, A = base ? historialDe(s, 'mes', 1) : h0, B = historialDe(s, 'mes', base + (con === 'mes' ? 1 : 12)), listos = typeof A !== 'string' && typeof B !== 'string', K: Dato[] = s.tipo === 'aislado' ? ['sol', 'casa'] : ['sol', 'casa', 'comprado', 'vendido']
  const F = listos ? enfrenta((A as HistorialE).d, (B as HistorialE).d, base ? 31 : hechosDe((A as HistorialE).d), K) : [], top = Math.max(0.1, ...F.flatMap((q) => [q.este, q.otro])), dias = F[0]?.dias ?? 0, corto = (t: string) => t.replace(/ \d{4}$/, con === 'mes' ? '' : '$&')
  return <div className={`celda nv-comp ${libre ? 'libre-v' : ''}`}><div className="cabeza"><h2>Comparar</h2><Grupo bajo nombre="Contra qué" v={con} poner={ponCon} de={[['mes', 'Mes anterior'], ['anio', 'Hace un año']]} /></div>
    {!listos ? <Nada que={(typeof A === 'string' ? A : B) as string} alto={180} /> : !F.length ? <Nada que={con === 'anio' ? 'Sin lecturas de hace un año' : 'Sin días que comparar'} alto={180} /> : <>
      <div className="nv-ley"><span><i />{corto((A as HistorialE).titulo)}</span><span className="otro"><i />{corto((B as HistorialE).titulo)}</span><small className="tinta2">{dias === 1 ? '1 día' : `los mismos ${dias} días`}</small></div>
      <ul>{F.map((q) => { const r = q.otro > 0.05 ? q.este / q.otro - 1 : null; return <li key={q.k} style={{ ['--c' as string]: DATO[q.k][1] }} data-k={q.k}><span>{DATO[q.k][0]}</span><div><i style={{ width: `${Math.max(1, (q.este / top) * 100)}%` }} /><i className="otro" style={{ width: `${Math.max(1, (q.otro / top) * 100)}%` }} /></div><b>{q.aprox && '≈ '}{kwh(q.este)}<small className="tinta2">{r === null ? '—' : Math.abs(r) < 0.005 ? 'igual' : `${r > 0 ? '+' : '−'}${num(Math.abs(r) * 100, 0)} %`}</small></b></li> })}</ul></>}</div>
}
export function CeldaHuella() { const { sistema: s } = usarQuieto(), h = huellaDe(s); return <div className="celda nv-hu"><div className="cabeza"><h2>Tu huella</h2></div>{h ? <Huella h={h} t={38} /> : <Nada que="cargando" />}</div> }

const PC = [['semana', 'Semana'], ['mes', 'Mes']] as const
/** Cuándo se fue la luz y si la casa lo notó. */
export function CeldaCortes({ libre }: { libre?: boolean }) {
  const { sistema: s, dia, ahora, estado } = usarQuieto(), [p, poner] = useState<'semana' | 'mes'>('mes'), [sel, elegir] = useState<string | null>(null), falta = faltaCalle(s, estado, p), d = useMemo(() => vistaCalle(s, dia, ahora, estado, p), [s, dia, ahora, estado, p, falta]), c = d?.cortes.find((q) => q.id === sel) // eslint-disable-line react/exhaustive-deps
  return <div className="celda nv-cor"><div className="cabeza"><h2>Cortes de la red</h2><Grupo bajo nombre="Periodo" v={p} poner={(q) => { poner(q); elegir(null) }} de={PC} /></div>{!d ? <Nada que={falta ?? 'cargando'} alto={240} /> : <>
    <div className="sc-lees">{c ? <><b className="sc-lee-t">{c.cuando}</b><Lee t={c.abierto ? 'lleva' : 'duró'} texto={c.dura} />{c.cubrio && <Lee c={c.cubrio === 'si' ? 'var(--bateria)' : 'var(--fallaViva)'} t={c.cubrio === 'si' ? 'La batería lo cubrió' : 'La casa se quedó sin energía'} texto="" />}</> : <><Lee c="var(--fallaViva)" t="Cortes" v={d.cuantos} />{(d.cuantos ?? 0) > 0 && <Lee t="Sin red" texto={d.horas === null ? '—' : duracion(Math.round(d.horas * 60) / 60)} />}{!!d.cubrio?.si && <Lee c="var(--bateria)" t="Cubrió la batería" v={d.cubrio.si} />}{d.leido !== null && d.leido < 98.5 && <Lee t="Leído" v={d.leido} u="%" />}</>}</div>
    <Hasta libre={libre} alto={260} min={170}>{(h) => <Cortes d={d.columnas} cortes={d.cortes} sueltos={d.sueltos} porHora={d.porHora} rejilla={null} alto={h} sel={sel} elegir={elegir} />}</Hasta></>}</div>
}
export function CeldaPicos({ libre }: { libre?: boolean }) { const { sistema: s, ancha } = usarQuieto(), reloj = relojDeCasa(s); return reloj.horas.some((q) => q && q.kw > 0) ? <Horas d={{ reloj, calle: s.tipo !== 'aislado', bateria: s.planta.bateriaKwh > 0 }} ancha={ancha || !!libre} /> : <div className="celda nv-0"><div className="cabeza"><h2>Consumo por hora</h2></div><Nada que={reloj.leyendo ? 'cargando' : reloj.dias ? 'Sin lecturas todavía' : 'Falta un día entero de lecturas'} /></div> }

const SEMANA = 7
/** Para cuánto hay si se va la luz, y hasta dónde bajó la batería cada día. */
export function CeldaAutonomia() {
  const { sistema: s, ahora, estado, fin } = usar(), { autonomia } = useResumen(), luz = usoDe(s) === 'respaldo' || autonomia === null ? siSeVaLaLuz(s) : null, h = luz ? luz.horas : autonomia, tramo = useMemo(() => nuevoPeriodo(SEMANA), []), S = useSeguidas(s.id, ['soc'], SEMANA - 1, SEMANA, tramo, fin), f = useJuntas(S)['soc'], r = reservaDe(s), ID = useId()
  const D = Array.from({ length: SEMANA }, (_, i) => { const V = f ? f.v.flatMap((v, j) => { const q = horaFina(f, j); return v !== null && q >= i * 24 && q < (i + 1) * 24 ? [v] : [] }) : []; return { t: nombreDe('dia', SEMANA - 1 - i).corto, largo: nombreDe('dia', SEMANA - 1 - i).largo, v: V.length ? Math.min(...V) : null } })
  return <div className="celda nv-aut"><div className="cabeza"><h2>Autonomía</h2></div><div className="nv-dia"><span className="cifra-l">{h === null || estado === 'sindatos' ? '—' : h >= 47 ? '+2 días' : `≈ ${duracion(Math.round(h * 2) / 2)}`}</span><span className="etiqueta tinta2">si se va la luz a las {num(Math.floor(((ahora + 11) % 12) + 1), 0)}:{String(Math.floor((ahora % 1) * 60)).padStart(2, '0')}</span></div>
    <div className="nv-min" role="img" aria-labelledby={ID}><span id={ID} className="etiqueta tinta2">Lo más baja que estuvo cada día</span>{S.falta ? <SinDias S={S} alto={96} /> : <div>{D.map((q) => <span key={q.largo} title={q.largo}><b>{q.v === null ? '—' : num(q.v, 0)}</b><i>{q.v !== null && <em style={{ height: `${q.v}%` }} data-poca={!!r && q.v <= r.pct + 3} />}{r && <u style={{ bottom: `${r.pct}%` }} />}</i><small className="tinta2">{q.t}</small></span>)}</div>}{r && <small className="etiqueta tinta2 nv-res"><u />Reserva, {r.supuesta && '≈ '}{num(r.pct, 0)} %</small>}</div></div>
}

// ── La gráfica propia ──
/** Lo que mide, con el periodo y el dibujo que se eligieron. Las de distinta unidad, una debajo de otra. */
export function GraficaPropia({ config, libre, alto = 230 }: { config: ConfigGrafica | undefined; libre?: boolean; alto?: number }) {
  const { sistema: s, estado } = usarQuieto(), T = useMemo(() => medidasDe(s, estado), [s, estado]), c = config && cuadra(config, (k) => !!T.find((m) => m.clave === k)?.energiaDe), M = c?.medidas.flatMap((k) => T.find((m) => m.clave === k) ?? []) ?? []
  // Las barras son las del mes o el año del calendario, y se dice cuál; las líneas, los últimos días.
  const H = c?.forma === 'barras' && M.length ? historialDe(s, c.periodo as 'mes', 0) : null, cuando = !c ? '' : H ? (typeof H === 'string' ? '' : H.titulo) : { dia: 'Hoy', semana: '7 días', mes: '30 días', anio: '' }[c.periodo]
  const nombres = M.map(nombreSolo), titulo = nombres.map((n, i) => (i ? n[0]!.toLowerCase() + n.slice(1) : n)).join(', ').replace(/, ([^,]*)$/, M.length > 1 ? ' y $1' : ', $1')
  return <div className="celda nv-g"><div className="cabeza"><h2>{titulo || 'Gráfica propia'}</h2><span className="etiqueta tinta2">{cuando}</span></div>
    {!c || !M.length ? <Nada que="Este sistema no mide eso" alto={alto} /> : <Hasta libre={libre} alto={alto}>{(h) => (c.forma === 'barras' ? <EnBarras M={M} periodo={c.periodo as 'mes'} alto={h} /> : c.periodo === 'dia' ? <DeHoy M={M} area={c.forma === 'area'} alto={h} /> : <DeDias M={M} n={c.periodo === 'semana' ? 7 : 30} area={c.forma === 'area'} alto={h} />)}</Hasta>}</div>
}
const porUnidad = (M: MedidaP[]) => [...new Set(M.map((m) => m.pista))].map((k) => M.filter((m) => m.pista === k))
/** Cada una de su color: dos de la misma parte del sistema se confundirían. */
const TINTES = ['var(--solTrazo)', 'var(--bateria)', 'var(--casa)'], tinte = (M: MedidaP[], m: MedidaP) => (M.some((q) => q !== m && q.color === m.color) ? TINTES[M.indexOf(m) % 3]! : m.color)
const Leyendas = ({ M, lee, sinLuz }: { /** A esa hora no había luz: el cero de la red es de verdad. */ sinLuz?: boolean; M: MedidaP[]; lee: (m: MedidaP) => number | null }) => <div className="sc-lees">{M.map((m) => <Lee key={m.id} c={tinte(M, m)} t={m.nombre} v={lee(m)} roza={m.id === 'calle' && m.u === 'kW' && !sinLuz} dec={m.dec} u={m.u} />)}</div>
const reparte = (alto: number, n: number) => Math.max(84, Math.floor((alto - 34) / n) - (n > 1 ? 6 : 0))
function DeHoy({ M, area, alto }: { M: MedidaP[]; area: boolean; alto: number }) {
  const { sistema: s, dia, estado, h, fin, ahora } = usar(), V = useMemo(() => { const L = lecturasDia(s, dia, estado, `hoy${ahora}`); return new Map(M.map((m) => [m.id, serie(m, L, dia)])) }, [s, dia, estado, ahora, M.map((m) => m.id).join()]), G = porUnidad(M), i = Math.round(Math.min(h, fin) * 6) // eslint-disable-line
  return <><Leyendas M={M} sinLuz={dia.sinLuz[i]} lee={(m) => V.get(m.id)?.[i] ?? null} />{G.map((Q) => { const t = pistaDe(s, Q[0]!.pista, Q.map((m) => m.id)); return <Traza key={t.nombre} {...t} alto={reparte(alto, G.length)} nombre={t.nombre} L={Q.map((m) => ({ id: m.id, nombre: m.nombre, v: V.get(m.id)!, color: tinte(M, m), relleno: area, ...(m.punteada && !area && { punteada: true }) }))} /> })}</>
}
function DeDias({ M, n, area, alto }: { M: MedidaP[]; n: number; area: boolean; alto: number }) {
  const { sistema: s, fin } = usar(), tramo = useMemo(() => nuevoPeriodo(n), [n]), [mirada, mirar] = useState<number | null>(null), S = useSeguidas(s.id, M.map((m) => m.id), n - 1, n, tramo, fin, true, n > 7), J = useJuntas(S), G = porUnidad(M), hasta = (n - 1) * 24 + fin
  if (!S.base) return <SinDias S={S} alto={alto} />
  return <><Leyendas M={M} lee={(m) => (J[m.id] ? (mirada === null ? valorFinal(J[m.id]!, hasta) : valorSuelto(J[m.id]!, mirada)) : null)} />{G.map((Q) => { const t = pistaDe(s, Q[0]!.pista, Q.map((m) => m.id)), L = Q.flatMap((m): CurvaS[] => (J[m.id]?.v.some((v) => v !== null) ? [{ id: m.id, nombre: m.nombre, color: tinte(M, m), relleno: area, ...(m.punteada && !area && { punteada: true }), f: J[m.id]! }] : [])); return <Seguida key={t.nombre} {...t} L={L} n={n} k0={n - 1} dia={(i) => nombreDe('dia', n - 1 - i).medio} tramo={tramo} mirada={mirada} mirar={mirar} fin={hasta} alto={reparte(alto, G.length)} nombre={t.nombre} /> })}</>
}
function EnBarras({ M, periodo, alto }: { M: MedidaP[]; periodo: 'semana' | 'mes' | 'anio'; alto: number }) {
  const { sistema: s } = usarQuieto(), h = historialDe(s, periodo, 0), d = typeof h === 'string' ? [] : h.d, n = d.length, [sel, elegir] = useState<number | null>(null), [sobre, mirar] = useState<number | null>(null), tramo = useMemo(() => nuevoPeriodo(Math.max(1, n)), [n, periodo]), ve = M.flatMap((m) => m.energiaDe ?? []) // eslint-disable-line react/exhaustive-deps
  if (typeof h === 'string') return <Nada que={h} alto={alto} />
  const x = d[sobre ?? sel ?? -1] ?? h.total, q = d[sobre ?? sel ?? -1]
  return <><div className="sc-lees">{q && <b className="sc-lee-t">{q.largo}</b>}{ve.flatMap((c) => (c === 'sol' ? [['sol', 'Producido', 'var(--sol)']] : c === 'casa' ? [['casa', 'Consumido', 'var(--casa)']] : c === 'red' ? [['comprado', 'Comprado', 'var(--calle)'], ['vendido', 'Vendido', 'var(--calle)']] : [['descarga', 'De la batería', 'var(--bateria)'], ['carga', 'A la batería', 'var(--bateria)']]) as [keyof BarraH & ('sol' | 'casa' | 'comprado'), string, string][]).map(([k, t, col]) => <Lee key={k} c={col} t={t} v={x[k]} dec={(x[k] ?? 0) >= 100 ? 0 : 1} u="kWh" aprox={aprox(x, k)} />)}</div>
    <LadoALado d={d} ve={ve} alto={Math.max(120, alto - 34)} sel={sel} elegir={elegir} sobre={sobre} mirar={mirar} tramo={tramo} rotulo={periodo === 'semana' ? rotulos(n, (i) => ({ corto: d[i]!.corto, medio: d[i]!.medio })) : (i) => ({ corto: d[i]!.corto, medio: d[i]!.medio })} nombre={titulosDe(M)} /></>
}
const titulosDe = (M: MedidaP[]) => M.map((m) => m.nombre).join(', ')
