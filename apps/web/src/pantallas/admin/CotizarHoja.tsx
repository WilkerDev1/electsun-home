/**
 * Cotizar desde la oficina. La hoja: a quién, qué, sus líneas y hasta cuándo vale; la API la envía al crearla, y el botón lo dice.
 * Y lo que se puede hacer con una ya hecha, según cómo esté.
 */
import { useEffect, useState, useSyncExternalStore, type FormEvent } from 'react'
import { usar } from '../../contexto'
import { recuerda, recuerdaA } from '../../datos/app.ts'
import { paraCotizar } from '../../datos/clientes.ts'
import { num, reloj } from '../../datos/modelo.ts'
import { anotarRespuesta, cotizar, cuando, enviar, isoDe, impuestoDe, itemDe, pasarASistema, porAgendar, subtotalDe, totalDe, type Cotizacion, type Linea, type Moneda } from '../../datos/negocio.ts'
import { Icono } from '../../iconos'
import { BotonIcono, Carga } from '../../ui/base'
import { cifraEscrita } from '../../ui/cifraEscrita.ts'
import { Capa } from '../../ui/Navegacion'
import { Avatar, Dinero, Fichas, rd, useNegocio, verVisita } from './comun'

/** Lo que ya se sabe al abrirla: desde la ficha, el cliente; desde un sistema, el sistema. */
export interface Pedida { cliente?: string; sistema?: string; /** Con la nueva ya en el servidor. */ creada?: (id: string) => void }
let abierta: (Pedida & { n: number }) | null = null, veces = 0; const oyen = new Set<() => void>()
const pon = (p: Pedida | null) => { abierta = p && { ...p, n: ++veces }; oyen.forEach((f) => f()) }
export const abreCotizar = (p: Pedida = {}) => pon(p)

export function HojaCotizar() {
  const a = useSyncExternalStore((f) => { oyen.add(f); return () => { oyen.delete(f) } }, () => abierta), { ancha, ver } = usar(), cerrar = () => pon(null)
  // Al cambiar de pantalla no se queda abierta encima de la nueva.
  useEffect(() => cerrar, [ver.id, ver.de]) // eslint-disable-line
  return <Capa abierta={!!a} cerrar={cerrar} lado={ancha ? 'der' : 'abajo'} entera nombre="Cotización nueva" clase="cl-capa">{a && <Nueva key={a.n} a={a} cerrar={cerrar} />}</Capa>
}

interface Renglon { k: number; concepto: string; cantidad: string; precio: string }
interface Escrito { cliente: string; sistema: string | null; motivo: string; moneda: Moneda; L: Renglon[]; vence: string; dura: number | null }
/** Lo escrito se guarda si la hoja se va sin querer (un tirón hacia abajo); «Cancelar» y enviarla lo tiran. */
let guardado: { de: string; q: Escrito } | null = null
const renglon = (k: number): Renglon => ({ k, concepto: '', cantidad: '1', precio: '' })
const DURAS: [number, string][] = [[60, '1 hora'], [120, '2 horas'], [180, '3 horas'], [240, 'Medio día'], [480, 'Un día']]

/** La línea tal como se manda, o nulo mientras le falte algo. Un precio sin escribir no es cero. */
function lineaDe(r: Renglon): Linea | null {
  const cantidad = cifraEscrita(r.cantidad), precio = cifraEscrita(r.precio), concepto = r.concepto.trim()
  return concepto && cantidad !== null && cantidad > 0 && precio !== null ? { concepto, cantidad, precio } : null
}

