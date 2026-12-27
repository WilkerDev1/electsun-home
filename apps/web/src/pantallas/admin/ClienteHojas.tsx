/** Las hojas de un cliente: anotarlo o corregirlo, y darle acceso a la app. */
import { useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import { usar } from '../../contexto'
import { copia, correoVale, mensajeDe } from '../../datos/acceso.ts'
import { fichaDeCliente, guardaCliente, invitaCliente, paraLlamar, type EntradaContacto, type Enlace, type FichaCliente } from '../../datos/clientes.ts'
import { Icono } from '../../iconos'
import { BotonIcono, Carga } from '../../ui/base'
import { Capa } from '../../ui/Navegacion'
import { rd, useNegocio } from './comun'

type Abierta = { que: 'cliente'; id: string | null; luego?: (id: string) => void } | { que: 'acceso'; id: string } | null
let abierta: Abierta = null; const oyen = new Set<() => void>()
const pon = (a: Abierta) => { abierta = a; oyen.forEach((f) => f()) }
/** `null`: un cliente nuevo. `luego`: a dónde se sigue; si no, a su ficha. */
export const abreCliente = (id: string | null, luego?: (id: string) => void) => pon({ que: 'cliente', id, luego })
export const abreAcceso = (id: string) => pon({ que: 'acceso', id })

export function HojasCliente() {
  const a = useSyncExternalStore((f) => { oyen.add(f); return () => { oyen.delete(f) } }, () => abierta), { ancha } = usar(), cerrar = () => pon(null)
  return <Capa abierta={!!a} cerrar={cerrar} lado={ancha ? 'der' : 'abajo'} entera nombre={a?.que === 'acceso' ? 'Acceso a la app' : 'Cliente'} clase="cl-capa">{a && <Cual key={a.que + a.id} a={a} cerrar={cerrar} />}</Capa>
}
function Cual({ a, cerrar }: { a: NonNullable<Abierta>; cerrar: () => void }) {
  const S = useNegocio(), F = a.id ? fichaDeCliente(a.id, S, rd) : null
  if (a.id && !F) return <div className="cl-h"><Carga /></div>
  return a.que === 'acceso' ? <Acceso F={F!} cerrar={cerrar} /> : <Datos F={F} cerrar={cerrar} luego={a.luego} />
}

const vacio = (): EntradaContacto => ({ nombre: '', que: '', telefono: '', correo: '', sistema: null })
const deFicha = (F: FichaCliente): EntradaContacto[] => F.contactos.map((c) => ({ id: c.id, nombre: c.nombre, que: c.que ?? '', telefono: c.telefono ?? '', correo: c.correo ?? '', sistema: c.sistema }))
function Datos({ F, cerrar, luego }: { F: FichaCliente | null; cerrar: () => void; luego?: (id: string) => void }) {
  const { ir, avisar } = usar(), [nombre, escribir] = useState(F?.nombre ?? ''), [C, poner] = useState<EntradaContacto[]>(() => (F ? deFicha(F) : [vacio()])), [va, mandando] = useState(false), [mal, fallar] = useState<string | null>(null), mismo = useRef(!F || F.contactos[0]!.nombre === F.nombre)
  const de = (i: number, k: keyof EntradaContacto, v: string) => poner((L) => L.map((c, j) => (j === i ? { ...c, [k]: v || (k === 'sistema' ? null : '') } : c)))
  // El contacto principal es el propio cliente mientras no se le ponga otro nombre.
  const vale = nombre.trim().length > 1 && C.every((c, i) => (i === 0 && !c.nombre.trim()) || c.nombre.trim().length > 1) && C.every((c) => !c.correo.trim() || correoVale(c.correo))
  const manda = async (e: FormEvent) => {
    e.preventDefault(); if (va || !vale) return; mandando(true); fallar(null)
    const L = C.map((c, i) => (i === 0 && (mismo.current || !c.nombre.trim()) ? { ...c, nombre } : c)), r = await guardaCliente(F?.id ?? null, nombre, L); mandando(false)
    if ('mal' in r) return fallar(r.mal)
    avisar(F ? 'Guardado' : 'Cliente anotado'); cerrar(); if (!F) (luego ?? ((id: string) => ir({ id: 'cliente', de: id })))(r.id)
  }
  const campo = (i: number, k: 'telefono' | 'correo' | 'que' | 'nombre', t: string, mas: object = {}) => <label className="cl-c"><span>{t}</span><input className="vi-in" value={C[i]![k]} onChange={(e) => { if (i === 0 && k === 'nombre') mismo.current = false; de(i, k, e.target.value) }} autoComplete="off" {...mas} /></label>
  return <form className="cl-h vi-hoja" onSubmit={(e) => void manda(e)}><h2 className="titular">{F ? 'Corregir cliente' : 'Cliente nuevo'}</h2>
    <label className="cl-c"><span>Nombre del cliente o de la empresa</span><input className="vi-in" autoCapitalize="words" value={nombre} autoFocus={!F} autoComplete="off" onChange={(e) => escribir(e.target.value)} /></label>
    {C.map((c, i) => <fieldset key={c.id ?? i} className="cl-con-f">{(C.length > 1 || i > 0) && <legend className="fila entre"><b>{i ? 'Otro contacto' : 'Principal'}</b>{i > 0 && <BotonIcono n="cerrar" nombre="Quitar este contacto" chico claro onClick={() => poner((L) => L.filter((_, j) => j !== i))} />}</legend>}
      {(i > 0 || !mismo.current || (F && F.contactos[0]!.nombre !== F.nombre)) ? campo(i, 'nombre', 'A quién se llama', { autoCapitalize: 'words' }) : null}
      {(i > 0 || C[0]!.que) ? campo(i, 'que', 'Para qué', { placeholder: 'Pagos, abre la puerta' }) : null}
      {campo(i, 'telefono', 'Teléfono', { type: 'tel', inputMode: 'tel' })}
      {campo(i, 'correo', i ? 'Correo' : 'Correo, con el que entra a la app', { type: 'email', inputMode: 'email', autoCapitalize: 'none' })}
      {i > 0 && F && F.sistemas.length > 0 && <label className="cl-c"><span>Atiende en</span><select className="vi-in" value={c.sistema ?? ''} onChange={(e) => de(i, 'sistema', e.target.value)}><option value="">Todos sus sistemas</option>{F.sistemas.map((s) => <option key={s.id} value={s.id}>{s.x.nombre}</option>)}</select></label>}
    </fieldset>)}
    <button type="button" className="bt chico tono" onClick={() => poner((L) => [...L, vacio()])}><Icono n="mas" t={18} />Otro contacto</button>
    {mal && <p className="etiqueta" role="alert" style={{ color: 'var(--falla)' }}>{mal}</p>}
    <div className="vi-hb"><button type="button" className="bt tono" onClick={cerrar}>Cancelar</button><button type="submit" className="bt en-sol crece" disabled={va || !vale}>{va ? 'Guardando' : 'Guardar'}</button></div></form>
}
/** El enlace solo existe mientras esta hoja está abierta. */
function Acceso({ F, cerrar }: { F: FichaCliente; cerrar: () => void }) {
  const { avisar } = usar(), [correo, escribir] = useState(''), [q, poner] = useState<Enlace | null>(null), [mal, fallar] = useState<string | null>(null), [va, ir] = useState(false), [aMano, mostrar] = useState(false), campo = useRef<HTMLTextAreaElement>(null), p = F.contactos[0]!, falta = !F.acceso.correo && !q
  const pide = async (e: FormEvent) => {
    e.preventDefault(); if (va || (falta && !correoVale(correo))) return; ir(true); fallar(null)
    if (falta) { const r = await guardaCliente(F.id, F.nombre, deFicha(F).map((c, i) => (i === 0 ? { ...c, correo } : c))); if ('mal' in r) { ir(false); return fallar(r.mal) } }
    const r = await invitaCliente(F.id); ir(false); if (typeof r === 'string') fallar(r); else poner(r)
  }
  const copiar = async () => { if (await copia(q!.url)) return avisar('Enlace copiado'); mostrar(true); setTimeout(() => campo.current?.select(), 50) }
  return <form className="cl-h vi-hoja ac-h" onSubmit={(e) => void pide(e)}><h2 className="titular">{q ? 'Enlace listo' : F.acceso.estado === 'entra' ? 'Clave nueva' : 'Dar acceso a la app'}</h2>
    {falta ? <label className="cl-c"><span>Correo de {p.nombre}</span><input className="vi-in" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false} value={correo} onChange={(e) => escribir(e.target.value)} /></label> : <p className="ac-q"><b>{p.nombre}</b><span className="tinta2">{F.acceso.correo ?? correo}</span></p>}
    {!q && <p className="etiqueta tinta2">{F.acceso.estado === 'entra' ? 'Ya puso su clave. El enlace nuevo la cambia.' : 'Sirve 72 horas y se usa una vez.'}</p>}
    {q && <><p className="ac-v"><Icono n="reloj" t={20} />Vale hasta {/^(hoy|mañana)/.test(q.vence) ? '' : 'el '}{q.vence}</p>{aMano && <textarea ref={campo} className="vi-in ac-u" readOnly rows={3} value={q.url} aria-label="Enlace" onFocus={(e) => e.target.select()} />}</>}
    {mal && <p className="etiqueta" role="alert" style={{ color: 'var(--falla)' }}>{mal}</p>}
    <div className="vi-hb">{q ? <><button type="button" className="bt tono" onClick={() => void copiar()}><Icono n="documento" t={18} />Copiar</button><a className="bt en-sol crece" href={`https://wa.me/${paraLlamar(p.telefono) ?? ''}?text=${encodeURIComponent(mensajeDe(q))}`} target="_blank" rel="noopener noreferrer">WhatsApp</a></> : <><button type="button" className="bt tono" onClick={cerrar}>Cancelar</button><button type="submit" className="bt en-sol crece" disabled={va || (falta && !correoVale(correo))}>{va ? 'Creando' : 'Crear enlace'}</button></>}</div></form>
}
