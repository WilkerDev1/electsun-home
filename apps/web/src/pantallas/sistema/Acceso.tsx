/** «Dar acceso»: el correo del cliente y su enlace para poner la clave, con copiar y WhatsApp. */
import { useRef, useState, type FormEvent } from 'react'
import { usarQuieto } from '../../contexto'
import { accesoDe, copia, correoVale, daAcceso, mandaEnlace, type Acceso, type Enlace } from '../../datos/acceso.ts'
import type { Item } from '../../datos/flota.ts'
import { Icono } from '../../iconos'
import { Capa } from '../../ui/Navegacion'

export function DarAcceso({ x }: { x: Item }) {
  const { ancha } = usarQuieto(), a = accesoDe(x), [abre, abrir] = useState(false), cerrar = () => abrir(false); if (!a) return null
  return <><button type="button" className="ac-f" disabled={!a.puede} onClick={() => abrir(true)}><Icono n={a.entra ? 'hecho' : 'personas'} t={20} /><span className="crece"><b>{a.entra ? 'Entra a la app' : 'Dar acceso a la app'}</b><small className="tinta2">{a.correo ?? 'Sin correo anotado'}</small></span>{a.puede && <Icono n="derecha" t={18} />}</button>
    <Capa abierta={abre} cerrar={cerrar} lado={ancha ? 'der' : 'abajo'} nombre="Dar acceso a la app" clase="cl-capa">{abre && <Hoja x={x} a={a} cerrar={cerrar} />}</Capa></>
}
/** El enlace solo existe mientras esta hoja está abierta. */
function Hoja({ x, a, cerrar }: { x: Item; a: Acceso; cerrar: () => void }) {
  const { avisar } = usarQuieto(), [correo, escribir] = useState(''), [q, poner] = useState<Enlace | null>(null), [mal, fallar] = useState<string | null>(null), [va, ir] = useState(false), [aMano, mostrar] = useState(false), campo = useRef<HTMLTextAreaElement>(null), falta = !a.correo && !q
  const pide = async (e: FormEvent) => { e.preventDefault(); if (va || (falta && !correoVale(correo))) return; ir(true); fallar(null); const r = await daAcceso(x, falta ? correo : undefined); ir(false); if (typeof r === 'string') fallar(r); else poner(r) }
  const copiar = async () => { if (await copia(q!.url)) return avisar('Enlace copiado'); mostrar(true); setTimeout(() => campo.current?.select(), 50) }
  return <form className="cl-h vi-hoja ac-h" onSubmit={(e) => void pide(e)}><h2 className="titular">{q ? 'Enlace listo' : a.entra ? 'Clave nueva' : 'Dar acceso a la app'}</h2>
    {falta ? <label className="cl-c"><span>Correo de {x.cliente || 'quien vive ahí'}</span><input className="vi-in" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false} value={correo} onChange={(e) => escribir(e.target.value)} /></label> : <p className="ac-q"><b>{x.cliente}</b><span className="tinta2">{a.correo ?? correo}</span></p>}
    {!q && <p className="etiqueta tinta2">{a.entra ? 'Ya puso su clave. Con un enlace nuevo la cambia; hasta entonces vale la de ahora.' : 'Con el enlace pone su clave. Se usa una sola vez, y al crear otro el anterior deja de valer.'}</p>}
    {q && <><p className="ac-v"><Icono n="reloj" t={20} />Vale hasta {/^(hoy|mañana)/.test(q.vence) ? '' : 'el '}{q.vence}. Se usa una vez</p>{aMano && <textarea ref={campo} className="vi-in ac-u" readOnly rows={3} value={q.url} aria-label="Enlace" onFocus={(e) => e.target.select()} />}</>}
    {mal && <p className="etiqueta" role="alert" style={{ color: 'var(--falla)' }}>{mal}</p>}
    <div className="vi-hb">{q ? <><button type="button" className="bt tono" onClick={() => void copiar()}><Icono n="documento" t={18} />Copiar</button><button type="button" className="bt en-sol crece" onClick={() => mandaEnlace(x, q)}>WhatsApp</button></> : <><button type="button" className="bt tono" onClick={cerrar}>Cancelar</button><button type="submit" className="bt en-sol crece" disabled={va || (falta && !correoVale(correo))}>{va ? 'Creando' : 'Crear enlace'}</button></>}</div></form>
}
