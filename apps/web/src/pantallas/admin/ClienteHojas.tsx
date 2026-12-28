/** Las hojas de un cliente: anotarlo o corregirlo, y darle acceso a la app. */
import { porWhatsApp } from '../../telefono.ts'
import { useRef, useState, type FormEvent } from 'react'
import { usar } from '../../contexto'
import { correoVale, mensajeDe } from '../../datos/acceso.ts'
import { fichaDeCliente, guardaCliente, invitaCliente, type EntradaContacto, type FichaCliente } from '../../datos/clientes.ts'
import { Icono } from '../../iconos'
import { BotonIcono, Carga } from '../../ui/base'
import { Capa } from '../../ui/Navegacion'
import { suelta } from '../../ui/suelta.ts'
import { HojaEnlace } from '../HojaEnlace'
import { rd, useNegocio } from './comun'

type Abierta = { que: 'cliente'; id: string | null; luego?: (id: string) => void } | { que: 'acceso'; id: string }
const { pon, use: useAbierta } = suelta<Abierta>()
/** `null`: un cliente nuevo. `luego`: a dónde se sigue; si no, a su ficha. */
export const abreCliente = (id: string | null, luego?: (id: string) => void) => pon({ que: 'cliente', id, luego })
export const abreAcceso = (id: string) => pon({ que: 'acceso', id })

export function HojasCliente() {
  const a = useAbierta(), { ancha } = usar(), cerrar = () => pon(null)
  return <Capa abierta={!!a} cerrar={cerrar} lado={ancha ? 'der' : 'abajo'} entera nombre={a?.que === 'acceso' ? 'Acceso a la app' : 'Cliente'} clase="cl-capa">{a && <Cual key={a.que + a.id} a={a} cerrar={cerrar} />}</Capa>
}
function Cual({ a, cerrar }: { a: Abierta; cerrar: () => void }) {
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
function Acceso({ F, cerrar }: { F: FichaCliente; cerrar: () => void }) {
  const p = F.contactos[0]!, entra = F.acceso.estado === 'entra'
  const crear = async (correo?: string) => {
    if (correo) { const r = await guardaCliente(F.id, F.nombre, deFicha(F).map((c, i) => (i === 0 ? { ...c, correo } : c))); if ('mal' in r) return r.mal }
    return invitaCliente(F.id)
  }
  return <HojaEnlace titulo={entra ? 'Clave nueva' : 'Dar acceso a la app'} nota={entra ? 'Ya puso su clave. El enlace nuevo la cambia.' : 'Sirve 72 horas y se usa una vez.'} nombre={p.nombre} correo={F.acceso.correo} pideCorreo={`Correo de ${p.nombre}`}
    crear={crear} whatsapp={(q) => porWhatsApp(p.telefono, mensajeDe(q))} cerrar={cerrar} />
}
