import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { usar } from '../../contexto'
import { duracion, num } from '../../datos/modelo.ts'
import { agendar, confirmar, FORMAS, otroDia, responder, type EstadoCotizacion } from '../../datos/negocio.ts'
import { cotizacionesDe, dinero, documentosDe, elDia, facturasDe, garantiasDe, informeCliente, itemDelCliente, mensajeCotizacion, mensajePago, NOMBRE_DOC, otrosDias, pagadoPorMes, pesa, porWhatsApp, queda, vistaVisitas, type CotizacionC, type DocumentoC, type EquipoG, type FacturaC, type OtroDia, type VisitaC, type VistaVisitas } from '../../datos/papeles.ts'
import { ImagenEquipo } from '../equipos'
import { Barras } from '../../graficas/Varias'
import { Icono, type NombreIcono } from '../../iconos'
import { BotonIcono, Insignia, } from '../../ui/base'
import { Capa, navega } from '../../ui/Navegacion'
import { useNegocio } from '../admin/comun'
import { Informe } from '../informe/Informe'
import { FotoVisita } from '../sistema/Secciones'
import { BarraCliente, Seccion } from './comun'
import { useSenal } from '../visita/almacen.ts'

// ── Lo común ──
const SECCIONES = [['visitas', 'Visitas'], ['cotizaciones', 'Cotizaciones'], ['facturas', 'Facturas'], ['garantias', 'Garantías'], ['documentos', 'Documentos']] as const
/** En el teléfono, de un papel a otro sin pasar por el menú. */
function Fichero({ id }: { id: string }) {
  const c = usar(); useEffect(() => { document.querySelector('.pp-tabs [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' }) }, [id])
  return <nav className="pp-tabs" aria-label="Servicio y papeles">{SECCIONES.map(([q, t]) => <button type="button" key={q} aria-current={q === id ? 'page' : undefined} onClick={() => q !== id && c.ir({ id: q }, true)}>{t}</button>)}</nav>
}
/** Lista y detalle: en escritorio, a la vez; en el teléfono, cada papel es su página, con su dirección y su «Volver». */
function Papel({ id, titulo, detalleT, lista, detalle, pie, volver, clase = '', sola }: { id: string; titulo: string; /** El título de la página del teléfono. */ detalleT?: string; lista: ReactNode; detalle: ReactNode; /** Lo que se puede hacer con él, siempre a la vista en el teléfono. */ pie?: ReactNode; volver: () => void; clase?: string; /** No hay nada que abrir: la lista ocupa la pantalla. */ sola?: boolean }) {
  const { ancha, ver, ponerMenu } = usar()
  if (ancha) return <Seccion titulo={titulo} clase={`pp ${clase} ${sola || !detalle ? 'sola' : ''}`}><div className="pp-l">{lista}</div>{!sola && detalle && <section className="pp-d" aria-label={detalleT ?? titulo}><div className="pp-d-c">{detalle}</div>{pie && <div className="pp-pie">{pie}</div>}</section>}</Seccion>
  if (ver.de && detalle) return <div className={`adm-m sc-m pp-m ${pie ? 'con-pie' : ''}`}><header className="adm-mb"><BotonIcono n="izquierda" nombre={`Volver a ${titulo.toLowerCase()}`} onClick={volver} /><h1 className="titular corta">{detalleT ?? titulo}</h1><BotonIcono n="menu" nombre="Menú" onClick={() => ponerMenu(true)} /></header><main className={`adm-mc ${clase}`}>{detalle}</main>{pie && <div className="pp-pie m">{pie}</div>}{!pie && <BarraCliente />}</div>
  return <Seccion titulo={titulo} clase={`pp ${clase}`} barra={<Fichero id={id} />}>{lista}</Seccion>
}
function Nada({ n, t, a }: { n: NombreIcono; t: string; a?: [string, string, NombreIcono] }) { const c = usar(); return <div className="bloque"><div className="celda sc-hueco pp-nada"><Insignia n={n} de="gema" a="galleta6" t={64} fondo="var(--celda3)" /><b className="subtitulo">{t}</b>{a && <button type="button" className="bt tono" onClick={() => navega(c, a[1], a[0])}><Icono n={a[2]} t={20} />{a[0]}</button>}</div></div> }
/** El elegido va en la dirección. En escritorio, sin elegir, se enseña el primero. */
function useElige<T extends { id: string }>(L: T[]): [T | null, (id: string) => void, () => void] { const { ancha, ver, ir } = usar(), q = L.find((x) => x.id === ver.de) ?? (ancha ? L[0] ?? null : null); return [q, (id) => ir({ id: ver.id, de: id }, ancha), () => ir({ id: ver.id }, true)] }
const abreWhats = (t: string) => window.open(porWhatsApp(t), '_blank', 'noopener')
const Hojita = ({ v }: { v: Pick<VisitaC, 'mes' | 'n'> }) => <span className="hoja"><i>{v.mes}</i><b>{v.n}</b></span>

