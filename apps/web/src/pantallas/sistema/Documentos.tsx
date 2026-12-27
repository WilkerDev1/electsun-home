/** Los papeles del sistema en su ficha: subirlos, decir quién los ve, corregirlos, abrirlos y quitarlos. */
import { segunFalla } from '../../datos/app.ts'
import { useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { usarQuieto } from '../../contexto'
import { corregirDocumento, deLaCasa, documentosFicha, elegidoDe, elige, escribeElegido, loVeElCliente, opcionesVe, oyeElegidos, quitarDocumento, sube, suelta, TIPOS_DOC, type DocFicha, type TipoDoc, type VeDoc } from '../../datos/ficha-acciones.ts'
import type { Item } from '../../datos/flota.ts'
import { NOMBRE_DOC, pesa } from '../../datos/papeles.ts'
import { Icono } from '../../iconos'
import { BotonIcono, Carga } from '../../ui/base'
import { Capa } from '../../ui/Navegacion'

/** `informes`: las filas que no son archivos, como el informe de cada visita. Van detrás. */
export function Documentos({ x, informes, hayInformes }: { x: Item; informes: ReactNode; hayInformes: boolean }) {
  const { ancha } = usarQuieto(), { L, falta } = documentosFicha(x.id), e = useSyncExternalStore(oyeElegidos, () => elegidoDe(x.id)), [abre, abrir] = useState<'nuevo' | string | null>(null), campo = useRef<HTMLInputElement>(null), puede = deLaCasa()
  const cerrar = () => abrir(null), d = L?.find((q) => q.id === abre) ?? null, nuevo = abre === 'nuevo' && !!e
  return <div className="celda serv-l"><div className="cabeza"><h3>Documentos</h3>{puede && <BotonIcono n="mas" nombre="Subir un documento" chico claro onClick={() => (e ? abrir('nuevo') : campo.current?.click())} />}</div>
    {puede && <input ref={campo} type="file" accept="application/pdf,image/*" hidden onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (f) { elige(x.id, f); abrir('nuevo') } }} />}
    {e && !nuevo && <button type="button" className="serv-f" onClick={() => abrir('nuevo')}><span className="doc-i"><Icono n={e.subiendo ? 'salida' : 'alerta'} t={20} /></span><span className="crece"><b>{e.nombre || e.archivo.name}</b><small className={e.subiendo ? 'tinta2' : 'mal-t'}>{e.subiendo ? 'Subiendo' : 'Sin subir'}</small></span><Icono n="derecha" t={18} /></button>}
    {L?.map((q) => <div key={q.id} className="serv-f doc-f"><a className="doc-a" href={q.abre} target="_blank" rel="noopener" data-foto={q.foto || undefined}><span className="doc-i"><Icono n={q.foto ? 'foto' : 'documento'} t={20} /></span><span className="crece"><b>{q.nombre}</b><small className="tinta2">{NOMBRE_DOC[q.tipo]}, {q.hace}<span className="doc-v" title={loVeElCliente(q.ve) ? 'El cliente lo ve' : 'El cliente no lo ve'}><Icono n={loVeElCliente(q.ve) ? 'ojo' : 'ojono'} t={14} /><span className="oculto">{loVeElCliente(q.ve) ? 'El cliente lo ve' : 'El cliente no lo ve'}</span></span></small></span></a>
      {q.editable && <BotonIcono n="ajustes" nombre={`Corregir ${q.nombre}`} chico claro onClick={() => abrir(q.id)} />}</div>)}
    {informes}
    {!L && <p className="vacia">{falta === 'cargando' ? <Carga t={28} /> : falta === 'sinred' ? segunFalla('Hace falta señal') : 'No se pudo cargar'}</p>}
    {L && !L.length && !hayInformes && !e && <p className="vacia"><Icono n="documento" t={22} />Ninguno todavía</p>}
    {createPortal(<Capa abierta={nuevo || !!d} cerrar={cerrar} lado={ancha ? 'der' : 'abajo'} nombre={nuevo ? 'Subir un documento' : 'Corregir un documento'} clase="cl-capa" entera>{nuevo ? <Nuevo x={x} cerrar={cerrar} /> : d ? <Corregir key={d.id} x={x} d={d} cerrar={cerrar} /> : null}</Capa>, document.body)}</div>
}

function Datos({ nombre, tipo, ve, poner, apagado }: { nombre: string; tipo: TipoDoc; ve: VeDoc | null; poner: (p: { nombre?: string; tipo?: TipoDoc; ve?: VeDoc }) => void; apagado: boolean }) {
  return <fieldset className="doc-campos" disabled={apagado}><label className="cl-c"><span>Nombre</span><input className="vi-in" value={nombre} maxLength={120} onChange={(e) => poner({ nombre: e.target.value })} /></label>
    <div className="cl-c"><span>Qué es</span><div className="ad-chips" role="radiogroup" aria-label="Qué es">{TIPOS_DOC.map((t) => <button type="button" key={t} role="radio" aria-checked={tipo === t} aria-pressed={tipo === t} onClick={() => poner({ tipo: t })}>{NOMBRE_DOC[t]}</button>)}</div></div>
    <div className="cl-c"><span>Quién lo ve</span><div className="ad-chips" role="radiogroup" aria-label="Quién lo ve">{opcionesVe().map(([k, t]) => <button type="button" key={k} role="radio" aria-checked={ve === k} aria-pressed={ve === k} onClick={() => poner({ ve: k })}>{t}</button>)}</div></div></fieldset>
}

