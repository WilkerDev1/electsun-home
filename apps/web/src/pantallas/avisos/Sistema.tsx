/** Qué me llega de un sistema, por qué, y cambiarlo sin salir de donde se está. */
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { usar } from '../../contexto'
import { avisosDeSistema, type MisAvisos } from '../../datos/avisos.ts'
import { Icono } from '../../iconos'
import { BotonIcono, Carga } from '../../ui/base'
import { Capa } from '../../ui/Navegacion'
import { NIVEL } from '../../ui/avisos.ts'
import { EditaRegla, Llave, useAvisos, useGuarda } from './comun'

/** De dónde sale, y a dónde se va a cambiarlo. Varios grupos: manda el que más avisa en cada tema. */
function Porque({ A, id, ir }: { A: MisAvisos; id: string; ir: (a: string) => void }) {
  const d = avisosDeSistema(id); if (!d || typeof d === 'string' || d.de === 'sistema') return null
  const de = d.de === 'grupo' ? d.grupos.map((g) => ({ id: g.id, t: `Por el grupo ${g.nombre}`, r: A.grupos.find((q) => q.id === g.id)?.regla })) : d.de === 'mios' ? [{ id: 'mios', t: 'Por ser de los míos', r: A.mios.regla }] : [{ id: 'general', t: 'Por lo general', r: A.general }]
  return <div className="avs-pq">{de.map((q) => <button type="button" key={q.id} className="ac-f" onClick={() => ir(q.id)}><span className="crece"><b>{q.t}</b>{q.r && <small className="tinta2">{NIVEL[q.r.nivel].t}</small>}</span><Icono n="derecha" t={18} /></button>)}</div>
}
/** `ir`: abrir la regla que manda. */
export function DeSistema({ s, ir, solo }: { s: { id: string; nombre: string }; ir: (regla: string) => void; /** El único que hay: sin reglas de otros a las que ir. */ solo?: boolean }) {
  const A = useAvisos(), g = useGuarda(), d = avisosDeSistema(s.id)
  if (typeof A === 'string' || typeof d === 'string') return <div className="cl-h avs-h"><h2 className="titular">{s.nombre}</h2><p className="etiqueta" role="alert">{typeof A === 'string' ? A : d as string}</p></div>
  if (!A || !d) return <div className="cl-h avs-h"><h2 className="titular">{s.nombre}</h2><Carga /></div>
  return <div className="cl-h avs-h"><h2 className="titular">{s.nombre}</h2>
    {!solo && <Llave n="casa" t="Es de los míos" sub={d.mio && d.propia ? 'Con nivel propio' : `Los míos: ${NIVEL[A.mios.regla.nivel].t}`} on={d.mio} al={() => g.mio(s, !d.mio)} />}
    {!solo && <Porque A={A} id={s.id} ir={ir} />}
    <h3 className="subtitulo avs-c">{d.propia ? 'Nivel propio' : 'Darle un nivel propio'}</h3>
    <EditaRegla key={`${d.de}${!!d.propia}`} A={A} regla={d.propia} antes={d.propia} modos={d.modos} noche={!!A.noche && d.noche} poner={(r, seguro) => g.sistema(s, r, d.propia, seguro)} />
    {d.propia && <button type="button" className="bt chico tono avs-q1" onClick={() => g.sistema(s, null, d.propia, false)}>Quitar el nivel propio</button>}</div>
}
/** La campana de una ficha. */
export function BotonAvisos({ s, chico, claro }: { s: { id: string; nombre: string }; chico?: boolean; claro?: boolean }) {
  const [abierta, abrir] = useState(false)
  if (!s.id) return null
  return <><BotonIcono n="campana" nombre="Qué me avisa" chico={chico} claro={claro} aria-haspopup="dialog" onClick={() => abrir(true)} /><HojaDeSistema s={s} abierta={abierta} cerrar={() => abrir(false)} /></>
}
export function HojaDeSistema({ s, abierta, cerrar }: { s: { id: string; nombre: string }; abierta: boolean; cerrar: () => void }) {
  const { ancha, ir } = usar()
  return createPortal(<Capa abierta={abierta} cerrar={cerrar} lado={ancha ? 'der' : 'abajo'} entera nombre={`Avisos de ${s.nombre}`} clase="cl-capa">{abierta && <DeSistema s={s} ir={(de) => { cerrar(); ir({ id: 'misavisos', de }) }} />}</Capa>, document.body)
}
