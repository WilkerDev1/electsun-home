import type { PuestoId } from '../../datos/visita.ts'
import { Icono } from '../../iconos'

/** Nadie ha aprobado el orden del corte de este sistema. No se improvisa uno: se dice qué queda para otra visita y se sigue con lo demás. */
export function CorteSinRevisar({ L, ir }: { L: { puesto: PuestoId; nombre: string; que: string[] }[]; ir: (p: PuestoId) => void }) {
  return <><div className="bloque"><div className="celda vi-nocorte"><Icono n="peligro" t={40} style={{ ['--rayo' as string]: 'var(--solCaja)' }} /><span className="crece"><b className="titular">El corte no está revisado</b><small>No abras nada. La oficina tiene que aprobar el orden primero.</small></span></div></div>
    <div className="bloque">{L.map((q) => <button type="button" key={q.puesto} className="celda vi-ir" onClick={() => ir(q.puesto)}><span className="crece"><b>{q.nombre}</b><small className="tinta2">{q.que.join(', ')}</small></span><Icono n="derecha" t={22} /></button>)}</div></>
}
