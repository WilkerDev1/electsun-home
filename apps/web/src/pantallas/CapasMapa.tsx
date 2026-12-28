/** El mando de las capas, que es también la leyenda: cada fila lleva su dibujo tal como sale en el mapa, cuántas hay y su interruptor. */
import { anDe, type Etiqueta } from '../graficas/encima.ts'
import { Etiq } from '../graficas/etiquetas'
import { aspecto, type Punto } from '../graficas/Mapa'
import { trazo } from '../formas'
import { Icono } from '../iconos'
import { encendida, type CapaMapa, type Gusto, type IdCapa } from './capasMapa.ts'
import { LeyendaFuentes } from './tecnico'

const Pinta = ({ e }: { e: Etiqueta }) => { const w = anDe(e) + 5; return <svg width={w} height="26" viewBox={`${-w / 2} -13 ${w} 26`} aria-hidden><Etiq e={e} /></svg> }
const ESTADOS = [['falla', 'Falla'], ['sinluz', 'Sin red'], ['aviso', 'Aviso'], ['sindatos', 'Sin datos']] as const
/** La forma dice cómo va: solo las que hay ahora. El color, de dónde sale la energía. */
function Sistemas({ P }: { P: Punto[] }) {
  return <div className="cp-s"><LeyendaFuentes />{P.some((q) => q.x.estado !== 'bien') && <div className="fuentes">{ESTADOS.flatMap(([e, t]) => { const L = P.filter((q) => q.x.estado === e); if (!L.length) return []; const a = aspecto([{ ...L[0]!, f: null }]); return [<span key={e}><svg width="18" height="18" viewBox="-13.500 -13.500 27 27" aria-hidden><path d={trazo(a.forma, a.forma, 0, a.r)} fill={a.relleno} stroke={a.borde} strokeWidth={a.grueso} strokeDasharray={a.raya ? '2.5 2.5' : undefined} /></svg><b>{L.length}</b>{t}</span>] })}</div>}</div>
}
export function ListaCapas({ C, g, poner, P, visibles }: { C: CapaMapa[]; g: Gusto; poner: (g: Gusto) => void; P: Punto[]; /** Los que deja pasar el filtro. */ visibles: Set<string> }) {
  const cambia = (c: CapaMapa) => { if (c.n !== 0) poner({ ...g, v: { ...g.v, [c.id]: !encendida(c, g) } }) }, deQuien = (id: string) => poner({ ...g, sin: g.sin.includes(id) ? g.sin.filter((q) => q !== id) : [...g.sin, id] })
  /** Con un filtro puesto, cuántas se ven de las que hay. */
  const cuenta = (c: CapaMapa) => { if (c.n === null) return '—'; const v = c.id === ('sistemas' satisfies IdCapa) ? visibles.size : c.marcas ? c.marcas.M.filter((m) => visibles.has(m.id)).length : c.n; return v === c.n ? `${c.n}` : `${v} de ${c.n}` }
  return <ul className="cp">{C.map((c) => { const on = encendida(c, g); return <li key={c.id} data-capa={c.id}>
    <button type="button" role="switch" aria-checked={on} aria-disabled={c.n === 0 || undefined} onClick={() => cambia(c)}>
      <span className="cp-d">{c.dibujo.length ? c.dibujo.map((e, i) => <Pinta key={i} e={e} />) : <svg width="26" height="26" viewBox="-13 -13 26 26" aria-hidden><path d={trazo('circulo', 'circulo', 0, 9)} fill="var(--sol)" stroke="var(--celda)" strokeWidth="1.600" /></svg>}</span>
      <span className="crece"><b>{c.nombre}</b>{c.dice && <small>{c.dice}</small>}</span><span className="cp-n">{cuenta(c)}</span><i /></button>
    {c.id === 'sistemas' && <Sistemas P={P} />}
    {c.leyenda && c.n !== 0 && <div className="cp-l">{c.leyenda.map((q) => <span key={q.t}><Pinta e={q.e} />{q.t}</span>)}</div>}
    {on && !!c.gente?.length && <div className="cp-g" role="group" aria-label="De quién">{c.gente.map((t) => <button type="button" key={t.id} aria-pressed={!g.sin.includes(t.id)} onClick={() => deQuien(t.id)}><Pinta e={t.e} />{t.nombre}<small>{t.n}</small></button>)}</div>}
  </li> })}</ul>
}
/** Dice cuántas hay encendidas además de los sistemas, y avisa si falta la luz en algún sitio y no se está viendo. */
export function BotonCapas({ C, g, abierto, onClick }: { C: CapaMapa[]; g: Gusto; abierto: boolean; onClick: () => void }) {
  const n = C.filter((c) => c.id !== 'sistemas' && encendida(c, g)).length, luz = C.find((c) => c.id === 'sinluz'), avisa = luz?.n && !encendida(luz, g) ? luz.n : 0
  return <button type="button" className="cp-b" aria-expanded={abierto} aria-label={`Capas, ${n > 1 ? `${n} encendidas` : n ? '1 encendida' : 'ninguna encendida'}${avisa ? `. ${avisa} sin red eléctrica` : ''}`} onClick={onClick}><Icono n="capas" t={22} />Capas{n > 0 && <b>{n}</b>}{avisa > 0 && <span className="cp-a"><Icono n="sinluz" t={16} />{avisa}</span>}</button>
}