// ── Visitas e informes ──
/** Pasarla a otro día: solo los que de verdad caben. Al elegir queda puesta. */
function OtroDiaH({ v, elige, cerrar }: { v: VisitaC; elige: (d: OtroDia, tarde: boolean) => void; cerrar: () => void }) {
  const [q, poner] = useState<{ d: OtroDia; tarde: boolean } | null>(null), D = useMemo(() => otrosDias(v), [v])
  return <div className="dn-hoja"><h2 className="titular">Otro día</h2><ul className="pp-dias">{D.map((d) => <li key={d.dia}><b>{d.t}</b>{([['manana', 'Mañana'], ['tarde', 'Tarde']] as const).map(([k, t]) => <button type="button" key={k} disabled={!d[k]} aria-label={`${d.t}, ${t.toLowerCase()}`} aria-pressed={q?.d.dia === d.dia && q.tarde === (k === 'tarde')} onClick={() => poner({ d, tarde: k === 'tarde' })}>{d[k] ? t : '—'}</button>)}</li>)}</ul>
    <button type="button" className="bt en-sol" disabled={!q} onClick={() => { if (q) { elige(q.d, q.tarde); cerrar() } }}>{q ? `Pasarla al ${q.d.t.toLowerCase()}` : 'Elige un día'}</button></div>
}
function Proxima({ v, primera, confirma, otro, senal }: { v: VisitaC; primera: boolean; confirma: () => void; otro: () => void; senal: boolean }) {
  return <div className={`celda ${primera ? 'mar' : ''} pp-prox`}><div className="fila" style={{ gap: 16 }}><Hojita v={v} /><span className="crece"><b className="titular">{v.largo.replace(/ de \d{4}$/, '')}</b>{v.dicho && <span className="subtitulo">{v.dicho[0]!.toUpperCase() + v.dicho.slice(1)}</span>}<span className="etiqueta tinta2">{v.motivo ?? v.que}, con {v.tecnico}</span></span></div>
    {v.estado === 'camino' ? <span className="pildora bien"><Icono n="llave" t={15} />{v.tecnico.split(' ')[0]} está trabajando</span> : <div className="pp-bts">{v.estado === 'confirmar' && <button type="button" className="bt en-sol" disabled={!senal} onClick={confirma}><Icono n="hecho" t={20} />Me viene bien</button>}<button type="button" className="bt tono" disabled={!senal} onClick={otro}>Otro día</button></div>}</div>
}
export function VisitasVista({ d, sel, elegir, volver, confirma, pasa, senal, informe }: { d: VistaVisitas; sel: VisitaC | null; elegir: (id: string) => void; volver: () => void; confirma: (id: string) => void; pasa: (id: string, d: OtroDia, tarde: boolean) => void; senal: boolean; informe: ReactNode }) {
  const [otra, abrir] = useState<VisitaC | null>(null), { ancha } = usar(), c = usar(), p = d.plan
  const lista = <>{d.proximas.length ? <div className="bloque">{d.proximas.map((v, i) => <Proxima key={v.id} v={v} primera={!i} senal={senal} confirma={() => confirma(v.id)} otro={() => abrir(v)} />)}</div> : <div className="bloque"><button type="button" className="celda pp-ir" onClick={() => navega(c, 'pedir', 'Pedir servicio')}><Insignia n="llave" de="cuadrado" a="galleta4" t={48} /><span className="crece"><b className="subtitulo">Sin visitas puestas</b><span className="etiqueta tinta2">Pedir servicio</span></span><Icono n="derecha" t={20} /></button></div>}
    {p && <div className="bloque"><div className="celda pp-plan"><span className="crece"><b className="subtitulo">{p.nombre}</b><span className="etiqueta tinta2">Hasta el {p.vence}, {p.cuota} al mes</span></span><span className="pp-usa"><b className="cifra-s">{p.usadas} de {p.incluidas}</b><small className="tinta2">mantenimientos</small></span></div></div>}
    {d.hechas.length > 0 && <div className="bloque pp-lista"><div className="celda pp-lh"><h2 className="sc-h2">Hechas</h2></div>{d.hechas.map((v) => <button type="button" key={v.id} className="celda pp-f" aria-current={ancha && sel?.id === v.id ? 'true' : undefined} onClick={() => elegir(v.id)}><Hojita v={v} /><span className="crece"><b className="corta">{v.que}</b><small className="tinta2 corta">{v.tecnico}{v.dia < -330 ? `, ${v.largo.slice(-4)}` : ''}</small></span>{v.pendientes > 0 ? <span className="pildora aviso">{v.pendientes} por hacer</span> : <Icono n="derecha" t={18} />}</button>)}</div>}</>
  return <><Papel id="visitas" titulo="Visitas e informes" detalleT={sel ? `Informe del ${sel.n} ${sel.mes}` : undefined} lista={lista} detalle={sel && informe} volver={volver} clase="pp-vis" />
    {createPortal(<Capa abierta={!!otra} cerrar={() => abrir(null)} lado={ancha ? 'der' : 'abajo'} nombre="Otro día" clase="dn-capa">{otra && <OtroDiaH v={otra} cerrar={() => abrir(null)} elige={(q, t) => pasa(otra.id, q, t)} />}</Capa>, document.body)}</>
}
export function Visitas() {
  const c = usar(), { sistema: s, ahora, avisar } = c, S = useNegocio(), { senal } = useSenal(), H = Math.floor(ahora * 4) / 4, d = useMemo(() => vistaVisitas(s, S, H), [s, S, H]), [sel, elegir, volver] = useElige(d.hechas), i = useMemo(() => (sel ? informeCliente(s, sel) : null), [s, sel?.id]) // eslint-disable-line
  return <VisitasVista d={d} sel={sel} elegir={elegir} volver={volver} senal={senal} informe={i && <Informe d={i} pide={(que) => avisar(`Precio de ${que.toLowerCase()} pedido`)} />} confirma={(id) => { confirmar(id); avisar('Confirmada') }} pasa={(id, q, tarde) => { otroDia(id, q.dia, tarde); avisar(`Puesta para el ${q.t.toLowerCase()}, por la ${tarde ? 'tarde' : 'mañana'}`) }} />
}

