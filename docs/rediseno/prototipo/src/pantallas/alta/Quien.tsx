import { useMemo, useState } from 'react'
import { usar } from '../../contexto'
import { borradorDeCliente, creaCliente } from '../../datos/alta.ts'
import { CLIENTES, type Cliente } from '../../datos/clientes.ts'
import { itemDe } from '../../datos/negocio.ts'
import { Icono } from '../../iconos'
import { Grupo } from '../../ui/base'
import { Mosaico } from '../admin/Clientes'
import { useNegocio } from '../admin/comun'
import { Campo, Paso, Texto, useVolver } from './comun'

export interface FilaQuien { c: Cliente; sub: string; /** Aún no tiene ninguno, o está a medias: va primero. */ toca: boolean }
const plano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
function useQuien(texto: string) {
  const S = useNegocio()
  return useMemo(() => {
    const T = plano(texto).split(' ').filter(Boolean)
    const L = CLIENTES.map((c): FilaQuien => { const b = borradorDeCliente(c.id), q = c.lotes[0] ? S.cotizaciones.find((y) => y.sistema === c.lotes[0]) : undefined; return { c, toca: !!b || !c.sistemas.length || q?.estado === 'aceptada', sub: b ? 'A medias' : c.lotes[0] ? `${itemDe(c.lotes[0]).nombre}, ${q?.estado === 'aceptada' ? 'aceptado' : 'cotizado'}` : c.sistemas.length === 1 ? itemDe(c.sistemas[0]!).nombre : c.sistemas.length ? `${c.sistemas.length} sistemas` : 'Sin sistema' } })
      .filter((q) => { const t = plano(`${q.c.nombre} ${q.c.contactos.map((y) => `${y.nombre} ${y.telefono ?? ''}`).join(' ')}`); return T.every((p) => t.includes(p)) }).sort((a, b) => a.c.nombre.localeCompare(b.c.nombre, 'es'))
    return { tocan: L.filter((q) => q.toca), otros: L.filter((q) => !q.toca) }
  }, [S, texto])
}
/** De quién es. Los que aún no tienen sistema van primero: es casi siempre a lo que se entra. */
export function Quien() {
  const { ir, ancha: grande, pie } = usar(), ancha = grande && !pie, [t, escribir] = useState(''), L = useQuien(t), volver = useVolver({ id: 'sistemas' }), [nuevo, abrir] = useState(false), elige = (id: string) => ir({ id: 'alta', de: id })
  const nada = !L.tocan.length && !L.otros.length
  const Lista = ({ L, t }: { L: FilaQuien[]; t: string }) => L.length ? <section className="bloque al-q-l" aria-label={t}><h2 className="celda subtitulo">{t}</h2><div className="al-q-g">{L.map((q) => <button type="button" key={q.c.id} className="celda al-q" onClick={() => elige(q.c.id)}><Mosaico L={q.c.sistemas.map(itemDe)} lotes={q.c.lotes.map(itemDe)} nombre={q.c.nombre} /><span className="crece"><b className="corta">{q.c.nombre}</b><small className="tinta2 corta">{q.sub}</small></span><Icono n="derecha" t={18} /></button>)}</div></section> : null
  const forma = <Nuevo pista={nada ? t : ''} hecho={(c) => elige(c.id)} cerrar={ancha ? undefined : () => abrir(false)} />
  return <Paso titulo="Sistema nuevo" volver={volver}><div className="al-quien">
    <div className="al-q-c"><label className="al-busca"><Icono n="buscar" t={22} /><span className="oculto">Buscar cliente</span><input autoFocus={ancha} type="search" value={t} placeholder="Cliente, contacto o teléfono" onChange={(e) => escribir(e.target.value)} /></label>
      {!ancha && !nada && (nuevo ? forma : <button type="button" className="bt tono al-q-n" onClick={() => abrir(true)}><Icono n="mas" t={20} />Cliente nuevo</button>)}
      <Lista L={L.tocan} t="Por crear" /><Lista L={L.otros} t="Otro sistema para" />{nada && <p className="celda b-nada"><Icono n="cliente" t={26} />Nadie con ese nombre</p>}{!ancha && nada && forma}</div>
    {ancha && <aside>{forma}</aside>}</div></Paso>
}
function Nuevo({ pista, hecho, cerrar }: { pista: string; hecho: (c: Cliente) => void; cerrar?: () => void }) {
  const [n, nombre] = useState<string | null>(null), [t, telefono] = useState(''), [que, ponerQue] = useState<'persona' | 'empresa'>('persona'), v = n ?? pista
  return <form className="bloque al-nuevo" aria-label="Cliente nuevo" onSubmit={(e) => { e.preventDefault(); if (v.trim()) hecho(creaCliente(v.trim(), t.trim(), que === 'empresa')) }}><div className="celda"><h2 className="titular">Cliente nuevo</h2><Texto t="Nombre" v={v} poner={nombre} autoComplete="off" maxLength={80} /><Texto t="Teléfono" v={t} poner={telefono} inputMode="tel" autoComplete="off" maxLength={20} /><Campo t="Es"><Grupo nombre="Es" v={que} poner={ponerQue} de={[['persona', 'Una persona'], ['empresa', 'Una empresa']]} /></Campo>
    <div className="fila">{cerrar && <button type="button" className="bt tono" onClick={cerrar}>Cancelar</button>}<button type="submit" className="bt en-sol crece" disabled={!v.trim()}>Crear y seguir</button></div></div></form>
}
