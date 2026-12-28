/**
 * Cotizar desde la oficina. La hoja: a quién, qué, sus líneas, la nota que lee el cliente y hasta cuándo vale; se guarda sin enviar o se envía.
 * La de una avería dice antes si la cubre el contrato o la garantía: cubierta, se agenda sin cobrar. Y lo que se puede hacer con una ya hecha, según cómo esté.
 */
import { useEffect, useState, useSyncExternalStore, type FormEvent } from 'react'
import { usar } from '../../contexto'
import { encendida } from '../../datos/funciones.ts'
import { llego, recuerda, recuerdaA } from '../../datos/app.ts'
import { paraCotizar } from '../../datos/clientes.ts'
import { num, reloj } from '../../datos/modelo.ts'
import { anotarRespuesta, borrar, corregir, cotizacionDe, cotizar, cuando, cubre, deQueEquipo, deQuien, deshacerRespuesta, enviar, isoDe, impuestoDe, itemDe, nuevoIntento, pasarASistema, porAgendar, porQueNoSeBorra, porQueNoSeDeshace, sePuedeBorrar, sePuedeDesdecir, subtotalDe, totalDe, VIAS, type Averia, type Cotizacion, type Cubre, type Linea, type Moneda, type Via } from '../../datos/negocio.ts'
import { Icono } from '../../iconos'
import { BotonIcono, Carga } from '../../ui/base'
import { cifraEscrita } from '../../ui/cifraEscrita.ts'
import { Capa } from '../../ui/Navegacion'
import { Avatar, Dinero, Fichas, rd, useNegocio, verVisita } from './comun'

/** Lo que ya se sabe al abrirla: desde la ficha, el cliente; desde un sistema, el sistema. */
export interface Pedida { cliente?: string; sistema?: string; /** La avería que se cotiza. */ averia?: Averia; /** El borrador que se corrige. */ borrador?: Cotizacion; /** Con la nueva ya en el servidor. */ creada?: (id: string) => void }
let abierta: (Pedida & { n: number }) | null = null, veces = 0; const oyen = new Set<() => void>()
const pon = (p: Pedida | null) => { abierta = p && { ...p, n: ++veces }; oyen.forEach((f) => f()) }
export const abreCotizar = (p: Pedida = {}) => pon(p)

export function HojaCotizar() {
  const a = useSyncExternalStore((f) => { oyen.add(f); return () => { oyen.delete(f) } }, () => abierta), { ancha, ver } = usar(), cerrar = () => pon(null)
  // Al cambiar de pantalla no se queda abierta encima de la nueva.
  useEffect(() => cerrar, [ver.id, ver.de]) // eslint-disable-line
  return <Capa abierta={!!a} cerrar={cerrar} lado={ancha ? 'der' : 'abajo'} entera nombre={a?.borrador ? 'Borrador de cotización' : 'Cotización nueva'} clase="cl-capa">{a && <Nueva key={a.n} a={a} cerrar={cerrar} />}</Capa>
}

interface Renglon { k: number; concepto: string; cantidad: string; precio: string }
interface Escrito { cliente: string; sistema: string | null; motivo: string; moneda: Moneda; L: Renglon[]; vence: string; dura: number | null; nota: string; /** El de este envío: repetirlo no crea otra. */ intento: string }
/** Lo escrito se guarda si la hoja se va sin querer (un tirón hacia abajo); «Cancelar», guardarla y enviarla lo tiran. */
let guardado: { de: string; q: Escrito } | null = null
const renglon = (k: number): Renglon => ({ k, concepto: '', cantidad: '1', precio: '' })
const DURAS: [number, string][] = [[60, '1 hora'], [120, '2 horas'], [180, '3 horas'], [240, 'Medio día'], [480, 'Un día']]
/** Un borrador, tal como se escribió. Con el plazo ya pasado, se propone otro. */
const deBorrador = (b: Cotizacion): Escrito => ({ cliente: b.clienteId ?? '', sistema: b.sistema, motivo: b.motivo, moneda: b.moneda ?? 'DOP', L: b.lineas.map((l, k) => ({ k, concepto: l.concepto, cantidad: String(l.cantidad), precio: String(l.precio) })), vence: isoDe(b.vence >= 0 ? b.vence : 30), dura: b.duracionMin ?? null, nota: b.nota ?? '', intento: nuevoIntento() })

