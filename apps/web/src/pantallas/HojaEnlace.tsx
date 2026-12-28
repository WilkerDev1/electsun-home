/** El enlace con el que alguien pone su clave: crearlo, copiarlo y mandarlo. Vale igual para un cliente que para alguien del equipo. */
import { useRef, useState, type FormEvent } from 'react'
import { usarQuieto } from '../contexto'
import { copia, correoVale, type Enlace } from '../datos/acceso.ts'
import { Icono } from '../iconos'

/** El enlace solo existe mientras esta hoja está abierta. */
export function HojaEnlace({ titulo, nota, luego = '', nombre, correo, pideCorreo = 'Correo', crear, whatsapp, cerrar }: {
  /** Mientras no hay enlace. */ titulo: string; nota: string
  /** Detrás de hasta cuándo vale. */ luego?: string
  nombre: string; /** Nulo: se pide aquí, y se le da a `crear`. */ correo: string | null; pideCorreo?: string
  /** Un texto: por qué no se pudo. */ crear: (correo?: string) => Promise<Enlace | string>
  /** La dirección que abre el mensaje ya escrito. */ whatsapp: (q: Enlace) => string; cerrar: () => void
}) {
  const { avisar } = usarQuieto(), [escrito, escribir] = useState(''), [q, poner] = useState<Enlace | null>(null), [mal, fallar] = useState<string | null>(null), [va, ir] = useState(false), [aMano, mostrar] = useState(false), campo = useRef<HTMLTextAreaElement>(null)
  const falta = !correo && !q, noVale = falta && !correoVale(escrito)
  const pide = async (e: FormEvent) => { e.preventDefault(); if (va || noVale) return; ir(true); fallar(null); const r = await crear(falta ? escrito : undefined); ir(false); if (typeof r === 'string') fallar(r); else poner(r) }
  const copiar = async () => { if (await copia(q!.url)) return avisar('Enlace copiado'); mostrar(true); setTimeout(() => campo.current?.select(), 50) }
  return <form className="cl-h vi-hoja ac-h" onSubmit={(e) => void pide(e)}><h2 className="titular">{q ? 'Enlace listo' : titulo}</h2>
    {falta ? <label className="cl-c"><span>{pideCorreo}</span><input className="vi-in" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false} value={escrito} onChange={(e) => escribir(e.target.value)} /></label> : <p className="ac-q"><b>{nombre}</b><span className="tinta2">{correo ?? escrito}</span></p>}
    {!q && <p className="etiqueta tinta2">{nota}</p>}
    {q && <><p className="ac-v"><Icono n="reloj" t={20} />Vale hasta {/^(hoy|mañana)/.test(q.vence) ? '' : 'el '}{q.vence}{luego}</p>{aMano && <textarea ref={campo} className="vi-in ac-u" readOnly rows={3} value={q.url} aria-label="Enlace" onFocus={(e) => e.target.select()} />}</>}
    {mal && <p className="etiqueta" role="alert" style={{ color: 'var(--falla)' }}>{mal}</p>}
    <div className="vi-hb">{q ? <><button type="button" className="bt tono" onClick={() => void copiar()}><Icono n="documento" t={18} />Copiar</button><a className="bt en-sol crece" href={whatsapp(q)} target="_blank" rel="noopener noreferrer">WhatsApp</a></>
      : <><button type="button" className="bt tono" onClick={cerrar}>Cancelar</button><button type="submit" className="bt en-sol crece" disabled={va || noVale}>{va ? 'Creando' : 'Crear enlace'}</button></>}</div></form>
}
