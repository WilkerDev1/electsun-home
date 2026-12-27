/** «Algo va mal»: una hoja encima de donde se esté. Un campo, una foto si se quiere y «Enviar»; lo demás va solo. */
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import type { Papel } from '../../contexto'
import { contar, oyeContados, porContar, quienCuenta, reintentaContar } from '../../datos/problemas.ts'
import { Icono } from '../../iconos'
import { useMedia } from '../../movimiento'
import { BotonIcono } from '../../ui/base'
import { ultimosErrores } from '../../ui/errores.ts'
import { Capa } from '../../ui/Navegacion'
import { cierraProblema, encoge, useProblemaAbierto, type Como } from '../../ui/problema.tsx'

/** Lo escrito se queda si la hoja se cierra sin enviar. Es de quien lo escribió. */
let borrador: { de: string; texto: string; foto: Blob | null } = { de: '', texto: '', foto: null }

export function Contar({ papel }: { papel: Papel }) {
  const como = useProblemaAbierto(), ancha = useMedia('(min-width: 1120px)')
  useEffect(() => cierraProblema, [])
  if (papel === 'cliente') return null
  return <Capa abierta={!!como} cerrar={cierraProblema} lado={ancha ? 'der' : 'abajo'} nombre="Reportar problema" clase="cl-capa">{como && <Formulario como={como} />}</Capa>
}

function Formulario({ como }: { como: Como }) {
  const [antes] = useState(() => (borrador.de === quienCuenta() ? borrador : { de: quienCuenta(), texto: '', foto: null }))
  const [texto, escribir] = useState(antes.texto || (como === 'roto' ? 'Se rompió esta pantalla.' : '')), [foto, ponFoto] = useState<Blob | null>(antes.foto), [url, ponUrl] = useState<string | null>(null)
  const [va, ir] = useState(false), [mal, fallar] = useState<string | null>(null), [hecho, acabar] = useState<'enviado' | 'guardado' | 'memoria' | null>(null)
  const campo = useRef<HTMLTextAreaElement>(null), elige = useRef<HTMLInputElement>(null), enviado = useRef(false)
  const [n, rechazado] = useSyncExternalStore(oyeContados, porContar).split('|') as [string, string]
  const errores = ultimosErrores()
  useEffect(() => { if (!enviado.current) borrador = { de: antes.de, texto, foto } }, [texto, foto, antes.de])
  useEffect(() => { if (!foto) return ponUrl(null); const u = URL.createObjectURL(foto); ponUrl(u); return () => URL.revokeObjectURL(u) }, [foto])
  // La hoja se queda con el foco al abrir: se le quita un momento después, para escribir sin tocar nada.
  useEffect(() => { const t = setTimeout(() => campo.current?.focus({ preventScroll: true }), 80); return () => clearTimeout(t) }, [])
  useEffect(() => { if (!hecho || hecho === 'memoria') return; const t = setTimeout(cierraProblema, hecho === 'enviado' ? 1200 : 2600); return () => clearTimeout(t) }, [hecho])
  const pon = async (a: Blob | null | undefined) => { if (!a) return; fallar(null); const f = await encoge(a); if (f) ponFoto(f); else fallar('No se pudo leer esa imagen.') }
  const manda = async (e: FormEvent) => {
    e.preventDefault(); if (va || !texto.trim()) return; ir(true); fallar(null)
    const r = await contar(texto, foto); ir(false)
    if (typeof r !== 'string') return fallar(r.mal)
    enviado.current = true; borrador = { de: antes.de, texto: '', foto: null }; acabar(r)
  }
  // Con el aparato lleno no se cierra sola: hay que leerlo. Si sale mientras tanto, se dice.
  if (hecho === 'memoria' && +n > 0) return <div className="cl-h vi-hoja pb-hecho" role="alert"><Icono n="alerta" t={40} /><b className="titular">Sin guardar</b><p className="tinta2">El aparato no tiene espacio. No cierres la app hasta que salga: se envía al volver la señal.</p><button type="button" className="bt tono" onClick={cierraProblema}>Entendido</button></div>
  if (hecho) return <div className="cl-h vi-hoja pb-hecho" role="status"><Icono n={hecho === 'guardado' ? 'reloj' : 'hecho'} t={40} /><b className="titular">{hecho === 'guardado' ? 'Guardado' : 'Enviado'}</b>{hecho === 'guardado' && <p className="tinta2">Se envía solo. No hace falta repetirlo.</p>}</div>
  return <form className="cl-h vi-hoja" onSubmit={(e) => void manda(e)} onPaste={(e) => { const a = [...e.clipboardData.files].find((f) => f.type.startsWith('image/')); if (a) { e.preventDefault(); void pon(a) } }}>
    <h2 className="titular">Reportar problema</h2>
    <label className="cl-c"><span className="oculto">¿Qué pasó?</span><textarea ref={campo} className="vi-in" rows={4} maxLength={2000} placeholder="¿Qué pasó?" value={texto} onChange={(e) => escribir(e.target.value)} /></label>
    <input ref={elige} type="file" accept="image/*" hidden onChange={(e) => { void pon(e.target.files?.[0]); e.target.value = '' }} />
    {url ? <div className="pb-foto"><img src={url} alt="La foto que va con esto" /><BotonIcono n="cerrar" nombre="Quitar la foto" chico onClick={() => ponFoto(null)} /></div> : <button type="button" className="bt chico tono pb-mas" onClick={() => elige.current?.click()}><Icono n="foto" t={18} />Foto o captura</button>}
    <p className="etiqueta tinta2 pb-va">Va con la pantalla en la que estás{errores.length ? ', tu aparato y los últimos errores' : ' y tu aparato'}.{como === 'roto' && errores.length > 0 && <code>{errores.at(-1)!.que}</code>}</p>
    {rechazado ? <p className="etiqueta cu-mal pb-sin" role="alert">No se envió uno de antes: {rechazado}<button type="button" className="bt chico tono" onClick={reintentaContar}>Reintentar</button></p> : +n > 0 && !va && <p className="etiqueta tinta2 pb-va" role="status">{n} por enviar.</p>}
    {mal && <p className="etiqueta cu-mal" role="alert">{mal}</p>}
    <div className="vi-hb"><button type="button" className="bt tono" onClick={cierraProblema}>Cancelar</button><button type="submit" className="bt en-sol crece" disabled={va || !texto.trim()}>{va ? 'Enviando' : 'Enviar'}</button></div></form>
}