// ── Cotizaciones ──
const DICE_COT: Record<EstadoCotizacion, [string, string]> = { borrador: ['Borrador', 'gris'], enviada: ['Espera tu respuesta', 'aviso'], aceptada: ['Aceptada', 'bien'], rechazada: ['Dijiste que no', 'gris'], vencida: ['Venció', 'gris'] }
const Lineas = ({ q }: { q: Pick<CotizacionC, 'lineas' | 'subtotal' | 'impuesto' | 'total' | 'moneda' | 'cubierto'> }) => <><table className="pp-lin"><thead className="oculto"><tr><th>Concepto</th><th>Importe</th></tr></thead><tbody>{q.lineas.map((l) => <tr key={l.concepto}><td>{l.concepto}{l.cantidad > 1 && <small className="tinta2">{num(l.cantidad, 0)} × {dinero(l.precio, q.moneda)}</small>}</td><td>{num(l.cantidad * l.precio, 2)}</td></tr>)}</tbody><tfoot><tr><td>Subtotal</td><td>{num(q.subtotal, 2)}</td></tr><tr><td>ITBIS</td><td>{num(q.impuesto, 2)}</td></tr>{q.cubierto && <tr className="cubre"><td>Lo cubre {q.cubierto === 'contrato' ? 'tu plan' : 'la garantía'}</td><td>−{num(q.subtotal + q.impuesto, 2)}</td></tr>}</tfoot></table>
  <div className="pp-tot"><span className="etiqueta tinta2">Total</span><b className="cifra-l">{dinero(q.total, q.moneda)}</b></div></>
