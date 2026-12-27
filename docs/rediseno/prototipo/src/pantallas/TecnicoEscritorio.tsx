import { AnimatePresence, motion } from 'motion/react'
import { useSigue } from '../ui/foco'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { muelles } from '../../../tokens'
import { recordado, recordar, usar, useRecuerdo } from '../contexto'
import { agendaDe, FLOTA, linkDeItem, NOMBRE_ESTADO, totalFlota, vivoDe, type Item, type LinkItem, type Vivo, proximaDe } from '../datos/flota.ts'
import { avisoDe } from '../datos/ficha.ts'
import { num, reloj } from '../datos/modelo.ts'
import { Chispa } from '../graficas/comun'
import { Mapa } from '../graficas/Mapa'
import { Icono } from '../iconos'
import { quieto, useAncho } from '../movimiento'
import { Enjambre, type Grano } from '../graficas/Enjambre'
import { Panel } from '../panel/Panel'
import type { Puesta } from '../panel/rejilla.ts'
import { usePanel, type Tarjeta } from '../panel/usePanel'
import { BotonIcono, Cifra, Grupo, Insignia, Llena } from '../ui/base'
import { bajarCsv } from '../ui/csv'
import { enRegla, horaParada } from '../datos/jornada.ts'
import { Escritorio } from '../ui/Escritorio'
import { EnPausa } from './visita/Boton'
import { Guardado } from './visita/Guardado'
import { Atajos, CeldaActividad, CeldaEnLinea, CeldasLinks, CeldaVence, Comparar, CuandoAviso, DiaFlota, Empezar, fechaA, FichaSistema, LeyendaFuentes, Lleva, Piezas, PildoraEstado, Ruta, TeNecesitan, tonoSalud, usePuntos, VistaItem } from './tecnico'

/** El día en vertical: horas a la izquierda, visitas a su altura real y el sol bajando por la regla. Los nombres ocupan las líneas que pidan. */
function Agenda() {
  const { ahora, abrir, panel, verSistema } = usar(), { lista, k, p, manana, enCurso, faltan, cuando = 'Mañana', nada } = agendaDe(ahora), [regla, { h: alto }] = useAncho<HTMLDivElement>(300), C = useMemo(() => enRegla(lista.map((q) => ({ h: q.hora, fin: q.hora + q.dura })), (49 / Math.max(200, alto)) * 10), [lista, alto]), a = 8, b = 18, y = (h: number) => `${((h - a) / (b - a)) * 100}%`, sola = lista[k]!
  return <section className="bloque agenda" aria-label="Agenda"><div className="celda ag-c"><div className="cabeza"><h2>{nada || !manana ? 'Hoy' : cuando[0]!.toUpperCase() + cuando.slice(1)}</h2><Guardado />{!nada && <span className="etiqueta tinta2">≈ {num(lista.reduce((x, q) => x + q.km, 0), 0)} km</span>}</div>
    <div className="regla" ref={regla}>{nada && <p className="b-nada regla-n"><Icono n="calendario" t={26} />Sin visitas</p>}{[8, 10, 12, 14, 16, 18].map((h) => <span key={h} className="regla-h" style={{ top: y(h) }}>{reloj(h, false)}</span>)}
      {lista.map((q, i) => { const hecho = !manana && i < k, toca = i === k; return <button type="button" key={q.item.id} className={`cita ${hecho ? 'hecho' : toca ? 'toca' : ''}`} aria-pressed={panel?.id === q.item.id} data-corta={q.dura < 1 || undefined} style={{ top: y(C[i]!.h), minHeight: `${(q.dura / (b - a)) * 100}%`, ...(C[i]!.de > 1 ? { left: `calc(8px + ${C[i]!.col} * (100% - 8px) / ${C[i]!.de})`, right: 'auto', width: `calc((100% - 8px) / ${C[i]!.de} - 3px)` } : null) }} onDoubleClick={() => verSistema(q.item.id, document.querySelector('.fsis-e'))} onClick={() => abrir({ tipo: 'sistema', id: q.item.id })}><span className="crece"><b>{q.item.nombre}</b><small>{q.estado === 'no' ? 'No se hizo' : horaParada(q.hora, q.real)}</small></span>{hecho ? <Icono n="hecho" t={18} /> : <PildoraMini x={q.item} />}</button> })}
      {!manana && ahora > a && ahora < b && <span className="regla-s" style={{ top: y(ahora) }}><Insignia de="galleta12" a="flor" t={24} fondo="var(--sol)" /></span>}</div></div>
    {!nada && <div className="celda ag-p"><div><b className="subtitulo" style={{ display: 'block' }}>{sola.item.nombre}</b><span className="etiqueta tinta2">{enCurso ? `Llegaste a las ${reloj(p.hora)}` : p.estado === 'camino' ? `Llegas ${horaParada(p.hora)}` : manana ? `${cuando[0]!.toUpperCase() + cuando.slice(1)}, ${horaParada(p.hora)}` : `En ${Math.floor(faltan)} h ${Math.round((faltan % 1) * 60)}, ${sola.item.sector}`}</span></div>{!enCurso && <Lleva p={p} />}<Empezar p={p} /></div>}<EnPausa /></section>
}
const PildoraMini = ({ x }: { x: Item }) => x.estado === 'bien' ? null : <Icono n={x.estado === 'sinluz' ? 'sinluz' : x.estado === 'sindatos' ? 'sindatos' : 'alerta'} t={18} />

