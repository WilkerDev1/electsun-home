import { useState } from 'react'
import { createPortal } from 'react-dom'
import { usarQuieto } from '../../contexto'
import { ajustesDe, type Ajustes as A } from '../../datos/equipo.ts'
import { num, reloj } from '../../datos/modelo.ts'
import { Icono } from '../../iconos'
import { BotonIcono } from '../../ui/base'
import { Capa } from '../../ui/Navegacion'

const Filas = ({ f }: { f: [string, string][] }) => <dl className="datos">{f.map(([t, v]) => <div key={t}><dt>{t}</dt><dd className={v === '—' ? 'tinta2' : undefined}>{v}</dd></div>)}</dl>
const tramo = (de: number, a: number) => { const x = reloj(de, false), y = reloj(a, false); return `${x.slice(-2) === y.slice(-2) ? x.slice(0, -3) : x} a ${y}` }
const seg = (ms: number) => `${num(ms / 1000, ms % 1000 ? 2 : 0)} s`

/** El día del inversor: a qué horas carga y a qué horas entrega. */
function Horario({ f }: { f: A['franjas'] }) {
  return <div className="aj-dia"><div className="aj-24">{[6, 12, 18].map((h) => <i key={h} style={{ left: `${(h / 24) * 100}%` }} />)}{f.map((q) => <b key={q.de} className={q.que} style={{ left: `${(q.de / 24) * 100}%`, width: `${((q.a - q.de) / 24) * 100}%` }} />)}</div><div className="aj-h">{[0, 6, 12, 18, 24].map((h) => <span key={h}>{reloj(h, false)}</span>)}</div>
    {f.map((q) => <p key={q.de} className="aj-f"><i className={q.que} /><b>{q.que === 'carga' ? 'Carga' : 'Exporta'}</b><span>{tramo(q.de, q.a)}</span><span className="tinta2">{num(q.kw)} kW, hasta {q.soc} %</span></p>)}</div>
}
/** La batería de 0 a 100 %, con lo que pasa en cada punto. Los nombres se turnan arriba y abajo para no pisarse. */
const Riel = ({ m }: { m: NonNullable<A['bateria']>['marcas'] }) => <div className="aj-riel"><i className="aj-p"><em style={{ left: `${m[0]!.t === 'Reserva' ? m[0]!.v : 0}%` }} /></i>{m.map((q, i) => <span key={q.t} className={`${i % 2 ? 'r-aba' : 'r-arr'} ${q.v > 70 ? 'fin' : ''}`} style={{ left: `${q.v}%` }}><b>{q.v} %</b><small>{q.t}</small></span>)}</div>
/** Entre qué tensiones se queda conectado, y cuánto aguanta fuera antes de soltarse. */
function Cortes({ r }: { r: NonNullable<A['red']> }) {
  const a = 108, b = 298, p = (v: number) => ((v - a) / (b - a)) * 100, alta = r.cortes.filter((c) => c.lado === 'alta').sort((x, y) => x.v - y.v), baja = r.cortes.filter((c) => c.lado === 'baja').sort((x, y) => y.v - x.v)
  return <div className="aj-cor" role="img" aria-label={r.cortes.map((c) => `Con ${c.v} voltios se desconecta en ${seg(c.ms)}`).join('. ')}><i className="aj-p"><em style={{ left: `${p(baja[0]!.v)}%`, right: `${100 - p(alta[0]!.v)}%` }} /></i><span className="aj-nom" style={{ left: `${p(r.nominal)}%` }} />{r.cortes.map((c) => <span key={c.v} className="aj-c" style={{ left: `${p(c.v)}%` }}><b>{c.v}</b><i /><small>{seg(c.ms)}</small></span>)}</div>
}
/** Cómo dejó el inversor quien lo instaló. Se mira, no se toca: el Electsun Link solo lee. */
export function Ajustes({ a, cerrar }: { a: A; cerrar: () => void }) {
  return <div className="aj"><div className="fila entre aj-t"><div><h2 className="titular">{a.modo}</h2><span className="pildora gris"><Icono n="ojo" t={15} />Solo lectura</span></div><BotonIcono n="cerrar" nombre="Cerrar" onClick={cerrar} /></div>
    {a.franjas.length > 0 && <div className="bloque"><div className="celda"><h3>Horario</h3><Horario f={a.franjas} /></div></div>}
    {a.bateria && <div className="bloque"><div className="celda"><h3>Batería</h3><Riel m={a.bateria.marcas} /><Filas f={a.bateria.filas} /></div></div>}
    {a.red && <div className="bloque"><div className="celda"><h3 className="fila entre">Se desconecta de la red<span className="etiqueta tinta2">V</span></h3><Cortes r={a.red} /><Filas f={[['Frecuencia', `${num(a.red.hz[0])} a ${num(a.red.hz[1])} Hz`], ...a.red.filas]} /></div></div>}
    <div className="bloque">{a.grupos.map((g) => <div className="celda" key={g.t}><h3>{g.t}</h3><Filas f={g.filas} /></div>)}</div></div>
}
export function BotonAjustes() {
  const { sistema: s, ancha } = usarQuieto(), [abierta, abrir] = useState(false), a = ajustesDe(s)
  if (!a) return null
  return <><div className="bloque"><button type="button" className="celda aj-b" aria-haspopup="dialog" onClick={() => abrir(true)}><Icono n="ajustes" t={22} /><span className="crece"><b>Ajustes del instalador</b><small className="tinta2">{a.modo}</small></span><Icono n="derecha" t={20} /></button></div>
    {createPortal(<Capa abierta={abierta} cerrar={() => abrir(false)} lado={ancha ? 'der' : 'abajo'} nombre="Ajustes del instalador" clase="aj-capa"><Ajustes a={a} cerrar={() => abrir(false)} /></Capa>, document.body)}</>
}
