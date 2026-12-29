/** Elegir sistemas entre cientos: se busca y se marca. La lista sale por tandas. */
import { useMemo, useState } from 'react'
import { sistemasAvisan, type SistemaAvisa } from '../../datos/avisos.ts'
import { Icono } from '../../iconos'
import { Fichas } from '../admin/comun'
import { Busca, casa } from '../campo/comun'

const TANDA = 40
/** `uno`: al tocarlo se va a él, no se marca. */
export function Elegir({ on, alterna, marca, uno }: { on?: ReadonlySet<string>; alterna: (s: SistemaAvisa) => void; /** Marcar de una vez todos los que se ven. */ marca?: (L: SistemaAvisa[]) => void; uno?: boolean }) {
  const S = sistemasAvisan(), [q, escribir] = useState(''), [solo, ver] = useState<'todos' | 'si'>('todos'), [tope, subir] = useState(TANDA), n = on?.size ?? 0
  const L = useMemo(() => S.filter((s) => casa(q, s.nombre, s.sub) && (solo === 'todos' || on?.has(s.id))), [S, q, solo, on]), faltan = marca ? L.filter((s) => !on?.has(s.id)) : []
  return <div className="avs-e"><div className="fila avs-eb"><Busca v={q} que="Sistema o zona" poner={(v) => { escribir(v); subir(TANDA) }} />{!uno && S.length > 8 && <Fichas nombre="Cuáles" v={solo} poner={(v) => { ver(v); subir(TANDA) }} de={[['todos', 'Todos'], ['si', 'Elegidos', n]]} />}</div>
    {q.trim() && faltan.length > 1 && <button type="button" className="bt chico tono avs-tod" onClick={() => marca!(faltan)}>Marcar los {faltan.length}</button>}
    <ul className="avs-l" aria-label="Sistemas">{L.slice(0, tope).map((s) => <li key={s.id}><button type="button" role={uno ? undefined : 'checkbox'} aria-checked={uno ? undefined : !!on?.has(s.id)} onClick={() => alterna(s)}><span className="crece"><b>{s.nombre}</b><small className="tinta2">{s.sub}</small></span>{uno ? <Icono n="derecha" t={18} /> : <i>{on?.has(s.id) && <Icono n="hecho" t={18} />}</i>}</button></li>)}</ul>
    {!L.length && <p className="b-nada">{q ? `Nada con «${q}»` : 'Ninguno'}</p>}
    {L.length > tope && <button type="button" className="ver-mas" onClick={() => subir(tope + 80)}>Ver más, quedan {L.length - tope}<Icono n="abajo" t={18} /></button>}</div>
}