function Cotiza({ q, veVisitas }: { q: CotizacionC; veVisitas: () => void }) {
  const [t, tono] = DICE_COT[q.estado]
  return <div className="bloque pp-hoja"><div className="celda pp-papel"><div className="fila entre"><span className="etiqueta tinta2">{q.numero}, {elDia(q.enviada).replace(/^el /, '')}</span><span className={`pildora ${tono}`}>{t}</span></div><h2 className="titular">{q.motivo}</h2><Lineas q={q} />
    <div className="pp-datos"><span><small>{q.vence < 0 ? 'Valía hasta' : 'Vale hasta'}</small><b>{elDia(q.vence)}</b></span><span><small>El trabajo</small><b>≈ {duracion(q.dura)}</b></span></div></div>
    {q.estado === 'aceptada' && q.enviada > -60 && <button type="button" className="celda bien pp-ir" onClick={veVisitas}>{q.visita ? <Hojita v={q.visita} /> : <Insignia n="calendario" de="galleta6" a="galleta9" t={44} />}<span className="crece"><b className="subtitulo">{q.visita ? q.visita.largo : 'Falta poner el día'}</b><span className="etiqueta tinta2">{q.visita ? (q.visita.estado === 'confirmar' ? '¿Te viene bien?' : `Con ${q.visita.tecnico}`) : 'Electsun te lo propone'}</span></span>{q.visita && <Icono n="derecha" t={20} />}</button>}</div>
}
export function CotizacionesVista({ L, sel, elegir, volver, responde, pregunta, veVisitas, senal }: { L: CotizacionC[]; sel: CotizacionC | null; elegir: (id: string) => void; volver: () => void; responde: (id: string, si: boolean) => void; pregunta: (q: CotizacionC) => void; veVisitas: () => void; senal: boolean }) {
  const { ancha } = usar(), [pide, abrir] = useState<'si' | 'no' | null>(null), q = sel
  const lista = !L.length ? <Nada n="factura" t="Ninguna cotización todavía" a={['Pedir servicio', 'pedir', 'llave']} /> : <div className="bloque pp-lista">{L.map((x) => <button type="button" key={x.id} className={`celda pp-f ${x.pide ? 'sol' : ''}`} aria-current={ancha && q?.id === x.id ? 'true' : undefined} onClick={() => elegir(x.id)}><span className="crece"><b className="corta">{x.motivo}</b><small className="tinta2 corta">{x.pide ? `Vale hasta ${elDia(x.vence)}` : `${DICE_COT[x.estado][0]}, ${elDia(x.enviada).replace(/^el /, '')}`}</small></span><b className="n">{x.cubierto ? 'Cubierta' : dinero(x.total, x.moneda)}</b><Icono n="derecha" t={18} /></button>)}</div>
  const pie = q?.pide ? <><button type="button" className="bt en-sol crece" disabled={!senal} onClick={() => abrir('si')}>{senal ? 'Aceptar' : 'Sin conexión'}</button><button type="button" className="bt tono" onClick={() => pregunta(q)}><Icono n="chat" t={20} />Preguntar</button><button type="button" className="bt tono" disabled={!senal} onClick={() => abrir('no')}>{ancha ? 'No, gracias' : 'No'}</button></> : q?.estado === 'vencida' ? <button type="button" className="bt tono crece" onClick={() => pregunta(q)}><Icono n="chat" t={20} />Pedirla otra vez</button> : undefined
  return <><Papel id="cotizaciones" titulo="Cotizaciones" detalleT="Cotización" lista={lista} sola={!L.length} detalle={q && <Cotiza q={q} veVisitas={veVisitas} />} pie={pie} volver={volver} />
    {createPortal(<Capa abierta={!!pide} cerrar={() => abrir(null)} lado={ancha ? 'der' : 'abajo'} nombre={pide === 'no' ? 'Decir que no' : 'Aceptar'} clase="dn-capa">{q && pide && <div className="dn-hoja"><h2 className="titular">{pide === 'si' ? `¿Aceptas ${dinero(q.total, q.moneda)}?` : '¿No te interesa?'}</h2><p className="tinta2">{q.motivo}</p><button type="button" className={`bt ${pide === 'si' ? 'en-sol' : ''}`} onClick={() => { responde(q.id, pide === 'si'); abrir(null) }}>{pide === 'si' ? 'Sí, aceptar' : 'Decir que no'}</button><button type="button" className="bt tono" onClick={() => abrir(null)}>Volver</button></div>}</Capa>, document.body)}</>
}
export function CotizacionesC() {
  const c = usar(), { sistema: s, ahora, avisar } = c, S = useNegocio(), { senal } = useSenal(), H = Math.floor(ahora * 4) / 4, L = useMemo(() => cotizacionesDe(s, S, H), [s, S, H]), [sel, elegir, volver] = useElige(L)
  return <CotizacionesVista L={L} sel={sel} elegir={elegir} volver={volver} senal={senal} veVisitas={() => c.ir({ id: 'visitas' })} pregunta={(q) => abreWhats(mensajeCotizacion(q, s.nombre))} responde={(id, si) => { responder(id, si); if (si) for (const d of [6, 7, 8, 9]) if (agendar(id, { tecnico: 't1', dia: d, hora: 14 }, ahora)) break; avisar(si ? 'Aceptada' : 'Anotado: no te interesa') }} />
}

