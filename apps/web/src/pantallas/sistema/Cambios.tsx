/** Quién cambió qué en la instalación y qué decía antes. Solo para la oficina y el técnico. Se pide al abrirlo. */
import { segunFalla } from '../../datos/app.ts'
import { useState } from 'react'
import { cambiosDe, deLaCasa } from '../../datos/ficha-acciones.ts'
import type { Item } from '../../datos/flota.ts'
import { Icono } from '../../iconos'
import { Carga } from '../../ui/base'

export function Cambios({ x }: { x: Item }) {
  const [abre, abrir] = useState(false); if (!deLaCasa()) return null
  return <div className="bloque cam"><div className="celda serv-l"><button type="button" className="serv-f" aria-expanded={abre} onClick={() => abrir(!abre)}><span className="doc-i"><Icono n="llave" t={20} /></span><span className="crece"><b>Cambios en la instalación</b></span><Icono n={abre ? 'arriba' : 'abajo'} t={18} /></button>{abre && <Lista key={x.id} x={x} />}</div></div>
}
const DE_UNA = 15
function Lista({ x }: { x: Item }) {
  const { L, falta } = cambiosDe(x.id), [n, ver] = useState(DE_UNA)
  if (!L) return <p className="vacia">{falta === 'cargando' ? <Carga t={28} /> : falta === 'sinred' ? segunFalla('Hace falta señal') : 'No se pudo cargar'}</p>
  if (!L.length) return <p className="vacia">Ninguno anotado</p>
  return <><ul className="cam-l">{L.slice(0, n).map((c) => <li key={c.id} data-deshecho={c.deshecho || undefined}><span className="fila entre"><b>{c.que}</b><small className="tinta2">{c.hace}</small></span>{c.detalle.map((d) => <span key={d}>{d}</span>)}<small className="tinta2">{c.quien}{c.deshecho ? ', deshecho' : ''}</small></li>)}</ul>
    {L.length > n && <button type="button" className="bt chico tono doc-q" onClick={() => ver(n + 40)}>Ver más</button>}</>
}
