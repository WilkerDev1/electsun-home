/** Lo que se abre encima de cualquier página del cliente: los avisos y pedir servicio. */
import { useEffect, useState, type FormEvent } from 'react'
import { usar } from '../../contexto'
import { verAvisos } from '../../datos/app.ts'
import { avisosAbiertos, pedirRevision, pedirServicio, sistemaDelAviso } from '../../datos/hogar.ts'
import { SISTEMAS } from '../../datos/sistemas.ts'
import { Icono, type NombreIcono } from '../../iconos'
import { BotonIcono } from '../../ui/base'
import { mirando } from '../../ui/mirar.ts'
import { Capa } from '../../ui/Navegacion'
import { abreAlerta } from '../alerta/abre.ts'
import { Historia } from '../alerta/Historia'

export function Capas() {
  const { ancha, sistema: s } = usar(), [ve, abrir] = useState<'avisos' | 'pedir' | null>(null), cerrar = () => abrir(null), lado = ancha ? 'der' as const : 'abajo' as const
  useEffect(() => {
    const ir = (e: Event) => { const id = (e as CustomEvent<string>).detail; if (id === 'avisos') { e.preventDefault(); verAvisos(); abrir('avisos') } else if (id === 'pedir') { e.preventDefault(); abrir('pedir') } }
    addEventListener('ir', ir); return () => removeEventListener('ir', ir)
  }, [])
  return <><Capa abierta={ve === 'avisos'} cerrar={cerrar} lado={lado} nombre="Avisos" clase="cl-capa"><Avisos cerrar={cerrar} /></Capa>
    <Capa abierta={ve === 'pedir'} cerrar={cerrar} lado={lado} nombre="Pedir servicio" clase="cl-capa"><Pedir key={`${s.id}${ve === 'pedir'}`} cerrar={cerrar} /></Capa></>
}
function Avisos({ cerrar }: { cerrar: () => void }) {
  const { avisar, sistema: s, ir: navegar } = usar(), abre = (id: string) => { const de = sistemaDelAviso(id); if (de) { cerrar(); abreAlerta(de, id) } }, L = avisosAbiertos(), [va, ir] = useState<string | null>(null)
  const pide = async (id: string) => { const s = SISTEMAS.find((q) => q.id === sistemaDelAviso(id)); if (!s) return; ir(id); const mal = await pedirRevision(s); ir(null); avisar(mal ?? 'Revisión pedida') }
  return <div className="cl-h"><div className="fila entre"><h2 className="titular">Avisos</h2>{!mirando && <BotonIcono n="ajustes" nombre="Qué me avisa" chico onClick={() => { cerrar(); navegar({ id: 'misavisos' }) }} />}</div>{L.length ? <div className="bloque">{L.map((a) => <div key={a.id} className={`celda cl-av ${a.mal ? 'mal' : ''}`}><Icono n={a.icono} /><div className="crece"><button type="button" className="cl-av-b" onClick={() => abre(a.id)}><b className="subtitulo">{a.titulo}</b>{a.detalle && <span className="etiqueta">{a.detalle}</span>}<small className="mini tinta2">{SISTEMAS.length > 1 && a.sistema ? `${a.sistema}. ` : ''}{a.cuando}</small></button>{a.pedir && <button type="button" className="bt chico" disabled={va === a.id} onClick={() => void pide(a.id)}>Pedir revisión</button>}</div></div>)}</div> : <div className="bloque"><div className="celda cl-nada"><Icono n="hecho" t={36} /><b className="subtitulo">Todo bien</b></div></div>}{s.id && !s.sinLink && <><h3 className="subtitulo cl-hh">{SISTEMAS.length > 1 ? `Lo que ha pasado en ${s.nombre}` : 'Lo que ha pasado'}</h3><Historia key={s.id} sistema={s.id} /></>}</div>
}
const PIDE = [['problema', 'alerta', 'Una falla'], ['mantenimiento', 'llave', 'Mantenimiento'], ['expansion', 'panel', 'Ampliar'], ['otro', 'ayuda', 'Otra cosa']] as const satisfies readonly (readonly [string, NombreIcono, string])[]
function Pedir({ cerrar }: { cerrar: () => void }) {
  const { sistema: s, avisar } = usar(), [que, elegir] = useState<(typeof PIDE)[number][0]>('problema'), [t, poner] = useState(''), [mal, fallar] = useState<string | null>(null), [va, ir] = useState(false), falta = que === 'otro' && t.trim().length < 3
  const manda = async (e: FormEvent) => { e.preventDefault(); if (va || falta) return; ir(true); fallar(null); const m = await pedirServicio(s, que, t.trim()); ir(false); if (m) fallar(m); else { cerrar(); avisar('Pedido. La oficina te contacta') } }
  return <form className="cl-h vi-hoja" onSubmit={(e) => void manda(e)}><h2 className="titular">Pedir servicio</h2>
    <div className="pide-q" role="radiogroup" aria-label="Qué necesitas">{PIDE.map(([id, n, d]) => <button type="button" key={id} role="radio" aria-checked={que === id} onClick={() => elegir(id)}><Icono n={n} t={22} />{d}</button>)}</div>
    <label className="cl-c"><span>Cuéntanos{que === 'otro' ? '' : ', si quieres'}</span><textarea className="vi-in" value={t} maxLength={1000} onChange={(e) => poner(e.target.value)} /></label>
    {mal && <p className="etiqueta" role="alert" style={{ color: 'var(--falla)' }}>{mal}</p>}
    <div className="vi-hb"><button type="button" className="bt tono" onClick={cerrar}>Cancelar</button><button type="submit" className="bt en-sol crece" disabled={va || falta}>Pedir</button></div></form>
}