// ── Facturas ──
const DICE_F: Record<FacturaC['estado'], [string, string]> = { pagada: ['Pagada', 'bien'], pendiente: ['Por pagar', 'aviso'], cubierta: ['La cubre tu plan', 'gris'], anulada: ['Anulada', 'gris'] }, FORMA = Object.fromEntries(FORMAS)
export function FacturasVista({ L, sel, elegir, volver, paga }: { L: FacturaC[]; sel: FacturaC | null; elegir: (id: string) => void; volver: () => void; paga: (F: FacturaC[], yaPago: boolean) => void }) {
  const { ancha } = usar(), [mes, ponMes] = useState<number | null>(null), [todas, ver] = useState(false), debe = L.filter((f) => f.estado === 'pendiente'), M = useMemo(() => pagadoPorMes(L), [L]), total = M.reduce((a, m) => a + m.v, 0), x = mes === null ? null : M[mes]!, V = todas || ancha ? L : L.slice(0, 8), q = sel, anio = [...new Set(debe.map((f) => f.moneda))]
  const barras = (h: number) => <Barras d={M.map((m) => ({ t: m.mes, v: m.v }))} alto={h} u="RD$" color="var(--bateria)" elegida={mes} elegir={ponMes} cada={ancha ? 1 : 1} />
  const lista = !L.length ? <Nada n="billete" t="Ninguna factura todavía" /> : <>
    <div className="bloque">{debe.length > 0 ? <div className="celda sol pp-debe"><span className="etiqueta tinta2">{debe.length === 1 ? 'Por pagar' : `${debe.length} por pagar`}</span>{anio.map((m) => <b className="cifra-l" key={m}>{dinero(debe.filter((f) => f.moneda === m).reduce((a, f) => a + f.total, 0), m)}</b>)}{debe.length > 1 && <button type="button" className="bt en-sol" onClick={() => paga(debe, false)}>Pagar todo</button>}</div> : <div className="celda bien pp-aldia"><Insignia n="hecho" de="galleta12" a="circulo" t={44} fondo="var(--bien)" tinta="var(--celda)" /><b className="titular">Al día</b></div>}
      {total > 0 && <div className="celda sc-med"><div className="cabeza"><h2>{x ? `Pagado en ${x.mes}` : 'Pagado en 12 meses'}</h2><b className="cifra-s">{dinero(x ? x.v : total)}</b></div>{barras(112)}</div>}</div>
    <div className="bloque pp-lista">{V.map((f) => <button type="button" key={f.id} className={`celda pp-f ${f.estado}`} aria-current={ancha && q?.id === f.id ? 'true' : undefined} onClick={() => elegir(f.id)}><span className="crece"><b>{f.concepto}</b><small className="tinta2 corta">{f.estado === 'pagada' ? `Pagada ${elDia(f.pagada!)}` : f.estado === 'pendiente' ? `Desde ${elDia(f.emitida)}` : DICE_F[f.estado][0]}</small></span><b className="n">{dinero(f.total, f.moneda)}</b><Icono n="derecha" t={18} /></button>)}{V.length < L.length && <button type="button" className="celda pp-mas" onClick={() => ver(true)}>Ver las {L.length}</button>}</div></>
  const detalle = q && <div className="bloque pp-hoja"><div className="celda pp-papel"><div className="fila entre"><span className="etiqueta tinta2">{q.numero}, {elDia(q.emitida).replace(/^el /, '')}</span><span className={`pildora ${DICE_F[q.estado][1]}`}>{DICE_F[q.estado][0]}</span></div><h2 className="titular">{q.concepto}</h2><div className="pp-tot"><span className="etiqueta tinta2">Total, con ITBIS</span><b className="cifra-l">{dinero(q.total, q.moneda)}</b></div>
    <div className="pp-datos">{q.pagada !== null && <><span><small>Pagada</small><b>{elDia(q.pagada)}</b></span><span><small>Cómo</small><b>{q.forma ? FORMA[q.forma] : '—'}</b></span></>}{q.comprobante && <span><small>Comprobante fiscal</small><b>{q.comprobante}</b></span>}{q.motivo && <span><small>Por qué</small><b>{q.motivo}</b></span>}</div></div>
    {q.estado === 'pendiente' && <div className="celda pp-pagar"><h3 className="subtitulo">Cómo pagarla</h3><button type="button" className="pp-op" onClick={() => paga([q], false)}><Insignia n="chat" de="galleta9" a="flor" t={44} fondo="var(--sol)" tinta="#2B1700" /><span className="crece"><b>Pedir la cuenta por WhatsApp</b><small className="tinta2">Para transferir</small></span><Icono n="derecha" t={18} /></button><button type="button" className="pp-op" onClick={() => paga([q], true)}><Insignia n="hecho" de="gema" a="galleta6" t={44} /><span className="crece"><b>Ya transferí</b><small className="tinta2">Mandar el comprobante</small></span><Icono n="derecha" t={18} /></button></div>}</div>
  return <Papel id="facturas" titulo="Facturas" detalleT="Factura" lista={lista} sola={!L.length} detalle={detalle} volver={volver} />
}
export function FacturasC() { const { sistema: s } = usar(), S = useNegocio(), L = useMemo(() => facturasDe(s, S), [s, S]), [sel, elegir, volver] = useElige(L); return <FacturasVista L={L} sel={sel} elegir={elegir} volver={volver} paga={(F, ya) => abreWhats(mensajePago(F, s.nombre, ya))} /> }