/** La línea tal como se manda, o nulo mientras le falte algo. Un precio sin escribir no es cero. */
function lineaDe(r: Renglon): Linea | null {
  const cantidad = cifraEscrita(r.cantidad), precio = cifraEscrita(r.precio), concepto = r.concepto.trim()
  return concepto && cantidad !== null && cantidad > 0 && precio !== null ? { concepto, cantidad, precio } : null
}

/** Quién paga una avería, dicho antes de ponerle precio. Si falta saber de qué equipo es, se elige aquí. */
function Cobertura({ q, a, otraVez }: { q: Cubre; a: Averia; otraVez: () => void }) {
  const [mal, fallar] = useState<string | null>(null), [va, mandando] = useState(false)
  const elige = async (id: string) => { if (!id) return; mandando(true); fallar(null); const m = await deQueEquipo(a, id); mandando(false); if (m) return fallar(m); otraVez() }
  return <><p className={`ct-cubre ${q.cubierto ? 'si' : ''}`} role="status"><Icono n="escudo" t={20} /><span>{q.cubierto && <b>El cliente no paga. </b>}{q.explicacion}</span></p>
    {q.equipos && <label className="cl-c"><span>De qué equipo es</span><select className="vi-in" defaultValue="" disabled={va} onChange={(e) => void elige(e.target.value)}><option value="">Elegir</option>{q.equipos.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select></label>}
    {mal && <p className="etiqueta" role="alert" style={{ color: 'var(--falla)' }}>{mal}</p>}</>
}

function Nueva({ a, cerrar }: { a: Pedida; cerrar: () => void }) {
  const c = usar(), { avisar } = c; useNegocio()
  const b = a.borrador, averia = a.averia ?? (b?.hallazgo && b.sistema ? { id: b.hallazgo, sistema: b.sistema, titulo: b.motivo } : undefined)
  const C = paraCotizar(), de = b?.id ?? averia?.id ?? `${a.cliente ?? ''}|${a.sistema ?? ''}`
  const [q, escribir] = useState<Escrito>(() => (guardado?.de === de ? guardado.q : b ? deBorrador(b) : { cliente: a.cliente ?? '', sistema: a.sistema ?? null, motivo: averia?.titulo ?? '', moneda: 'DOP', L: [renglon(0)], vence: isoDe(30), dura: null, nota: '', intento: nuevoIntento() })), [va, mandando] = useState<'guarda' | 'envia' | null>(null), [mal, fallar] = useState<string | null>(null)
  const [cob, ponCob] = useState<Cubre | { mal: string } | null>(null), [vez, cuenta] = useState(0), otraVez = () => cuenta((n) => n + 1)
  useEffect(() => { if (!averia) return; let vivo = true; ponCob(null); void cubre(averia).then((r) => vivo && ponCob(r)); return () => { vivo = false } }, [averia?.id, vez]) // eslint-disable-line
  const cambia = (n: Partial<Escrito>) => { const s = { ...q, ...n }; guardado = { de, q: s }; escribir(s) }
  const de_ = (k: number, n: Partial<Renglon>) => cambia({ L: q.L.map((r) => (r.k === k ? { ...r, ...n } : r)) })
  const suelta = !b && !averia, titulo = <h2 className="titular">{b ? `Borrador ${b.numero}` : 'Cotización nueva'}</h2>, cancela = () => { guardado = null; cerrar() }
  if (suelta && !C) return <div className="cl-h"><Carga /></div>
  const cliente = suelta ? C!.find((c) => (q.cliente ? c.id === q.cliente : c.sistemas.some((s) => s.id === a.sistema))) : undefined
  // Con un solo sistema va puesto; sin decirlo, el primero de los suyos.
  const sistema = b ? b.sistema : averia ? averia.sistema : cliente?.sistemas.some((s) => s.id === q.sistema) ? q.sistema! : q.sistema === '' ? '' : cliente?.sistemas[0]?.id ?? ''
  const aQuien = b ? [deQuien(b), b.sistema ? itemDe(b.sistema).cliente : ''] : averia ? [itemDe(averia.sistema).cliente, itemDe(averia.sistema).nombre] : null
  const quien = aQuien && <p className="ac-q"><b>{aQuien[0]}</b>{aQuien[1] && <span className="tinta2">{aQuien[1]}</span>}</p>
  const agenda = (s: string) => <button type="button" className="bt en-sol crece" onClick={() => { cancela(); verVisita(c, s) }}><Icono n="calendario" t={20} />Agendar sin cobrar</button>
  const que = averia && !b && <p className="cl-c"><span>Avería</span><b className="ct-averia">{averia.titulo}</b></p>
  if (averia && (!cob || 'mal' in cob)) return <div className="cl-h vi-hoja ct-h">{titulo}{quien}{que}{!cob ? <Carga /> : <p className="etiqueta" role="alert" style={{ color: 'var(--falla)' }}>{cob.mal}</p>}<div className="vi-hb"><button type="button" className="bt tono crece" onClick={cancela}>Cancelar</button>{cob && <button type="button" className="bt en-sol crece" onClick={otraVez}>Reintentar</button>}</div></div>
  const cub = cob && !('mal' in cob) ? cob : null, cubierta = !!cub?.cubierto
  // Cubierta y sin empezar: no se le pone precio a nada, se va.
  if (averia && cubierta && !b) return <div className="cl-h vi-hoja ct-h">{titulo}{quien}{que}<Cobertura q={cub!} a={averia} otraVez={otraVez} /><div className="vi-hb"><button type="button" className="bt tono" onClick={cancela}>Cancelar</button>{agenda(averia.sistema)}</div></div>
  const L = q.L.map(lineaDe), listas = L.filter((x): x is Linea => !!x), entera = listas.length === L.length
  const vale = (!suelta || !!cliente) && q.motivo.trim().length > 2 && entera && q.vence >= isoDe(0)
  const manda = async (borrador: boolean) => {
    if (va || !vale) return; mandando(borrador ? 'guarda' : 'envia'); fallar(null)
    const escrito = { motivo: q.motivo, moneda: q.moneda, lineas: listas, vence: q.vence, duracionMin: q.dura, nota: q.nota }, enviada = cubierta ? 'Cotización enviada, sin cobro' : `Cotización enviada por ${rd(totalDe(listas), q.moneda)}`
    const falla = (m: string) => { mandando(null); fallar(m) }
    if (b) {
      const m = await corregir(b, escrito); if (m) return falla(m)
      if (borrador) avisar('Borrador guardado')
      else { const r = await enviar(b, q.vence); if ('mal' in r) return falla(`Guardado sin enviar. ${r.mal}`); avisar(enviada, r.deshacer) }
      cancela(); return
    }
    const r = await cotizar({ ...escrito, cliente: cliente?.id ?? '', sistema, borrador, intento: q.intento, hallazgo: averia?.id })
    if ('mal' in r) return falla(r.mal)
    avisar(borrador ? 'Borrador guardado' : enviada, r.deshacer); cancela(); a.creada?.(r.id)
  }
  const signo = q.moneda === 'USD' ? 'US$' : 'RD$', duras = q.dura && !DURAS.some(([m]) => m === q.dura) ? [...DURAS, [q.dura, `${q.dura} min`] as [number, string]] : DURAS
  return <form className="cl-h vi-hoja ct-h" onSubmit={(e) => { e.preventDefault(); void manda(false) }} noValidate>{titulo}
    {quien ?? (a.cliente || a.sistema ? <p className="ac-q"><b>{cliente?.nombre ?? '—'}</b></p> : <label className="cl-c"><span>Cliente</span><select className="vi-in" value={q.cliente} onChange={(e) => cambia({ cliente: e.target.value, sistema: null })}><option value="">Elegir</option>{C!.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>)}
    {cliente && (cliente.sistemas.length ? <label className="cl-c"><span>Sistema</span><select className="vi-in" value={sistema} onChange={(e) => cambia({ sistema: e.target.value })}>{cliente.sistemas.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}<option value="">Ninguno todavía</option></select></label> : <p className="etiqueta tinta2 ct-nota">Sin sistema todavía</p>)}
    {que}{cub && <Cobertura q={cub} a={averia!} otraVez={otraVez} />}
    {(b || !averia) && <label className="cl-c"><span>Qué se cotiza</span><input className="vi-in" value={q.motivo} maxLength={200} autoComplete="off" onChange={(e) => cambia({ motivo: e.target.value })} /></label>}
    <Fichas nombre="Moneda" v={q.moneda} poner={(moneda) => cambia({ moneda })} de={[['DOP', 'Pesos'], ['USD', 'Dólares']]} />
    {q.L.map((r, i) => { const l = lineaDe(r), c = cifraEscrita(r.cantidad), p = cifraEscrita(r.precio); return <fieldset key={r.k} className="cl-con-f"><legend className="fila entre"><b>Línea {i + 1}</b>{l && <span className="etiqueta tinta2 n">{signo} {num(l.cantidad * l.precio, 2)}</span>}{q.L.length > 1 && <BotonIcono n="cerrar" nombre={`Quitar la línea ${i + 1}`} chico claro onClick={() => cambia({ L: q.L.filter((x) => x.k !== r.k) })} />}</legend>
      <label className="cl-c"><span>Concepto</span><input className="vi-in" value={r.concepto} maxLength={200} autoComplete="off" onChange={(e) => de_(r.k, { concepto: e.target.value })} /></label>
      <div className="ct-par"><label className="cl-c"><span>Cantidad</span><input className="vi-in" inputMode="decimal" value={r.cantidad} autoComplete="off" aria-invalid={!!r.cantidad && !(c! > 0)} onChange={(e) => de_(r.k, { cantidad: e.target.value })} /></label><label className="cl-c"><span>Precio de cada uno, {signo}</span><input className="vi-in" inputMode="decimal" value={r.precio} autoComplete="off" aria-invalid={!!r.precio && p === null} onChange={(e) => de_(r.k, { precio: e.target.value })} /></label></div></fieldset> })}
    <button type="button" className="bt chico tono" onClick={() => cambia({ L: [...q.L, renglon(Math.max(...q.L.map((x) => x.k)) + 1)] })}><Icono n="mas" t={18} />Otra línea</button>
    <div className="celda ct-tot"><table className="ad-lin"><tbody><tr><td>Subtotal</td><td>{entera ? num(subtotalDe(listas), 2) : '—'}</td></tr><tr><td>ITBIS, 18 %</td><td>{entera ? num(impuestoDe(listas), 2) : '—'}</td></tr></tbody></table><div className="ad-tot"><span className="etiqueta tinta2">{cubierta ? 'Sin cobro, valdría' : 'Total'}</span><Dinero v={entera ? totalDe(listas) : null} de={q.moneda} className="cifra-l" /></div></div>
    <label className="cl-c"><span>Nota para el cliente</span><textarea className="vi-in ct-txt" rows={3} value={q.nota} maxLength={500} placeholder="La lee en su cotización" onChange={(e) => cambia({ nota: e.target.value })} /></label>
    <div className="ct-par"><label className="cl-c"><span>Vale hasta</span><input className="vi-in" type="date" value={q.vence} min={isoDe(0)} onChange={(e) => cambia({ vence: e.target.value })} /></label><label className="cl-c"><span>Lo que dura el trabajo</span><select className="vi-in" value={q.dura ?? ''} onChange={(e) => cambia({ dura: e.target.value ? +e.target.value : null })}><option value="">Sin anotar</option>{duras.map(([m, t]) => <option key={m} value={m}>{t}</option>)}</select></label></div>
    {b && averia && cubierta && <div className="fila">{agenda(averia.sistema)}</div>}
    {mal && <p className="etiqueta" role="alert" style={{ color: 'var(--falla)' }}>{mal}</p>}
    <div className="vi-hb ct-pie"><button type="button" className="bt tono" onClick={cancela}>Cancelar</button><button type="button" className="bt tono" disabled={!!va || !vale} onClick={() => void manda(true)}>{va === 'guarda' ? 'Guardando' : 'Guardar'}</button><button type="submit" className="bt en-sol crece" disabled={!!va || !vale}>{va === 'envia' ? 'Enviando' : 'Enviar al cliente'}</button></div></form>
}

/** El camino de una avería: cotizarla, seguir su borrador o ver la cotización que ya tiene. Solo la oficina. `antes`: cerrar lo que la enseñaba. */
export function CotizarAveria({ q, antes }: { q: Averia; antes?: () => void }) {
  const c = usar(), S = useNegocio()
  if (c.papel !== 'admin' || !encendida('cotizaciones') || !llego('cotizaciones')) return null
  const ya = cotizacionDe(S, q.id)
  return <button type="button" className="bt chico tono ct-av" onClick={() => { antes?.(); if (!ya) abreCotizar({ averia: q }); else if (ya.estado === 'borrador') abreCotizar({ borrador: ya }); else c.ir({ id: 'cotizaciones', de: ya.id }) }}><Icono n="factura" t={18} />{!ya ? 'Cotizar' : ya.estado === 'borrador' ? 'Borrador' : ya.estado === 'aceptada' ? 'Aceptada' : 'Enviada'}</button>
}

const DICHO_POR: Record<Via, string> = { whatsapp: ' por WhatsApp', telefono: ' por teléfono', persona: ' en persona' }
/** De una ya hecha, lo que no es el precio: quién paga, la nota que lee el cliente y quién anotó lo que contestó. */
export function LoDicho({ q }: { q: Cotizacion }) {
  return <>{q.cubierto && <p className="etiqueta tinta2">{q.cubierto === 'garantia' ? 'Lo cubre la garantía: el cliente' : encendida('planes') ? 'Lo cubre el contrato: el cliente' : 'El cliente'} no paga</p>}
    {q.nota && <p className="ct-dice"><small className="tinta2">Nota para el cliente</small>{q.nota}</p>}
    {q.anotada && <p className="etiqueta tinta2">{q.estado === 'rechazada' ? 'Dijo que no' : 'Aceptó'}{q.anotada.via && DICHO_POR[q.anotada.via]}. Lo anotó {q.anotada.quien}, {cuando(q.anotada.dia).toLowerCase()}</p>}</>
}

/** Lo que se puede hacer con una cotización ya hecha. */
export function AccionesCotizacion({ q }: { q: Cotizacion }) {
  const c = usar(), { avisar } = c, S = useNegocio(), [puesto, poner] = useState<string | null>(null), [va, mandando] = useState(false), [mal, fallar] = useState<string | null>(null), vence = puesto ?? isoDe(q.estado === 'borrador' && q.vence >= 0 ? q.vence : 30)
  const [pide, pedir] = useState<'si' | 'no' | 'pasar' | 'borrar' | null>(null), [a, elegir] = useState(''), [via, ponVia] = useState<Via | null>(null)
  const sin = !q.sistema, cliente = sin ? paraCotizar()?.find((y) => y.id === q.clienteId) : undefined, destino = cliente?.sistemas.find((s) => s.id === a) ?? cliente?.sistemas[0]
  const hace = async (f: () => Promise<string | null>, bien: string) => { if (va) return; mandando(true); fallar(null); const m = await f(); mandando(false); if (m) return fallar(m); pedir(null); avisar(bien) }
  const anota = async () => { if (va) return; mandando(true); fallar(null); const r = await anotarRespuesta(q.id, pide === 'si', via!); mandando(false); if ('mal' in r) return fallar(r.mal); pedir(null); avisar('Respuesta anotada', r.deshacer) }
  const manda = async () => { if (va || vence < isoDe(0)) return; mandando(true); fallar(null); const r = await enviar(q, vence); mandando(false); if ('mal' in r) return fallar(r.mal); avisar('Cotización enviada', r.deshacer) }
  const whatsapp = <button type="button" className="bt en-sol" onClick={() => { const t = sin ? recuerdaA(q, q.quien ?? '', cliente?.telefono ?? null) : recuerda(q, itemDe(q.sistema)); if (t) avisar(t) }}><Icono n="telefono" t={20} />{sin ? 'Mandar por WhatsApp' : 'Recordar por WhatsApp'}</button>
  const error = mal && <p className="etiqueta" role="alert" style={{ color: 'var(--falla)' }}>{mal}</p>
  if (pide) {
    const contesta = pide === 'si' || pide === 'no', no = () => { pedir(null); fallar(null); ponVia(null) }
    const si = () => (pide === 'pasar' ? hace(() => pasarASistema(q.id, destino!.id), `Pasada a ${destino!.nombre}`) : pide === 'borrar' ? hace(() => borrar(q), 'Borrador borrado') : anota())
    return <div className="ad-can"><b className="subtitulo">{pide === 'si' ? '¿Anotar que aceptó?' : pide === 'no' ? '¿Anotar que dijo que no?' : pide === 'borrar' ? '¿Borrar el borrador?' : `¿Pasarla a ${destino?.nombre}?`}</b>
      {contesta && <><span className="etiqueta tinta2">Por dónde lo dijo</span><div className="ad-chips" role="radiogroup" aria-label="Por dónde lo dijo">{VIAS.map(([k, t]) => <button type="button" role="radio" key={k} aria-checked={via === k} onClick={() => ponVia(k)}>{t}</button>)}</div></>}
      {contesta ? pide === 'si' && !sin && !q.cubierto && <p className="etiqueta tinta2">Se crea su cobro.</p> : <p className="etiqueta tinta2">{pide === 'pasar' && q.estado === 'aceptada' ? 'Se crea su cobro. No se deshace.' : 'No se deshace.'}</p>}{error}
      <div className="fila"><button type="button" className="bt chico tono crece" onClick={no}>Volver</button><button type="button" className={`bt chico ${pide === 'borrar' ? 'ad-roja' : 'en-sol'} crece`} disabled={va || (pide === 'pasar' && !destino) || (contesta && !via)} onClick={() => void si()}>{pide === 'pasar' ? 'Pasarla' : pide === 'borrar' ? 'Borrar' : 'Anotar'}</button></div></div>
  }
  const pasar = sin && !!cliente?.sistemas.length && q.estado !== 'rechazada' && <div className="ct-pasar">{cliente.sistemas.length > 1 && <select className="vi-in" aria-label="Sistema" value={destino!.id} onChange={(e) => elegir(e.target.value)}>{cliente.sistemas.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select>}<button type="button" className="bt chico tono" onClick={() => pedir('pasar')}>Pasar a {cliente.sistemas.length > 1 ? 'ese sistema' : destino!.nombre}</button></div>
  if (q.estado === 'borrador' || q.estado === 'vencida') return <><label className="cl-c"><span>Vale hasta</span><input className="vi-in" type="date" value={vence} min={isoDe(0)} onChange={(e) => poner(e.target.value)} /></label>{error}<button type="button" className="bt en-sol" disabled={va || !(vence >= isoDe(0))} onClick={() => void manda()}><Icono n="salida" t={20} />{va ? 'Enviando' : q.estado === 'borrador' ? 'Enviar al cliente' : 'Enviar otra vez'}</button>{q.estado === 'borrador' && <div className="fila"><button type="button" className="bt chico tono crece" disabled={va || q.entera === false} onClick={() => abreCotizar({ borrador: q })}><Icono n="documento" t={18} />Corregir</button>{sePuedeBorrar(q) && <button type="button" className="bt chico tono crece" disabled={va} onClick={() => pedir('borrar')}><Icono n="cerrar" t={18} />Borrar</button>}</div>}{porQueNoSeBorra(q) && <p className="etiqueta tinta2">{porQueNoSeBorra(q)}</p>}{pasar}</>
  if (q.estado === 'enviada') return <>{whatsapp}<div className="fila"><button type="button" className="bt chico tono crece" onClick={() => pedir('si')}><Icono n="hecho" t={18} />Aceptó</button><button type="button" className="bt chico tono crece" onClick={() => pedir('no')}><Icono n="cerrar" t={18} />Dijo que no</button></div>{pasar}</>
  const visita = S.visitas.find((v) => v.id === q.visita && !v.cancelada)
  const queda = q.estado === 'aceptada' && sin ? pasar || <span className="etiqueta tinta2">{cliente ? 'Sin sistema todavía' : 'Cargando'}</span>
    : q.estado === 'aceptada' && visita ? <button type="button" className="bt tono" onClick={() => verVisita(c, visita.id)}><Avatar id={visita.tecnico} t={32} />{cuando(visita.dia)}, {reloj(visita.hora)}</button>
    : q.estado === 'aceptada' && porAgendar(S).some((y) => y.id === q.id) ? <button type="button" className="bt en-sol" onClick={() => verVisita(c, q.id)}><Icono n="calendario" t={20} />Agendar</button>
    : <span className="etiqueta tinta2">{q.estado === 'rechazada' ? 'El cliente dijo que no' : q.entera === false ? 'Cargando' : 'Visita hecha'}</span>
  return <>{queda}{error}{porQueNoSeDeshace(q) && <p className="etiqueta tinta2">{porQueNoSeDeshace(q)}</p>}{sePuedeDesdecir(q) && <button type="button" className="bt chico tono" disabled={va} onClick={() => void hace(() => deshacerRespuesta(q.id), 'Respuesta deshecha')}><Icono n="deshacer" t={18} />Deshacer la respuesta</button>}</>
}