// ── Tabla ──
interface Fila { x: Item; v: Vivo; k: LinkItem; ahora: number; amplia: boolean }
interface Col { id: string; t: string; largo: string; w: number; wa?: number; der?: boolean; al?: 1 | -1; val: (f: Fila) => number | string; pinta: (f: Fila) => ReactNode; desde?: number }
const GRAVE = { falla: 0, sinluz: 1, sindatos: 2, aviso: 3, bien: 4 }, VEN = [['todos', 'Todos'], ['mal', 'Avisos'], ['hibrido', 'Híbridos'], ['inyeccion', 'Red'], ['aislado', 'Aislados']] as const, TONO_E = { falla: 'mal', sinluz: 'mal', sindatos: 'gris', aviso: 'aviso', bien: 'bien' }
/** `desde`: ancho de la tabla a partir del que sale sola. Las que no lo llevan salen siempre; con las demás se cuenta en el selector. */
const COLS: Col[] = [
  { id: 'estado', t: '', largo: 'Estado', w: 32, wa: 106, al: 1, val: (f) => GRAVE[f.x.estado], pinta: ({ x, amplia, ahora }) => { const a = amplia ? null : avisoDe(x, ahora); return amplia ? <PildoraEstado x={x} corta /> : <span className={`t-est ${TONO_E[x.estado]}`} title={[x.asunto ?? NOMBRE_ESTADO[x.estado], ...(a ? [a.cuando, a.lapso] : [])].join(', ')} role="img" aria-label={NOMBRE_ESTADO[x.estado]}><Icono n={x.estado === 'bien' ? 'hecho' : x.estado === 'sinluz' ? 'sinluz' : x.estado === 'sindatos' ? 'sindatos' : 'alerta'} t={16} /></span> } },
  { id: 'aviso', t: 'Aviso', largo: 'Cuándo empezó el aviso', w: 118, desde: 1240, al: 1, val: (f) => avisoDe(f.x, f.ahora)?.horas ?? 9e9, pinta: ({ x, ahora }) => { const a = avisoDe(x, ahora); return a ? <span className="t-avi">{a.cuando}<small>{a.lapso}</small></span> : <span className="tinta2">—</span> } },
  { id: 'pv', t: 'Ahora', largo: 'Ahora, kW', w: 50, wa: 80, der: true, val: (f) => f.v.pv ?? -1, pinta: ({ v, amplia }) => <b className="n"><Cifra v={v.pv} u={amplia ? 'kW' : undefined} /></b> },
  { id: 'dia', t: 'El día', largo: 'El día en gráfica', w: 96, desde: 760, val: (f) => f.v.hoy ?? -1, pinta: ({ v, ahora }) => <Chispa v={v.serie} esperado={v.esperado} color="var(--solTrazo)" relleno="var(--sol)" alto={30} hasta={Math.round(ahora * 6)} /> },
  { id: 'hoy', t: 'Hoy', largo: 'Hoy, kWh', w: 42, wa: 76, der: true, desde: 560, val: (f) => f.v.hoy ?? -1, pinta: ({ v, amplia }) => <>{num(v.hoy, 0)}{amplia && <span className="u"> kWh</span>}</> },
  { id: 'rinde', t: 'Rinde', largo: 'Rendimiento, %', w: 52, wa: 66, desde: 500, der: true, val: (f) => f.v.rinde ?? -1, pinta: ({ v }) => <span className={v.rinde !== null && v.rinde < 0.85 ? 'bajo' : ''}>{v.rinde === null ? '—' : `${num(v.rinde * 100, 0)} %`}</span> },
  { id: 'soc', t: 'Bat.', largo: 'Batería, %', w: 46, wa: 90, der: true, val: (f) => (f.x.planta.bateriaKwh ? f.v.soc ?? -1 : -1), pinta: ({ x, v, amplia }) => (!x.planta.bateriaKwh ? <span className="tinta2">—</span> : amplia ? <span className="t-bat"><i><em style={{ width: `${v.soc ?? 0}%` }} /></i>{num(v.soc, 0)}</span> : v.soc === null ? '—' : <span className="t-pila" style={{ ['--v' as string]: `${v.soc}%` }}>{num(v.soc, 0)}</span>) },
  { id: 'salud', t: 'Salud', largo: 'Salud', w: 48, wa: 64, der: true, val: (f) => f.x.salud ?? 101, pinta: ({ x }) => x.salud === null ? <span className="tinta2" title="Recién instalado">—</span> : <span className="t-sal"><i style={{ background: tonoSalud(x.salud) }} />{x.salud}</span> },
  { id: 'proxima', t: 'Visita', largo: 'Próxima visita', w: 52, wa: 66, der: true, desde: 580, al: 1, val: (f) => proximaDe(f.x), pinta: ({ x }) => { const d = proximaDe(x); return <span className={d < 8 ? '' : 'tinta2'}>{d ? fechaA(d) : 'hoy'}</span> } },
  { id: 'kwp', t: 'kWp', largo: 'Potencia instalada', w: 62, der: true, desde: 940, val: (f) => f.x.kwp, pinta: ({ x }) => num(x.kwp) },
  { id: 'especifico', t: 'kWh/kWp', largo: 'kWh por kWp', w: 78, der: true, desde: 1080, val: (f) => f.v.kwhKwp ?? -1, pinta: ({ v }) => num(v.kwhKwp, 2) },
  { id: 'senal', t: 'Señal', largo: 'Señal del Link, dBm', w: 72, der: true, desde: 1160, val: (f) => f.k.dbm ?? -999, pinta: ({ k }) => (k.enLinea ? (k.dbm === null ? 'Cable' : num(k.dbm, 0)) : '—') },
  { id: 'llegan', t: 'Llegan', largo: 'Lecturas que llegan, %', w: 70, der: true, desde: 9999, val: (f) => f.k.llegan, pinta: ({ k }) => `${num(k.llegan, 1)} %` },
  { id: 'inversor', t: 'Inversor', largo: 'Inversor', w: 150, desde: 9999, al: 1, val: (f) => f.x.inversor, pinta: ({ x }) => <span className="corta" style={{ display: 'block' }}>{x.inversor}</span> },
]
/** Las que salen solas a este ancho. Si aun así no caben, se van las últimas en llegar: ninguna queda cortada por la mitad. */
const solas = (w: number, mide: (L: Col[]) => number, fija?: string) => { const L = COLS.filter((q) => !q.desde || w >= q.desde || q.id === fija), sobra = (q: Col) => q.id !== fija && (!!q.desde || (!!fija && !['estado', 'pv'].includes(q.id))); while (mide(L) > w && L.some(sobra)) L.splice(L.findLastIndex(sobra), 1); return L }
const guarda = (k: string, v: unknown) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)) } catch { /* sin almacén */ } }, saca = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') ?? d } catch { return d } }
/** Selector de columnas: lo elegido se recuerda en este equipo. */
function Columnas({ ve, poner, propio }: { ve: string[]; poner: (v: string[] | null) => void; propio: boolean }) {
  const [abierto, abrir] = useState(false), ref = useRef<HTMLDivElement>(null)
  useEffect(() => { if (!abierto) return; const f = (e: Event) => { if (!ref.current?.contains(e.target as Node)) abrir(false) }, t = (e: KeyboardEvent) => { if (e.key === 'Escape') { abrir(false); ref.current?.querySelector('button')?.focus() } }; addEventListener('pointerdown', f); addEventListener('keydown', t); return () => { removeEventListener('pointerdown', f); removeEventListener('keydown', t) } }, [abierto])
  return <div ref={ref} className="cols"><BotonIcono n="ajustes" nombre="Columnas" chico claro aria-expanded={abierto} onClick={() => abrir(!abierto)} />{abierto && <div className="cols-m" role="group" aria-label="Columnas de la tabla">{COLS.map((c) => <button type="button" key={c.id} role="checkbox" aria-checked={ve.includes(c.id)} onClick={() => poner(COLS.filter((q) => (q.id === c.id ? !ve.includes(c.id) : ve.includes(q.id))).map((q) => q.id))}><i>{ve.includes(c.id) && <Icono n="hecho" t={15} />}</i>{c.largo}</button>)}{propio && <button type="button" className="cols-r" onClick={() => poner(null)}>Volver a las de siempre</button>}</div>}</div>
}
/** Tabla de sistemas: ordena, filtra, elige varios y se recorre con las flechas; la ficha de al lado va siguiendo. */
function Tabla({ marcados, marcar, prov }: { marcados: string[]; marcar: (m: string[]) => void; prov: string | null }) {
  const c = usar(), { ahora, panel, abrir } = c, [o, ordenar] = useRecuerdo<{ k: string; al: 1 | -1 }>('tec-orden-por', { k: 'estado', al: 1 }), [f, filtrar] = useRecuerdo<(typeof VEN)[number][0]>('tec-filtro', 'todos'), caja = useRef<HTMLDivElement>(null), [ref, { w }] = useAncho<HTMLDivElement>(700), [propias, elegir] = useState<string[] | null>(() => saca('tec-columnas', null))
  const amplia = w >= 720, an = (q: Col) => (amplia ? q.wa ?? q.w : q.w), mide = (L: Col[]) => 34 + (amplia ? 210 : 152) + L.reduce((a, q) => a + an(q), 0), ve = propias ?? solas(w, mide, f === 'mal' ? 'aviso' : undefined).map((q) => q.id), C = COLS.filter((q) => ve.includes(q.id)), min = mide(C)
  const F = useMemo(() => new Map<string, Fila>(FLOTA.map((x) => [x.id, { x, v: vivoDe(x, ahora), k: linkDeItem(x), ahora, amplia }])), [ahora, amplia]), val = (x: Item) => (o.k === 'nombre' ? x.nombre : COLS.find((q) => q.id === o.k)!.val(F.get(x.id)!))
  const L = FLOTA.filter((x) => (!prov || x.provincia === prov) && (f === 'todos' || (f === 'mal' ? x.estado !== 'bien' : x.tipo === f))).sort((a, b) => { const p = val(a), q = val(b); return (typeof p === 'string' ? p.localeCompare(q as string, 'es') : p - (q as number)) * o.al || b.kwp - a.kwp })
  recordar('tec-orden', L.map((x) => x.id))
  useEffect(() => { const n = caja.current; if (!n) return; n.scrollTop = recordado('tec-rollo', 0); const g = () => recordar('tec-rollo', n.scrollTop); n.addEventListener('scroll', g, { passive: true }); return () => n.removeEventListener('scroll', g) }, [])
  const th = (id: string, t: ReactNode, largo: string, der?: boolean, al: 1 | -1 = -1, clase = '') => <th key={id} className={`${der ? 'der' : ''} ${clase}`} aria-sort={o.k === id ? (o.al > 0 ? 'ascending' : 'descending') : undefined}><button type="button" title={largo} aria-label={largo} onClick={() => ordenar({ k: id, al: o.k === id ? (-o.al as 1 | -1) : al })}>{t || <Icono n="pulso" t={16} />}{o.k === id && <Icono n={o.al < 0 ? 'abajo' : 'arriba'} t={13} />}</button></th>, todos = L.length > 0 && L.every((x) => marcados.includes(x.id))
  const mueve = (d: number) => { const i = L.findIndex((x) => x.id === panel?.id), n = L[Math.min(L.length - 1, Math.max(0, i + d))]; if (n && n.id !== panel?.id) { sigue(); abrir({ tipo: 'sistema', id: n.id }) } }, sigue = useSigue(panel?.id, () => caja.current?.querySelector<HTMLElement>(`[data-id="${panel?.id}"]`))
  return <section className="bloque t-tabla" aria-label="Sistemas"><div className="celda tabla-c"><div className="fila t-herr">{marcados.length ? <><b className="subtitulo">{marcados.length} elegido{marcados.length > 1 ? 's' : ''}</b><button type="button" className="bt chico tono" onClick={() => bajarCsv('tecnico', c, marcados)}><Icono n="descargar" t={18} />CSV</button><button type="button" className="bt chico tono" onClick={() => c.avisar(`Agendar ${marcados.length} visitas aún no está en el prototipo`)}><Icono n="calendario" t={18} />Agendar</button><span className="crece" />{marcados.length > 4 && <span className="etiqueta tinta2">Se comparan 4</span>}<button type="button" className="bt chico tono" onClick={() => marcar([])}>Quitar</button></> : <><Grupo bajo nombre="Filtrar sistemas" v={f} poner={filtrar} de={VEN} /><span className="crece" />{w >= 500 && <span className="etiqueta tinta2" aria-label={`${L.length} sistemas`}>{L.length}</span>}<Columnas ve={ve} propio={!!propias} poner={(v) => { elegir(v); guarda('tec-columnas', v) }} /><BotonIcono n="descargar" nombre="Descargar CSV" chico claro onClick={() => bajarCsv('tecnico', c, L.map((x) => x.id))} /></>}</div>
    <div className="t-rollo" ref={caja}><div ref={ref} /><table className="tabla flo" style={{ minWidth: min }}><colgroup><col style={{ width: 34 }} /><col />{C.map((q) => <col key={q.id} style={{ width: an(q) }} />)}</colgroup><thead><tr><th className="chk fija"><Casilla on={todos} medio={!todos && marcados.length > 0} nombre="Elegir todos" al={() => marcar(todos ? [] : L.map((x) => x.id))} /></th>{th('nombre', 'Sistema', 'Sistema', false, 1, 'fija nom')}{C.map((q) => th(q.id, q.t || (amplia ? 'Estado' : ''), q.largo, q.der, q.al))}</tr></thead>
      <tbody>{L.map((x, i) => { const on = panel?.id === x.id, m = marcados.includes(x.id), q = F.get(x.id)!; return <tr key={x.id} data-id={x.id} tabIndex={on || (!L.some((q) => q.id === panel?.id) && i === 0) ? 0 : -1} aria-selected={on} onClick={() => abrir({ tipo: 'sistema', id: x.id })} onDoubleClick={(e) => c.verSistema(x.id, e.currentTarget.querySelector('.fil-v'))} onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); mueve(1) } else if (e.key === 'ArrowUp') { e.preventDefault(); mueve(-1) } else if (e.key === ' ' && e.target === e.currentTarget) { e.preventDefault(); marcar(m ? marcados.filter((q) => q !== x.id) : [...marcados, x.id]) } else if (e.key === 'Enter' && e.target === e.currentTarget) c.verSistema(x.id, e.currentTarget.querySelector('.fil-v')) }}>
        <td className="chk fija"><Casilla on={m} nombre={`Elegir ${x.nombre}`} al={() => marcar(m ? marcados.filter((q) => q !== x.id) : [...marcados, x.id])} /></td><td className="fija nom"><span className="fila"><span className="fil-v" data-escena={x.id}><VistaItem x={x} zoom={1.4} ancho={360} /></span><span className="nom-t"><b>{x.nombre}</b>{x.estado !== 'bien' && !x.sinLink && !ve.includes('aviso') ? <CuandoAviso x={x} clase="tinta2 corta" /> : amplia && <small className="tinta2 corta">{x.cliente}</small>}</span><BotonIcono n="diagonal" nombre={`Abrir ${x.nombre}`} chico claro className="fil-a" tabIndex={-1} onClick={(e) => { e.stopPropagation(); c.verSistema(x.id, e.currentTarget.closest('tr')!.querySelector('.fil-v')) }} /></span></td>{C.map((k) => <td key={k.id} className={k.der ? 'der' : ''}>{k.pinta(q)}</td>)}</tr> })}</tbody></table>{!L.length && <p className="b-nada"><Icono n="buscar" t={26} />Ninguno con ese filtro</p>}</div></div></section>
}
const Casilla = ({ on, medio, nombre, al }: { on: boolean; medio?: boolean; nombre: string; al: () => void }) => <button type="button" role="checkbox" aria-checked={medio ? 'mixed' : on} aria-label={nombre} className="casilla" onClick={(e) => { e.stopPropagation(); al() }}><i>{on ? <Icono n="hecho" t={15} /> : medio ? <b /> : null}</i></button>