// ── Garantías ──
/** Cada garantía en la misma escala de años: lo gastado, claro; lo que queda, lleno. */
function Plazos({ E, ancha }: { E: EquipoG[]; ancha: boolean }) {
  const G = E.flatMap((e) => e.garantias), atras = Math.max(...G.map((g) => g.entera - g.quedan)), fin = Math.max(...G.map((g) => g.quedan)), T = atras + fin, X = (d: number) => ((d + atras) / T) * 100, anios = Math.ceil(fin / 365.25), cada = anios > 15 ? (ancha ? 5 : 10) : 2, eje = Array.from({ length: Math.floor(anios / cada) }, (_, i) => (i + 1) * cada).filter((a) => a * 365.25 < fin * 0.97)
  return <div className="bloque pp-gar">{E.map((e) => <div className="celda pp-g" key={e.id}><span className="pp-g-i">{e.id === 'obra' ? <Insignia n="llave" de="galleta4" a="cuadrado" t={48} /> : <ImagenEquipo id={e.eq} alto={56} />}</span><span className="pp-g-n"><b className="corta">{e.cantidad > 1 && e.id !== 'obra' ? `${num(e.cantidad, 0)} × ` : ''}{e.id === 'obra' ? e.nombre : e.modelo}</b><small className="tinta2 corta">{e.id === 'obra' ? 'Mano de obra' : e.nombre}, {e.instalado}</small></span>
    <span className="pp-g-l">{e.garantias.map((g) => <span key={g.id} className={`pp-p ${g.estado}`}><span className="pp-p-t"><span className="corta">{g.concepto}{g.condiciones && <small className="tinta2">{g.condiciones}</small>}</span><b>{g.quedan < 0 ? 'Venció' : queda(g.quedan)}<small className="tinta2">{g.vence}</small></b></span><i role="img" aria-label={`${g.concepto}: ${g.quedan < 0 ? 'venció' : `le quedan ${queda(g.quedan)}, hasta ${g.vence}`}`}>{ancha && eje.map((a) => <u key={a} style={{ left: `${X(a * 365.25)}%` }} />)}<s style={{ left: `${X(g.quedan - g.entera)}%`, right: `${100 - X(Math.min(0, g.quedan))}%` }} />{g.quedan > 0 && <em style={{ left: `${X(0)}%`, right: `${100 - X(g.quedan)}%` }} />}</i></span>)}</span></div>)}
    <div className="celda pp-eje" aria-hidden><span><b style={{ left: `${X(0)}%` }}>Hoy</b>{eje.map((a) => <b key={a} style={{ left: `${X(a * 365.25)}%` }}>{2027 + a}</b>)}</span></div></div>
}
export function GarantiasC() {
  const { sistema: s, ancha } = usar(), E = useMemo(() => garantiasDe(s), [s]), P = E.flatMap((e) => e.garantias.map((g) => ({ e, g }))).filter((q) => q.g.quedan >= 0).sort((a, b) => a.g.quedan - b.g.quedan)[0], pronto = P?.g.estado === 'por_vencer', nombre = (e: EquipoG) => (e.id === 'obra' ? 'La mano de obra' : e.modelo)
  return <Papel id="garantias" titulo="Garantías" volver={() => {}} detalle={null} sola lista={<>{P && <div className="bloque"><div className={`celda ${pronto ? 'sol' : ''} pp-ir`}><Insignia n="escudo" de="galleta9" a="flor" t={52} fondo={pronto ? 'var(--sol)' : 'var(--bienCaja)'} tinta={pronto ? '#2B1700' : 'var(--sobreBien)'} /><span className="crece"><b className="titular">{nombre(P.e)}</b><span className="etiqueta tinta2">Es la primera en vencer, en {queda(P.g.quedan)}</span></span></div></div>}<Plazos E={E} ancha={ancha} /></>} />
}

