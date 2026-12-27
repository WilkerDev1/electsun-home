/** Las garantías anotadas a mano en un equipo: de qué, hasta cuándo y quién la da. */
import { useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { usarQuieto } from '../../contexto'
import { anotarGarantias, deLaCasa, fechaCorta, garantiasDeEquipos, masAnios, type GarantiaE } from '../../datos/ficha-acciones.ts'
import { puestosDe, type Puesto } from '../../datos/ficha.ts'
import type { Item } from '../../datos/flota.ts'
import { Icono } from '../../iconos'
import { BotonIcono } from '../../ui/base'
import { Capa } from '../../ui/Navegacion'

const nombreDe = (p: Puesto) => `${p.e.cantidad > 1 ? `${p.e.cantidad} × ` : ''}${p.id === 'link' || p.id === 'medidor' ? p.e.nombre : p.e.modelo}`
/** Con dos modelos de panel hay dos puestos con el mismo `id`: lo que distingue a cada uno son sus equipos. */
const es = (p: Puesto, ids: readonly string[]) => p.ids!.some((i) => ids.includes(i))
const editables = (x: Item) => (deLaCasa() ? puestosDe(x).filter((p) => p.ids?.length) : [])

/** `de`: los equipos de un puesto. Sin él, primero se elige. */
export function BotonGarantias({ x, de }: { x: Item; de?: readonly string[] }) {
  const { ancha } = usarQuieto(), [abre, abrir] = useState(false), cerrar = () => abrir(false)
  const P = editables(x), uno = de && P.find((p) => es(p, de)); if (!P.length || (de && !uno)) return null
  const hay = uno ? Number.isFinite(uno.garantia.dias) : false
  return <><div className="celda eq-pie"><button type="button" className="bt chico tono" onClick={() => abrir(true)}><Icono n="escudo" t={18} />{de ? (hay ? 'Corregir garantía' : 'Anotar garantía') : 'Garantías'}</button></div>
    {createPortal(<Capa abierta={abre} cerrar={cerrar} lado={ancha ? 'der' : 'abajo'} nombre="Garantías" clase="cl-capa" entera>{abre && <Hoja x={x} de={de} cerrar={cerrar} />}</Capa>, document.body)}</>
}

function Hoja({ x, de, cerrar }: { x: Item; de?: readonly string[]; cerrar: () => void }) {
  const P = editables(x), [cual, elegir] = useState<readonly string[] | null>(de ?? (P.length === 1 ? P[0]!.ids! : null)), p = cual ? P.find((q) => es(q, cual)) : undefined
  if (p) return <Editar key={cual![0]} x={x} p={p} cerrar={cerrar} volver={de || P.length === 1 ? undefined : () => elegir(null)} />
  return <div className="cl-h vi-hoja"><h2 className="titular">Garantías</h2><div className="tec-l">{P.map((q, i) => { const G = garantiasDeEquipos(x.id, q.ids!)[0]?.garantias ?? []; return <button type="button" key={`${q.id}${i}`} className="ac-f" onClick={() => elegir(q.ids!)}><Icono n="escudo" t={20} /><span className="crece"><b>{nombreDe(q)}</b><small className="tinta2">{G.length ? G.map((g) => `${g.concepto}, ${fechaCorta(g.vence)}`).join('. ') : '—'}</small></span><Icono n="derecha" t={18} /></button> })}</div></div>
}

type Fila = GarantiaE & { k: number }
const ANIOS = [1, 2, 5, 10, 25]

function Editar({ x, p, cerrar, volver }: { x: Item; p: Puesto; cerrar: () => void; volver?: () => void }) {
  const { avisar } = usarQuieto(), G = garantiasDeEquipos(x.id, p.ids!), primera = G[0]
  const distintas = new Set(G.map((e) => JSON.stringify(e.garantias))).size > 1
  const [L, poner] = useState<Fila[]>(() => { const g = primera?.garantias ?? []; return g.length ? g.map((q, k) => ({ ...q, k })) : [{ k: 0, concepto: 'Equipo', vence: '', condiciones: null, da: null }] })
  const [va, ir] = useState(false), [mal, fallar] = useState<string | null>(null), [tocado, tocar] = useState(false)
  const cambia = (k: number, q: Partial<GarantiaE>) => { tocar(true); fallar(null); poner((a) => a.map((f) => (f.k === k ? { ...f, ...q } : f))) }
  const falta = L.some((f) => f.concepto.trim().length < 2 || !f.vence || f.da?.trim().length === 1)
  const manda = async (e: FormEvent) => { e.preventDefault(); if (va || falta || !tocado) return; ir(true); fallar(null); const r = await anotarGarantias(x.id, p.ids!, L.map(({ k: _k, ...g }) => g)); ir(false); if (r) return fallar(r); cerrar(); avisar('Garantía anotada') }
  return <form className="cl-h vi-hoja gar-h" onSubmit={(e) => void manda(e)}><div className="fila">{volver && <BotonIcono n="izquierda" nombre="Otro equipo" chico claro onClick={volver} />}<div className="crece"><h2 className="titular">Garantía</h2><p className="etiqueta tinta2">{nombreDe(p)}</p></div></div>
    {G.length > 1 && <p className="etiqueta tinta2">{distintas ? `Los ${G.length} no dicen lo mismo: al guardar quedan como aquí.` : `Se anota en los ${G.length}.`}</p>}
    {L.map((f) => <fieldset key={f.k} className="gar-f"><div className="fila"><label className="cl-c crece"><span>De qué</span><input className="vi-in" value={f.concepto} maxLength={80} onChange={(e) => cambia(f.k, { concepto: e.target.value })} /></label><BotonIcono n="cerrar" nombre={`Quitar la garantía de ${f.concepto || 'sin nombre'}`} chico claro onClick={() => { tocar(true); poner((a) => a.filter((q) => q.k !== f.k)) }} /></div>
      <label className="cl-c"><span>Hasta cuándo</span><input className="vi-in" type="date" value={f.vence} min="2000-01-01" max="2100-12-31" onChange={(e) => cambia(f.k, { vence: e.target.value })} /></label>
      <div className="ad-chips" role="group" aria-label={primera?.instalado ? 'Años desde que se instaló' : 'Años desde hoy'}>{ANIOS.map((n) => <button type="button" key={n} aria-pressed={f.vence === masAnios(primera?.instalado ?? null, n)} onClick={() => cambia(f.k, { vence: masAnios(primera?.instalado ?? null, n) })}>{n === 1 ? '1 año' : `${n} años`}</button>)}<small className="tinta2">{primera?.instalado ? 'desde que se instaló' : 'desde hoy'}</small></div>
      <label className="cl-c"><span>Quién la da</span><input className="vi-in" value={f.da ?? ''} maxLength={80} placeholder="—" onChange={(e) => cambia(f.k, { da: e.target.value || null })} /></label>
      <label className="cl-c"><span>Condiciones</span><input className="vi-in" value={f.condiciones ?? ''} maxLength={300} placeholder="—" onChange={(e) => cambia(f.k, { condiciones: e.target.value || null })} /></label></fieldset>)}
    {L.length < 6 && <button type="button" className="bt chico tono doc-q" onClick={() => { tocar(true); poner((a) => [...a, { k: Math.max(-1, ...a.map((q) => q.k)) + 1, concepto: a.length ? '' : 'Equipo', vence: '', condiciones: null, da: null }]) }}><Icono n="mas" t={18} />{L.length ? 'Otra' : 'Anotar una'}</button>}
    {mal && <p className="etiqueta mal-t" role="alert">{mal}</p>}
    <div className="vi-hb"><button type="button" className="bt tono" onClick={cerrar}>Cancelar</button><button type="submit" className="bt en-sol crece" disabled={va || falta || !tocado}>{va ? 'Guardando' : 'Guardar'}</button></div></form>
}