/** El mapa con las cifras de la flota encima. */
function MapaFlota({ sel, prov, provincia, alta }: { sel: string | null; prov: string | null; provincia: (p: string | null) => void; /** Tarjeta casi cuadrada: las cifras van arriba y la leyenda abajo, y el mapa se queda con todo el ancho. */ alta?: boolean }) {
  const { ahora, tocarSistema, tema } = usar(), noche = tema === 'noche', T = useMemo(() => totalFlota(ahora), [ahora]), P = usePuntos(), Z = useMemo(() => FLOTA.filter((x) => x.provincia === prov).reduce((a, x) => { const v = vivoDe(x, ahora); return { kw: a.kw + (v.pv ?? 0), hoy: a.hoy + (v.hoy ?? 0), kwp: a.kwp + x.kwp, n: a.n + 1 } }, { kw: 0, hoy: 0, kwp: 0, n: 0 }), [prov, ahora])
  return <section className={`bloque t-mapa llena ${alta ? 'alta' : ''}`} aria-label="Mapa de la flota"><div className="celda"><div className="mapa-ancho"><Mapa puntos={P} sel={sel} elegir={(id) => tocarSistema(id)} provincia={prov} ponerProvincia={provincia} ruta={agendaDe(ahora).lista} rotulos margen={alta ? [92, 16, 44, 12] : [12, 22, 12, 134]} /></div>
    <div className="mapa-t">{prov ? <><span><b className="cifra-s nom">{prov}</b></span>{([[Z.kw, 'kW', `de ${num(Z.kwp, 0)} kWp`], [Z.hoy, 'kWh', 'hoy'], [Z.n, '', Z.n === 1 ? 'sistema' : 'sistemas']] as const).map(([v, u, n], i) => <span key={u}><b className={i ? 'cifra-m' : 'cifra-l'}><Cifra v={v} dec={0} u={u} /></b><small className="etiqueta tinta2">{n}</small></span>)}</>
      : (noche ? [[(T.almacen / T.capacidad) * 100, '%', `${num(T.almacen, 0)} kWh en baterías`], [T.gasta, 'kW', 'gastando ahora'], [T.hoy, 'kWh', 'de sol hoy']] as const : [[T.ahora, 'kW', `de ${num(T.kwp, 0)} kWp`], [T.hoy, 'kWh', 'hoy'], [(T.almacen / T.capacidad) * 100, '%', 'en baterías']] as const).map(([v, u, n], i) => <span key={n}><b className={i ? 'cifra-m' : 'cifra-l'}><Cifra v={v} dec={0} u={u} /></b><small className="etiqueta tinta2">{n}</small></span>)}</div>
    {!prov && <div className="mapa-l"><LeyendaFuentes /></div>}{prov && <button type="button" className="bt chico mapa-z" onClick={() => provincia(null)}><Icono n="ampliar" t={18} />Todo el país</button>}</div></section>
}
/** Todo lo que hay que subir a la guagua hoy, sumado de todas las paradas. */
function CeldaCarga() {
  const { ahora } = usar(), { lista } = agendaDe(ahora), M = new Map<string, { id: string; nombre: string; n: number }>()
  for (const q of lista) for (const l of q.lleva) { const m = M.get(l.id), uno = ['multimetro', 'candado', 'guantes', 'cepillo'].includes(l.id); M.set(l.id, { ...l, n: uno ? 1 : (m?.n ?? 0) + l.n }) }
  return <div className="celda ag-p"><h2 className="subtitulo">Para llevar hoy</h2><Lleva p={{ ...lista[0]!, lleva: [...M.values()] }} /></div>
}
/** La salud de la flota: un punto por sistema, del que peor está al que mejor. */
function CeldaSaludFlota() {
  const { tocarSistema } = usar(), [sel, elegir] = useState<string | null>(null), G = useMemo<Grano[]>(() => FLOTA.filter((x) => x.salud !== null).map((x) => ({ id: x.id, v: x.salud!, c: tonoSalud(x.salud!), nombre: `${x.nombre}, ${x.salud}`, r: 6 })), []), peor = [...FLOTA].filter((x) => x.salud !== null).sort((a, b) => a.salud! - b.salud!).slice(0, 3)
  return <div className="celda vence"><div className="cabeza"><Insignia n="corazon" de="galleta9" a="flor" t={36} /><h2>Salud de la flota</h2></div><div className="hueco"><Llena min={90}>{(h) => <Enjambre d={G} a={50} b={100} alto={h} bueno={[84, 100]} marcas={[{ v: 50, t: '50' }, { v: 70, t: '70' }, { v: 84, t: '84' }, { v: 100, t: '100' }]} nombre="Salud de cada sistema" sel={sel} elegir={elegir} leer={(g) => <>{FLOTA.find((x) => x.id === g.id)!.nombre}<b>{g.v}</b></>} />}</Llena></div><ul className="pronto">{peor.map((x) => <li key={x.id}><button type="button" onClick={(e) => tocarSistema(x.id, e.currentTarget)}><b>{x.salud}</b><span className="crece corta">{x.nombre}</span><span className="tinta2 etiqueta">{x.asunto}</span></button></li>)}</ul></div>
}
/** Las piezas de la operación, para el técnico y para el administrador: mapa, tabla y ficha comparten lo elegido. */
export function useOperacion(sola = true) {
  const { ahora, panel, abrir } = usar(), [prov, provincia] = useRecuerdo<string | null>('tec-prov', null), [marcados, marcar] = useState<string[]>([]), [plegado, plegar] = useState(() => saca('tec-plegado', false)), sel = panel?.tipo === 'sistema' ? panel.id : null, primero = agendaDe(ahora).p.item.id, compara = marcados.length > 1, elegido = FLOTA.find((x) => x.id === (sel ?? primero))!, pliega = (v: boolean) => { plegar(v); guarda('tec-plegado', v) }, elegir = (id: string) => abrir({ tipo: 'sistema', id })
  useEffect(() => { if (!sel && sola) abrir({ tipo: 'sistema', id: primero }) }, [sel, primero]) // eslint-disable-line
  const doblada = plegado && !compara, B = (x: ReactNode, c = '') => <div className={`bloque llena ${c}`}>{x}</div>, O = 'Operación', F = 'Flota', K = 'Electsun Link'
  const ficha = (alta: boolean) => <aside className="t-lado" aria-label={compara ? 'Comparación' : 'Sistema elegido'}>{doblada ? <button type="button" className="t-riel" onClick={() => pliega(false)} aria-label={`Abrir la ficha de ${elegido.nombre}`} title="Abrir la ficha"><Icono n="recoger" t={22} style={{ scale: '-1 1' }} /><span className="fil-v"><VistaItem x={elegido} zoom={1.3} ancho={360} /></span><b>{elegido.nombre}</b></button> : <AnimatePresence initial={false} mode="popLayout"><motion.div key={compara ? 'compara' : sel ?? primero} className="t-ficha" initial={quieto() ? { opacity: 0 } : { opacity: 0, x: 36 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} transition={{ type: 'spring', ...muelles.espacio.normal }}><div style={{ height: 10 }} />{compara ? <Comparar ids={marcados.slice(0, 4)} quitar={(id) => marcar(marcados.filter((x) => x !== id))} /> : <FichaSistema id={sel ?? primero} ancha escena={alta ? 284 : 232} plegar={() => pliega(true)} />}</motion.div></AnimatePresence>}</aside>
  const tarjetas: Tarjeta[] = [
    { id: 'agenda', nombre: 'Tu agenda', n: 'calendario', grupo: O, tallas: [{ w: 5, h: 12 }, { w: 7, h: 12 }], pinta: () => <Agenda /> },
    { id: 'mapa', nombre: 'Mapa', n: 'mapa', grupo: F, tallas: [{ w: 10, h: 6 }, { w: 11, h: 5 }, { w: 16, h: 7 }, { w: 24, h: 9 }], pinta: (m) => <MapaFlota sel={sel} prov={prov} provincia={provincia} alta={m.w / m.h < 1.35} /> },
    { id: 'tabla', nombre: 'Sistemas', n: 'casa', grupo: F, tallas: [{ w: 11, h: 7 }, { w: 16, h: 9 }, { w: 24, h: 10 }], pinta: () => <Tabla marcados={marcados} marcar={marcar} prov={prov} /> },
    { id: 'ficha', nombre: 'Sistema elegido', n: 'pulso', grupo: F, tallas: [{ w: 8, h: 8 }, { w: 8, h: 12 }], pinta: (m) => ficha(m.h > 640) },
    { id: 'necesitan', nombre: 'Te necesitan', n: 'alerta', grupo: O, tallas: [{ w: 12, h: 8 }, { w: 24, h: 4 }], pinta: (m) => <div className={`bloque llena nec-${m.t}`}><TeNecesitan /></div> },
    { id: 'flota', nombre: 'El día de la flota', n: 'grafica', grupo: F, tallas: [{ w: 10, h: 5 }, { w: 14, h: 5 }, { w: 24, h: 6 }], pinta: () => B(<DiaFlota libre acercar />) },
    { id: 'piezas', nombre: 'Cada sistema, una pieza', n: 'puntos', grupo: F, tallas: [{ w: 8, h: 4 }, { w: 14, h: 3 }], pinta: (m) => B(<div className="celda" style={{ justifyContent: 'center' }}><Piezas sel={sel} elegir={elegir} filas={m.t ? 2 : 4} /></div>) },
    { id: 'links', nombre: 'Electsun Link', n: 'link', grupo: K, tallas: [{ w: 8, h: 3 }, { w: 10, h: 8 }], pinta: (m) => <div className={`bloque llena ${m.t ? 'links-a' : ''}`}>{m.t ? <CeldasLinks ancha /> : <CeldaEnLinea />}</div> },
    { id: 'vence', nombre: 'Por venir', n: 'escudo', grupo: O, tallas: [{ w: 9, h: 6 }, { w: 15, h: 6 }], pinta: () => B(<CeldaVence libre />) },
    { id: 'actividad', nombre: 'Actividad', n: 'reloj', grupo: F, tallas: [{ w: 7, h: 6 }, { w: 9, h: 6 }], pinta: () => B(<CeldaActividad />, 'rueda-v') },
    { id: 'atajos', nombre: 'Atajos', n: 'mas', grupo: O, tallas: [{ w: 8, h: 4 }, { w: 8, h: 6 }], pinta: () => <Atajos /> },
    { id: 'ruta', nombre: 'Tu ruta', n: 'ruta', grupo: O, tallas: [{ w: 8, h: 5 }], pinta: () => B(<div className="celda" style={{ justifyContent: 'center' }}><Ruta compacta /></div>) },
    { id: 'carga', nombre: 'Para llevar hoy', n: 'llave', grupo: O, tallas: [{ w: 5, h: 6 }, { w: 8, h: 4 }], pinta: () => B(<CeldaCarga />) },
    { id: 'saludflota', nombre: 'Salud de la flota', n: 'corazon', grupo: F, tallas: [{ w: 8, h: 6 }, { w: 12, h: 6 }], pinta: () => B(<CeldaSaludFlota />) },
  ]
  return { tarjetas, doblada }
}
const FABRICA: Puesta[] = [['agenda', 0], ['mapa', 1], ['ficha', 1], ['tabla', 0], ['necesitan', 1], ['flota', 1], ['links', 1], ['piezas', 1], ['vence', 0], ['actividad', 0], ['atajos', 1]].map(([id, t]) => ({ id: id as string, t: t as number }))
export function TecnicoEscritorio() {
  const { tarjetas, doblada } = useOperacion(), P = usePanel(tarjetas, FABRICA)
  return <Escritorio titulo="Martes 12 de enero" panel={P}><div className="tablero-p"><Panel p={P} dobla={doblada ? 'ficha' : undefined} /></div></Escritorio>
}
/** La tabla entera con la ficha al lado: la pantalla «Sistemas» del técnico y del administrador. */
export function SistemasEscritorio() {
  const { pie, ir } = usar(), { tarjetas } = useOperacion(), de = (id: string, h: number) => tarjetas.find((t) => t.id === id)!.pinta({ w: 900, h, t: 1 })
  return <Escritorio titulo="Sistemas" barra={<button type="button" className="bt chico tono" onClick={() => ir({ id: 'alta' })}><Icono n="mas" t={18} />Sistema nuevo</button>}><div className="adm si tj">{de('tabla', 900)}{!pie && <div style={{ position: 'relative' }}>{de('ficha', 900)}</div>}</div></Escritorio>
}
