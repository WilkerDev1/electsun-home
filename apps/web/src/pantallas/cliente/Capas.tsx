/** Lo que se abre encima del inicio del cliente: los avisos y anotar el dinero. También pedir servicio. */
import { useEffect, useState, type FormEvent } from 'react'
import { usar } from '../../contexto'
import { verAvisos } from '../../datos/app.ts'
import { anotarDinero, avisosAbiertos, dineroDe, pedirRevision, pedirServicio, sistemaDelAviso } from '../../datos/hogar.ts'
import { SISTEMAS } from '../../datos/sistemas.ts'
import { Icono, type NombreIcono } from '../../iconos'
import { Capa } from '../../ui/Navegacion'

export function Capas() {
  const { ancha, sistema: s } = usar(), [ve, abrir] = useState<'avisos' | 'pedir' | 'tarifa' | 'costo' | null>(null), [ultima, guarda] = useState(ve), cerrar = () => abrir(null), lado = ancha ? 'der' as const : 'abajo' as const
  if (ve && ve !== ultima) guarda(ve)
  useEffect(() => {
    const ir = (e: Event) => { const id = (e as CustomEvent<string>).detail; if (id === 'avisos') { e.preventDefault(); verAvisos(); abrir('avisos') } else if (id === 'pedir') { e.preventDefault(); abrir('pedir') } }, anota = (e: Event) => abrir((e as CustomEvent<'tarifa' | 'costo'>).detail)
    addEventListener('ir', ir); addEventListener('anotar-dinero', anota); return () => { removeEventListener('ir', ir); removeEventListener('anotar-dinero', anota) }
  }, [])
  return <><Capa abierta={ve === 'avisos'} cerrar={cerrar} lado={lado} nombre="Avisos" clase="cl-capa"><Avisos /></Capa>
    <Capa abierta={ve === 'pedir'} cerrar={cerrar} lado={lado} nombre="Pedir servicio" clase="cl-capa"><Pedir key={`${s.id}${ve === 'pedir'}`} cerrar={cerrar} /></Capa>
    <Capa abierta={ve === 'tarifa' || ve === 'costo'} cerrar={cerrar} lado={lado} nombre="Anotar" clase="cl-capa"><Dinero key={`${s.id}${ultima}`} que={ultima === 'costo' ? 'costo' : 'tarifa'} cerrar={cerrar} /></Capa></>
}
function Avisos() {
  const { avisar } = usar(), L = avisosAbiertos(), [va, ir] = useState<string | null>(null)
  const pide = async (id: string) => { const s = SISTEMAS.find((q) => q.id === sistemaDelAviso(id)); if (!s) return; ir(id); const mal = await pedirRevision(s); ir(null); avisar(mal ?? 'Revisión pedida') }
  return <div className="cl-h"><h2 className="titular">Avisos</h2>{L.length ? <div className="bloque">{L.map((a) => <div key={a.id} className={`celda cl-av ${a.mal ? 'mal' : ''}`}><Icono n={a.icono} /><div className="crece"><b className="subtitulo">{a.titulo}</b>{a.detalle && <p className="etiqueta">{a.detalle}</p>}<small className="mini tinta2">{SISTEMAS.length > 1 && a.sistema ? `${a.sistema}. ` : ''}{a.cuando}</small>{a.pedir && <button type="button" className="bt chico" disabled={va === a.id} onClick={() => void pide(a.id)}>Pedir revisión</button>}</div></div>)}</div> : <div className="bloque"><div className="celda cl-nada"><Icono n="hecho" t={36} /><b className="subtitulo">Todo bien</b></div></div>}</div>
}
const PIDE = [['problema', 'alerta', 'Algo falla'], ['mantenimiento', 'llave', 'Mantenimiento'], ['expansion', 'panel', 'Ampliar'], ['otro', 'ayuda', 'Otra cosa']] as const satisfies readonly (readonly [string, NombreIcono, string])[]
function Pedir({ cerrar }: { cerrar: () => void }) {
  const { sistema: s, avisar } = usar(), [que, elegir] = useState<(typeof PIDE)[number][0]>('problema'), [t, poner] = useState(''), [mal, fallar] = useState<string | null>(null), [va, ir] = useState(false), falta = que === 'otro' && t.trim().length < 3
  const manda = async (e: FormEvent) => { e.preventDefault(); if (va || falta) return; ir(true); fallar(null); const m = await pedirServicio(s, que, t.trim()); ir(false); if (m) fallar(m); else { cerrar(); avisar('Pedido. La oficina te contacta') } }
  return <form className="cl-h vi-hoja" onSubmit={(e) => void manda(e)}><h2 className="titular">Pedir servicio</h2>
    <div className="pide-q" role="radiogroup" aria-label="Qué necesitas">{PIDE.map(([id, n, d]) => <button type="button" key={id} role="radio" aria-checked={que === id} onClick={() => elegir(id)}><Icono n={n} t={22} />{d}</button>)}</div>
    <label className="cl-c"><span>Cuéntanos{que === 'otro' ? '' : ', si quieres'}</span><textarea className="vi-in" value={t} maxLength={1000} onChange={(e) => poner(e.target.value)} /></label>
    {mal && <p className="etiqueta" role="alert" style={{ color: 'var(--falla)' }}>{mal}</p>}
    <div className="vi-hb"><button type="button" className="bt tono" onClick={cerrar}>Cancelar</button><button type="submit" className="bt en-sol crece" disabled={va || falta}>Pedir</button></div></form>
}
/** «11,50» y «11.50» son lo mismo; «1,180,000» también es un número. */
const cifra = (t: string) => { const q = t.replace(/[^\d.,]/g, ''), n = +(/,\d{1,2}$/.test(q) ? q.replace(/\./g, '').replace(',', '.') : q.replace(/,/g, '')); return Number.isFinite(n) && n > 0 ? n : null }
function Dinero({ que, cerrar }: { que: 'tarifa' | 'costo'; cerrar: () => void }) {
  const { sistema: s, avisar } = usar(), [ya] = useState(() => dineroDe(s)), [v, poner] = useState(() => { const q = que === 'tarifa' ? ya.tarifa : ya.costo; return q === null ? '' : que === 'tarifa' ? q.toFixed(2) : q.toLocaleString('en-US') }), [nota, anotar] = useState(ya.nota), [mal, fallar] = useState<string | null>(null), [va, ir] = useState(false), n = cifra(v), alta = n !== null && n > (que === 'tarifa' ? 1000 : 1e9)
  const manda = async (e: FormEvent) => { e.preventDefault(); if (n === null || alta || va) return; ir(true); fallar(null); const m = await anotarDinero(s, que === 'tarifa' ? { tarifa: n, nota } : { costo: n }); ir(false); if (m) fallar(m); else { cerrar(); avisar('Anotado') } }
  return <form className="cl-h vi-hoja" onSubmit={(e) => void manda(e)}><h2 className="titular">{que === 'tarifa' ? 'Lo que pagas por kWh' : 'Lo que costó tu sistema'}</h2>
    <label className="cl-c"><span>RD$</span><input className="vi-in" inputMode="decimal" autoComplete="off" value={v} onChange={(e) => poner(e.target.value)} placeholder={que === 'tarifa' ? '11.50' : '800,000'} aria-label={que === 'tarifa' ? 'Pesos por kWh' : 'Costo en pesos'} /></label>
    {que === 'tarifa' && <label className="cl-c"><span>De dónde sale</span><input className="vi-in" value={nota} maxLength={160} onChange={(e) => anotar(e.target.value)} placeholder="Factura de noviembre" /></label>}
    {(mal || alta) && <p className="etiqueta" role="alert" style={{ color: 'var(--falla)' }}>{mal ?? 'Es demasiado. Revisa la cifra.'}</p>}
    <div className="vi-hb"><button type="button" className="bt tono" onClick={cerrar}>Cancelar</button><button type="submit" className="bt en-sol crece" disabled={n === null || alta || va}>Guardar</button></div></form>
}