/** Lo elegido no vive en la hoja: se puede cerrar, o quedarse sin señal, y sigue ahí. */
function Nuevo({ x, cerrar }: { x: Item; cerrar: () => void }) {
  const { avisar } = usarQuieto(), e = useSyncExternalStore(oyeElegidos, () => elegidoDe(x.id)); if (!e) return null
  const falta = !e.nombre.trim() || !e.ve
  const manda = async (ev: FormEvent) => { ev.preventDefault(); if (falta || e.subiendo) return; if (await sube(x.id)) { cerrar(); avisar('Documento subido') } }
  return <form className="cl-h vi-hoja doc-h" onSubmit={(ev) => void manda(ev)}><div><h2 className="titular">Subir un documento</h2><p className="etiqueta tinta2 doc-arch">{e.archivo.name}, {pesa(e.archivo.size)}</p></div>
    <Datos nombre={e.nombre} tipo={e.tipo} ve={e.ve} apagado={e.subiendo} poner={(p) => escribeElegido(x.id, p)} />
    {e.fallo && <p className="etiqueta mal-t" role="alert">{e.fallo}</p>}
    <div className="vi-hb"><button type="button" className="bt tono" disabled={e.subiendo} onClick={() => { suelta(x.id); cerrar() }}>Descartar</button><button type="submit" className="bt en-sol crece" disabled={falta || e.subiendo}>{e.subiendo ? 'Subiendo' : e.fallo ? 'Reintentar' : 'Subir'}</button></div></form>
}

function Corregir({ x, d, cerrar }: { x: Item; d: DocFicha; cerrar: () => void }) {
  const { avisar } = usarQuieto(), [suyo, poner] = useState<{ nombre?: string; tipo?: TipoDoc; ve?: VeDoc }>({}), [va, ir] = useState(false), [mal, fallar] = useState<string | null>(null), [quita, quitar] = useState(false)
  // Lo que no se tocó sigue a lo que llegue del servidor: si otro lo cambió mientras la hoja estaba abierta, no se le pisa.
  const q = { nombre: d.nombre, tipo: d.tipo, ve: d.ve, ...suyo }, opciones = opcionesVe(), cambios = { ...(q.nombre.trim() !== d.nombre && { nombre: q.nombre.trim() }), ...(q.tipo !== d.tipo && { tipo: q.tipo }), ...(q.ve !== d.ve && { ve: q.ve }) }
  const hecho = async (p: Promise<string | null>, dice: string) => { ir(true); fallar(null); const r = await p; ir(false); if (r) fallar(r); else { cerrar(); avisar(dice) } }
  const guarda = (ev: FormEvent) => { ev.preventDefault(); if (va || !q.nombre.trim()) return; if (!Object.keys(cambios).length) return cerrar(); void hecho(corregirDocumento(x.id, d.id, cambios), 'Guardado') }
  return <form className="cl-h vi-hoja doc-h" onSubmit={guarda}><div><h2 className="titular">Documento</h2><p className="etiqueta tinta2 doc-arch">{d.foto ? 'Foto' : 'PDF'}, {pesa(d.bytes)}{d.por ? `, lo subió ${d.por}` : ''}</p></div>
    <Datos nombre={q.nombre} tipo={q.tipo} ve={opciones.some(([k]) => k === q.ve) ? q.ve : null} apagado={va} poner={(p) => poner((a) => ({ ...a, ...p }))} />
    {mal && <p className="etiqueta mal-t" role="alert">{mal}</p>}
    {quita ? <div className="doc-quita" role="group" aria-label="Quitar el documento"><p className="etiqueta">Se quita para todos y no vuelve.</p><div className="fila"><button type="button" className="bt chico tono" onClick={() => quitar(false)}>No</button><button type="button" className="bt chico rojo" disabled={va} onClick={() => void hecho(quitarDocumento(x.id, d.id), 'Documento quitado')}>Sí, quitarlo</button></div></div>
      : <button type="button" className="bt chico tono doc-q" onClick={() => quitar(true)}><Icono n="cerrar" t={18} />Quitar</button>}
    <div className="vi-hb"><button type="button" className="bt tono" onClick={cerrar}>Cancelar</button><button type="submit" className="bt en-sol crece" disabled={va || !q.nombre.trim()}>{va ? 'Guardando' : 'Guardar'}</button></div></form>
}