function Nueva({ a, cerrar }: { a: Pedida; cerrar: () => void }) {
  const { avisar } = usar(); useNegocio()
  const C = paraCotizar(), de = `${a.cliente ?? ''}|${a.sistema ?? ''}`
  const [q, escribir] = useState<Escrito>(() => (guardado?.de === de ? guardado.q : { cliente: a.cliente ?? '', sistema: a.sistema ?? null, motivo: '', moneda: 'DOP', L: [renglon(0)], vence: isoDe(30), dura: null })), [va, mandando] = useState(false), [mal, fallar] = useState<string | null>(null)
  const cambia = (n: Partial<Escrito>) => { const s = { ...q, ...n }; guardado = { de, q: s }; escribir(s) }
  const de_ = (k: number, n: Partial<Renglon>) => cambia({ L: q.L.map((r) => (r.k === k ? { ...r, ...n } : r)) })
  if (!C) return <div className="cl-h"><Carga /></div>
  const cliente = C.find((c) => (q.cliente ? c.id === q.cliente : c.sistemas.some((s) => s.id === a.sistema)))
  // Con un solo sistema va puesto; sin decirlo, el primero de los suyos.
  const sistema = cliente?.sistemas.some((s) => s.id === q.sistema) ? q.sistema! : q.sistema === '' ? '' : cliente?.sistemas[0]?.id ?? ''
  const L = q.L.map(lineaDe), listas = L.filter((x): x is Linea => !!x), entera = listas.length === L.length
  const vale = !!cliente && q.motivo.trim().length > 2 && entera && q.vence >= isoDe(0)
  const manda = async (e: FormEvent) => {
    e.preventDefault(); if (va || !vale) return; mandando(true); fallar(null)
    const r = await cotizar({ cliente: cliente.id, sistema, motivo: q.motivo, moneda: q.moneda, lineas: listas, vence: q.vence, duracionMin: q.dura })
    mandando(false)
    if ('mal' in r) return fallar(r.mal)
    guardado = null; avisar(`Cotización enviada por ${rd(totalDe(listas), q.moneda)}`, r.deshacer); cerrar(); a.creada?.(r.id)
  }
  const signo = q.moneda === 'USD' ? 'US$' : 'RD$'
  return <form className="cl-h vi-hoja ct-h" onSubmit={(e) => void manda(e)} noValidate><h2 className="titular">Cotización nueva</h2>
    {a.cliente || a.sistema ? <p className="ac-q"><b>{cliente?.nombre ?? '—'}</b></p> : <label className="cl-c"><span>Cliente</span><select className="vi-in" value={q.cliente} onChange={(e) => cambia({ cliente: e.target.value, sistema: null })}><option value="">Elegir</option>{C.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>}
    {cliente && (cliente.sistemas.length ? <label className="cl-c"><span>Sistema</span><select className="vi-in" value={sistema} onChange={(e) => cambia({ sistema: e.target.value })}>{cliente.sistemas.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}<option value="">Ninguno todavía</option></select></label> : <p className="etiqueta tinta2 ct-nota">Sin sistema todavía</p>)}
    <label className="cl-c"><span>Qué se cotiza</span><input className="vi-in" value={q.motivo} maxLength={200} autoComplete="off" onChange={(e) => cambia({ motivo: e.target.value })} /></label>
    <Fichas nombre="Moneda" v={q.moneda} poner={(moneda) => cambia({ moneda })} de={[['DOP', 'Pesos'], ['USD', 'Dólares']]} />
    {q.L.map((r, i) => { const l = lineaDe(r), c = cifraEscrita(r.cantidad), p = cifraEscrita(r.precio); return <fieldset key={r.k} className="cl-con-f"><legend className="fila entre"><b>Línea {i + 1}</b>{l && <span className="etiqueta tinta2 n">{signo} {num(l.cantidad * l.precio, 2)}</span>}{q.L.length > 1 && <BotonIcono n="cerrar" nombre={`Quitar la línea ${i + 1}`} chico claro onClick={() => cambia({ L: q.L.filter((x) => x.k !== r.k) })} />}</legend>
      <label className="cl-c"><span>Concepto</span><input className="vi-in" value={r.concepto} maxLength={200} autoComplete="off" onChange={(e) => de_(r.k, { concepto: e.target.value })} /></label>
      <div className="ct-par"><label className="cl-c"><span>Cantidad</span><input className="vi-in" inputMode="decimal" value={r.cantidad} autoComplete="off" aria-invalid={!!r.cantidad && !(c! > 0)} onChange={(e) => de_(r.k, { cantidad: e.target.value })} /></label><label className="cl-c"><span>Precio de cada uno, {signo}</span><input className="vi-in" inputMode="decimal" value={r.precio} autoComplete="off" aria-invalid={!!r.precio && p === null} onChange={(e) => de_(r.k, { precio: e.target.value })} /></label></div></fieldset> })}
    <button type="button" className="bt chico tono" onClick={() => cambia({ L: [...q.L, renglon(Math.max(...q.L.map((x) => x.k)) + 1)] })}><Icono n="mas" t={18} />Otra línea</button>
    <div className="celda ct-tot"><table className="ad-lin"><tbody><tr><td>Subtotal</td><td>{entera ? num(subtotalDe(listas), 2) : '—'}</td></tr><tr><td>ITBIS, 18 %</td><td>{entera ? num(impuestoDe(listas), 2) : '—'}</td></tr></tbody></table><div className="ad-tot"><span className="etiqueta tinta2">Total</span><Dinero v={entera ? totalDe(listas) : null} de={q.moneda} className="cifra-l" /></div></div>
    <div className="ct-par"><label className="cl-c"><span>Vale hasta</span><input className="vi-in" type="date" value={q.vence} min={isoDe(0)} onChange={(e) => cambia({ vence: e.target.value })} /></label><label className="cl-c"><span>Lo que dura el trabajo</span><select className="vi-in" value={q.dura ?? ''} onChange={(e) => cambia({ dura: e.target.value ? +e.target.value : null })}><option value="">Sin anotar</option>{DURAS.map(([m, t]) => <option key={m} value={m}>{t}</option>)}</select></label></div>
    {mal && <p className="etiqueta" role="alert" style={{ color: 'var(--falla)' }}>{mal}</p>}
    <div className="vi-hb"><button type="button" className="bt tono" onClick={() => { guardado = null; cerrar() }}>Cancelar</button><button type="submit" className="bt en-sol crece" disabled={va || !vale}>{va ? 'Enviando' : 'Enviar al cliente'}</button></div></form>
}

/** Lo que se puede hacer con una cotización ya hecha. */
export function AccionesCotizacion({ q }: { q: Cotizacion }) {
  const c = usar(), { avisar } = c, S = useNegocio(), [vence, poner] = useState(() => isoDe(30)), [va, mandando] = useState(false), [mal, fallar] = useState<string | null>(null)
  const [pide, pedir] = useState<'si' | 'no' | 'pasar' | null>(null), [a, elegir] = useState('')
  const sin = !q.sistema, cliente = sin ? paraCotizar()?.find((y) => y.id === q.clienteId) : undefined, destino = cliente?.sistemas.find((s) => s.id === a) ?? cliente?.sistemas[0]
  const hace = async (f: () => Promise<string | null>, bien: string) => { if (va) return; mandando(true); fallar(null); const m = await f(); mandando(false); if (m) return fallar(m); pedir(null); avisar(bien) }
  const manda = async () => { if (va || vence < isoDe(0)) return; mandando(true); fallar(null); const r = await enviar(q, vence); mandando(false); if ('mal' in r) return fallar(r.mal); avisar('Cotización enviada', r.deshacer) }
  const whatsapp = <button type="button" className="bt en-sol" onClick={() => { const t = sin ? recuerdaA(q, q.quien ?? '', cliente?.telefono ?? null) : recuerda(q, itemDe(q.sistema)); if (t) avisar(t) }}><Icono n="telefono" t={20} />{sin ? 'Mandar por WhatsApp' : 'Recordar por WhatsApp'}</button>
  const error = mal && <p className="etiqueta" role="alert" style={{ color: 'var(--falla)' }}>{mal}</p>
  if (pide) return <div className="ad-can"><b className="subtitulo">{pide === 'si' ? '¿Anotar que aceptó?' : pide === 'no' ? '¿Anotar que dijo que no?' : `¿Pasarla a ${destino?.nombre}?`}</b><p className="etiqueta tinta2">{pide === 'pasar' && q.estado === 'aceptada' ? 'Se crea su cobro. No se deshace.' : 'No se deshace.'}</p>{error}<div className="fila"><button type="button" className="bt chico tono crece" onClick={() => { pedir(null); fallar(null) }}>Volver</button><button type="button" className="bt chico en-sol crece" disabled={va || (pide === 'pasar' && !destino)} onClick={() => void (pide === 'pasar' ? hace(() => pasarASistema(q.id, destino!.id), `Pasada a ${destino!.nombre}`) : hace(() => anotarRespuesta(q.id, pide === 'si'), 'Respuesta anotada'))}>{pide === 'pasar' ? 'Pasarla' : 'Anotar'}</button></div></div>
  const pasar = sin && !!cliente?.sistemas.length && q.estado !== 'rechazada' && <div className="ct-pasar">{cliente.sistemas.length > 1 && <select className="vi-in" aria-label="Sistema" value={destino!.id} onChange={(e) => elegir(e.target.value)}>{cliente.sistemas.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select>}<button type="button" className="bt chico tono" onClick={() => pedir('pasar')}>Pasar a {cliente.sistemas.length > 1 ? 'ese sistema' : destino!.nombre}</button></div>
  if (q.estado === 'borrador' || q.estado === 'vencida') return <><label className="cl-c"><span>Vale hasta</span><input className="vi-in" type="date" value={vence} min={isoDe(0)} onChange={(e) => poner(e.target.value)} /></label>{error}<button type="button" className="bt en-sol" disabled={va || !(vence >= isoDe(0))} onClick={() => void manda()}><Icono n="salida" t={20} />{va ? 'Enviando' : q.estado === 'borrador' ? 'Enviar al cliente' : 'Enviar otra vez'}</button>{pasar}</>
  if (q.estado === 'enviada') return <>{whatsapp}{sin && <div className="fila"><button type="button" className="bt chico tono crece" onClick={() => pedir('si')}><Icono n="hecho" t={18} />Aceptó</button><button type="button" className="bt chico tono crece" onClick={() => pedir('no')}><Icono n="cerrar" t={18} />Dijo que no</button></div>}{pasar}</>
  const visita = S.visitas.find((v) => v.id === q.visita && !v.cancelada)
  if (q.estado === 'aceptada' && sin) return pasar || <span className="etiqueta tinta2">{cliente ? 'Sin sistema todavía' : 'Cargando'}</span>
  if (q.estado === 'aceptada' && visita) return <button type="button" className="bt tono" onClick={() => verVisita(c, visita.id)}><Avatar id={visita.tecnico} t={32} />{cuando(visita.dia)}, {reloj(visita.hora)}</button>
  if (q.estado === 'aceptada' && porAgendar(S).some((y) => y.id === q.id)) return <button type="button" className="bt en-sol" onClick={() => verVisita(c, q.id)}><Icono n="calendario" t={20} />Agendar</button>
  return <span className="etiqueta tinta2">{q.estado === 'rechazada' ? 'El cliente dijo que no' : q.entera === false ? 'Cargando' : 'Visita hecha'}</span>
}