// ── Documentos ──
const DE_DOC: Record<DocumentoC['tipo'], NombreIcono> = { plano: 'plano', manual: 'documento', garantia: 'escudo', contrato: 'factura', permiso: 'poste', factura: 'billete', otro: 'documento' }
/** Una hoja dibujada: dice qué clase de papel es antes de leerlo. */
const Hojeada = ({ d }: { d: DocumentoC }) => <span className="pp-pag"><i /><Icono n={DE_DOC[d.tipo]} t={34} /><i /><i /><i /><i /></span>
function Visor({ d, cerrar }: { d: DocumentoC; cerrar: () => void }) {
  const { sistema: s, avisar } = usar()
  return <Capa abierta cerrar={cerrar} lado="abajo" entera nombre={d.nombre} clase="pp-visor"><div className="pp-v"><header className="fila"><span className="crece"><b className="titular corta">{d.nombre}</b><small className="etiqueta tinta2">{d.formato === 'pdf' ? 'PDF' : 'Foto'}, {pesa(d.bytes)}</small></span><BotonIcono n="descargar" nombre="Descargar" onClick={() => avisar(`Descargando ${d.nombre.toLowerCase()}`)} /><BotonIcono n="cerrar" nombre="Cerrar" onClick={cerrar} /></header>
    <div className="pp-v-c">{d.vista ? <FotoVisita f={d.vista} x={itemDelCliente(s)} alto={Math.min(620, innerHeight * 0.66)} /> : <article className="pp-v-h"><span className="fila entre"><b>Electsun</b><small>{d.subido}</small></span><h3>{d.nombre}</h3><p>{s.nombre}, {s.sector}</p>{Array.from({ length: 13 }, (_, i) => <i key={i} style={{ width: `${[96, 88, 93, 54][i % 4]}%` }} />)}</article>}</div></div></Capa>
}
export function DocumentosC() {
  const { sistema: s, ver, ir } = usar(), { senal } = useSenal(), L = useMemo(() => documentosDe(s), [s]), d = L.find((x) => x.id === ver.de) ?? null, x = itemDelCliente(s)
  return <><Papel id="documentos" titulo="Documentos" volver={() => {}} sola detalle={null} lista={!L.length ? <Nada n="documento" t="Ningún documento todavía" /> : <div className="pp-docs">{L.map((q) => <button type="button" key={q.id} className="pp-doc" disabled={!senal} onClick={() => ir({ id: 'documentos', de: q.id })}><span className="pp-doc-v">{q.vista ? <FotoVisita f={q.vista} x={x} alto={132} /> : <Hojeada d={q} />}</span><span className="pp-doc-t"><b>{q.nombre}</b><small className="tinta2">{senal ? `${NOMBRE_DOC[q.tipo] === 'Otro' ? 'Foto' : NOMBRE_DOC[q.tipo]}, ${q.subido}` : 'Sin conexión'}</small></span></button>)}</div>} />{d && <Visor d={d} cerrar={() => ir({ id: 'documentos' }, true)} />}</>
}
