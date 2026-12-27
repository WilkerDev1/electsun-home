/** La cuota del plan, para quien la paga: si se apunta sola, cuándo toca la próxima y, si puede, pararlo. Sin cuota no sale nada. */
import { segunFalla } from '../../datos/app.ts'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { usar } from '../../contexto'
import { elDia } from '../../datos/papeles.ts'
import { miCuotaDe, paraCobros, type MiCuotaC } from '../../datos/plan.ts'
import { Icono } from '../../iconos'
import { Capa } from '../../ui/Navegacion'
import { useSenal } from '../visita/almacen.ts'

const dice = (q: MiCuotaC) => (q.automatica ? `La cuota se apunta sola, como pendiente: no se te saca dinero${q.proximo === null ? '' : `. La próxima, ${elDia(q.proximo)}`}` : q.parado !== null ? `Paraste los cobros automáticos ${elDia(q.parado)}` : 'La cuota la apunta la oficina')

export function MiCuota({ suelta }: { suelta?: boolean }) {
  const { sistema: s, ancha, avisar } = usar(), { senal } = useSenal(), [pide, abrir] = useState(false), [va, ir] = useState(false), q = miCuotaDe(s.id)
  if (!q) return null
  const para = async () => { ir(true); const mal = await paraCobros(s.id); ir(false); abrir(false); avisar(mal ?? 'Parados los cobros automáticos') }
  const celda = <div className="celda pp-cu"><p className="etiqueta">{dice(q)}</p>
    {q.automatica && q.cancelable === 'no' && <p className="etiqueta tinta2">No se puede parar{q.hasta === null ? '' : ` hasta ${elDia(q.hasta)}`}{q.motivo && `. ${q.motivo}`}</p>}
    {q.automatica && q.cancelable === 'sin_anotar' && <p className="etiqueta tinta2">Para pararlo, habla con la oficina</p>}
    {q.puedeParar && <button type="button" className="bt chico tono" disabled={!senal} onClick={() => abrir(true)}><Icono n="cerrar" t={18} />{senal ? 'Parar los cobros automáticos' : segunFalla('Sin conexión')}</button>}</div>
  return <>{suelta ? <div className="bloque">{celda}</div> : celda}
    {createPortal(<Capa abierta={pide} cerrar={() => abrir(false)} lado={ancha ? 'der' : 'abajo'} entera nombre="Parar los cobros automáticos" clase="dn-capa">{pide && <div className="dn-hoja"><h2 className="titular">¿Parar los cobros automáticos?</h2><p className="tinta2">No cancela tu plan ni borra lo que ya está apuntado. Desde el próximo período ya no se apunta solo.</p><button type="button" className="bt" aria-busy={va} disabled={va} onClick={() => void para()}>Sí, pararlos</button><button type="button" className="bt tono" onClick={() => abrir(false)}>Volver</button></div>}</Capa>, document.body)}</>
}
