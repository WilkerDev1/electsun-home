/**
 * Una visita ya enviada, para volver a verla: el informe tal como lo recibe el cliente y, debajo, lo que se anotó y se midió.
 * Se abre desde cualquier sitio con `abreInforme`. Cada quien ve lo que la API le manda.
 */
import { useEffect, useState, useSyncExternalStore } from 'react'
import { usar } from '../../contexto'
import { useCerrada, type DatosCerrada } from '../../datos/cerrada.ts'
import { Icono } from '../../iconos'
import { BotonIcono, Carga } from '../../ui/base'
import { Capa } from '../../ui/Navegacion'
import { CotizarAveria } from '../admin/CotizarHoja'
import { Informe } from '../informe/Informe'
import { Foto, HOJA } from '../visita/Camara'
import { Trazos } from '../visita/dibujos'

let abierta: string | null = null; const oyen = new Set<() => void>()
const pon = (id: string | null) => { abierta = id; oyen.forEach((f) => f()) }
export const abreInforme = (visita: string) => pon(visita)

export function InformeCerrado() {
  const id = useSyncExternalStore((f) => { oyen.add(f); return () => { oyen.delete(f) } }, () => abierta), { ancha, ver } = usar(), cerrar = () => pon(null)
  // Al cambiar de pantalla no se queda abierto encima de la nueva.
  useEffect(() => cerrar, [ver.id, ver.de]) // eslint-disable-line
  return <Capa abierta={!!id} cerrar={cerrar} lado={ancha ? 'der' : 'abajo'} entera nombre="Informe de la visita" clase="cv-capa">{id && <Visita key={id} id={id} cerrar={cerrar} />}</Capa>
}

function Visita({ id, cerrar }: { id: string; cerrar: () => void }) {
  const c = useCerrada(id), d = c && 'd' in c ? c.d : null
  return <div className="cv">
    <header className="cv-t"><span className="crece"><h2 className="titular">{d?.sistema.nombre ?? 'Visita'}</h2></span>{d?.porValidar && <span className="pildora aviso">Por validar</span>}<BotonIcono n="cerrar" nombre="Cerrar el informe" onClick={cerrar} /></header>
    {!c ? <Carga /> : 'mal' in c ? <div className="bloque"><p className="celda" role="status">{c.mal}</p></div> : <Entera d={c.d} />}
  </div>
}

function Entera({ d }: { d: DatosCerrada }) {
  const [grande, agranda] = useState<string | null>(null), F = { item: d.informe.item, equipos: d.informe.equipos, ahora: 12 }
  const { papel } = usar()
  return <>
    {d.sinAnotado && <div className="bloque"><p className="celda cv-ojo" role="status">{d.sinAnotado}</p></div>}
    {papel === 'admin' && d.porCotizar.length > 0 && <section className="bloque"><div className="celda cv-s"><h3 className="subtitulo">Por atender</h3><ul className="cv-l">{d.porCotizar.map((h) => <li key={h.id}><span className="cv-i mal"><Icono n="alerta" t={16} /></span><b className="crece">{h.titulo}</b><CotizarAveria q={{ id: h.id, titulo: h.titulo, sistema: d.sistema.id }} antes={() => pon(null)} /></li>)}</ul></div></section>}
    <Informe d={d.informe} />
    {d.dicho.map((q, i) => <section className="bloque" key={i}><div className="celda cv-s"><h3 className="subtitulo">{!q.dicho ? 'Se da por hecho, nadie lo marcó' : q.quien ? `Al terminar, según ${q.quien === 'La oficina' ? 'la oficina' : q.quien}` : 'Al terminar'}</h3>
      {(q.resueltos.length > 0 || q.pendientes.length > 0) && <ul className="cv-l">{q.resueltos.map((m) => <li key={m.t}><span className="cv-i bien"><Icono n="hecho" t={16} /></span><span className="crece"><b>{m.t}</b><small>Resuelto</small></span></li>)}{q.pendientes.map((m) => <li key={m.t}><span className="cv-i mal"><Icono n="reloj" t={16} /></span><span className="crece"><b>{m.t}</b><small>Sin resolver{m.porque ? `: ${m.porque}` : ''}</small></span></li>)}</ul>}
      {q.nota && <p className="cv-p">{q.nota}</p>}</div></section>)}
    {d.sinHacer.length > 0 && <section className="bloque"><div className="celda cv-s"><h3 className="subtitulo">Sin hacer</h3><ul className="cv-l">{d.sinHacer.map((q, i) => <li key={i}><span className="cv-i"><Icono n="alerta" t={16} /></span><b>{q}</b></li>)}</ul></div></section>}
    {d.descartadas.length > 0 && <section className="bloque"><div className="celda cv-s"><h3 className="subtitulo">Descartadas</h3><ul className="cv-l">{d.descartadas.map((q) => <li key={q.k}><span className="cv-i"><Icono n="cerrar" t={16} /></span><span className="crece"><b>{q.t}</b><small>{q.porque}</small></span></li>)}</ul></div></section>}
    {d.notas.length > 0 && <section className="bloque"><div className="celda"><h3 className="subtitulo">Notas</h3></div>{d.notas.map((n) => <div className="celda cv-s" key={n.k}><small className="etiqueta tinta2">{n.t}</small>{n.texto && <p className="cv-p">{n.texto}</p>}{n.mano && <div className="cv-mano"><Trazos L={n.mano} {...HOJA} nombre={`Nota a mano: ${n.t}`} /></div>}</div>)}</section>}
    {d.fotos.length > 0 && <section className="bloque"><div className="celda cv-s"><h3 className="subtitulo">{d.fotos.length === 1 ? '1 foto' : `${d.fotos.length} fotos`}</h3><div className="cv-f">{d.fotos.map(({ t, f }) => <figure key={f.id} className={grande === f.id ? 'grande' : ''}><button type="button" onClick={() => agranda(grande === f.id ? null : f.id)} aria-expanded={grande === f.id} aria-label={`${grande === f.id ? 'Achicar' : 'Agrandar'}: ${t}`}><Foto f={f} d={F} alto={grande === f.id ? 300 : 112} crece={grande === f.id} /></button><figcaption>{t}{f.marcas?.length ? <span className="cv-marcada"> · marcada</span> : null}</figcaption></figure>)}</div></div></section>}
    {d.medido.length > 0 && <section className="bloque"><div className="celda"><h3 className="subtitulo">Lo anotado, paso a paso</h3></div>{d.medido.map((g) => <div className="celda cv-s" key={g.t}><small className="etiqueta tinta2">{g.t}</small><dl className="cv-d">{g.datos.map((q) => <div key={q.k} className={q.mal ? 'mal' : ''}><dt>{q.t}</dt><dd>{q.v ?? '—'}{q.mal && <span className="cv-fuera">, fuera de lo normal</span>}</dd>{q.nota && <dd className="cv-n">{q.nota}</dd>}</div>)}</dl></div>)}</section>}
    {d.aparte.length > 0 && <section className="bloque">{d.aparte.map((q) => <div className="celda cv-otra" key={q.id}><span className="crece"><b>También fue {q.tecnico ?? 'otro técnico'}</b></span>{q.seVe ? <button type="button" className="bt chico tono" onClick={() => abreInforme(q.id)}>Ver lo suyo</button> : <small className="tinta2">Sin enviar</small>}</div>)}</section>}
  </>
}
