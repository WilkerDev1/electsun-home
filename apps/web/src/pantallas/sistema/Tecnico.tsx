/** Quién atiende el sistema. La oficina lo cambia, y antes de hacerlo se dice qué pasa con las visitas ya puestas. */
import { useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { usarQuieto } from '../../contexto'
import { cambiarTecnico, deLaCasa, deOficina, encargadoActual, tecnicosQueHay, visitasAlCambiar, type PasaV } from '../../datos/ficha-acciones.ts'
import type { Item } from '../../datos/flota.ts'
import { Icono } from '../../iconos'
import { Capa } from '../../ui/Navegacion'

export function TecnicoDelSistema({ x }: { x: Item }) {
  const { ancha } = usarQuieto(), a = encargadoActual(x.id), [abre, abrir] = useState(false), cerrar = () => abrir(false), puede = deOficina(); if (!a || !deLaCasa()) return null
  return <><button type="button" className="ac-f" disabled={!puede} onClick={() => abrir(true)}><Icono n="llave" t={20} /><span className="crece"><b>{a.nombre ?? 'Sin asignar'}</b><small className="tinta2">Técnico</small></span>{puede && <Icono n="derecha" t={18} />}</button>
    {createPortal(<Capa abierta={abre} cerrar={cerrar} lado={ancha ? 'der' : 'abajo'} nombre="Quién atiende este sistema" clase="cl-capa" entera>{abre && <Hoja x={x} cerrar={cerrar} />}</Capa>, document.body)}</>
}

const Visitas = ({ t, L }: { t: string; L: PasaV[] }) => <div className="tec-v"><p className="etiqueta"><b>{t}</b></p><ul>{L.map((v) => <li key={v.id}><b>{v.dia}</b><span className="crece">{v.que}</span><span className="tinta2">{v.de}</span></li>)}</ul></div>

function Hoja({ x, cerrar }: { x: Item; cerrar: () => void }) {
  const { avisar } = usarQuieto(), a = encargadoActual(x.id), [elegido, elegir] = useState<string | null>(a?.id ?? null), [va, ir] = useState(false), [mal, fallar] = useState<string | null>(null)
  const T = tecnicosQueHay(), nombre = T.find((t) => t.id === elegido)?.nombre, cambia = elegido !== (a?.id ?? null), V = visitasAlCambiar(x.id)
  const manda = async (e: FormEvent) => { e.preventDefault(); if (va || !cambia) return; ir(true); fallar(null); const r = await cambiarTecnico(x.id, elegido); ir(false); if (r) return fallar(r); cerrar(); avisar(nombre ? `Ahora lo atiende ${nombre}` : 'Se quedó sin técnico') }
  return <form className="cl-h vi-hoja" onSubmit={(e) => void manda(e)}><h2 className="titular">Técnico</h2>
    <div className="tec-l" role="radiogroup" aria-label="Técnico">{[...T, { id: null, nombre: 'Sin asignar', ini: '—' }].map((t) => <button type="button" key={t.id ?? 'nadie'} role="radio" aria-checked={elegido === t.id} className="ac-f" onClick={() => elegir(t.id)}><span className="tec-i" aria-hidden>{t.ini}</span><span className="crece"><b>{t.nombre}</b>{t.id === (a?.id ?? null) && <small className="tinta2">Ahora</small>}</span>{elegido === t.id && <Icono n="hecho" t={20} />}</button>)}</div>
    {cambia && <div className="tec-q" role="status">{V.pasan.length ? <><Visitas t={nombre ? `Pasan a ${nombre}, el mismo día` : 'Se quedan sin técnico'} L={V.pasan} />{nombre && <p className="etiqueta tinta2">Mira en la agenda que le quepan.</p>}</> : <p className="etiqueta tinta2">No tiene visitas por empezar.</p>}{V.empezadas.length > 0 && <Visitas t="Ya empezada, no cambia" L={V.empezadas} />}</div>}
    {mal && <p className="etiqueta mal-t" role="alert">{mal}</p>}
    <div className="vi-hb"><button type="button" className="bt tono" onClick={cerrar}>Cancelar</button><button type="submit" className="bt en-sol crece" disabled={va || !cambia}>{va ? 'Cambiando' : V.pasan.length ? `Cambiar y pasar ${V.pasan.length === 1 ? '1 visita' : `${V.pasan.length} visitas`}` : 'Cambiar'}</button></div></form>
}
