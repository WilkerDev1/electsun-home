import { porqueSalud } from '../../datos/ficha.ts'
import type { Item } from '../../datos/flota.ts'
import { tonoSalud } from '../tecnico'

/** De dónde sale la nota de salud: cada parte, lo que pesa y por qué está así. */
export function PorQueSalud({ x }: { x: Item }) {
  const q = porqueSalud(x)
  return <div className="s-pq"><div className="fila entre"><b className="subtitulo">Salud</b><b className="cifra-s">{q?.total ?? '—'}</b></div>
    {q ? q.partes.map((p) => <div key={p.id}><b>{p.t}</b>{p.peso !== null && <small className="tinta2">pesa {p.peso} %</small>}<b className="n">{p.v ?? '—'}</b>{p.v !== null && <i><em style={{ width: `${p.v}%`, background: tonoSalud(p.v) }} /></i>}<p className="tinta2">{p.dice}</p></div>) : <p className="tinta2">Todavía sin calcular.</p>}
    {q?.tope && <p className="s-pq-t">Hay algo grave sin arreglar: la nota no pasa de 74.</p>}</div>
}
