import { useMemo, useRef, useState, type ReactNode } from 'react'
import { usar } from '../../contexto'
import { filasClientes, type FilaCliente } from '../../datos/clientes.ts'
import { hayBorrador } from '../../datos/alta.ts'
import { Icono } from '../../iconos'
import { BotonIcono, Carga } from '../../ui/base'
import { Escritorio } from '../../ui/Escritorio'
import { abreCliente, HojasCliente } from '../admin/ClienteHojas'
import { Mosaico } from '../admin/Clientes'
import { rd, useNegocio } from '../admin/comun'
import { Formulario } from './Formulario'
import { BotonProblema } from '../../ui/problema.tsx'

/** Crear un sistema: de quién es y, en una sola página, cómo es, dónde queda y qué lleva. `de`: el cliente. */
export function Alta() {
  const { ver, ahora } = usar(), S = useNegocio(), L = useMemo(() => filasClientes(S, rd), [S, ahora]), q = ver.de ? L?.find((x) => x.id === ver.de) : undefined // eslint-disable-line
  if (ver.de && q) return <Formulario key={q.id} c={q} />
  return <><Paso titulo="Sistema nuevo">{!L || ver.de ? <div className="bloque"><div className="celda ad-nada">{L ? <p className="tinta2">Ese cliente no existe.</p> : <Carga />}</div></div> : <Quien L={L} />}</Paso><HojasCliente /></>
}
/** El armazón: el mismo título y la misma vuelta en los dos tamaños. */
export function Paso({ titulo, sub, children }: { titulo: string; sub?: string; children: ReactNode }) {
  const { ancha, ir, ver } = usar(), volver = () => ir(ver.de ? { id: 'cliente', de: ver.de } : { id: 'sistemas' }), t = <span className="al-tit"><h1 className="titular corta">{titulo}</h1>{sub && <small className="tinta2 corta">{sub}</small>}</span>
  if (ancha) return <Escritorio recogida titulo={<span className="migas"><BotonIcono n="izquierda" nombre="Volver" onClick={volver} />{t}</span>}>{children}</Escritorio>
  return <div className="adm-m al-m"><header className="adm-mb"><BotonIcono n="izquierda" nombre="Volver" onClick={volver} />{t}<BotonProblema /></header><main>{children}</main></div>
}
const llano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), TANDA = 60
/** De quién es. Los que aún no tienen sistema van primero: es casi siempre a lo que se entra. */
function Quien({ L }: { L: FilaCliente[] }) {
  const { ir, ancha } = usar(), [t, escribir] = useState(''), [hasta, mas] = useState(TANDA), campo = useRef<HTMLInputElement>(null)
  const T = llano(t).split(/\s+/).filter(Boolean), V = L.filter((q) => { const s = llano([q.nombre, q.contacto?.nombre, q.telefono, q.correo].filter(Boolean).join(' ')); return T.every((p) => s.includes(p)) }).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')), toca = V.filter((q) => !q.sistemas.length || hayBorrador(q.id)), otros = V.filter((q) => !toca.includes(q))
  const lista = (L: FilaCliente[], n: string, tope = Infinity) => L.length > 0 && <section className="bloque al-q-l" aria-label={n}><h2 className="celda subtitulo">{n}</h2><div className="al-q-g">{L.slice(0, tope).map((q) => <button type="button" key={q.id} className="celda al-q" onClick={() => ir({ id: 'alta', de: q.id })}><Mosaico ids={q.sistemas.map((s) => s.id)} nombre={q.nombre} /><span className="crece"><b className="corta">{q.nombre}</b><small className="tinta2 corta">{hayBorrador(q.id) ? 'A medias' : q.sistemas.length === 1 ? q.sistemas[0]!.nombre : q.sistemas.length ? `${q.sistemas.length} sistemas` : q.telefono ?? 'Sin sistema'}</small></span><Icono n="derecha" t={18} /></button>)}</div>
    {L.length > tope && <button type="button" className="celda al-q-m" onClick={() => mas(hasta + 120)}>Ver más, quedan {L.length - tope}</button>}</section>
  return <div className="al-quien"><div className="al-q-b"><label className="al-busca"><Icono n="buscar" t={22} /><span className="oculto">Buscar cliente</span><input ref={campo} autoFocus={ancha} type="search" value={t} placeholder="Cliente, contacto o teléfono" onChange={(e) => { escribir(e.target.value); mas(TANDA) }} /></label><button type="button" className="bt en-sol" onClick={() => abreCliente(null, (id) => ir({ id: 'alta', de: id }))}><Icono n="mas" t={20} />Cliente nuevo</button></div>
    {lista(toca, 'Sin sistema')}{lista(otros, toca.length ? 'Otro sistema para' : 'De quién es', hasta)}{!V.length && <div className="bloque"><p className="celda b-nada"><Icono n="cliente" t={26} />{L.length ? 'Nadie con ese nombre' : 'Todavía no hay clientes'}</p></div>}</div>
}
