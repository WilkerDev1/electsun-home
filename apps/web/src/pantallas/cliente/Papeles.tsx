import { DeElCliente, tapado } from '../../ui/DeElCliente.tsx'
import { encendida, paginaApagada } from '../../datos/funciones.ts'
import { segunFalla } from '../../datos/app.ts'
import { useEffect, useMemo, useReducer, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { usar } from '../../contexto'
import { duracion, num } from '../../datos/modelo.ts'
import { pedirServicio } from '../../datos/hogar.ts'
import { FORMAS, type EstadoCotizacion } from '../../datos/negocio.ts'
import { misSolicitudes } from '../../datos/mio.ts'
import { abierta, anioEn, confirmar, contacto, cotizacionesDe, dinero, documentosDe, elDia, facturasDe, garantiasDe, informeCliente, itemDelCliente, mensajeCotizacion, mensajePago, NOMBRE_DOC, otrosDias, pagadoPorMes, pasar, pesa, porWhatsApp, queda, responder, visitasDe, type CotizacionC, type DocumentoC, type EquipoG, type FacturaC, type OtroDia, type VisitaC, type VistaVisitas } from '../../datos/papeles.ts'
import { ImagenEquipo } from '../equipos'
import { Barras } from '../../graficas/Varias'
import { Icono, type NombreIcono } from '../../iconos'
import { BotonIcono, Carga, Insignia } from '../../ui/base'
import { Capa, navega } from '../../ui/Navegacion'
import { Informe } from '../informe/Informe'
import { MiCuota } from './Cuota'
import { FotoVisita } from '../sistema/Secciones'
import { BarraCliente, Hueco, Seccion } from './comun'
import { useSenal } from '../visita/almacen.ts'
import { FotoApi } from '../../ui/FotoApi.tsx'

// ── Lo común ──
const SECCIONES = [['visitas', 'Visitas'], ['cotizaciones', 'Cotizaciones'], ['facturas', 'Facturas'], ['garantias', 'Garantías'], ['documentos', 'Documentos']] as const
/** En el teléfono, de un papel a otro sin pasar por el menú. */
function Fichero({ id }: { id: string }) {
  const c = usar(); useEffect(() => {
    const ve = () => document.querySelector('.pp-tabs [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' })
    ve(); void document.fonts?.ready.then(ve) // Con la letra puesta, las pestañas miden más.
  }, [id])
  return <nav className="pp-tabs" aria-label="Servicio y papeles">{SECCIONES.filter(([q]) => !paginaApagada(q)).map(([q, t]) => <button type="button" key={q} aria-current={q === id ? 'page' : undefined} onClick={() => q !== id && c.ir({ id: q }, true)}>{t}</button>)}</nav>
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
/** Lo que se manda a la oficina y puede no salir: mientras va no se repite, y si falla se dice por qué. */
function useManda(): [boolean, (f: () => Promise<string | null>, bien: string) => Promise<boolean>] {
  const { avisar } = usar(), [va, ir] = useState(false), [, otra] = useReducer((n: number) => n + 1, 0)
  return [va, async (f, bien) => { if (va) return false; ir(true); const mal = await f(); ir(false); otra(); avisar(mal ?? bien); return !mal }]
}
/** Mientras no se sabe lo que hay, la misma página con su porqué. */
const Falta = ({ id, titulo, f }: { id: string; titulo: string; f: Parameters<typeof Hueco>[0]['f'] | null }) => <Papel id={id} titulo={titulo} volver={() => {}} detalle={null} sola lista={<Hueco f={f ?? 'cargando'} que={titulo} />} />
const Hojita = ({ v }: { v: Pick<VisitaC, 'mes' | 'n'> }) => <span className="hoja"><i>{v.mes}</i><b>{v.n}</b></span>

// ── Visitas e informes ──
const pronto = (t: string) => /^(hoy|mañana)$/i.test(t)
/** Pasarla a otro día: solo los que de verdad caben. Al elegir queda puesta. */
function OtroDiaH({ v, elige, va }: { v: VisitaC; elige: (d: OtroDia, tarde: boolean) => void; va: boolean }) {
  usar(); const [q, poner] = useState<{ d: OtroDia; tarde: boolean } | null>(null), { L: D, falta } = otrosDias(v)
  if (!D?.length) return <div className="dn-hoja"><h2 className="titular">Otro día</h2>{D ? <p className="subtitulo">No queda ningún día libre. Llama a la oficina.</p> : falta === 'cargando' ? <Carga /> : <p className="subtitulo">No se pudieron cargar los días</p>}</div>
  return <div className="dn-hoja"><h2 className="titular">Otro día</h2><ul className="pp-dias">{D.map((d) => <li key={d.dia}><b>{d.t}</b>{([['manana', 'Mañana'], ['tarde', 'Tarde']] as const).map(([k, t]) => <button type="button" key={k} disabled={!d[k]} aria-label={`${d.t}, ${t.toLowerCase()}`} aria-pressed={q?.d.dia === d.dia && q.tarde === (k === 'tarde')} onClick={() => poner({ d, tarde: k === 'tarde' })}>{d[k] ? t : '—'}</button>)}</li>)}</ul>
    <button type="button" className="bt en-sol pp-pon" disabled={!q || va} onClick={() => { if (q) elige(q.d, q.tarde) }}>{q ? `Pasarla ${pronto(q.d.t) ? 'a' : 'al'} ${q.d.t.toLowerCase()}` : 'Elige un día'}</button></div>
}
function Proxima({ v, primera, confirma, otro, senal }: { v: VisitaC; primera: boolean; confirma: () => void; otro: () => void; senal: boolean }) {
  return <div className={`celda ${primera ? 'mar' : ''} pp-prox`}><div className="fila" style={{ gap: 16 }}>{v.estado === 'sindia' ? <Insignia n="calendario" de="galleta6" a="galleta9" t={52} /> : <Hojita v={v} />}<span className="crece"><b className="titular">{v.estado === 'sindia' ? 'Falta poner el día' : v.largo}</b>{v.dicho && v.estado !== 'viene' && v.estado !== 'trabaja' && v.estado !== 'informe' && <span className="subtitulo">{v.dicho[0]!.toUpperCase() + v.dicho.slice(1)}</span>}<span className="etiqueta tinta2">{v.motivo ?? v.que}{v.tecnico && `, con ${v.tecnico}`}</span></span></div>
    {v.estado === 'trabaja' ? <span className="pildora bien"><Icono n="llave" t={15} />{v.tecnico ? `${v.tecnico.split(' ')[0]} está trabajando` : 'Trabajando'}</span> : v.estado === 'viene' ? <span className="pildora bien"><Icono n="visita" t={15} />{v.llega ? `Va de camino, llega ≈ ${v.llega}` : 'Va de camino'}</span> : v.estado === 'informe' ? <span className="pildora"><Icono n="documento" t={15} />Preparando el informe</span> : v.estado !== 'sindia' && <div className="pp-bts">{v.estado === 'confirmar' && <button type="button" className="bt en-sol" disabled={!senal} onClick={confirma}><Icono n="hecho" t={20} />Me viene bien</button>}<button type="button" className="bt tono" disabled={!senal} onClick={otro}>Otro día</button></div>}</div>
}
export function VisitasVista({ d, sel, elegir, volver, confirma, pasa, senal, va, informe }: { d: VistaVisitas; sel: VisitaC | null; elegir: (id: string) => void; volver: () => void; confirma: (v: VisitaC) => void; pasa: (v: VisitaC, d: OtroDia, tarde: boolean) => Promise<boolean>; senal: boolean; va: boolean; informe: ReactNode }) {
  const [otra, abrir] = useState<VisitaC | null>(null), { ancha } = usar(), c = usar(), p = d.plan
  const S = misSolicitudes(), pedido = Array.isArray(S) ? S.find((q) => q.de === c.sistema.id && q.estado === 'enviada') : undefined
  const lista = <>{d.proximas.length ? <div className="bloque">{d.proximas.map((v, i) => <Proxima key={v.id} v={v} primera={!i} senal={senal && !va} confirma={() => confirma(v)} otro={() => abrir(v)} />)}</div> : pedido ? <div className="bloque"><button type="button" className="celda pp-ir" onClick={() => navega(c, 'ayuda', 'Ayuda')}><Insignia n="reloj" de="galleta6" a="galleta9" t={48} /><span className="crece"><b className="subtitulo">Falta poner el día</b><span className="etiqueta tinta2 corta">{pedido.detalle || pedido.que}</span></span><Icono n="derecha" t={20} /></button></div> : <div className="bloque"><button type="button" className="celda pp-ir" onClick={() => navega(c, 'pedir', 'Pedir servicio')}><Insignia n="llave" de="cuadrado" a="galleta4" t={48} /><span className="crece"><b className="subtitulo">Sin visitas puestas</b><span className="etiqueta tinta2">{d.toca ? `El mantenimiento toca ${d.toca}` : 'Pedir servicio'}</span></span><Icono n="derecha" t={20} /></button></div>}
    {p && <div className="bloque"><div className="celda pp-plan"><span className="crece"><b className="subtitulo">{p.nombre}</b><span className="etiqueta tinta2">{p.vencido ? 'Venció' : 'Hasta'} el {p.vence}{p.cuota && `, ${p.cuota}`}</span></span>{p.incluidas !== null && <span className="pp-usa"><b className="cifra-s">{p.usadas} de {p.incluidas}</b><small className="tinta2">{p.incluidas === 1 ? 'mantenimiento' : 'mantenimientos'}</small></span>}</div><MiCuota /></div>}
    {tapado() && <DeElCliente />}
    {d.hechas.length > 0 && <div className="bloque pp-lista"><div className="celda pp-lh"><h2 className="sc-h2">Hechas</h2></div>{d.hechas.map((v) => <button type="button" key={v.id} className="celda pp-f" aria-current={ancha && sel?.id === v.id ? 'true' : undefined} onClick={() => elegir(v.id)}><Hojita v={v} /><span className="crece"><b className="corta">{v.que}</b><small className="tinta2 corta">{[v.tecnico, / (\d{4})$/.exec(v.largo)?.[1]].filter(Boolean).join(', ')}</small></span><Icono n="derecha" t={18} /></button>)}</div>}</>
  return <><Papel id="visitas" titulo="Visitas e informes" detalleT={sel ? `Informe del ${sel.n} ${sel.mes}` : undefined} lista={lista} detalle={sel && informe} volver={volver} clase="pp-vis" />
    {createPortal(<Capa abierta={!!otra} cerrar={() => abrir(null)} lado={ancha ? 'der' : 'abajo'} entera nombre="Otro día" clase="dn-capa">{otra && <OtroDiaH v={otra} va={va} elige={(q, t) => void pasa(otra, q, t).then((ya) => ya && abrir(null))} />}</Capa>, document.body)}</>
}
export function Visitas() {
  const c = usar(), { sistema: s, ahora } = c, { L: d, falta } = visitasDe(s, ahora), { senal } = useSenal(), [va, manda] = useManda(), [sel, elegir, volver] = useElige(d?.hechas ?? []), i = sel && informeCliente(s, sel)
  if (!d) return <Falta id="visitas" titulo="Visitas e informes" f={falta} />
  const pide = (que: string) => void manda(() => pedirServicio(s, 'expansion', `Precio de: ${que}`), 'Precio pedido. La oficina te contacta')
  return <VisitasVista d={d} sel={sel} elegir={elegir} volver={volver} senal={senal} va={va} informe={i && (i.L ? <Informe d={i.L} pide={senal && !va && encendida('cotizaciones') ? pide : undefined} /> : <Hueco f={i.falta ?? 'cargando'} que="El informe" />)} confirma={(v) => void manda(() => confirmar(s, v), 'Confirmada')} pasa={(v, q, tarde) => manda(() => pasar(s, v, q, tarde), `Puesta para ${pronto(q.t) ? '' : 'el '}${q.t.toLowerCase()}, por la ${tarde ? 'tarde' : 'mañana'}`)} />
}

// ── Cotizaciones ──
const DICE_COT: Record<EstadoCotizacion, [string, string]> = { borrador: ['Borrador', 'gris'], enviada: ['Espera tu respuesta', 'aviso'], aceptada: ['Aceptada', 'bien'], rechazada: ['Dijiste que no', 'gris'], vencida: ['Venció', 'gris'] }
const Lineas = ({ q }: { q: Pick<CotizacionC, 'lineas' | 'subtotal' | 'impuesto' | 'total' | 'moneda' | 'cubierto'> }) => <><table className="pp-lin"><thead className="oculto"><tr><th>Concepto</th><th>Importe</th></tr></thead><tbody>{q.lineas.map((l) => <tr key={l.concepto}><td>{l.concepto}{l.cantidad > 1 && <small className="tinta2">{num(l.cantidad, 0)} × {dinero(l.precio, q.moneda)}</small>}</td><td>{num(l.cantidad * l.precio, 2)}</td></tr>)}</tbody><tfoot><tr><td>Subtotal</td><td>{num(q.subtotal, 2)}</td></tr><tr><td>ITBIS</td><td>{num(q.impuesto, 2)}</td></tr>{q.cubierto && <tr className="cubre"><td>{q.cubierto === 'garantia' ? 'Lo cubre la garantía' : encendida('planes') ? 'Lo cubre tu plan' : 'Sin costo'}</td><td>−{num(q.subtotal + q.impuesto, 2)}</td></tr>}</tfoot></table>
  <div className="pp-tot"><span className="etiqueta tinta2">Total</span><b className="cifra-l">{dinero(q.total, q.moneda)}</b></div></>
function Cotiza({ q, veVisitas }: { q: CotizacionC; veVisitas: () => void }) {
  const [t, tono] = DICE_COT[q.estado]
  return <div className="bloque pp-hoja"><div className="celda pp-papel"><div className="fila entre"><span className="etiqueta tinta2">{[q.numero, q.enviada !== null && elDia(q.enviada).replace(/^el /, '')].filter(Boolean).join(', ')}</span><span className={`pildora ${tono}`}>{t}</span></div><h2 className="titular">{q.motivo}</h2>{q.nota && <p className="pp-nota">{q.nota}</p>}<Lineas q={q} />
    <div className="pp-datos"><span><small>{q.vence < 0 ? 'Valía hasta' : 'Vale hasta'}</small><b>{elDia(q.vence)}</b></span>{q.dura !== null && <span><small>El trabajo</small><b>≈ {duracion(q.dura)}</b></span>}</div></div>
    {q.estado === 'aceptada' && q.visita?.estado !== 'hecha' && (q.visita || (q.enviada ?? -99) > -60) && <button type="button" className="celda bien pp-ir" onClick={veVisitas}>{q.visita && q.visita.estado !== 'sindia' ? <Hojita v={q.visita} /> : <Insignia n="calendario" de="galleta6" a="galleta9" t={44} />}<span className="crece"><b className="subtitulo">{q.visita && q.visita.estado !== 'sindia' ? q.visita.largo : 'Falta poner el día'}</b><span className="etiqueta tinta2">{q.visita && q.visita.estado !== 'sindia' ? (q.visita.estado === 'confirmar' ? '¿Te viene bien?' : q.visita.tecnico ? `Con ${q.visita.tecnico}` : q.visita.que) : 'Electsun te lo propone'}</span></span>{q.visita && <Icono n="derecha" t={20} />}</button>}</div>
}
export function CotizacionesVista({ L, sel, elegir, volver, responde, pregunta, repide, veVisitas, senal, va }: { L: CotizacionC[]; sel: CotizacionC | null; elegir: (id: string) => void; volver: () => void; responde: (q: CotizacionC, si: boolean) => Promise<boolean>; /** Nulo: no hay número a donde preguntar. */ pregunta: ((q: CotizacionC) => void) | null; repide: (q: CotizacionC) => void; veVisitas: () => void; senal: boolean; va: boolean }) {
  const { ancha } = usar(), [pide, abrir] = useState<'si' | 'no' | null>(null), q = sel
  const lista = !L.length ? <Nada n="factura" t="Ninguna cotización todavía" a={['Pedir servicio', 'pedir', 'llave']} /> : <div className="bloque pp-lista">{L.map((x) => <button type="button" key={x.id} className={`celda pp-f ${x.pide ? 'sol' : ''}`} aria-current={ancha && q?.id === x.id ? 'true' : undefined} onClick={() => elegir(x.id)}><span className="crece"><b>{x.motivo}</b><small className="tinta2 corta">{x.pide ? `Vale hasta ${elDia(x.vence)}` : [DICE_COT[x.estado][0], x.enviada !== null && elDia(x.enviada).replace(/^el /, '')].filter(Boolean).join(', ')}</small></span><b className="n">{x.cubierto ? 'Cubierta' : dinero(x.total, x.moneda)}</b><Icono n="derecha" t={18} /></button>)}</div>
  const pie = q?.pide ? <><button type="button" className="bt en-sol crece" disabled={!senal} onClick={() => abrir('si')}>{senal ? 'Aceptar' : segunFalla('Sin conexión')}</button>{pregunta && <button type="button" className="bt tono" onClick={() => pregunta(q)}><Icono n="chat" t={20} />Preguntar</button>}<button type="button" className="bt tono" disabled={!senal} onClick={() => abrir('no')}>{ancha ? 'No, gracias' : 'No'}</button></> : q?.estado === 'vencida' ? <button type="button" className="bt tono crece" disabled={!senal || va} onClick={() => repide(q)}><Icono n="factura" t={20} />Pedirla otra vez</button> : undefined
  return <><Papel id="cotizaciones" titulo="Cotizaciones" detalleT="Cotización" lista={lista} sola={!L.length} detalle={q && <Cotiza q={q} veVisitas={veVisitas} />} pie={pie} volver={volver} />
    {createPortal(<Capa abierta={!!pide} cerrar={() => abrir(null)} lado={ancha ? 'der' : 'abajo'} entera nombre={pide === 'no' ? 'Decir que no' : 'Aceptar'} clase="dn-capa">{q && pide && <div className="dn-hoja"><h2 className="titular">{pide === 'si' ? `¿Aceptas ${dinero(q.total, q.moneda)}?` : '¿No te interesa?'}</h2><p className="tinta2">{q.motivo}</p><button type="button" disabled={va} className={`bt ${pide === 'si' ? 'en-sol' : ''}`} onClick={() => void responde(q, pide === 'si').then((ya) => ya && abrir(null))}>{pide === 'si' ? 'Sí, aceptar' : 'Decir que no'}</button><button type="button" className="bt tono" onClick={() => abrir(null)}>Volver</button></div>}</Capa>, document.body)}</>
}
export function CotizacionesC() {
  const c = usar(), { sistema: s, ahora } = c, { L, falta } = cotizacionesDe(s, ahora), { senal } = useSenal(), [va, manda] = useManda(), [sel, elegir, volver] = useElige(L ?? [])
  // Está abierta delante de quien la recibió. En la lista, no.
  useEffect(() => { if (sel) abierta(sel) }, [sel?.id, sel?.pide]) // eslint-disable-line
  if (tapado()) return <Seccion titulo="Cotizaciones" clase="sc-libre"><DeElCliente /></Seccion>
  if (!L) return <Falta id="cotizaciones" titulo="Cotizaciones" f={falta} />
  return <CotizacionesVista L={L} sel={sel} elegir={elegir} volver={volver} senal={senal} va={va} veVisitas={() => c.ir({ id: 'visitas' })} pregunta={contacto().whatsapp ? (q) => abreWhats(mensajeCotizacion(q, s.nombre)) : null} repide={(q) => void manda(() => pedirServicio(s, 'otro', `Otra vez la cotización ${q.numero}: ${q.motivo}`), 'Pedida. La oficina te contacta')} responde={(q, si) => manda(() => responder(s, q, si), si ? 'Aceptada' : 'Anotado: no te interesa')} />
}

// ── Facturas ──
const DICE_F: Record<FacturaC['estado'], [string, string]> = { pagada: ['Pagada', 'bien'], pendiente: ['Por pagar', 'aviso'], cubierta: ['La cubre tu plan', 'gris'], anulada: ['Anulada', 'gris'] }, FORMA = Object.fromEntries(FORMAS)
export function FacturasVista({ L, sel, elegir, volver, whats, senal, paga }: { L: FacturaC[]; sel: FacturaC | null; elegir: (id: string) => void; volver: () => void; /** Con WhatsApp se pide la cuenta por ahí; sin él, va como solicitud. */ whats: boolean; senal: boolean; paga: (F: FacturaC[], yaPago: boolean) => void }) {
  const { ancha } = usar(), [mes, ponMes] = useState<number | null>(null), [todas, ver] = useState(false), debe = L.filter((f) => f.estado === 'pendiente'), mon = L.some((f) => f.estado === 'pagada' && f.moneda === 'DOP') || !L.length ? 'DOP' as const : 'USD' as const, otras = L.some((f) => f.estado === 'pagada' && f.moneda !== mon), M = pagadoPorMes(L, mon), total = M.reduce((a, m) => a + m.v, 0), x = mes === null ? null : M[mes]!, V = todas || ancha ? L : L.slice(0, 8), q = sel, anio = [...new Set(debe.map((f) => f.moneda))]
  const barras = (h: number) => <Barras d={M.map((m) => ({ t: m.mes, v: m.v || null }))} alto={h} u={mon === 'USD' ? 'US$' : 'RD$'} color="var(--bateria)" elegida={mes} elegir={ponMes} />
  const lista = !L.length ? <><Nada n="billete" t="Ninguna factura todavía" /><MiCuota suelta /></> : <>
    <div className="bloque">{debe.length > 0 ? <div className="celda sol pp-debe"><span className="etiqueta tinta2">{debe.length === 1 ? 'Por pagar' : `${debe.length} por pagar`}</span>{anio.map((m) => <b className="cifra-l" key={m}>{dinero(debe.filter((f) => f.moneda === m).reduce((a, f) => a + f.total, 0), m)}</b>)}{debe.length > 1 && <button type="button" className="bt en-sol" disabled={!senal} onClick={() => paga(debe, false)}>Pagar todo</button>}</div> : <div className="celda bien pp-aldia"><Insignia n="hecho" de="galleta12" a="circulo" t={44} fondo="var(--bien)" tinta="var(--celda)" /><b className="titular">Al día</b></div>}
      {total > 0 && <div className="celda sc-med"><div className="cabeza"><h2>{x ? `Pagado en ${x.mes}` : 'Pagado en 12 meses'}{otras && (mon === 'DOP' ? ', en pesos' : ', en dólares')}</h2><b className="cifra-s">{dinero(x ? x.v : total, mon)}</b></div>{barras(112)}</div>}</div>
    <div className="bloque pp-lista">{V.map((f) => <button type="button" key={f.id} className={`celda pp-f ${f.estado}`} aria-current={ancha && q?.id === f.id ? 'true' : undefined} onClick={() => elegir(f.id)}><span className="crece"><b>{f.concepto}</b><small className="tinta2 corta">{f.estado === 'pagada' ? f.pagada === null ? 'Pagada' : `Pagada ${elDia(f.pagada)}` : f.estado === 'pendiente' ? f.apuntada === undefined ? `Desde ${elDia(f.emitida)}` : `Apuntado ${elDia(f.apuntada)}` : DICE_F[f.estado][0]}</small></span><b className="n">{dinero(f.total, f.moneda)}</b><Icono n="derecha" t={18} /></button>)}{V.length < L.length && <button type="button" className="celda pp-mas" onClick={() => ver(true)}>Ver las {L.length}</button>}</div><MiCuota suelta /></>
  const detalle = q && <div className="bloque pp-hoja"><div className="celda pp-papel"><div className="fila entre"><span className="etiqueta tinta2">{q.numero}, {q.apuntada === undefined ? elDia(q.emitida).replace(/^el /, '') : `apuntado ${elDia(q.apuntada)}`}</span><span className={`pildora ${DICE_F[q.estado][1]}`}>{DICE_F[q.estado][0]}</span></div><h2 className="titular">{q.concepto}</h2><div className="pp-tot"><span className="etiqueta tinta2">Total, con ITBIS</span><b className="cifra-l">{dinero(q.total, q.moneda)}</b></div>
    <div className="pp-datos">{q.estado === 'pagada' && <><span><small>Pagada</small><b>{q.pagada === null ? '—' : elDia(q.pagada)}</b></span><span><small>Cómo</small><b>{q.forma ? FORMA[q.forma] : '—'}</b></span></>}{q.comprobante && <span><small>Comprobante fiscal</small><b>{q.comprobante}</b></span>}{q.motivo && <span><small>Por qué</small><b>{q.motivo}</b></span>}</div></div>
    {q.estado === 'pendiente' && <div className="celda pp-pagar"><h3 className="subtitulo">Cómo pagarla</h3><button type="button" className="pp-op" disabled={!senal} onClick={() => paga([q], false)}><Insignia n="chat" de="galleta9" a="flor" t={44} fondo="var(--sol)" tinta="#2B1700" /><span className="crece"><b>{whats ? 'Pedir la cuenta por WhatsApp' : 'Pedir la cuenta'}</b><small className="tinta2">Para transferir</small></span><Icono n="derecha" t={18} /></button>{whats && <button type="button" className="pp-op" onClick={() => paga([q], true)}><Insignia n="hecho" de="gema" a="galleta6" t={44} /><span className="crece"><b>Ya transferí</b><small className="tinta2">Mandar el comprobante</small></span><Icono n="derecha" t={18} /></button>}</div>}</div>
  return <Papel id="facturas" titulo="Facturas" detalleT="Factura" lista={lista} sola={!L.length} detalle={detalle} volver={volver} />
}
export function FacturasC() {
  const { sistema: s } = usar(), { L, falta } = facturasDe(s), { senal } = useSenal(), [, manda] = useManda(), [sel, elegir, volver] = useElige(L ?? []), whats = !!contacto().whatsapp
  if (tapado()) return <Seccion titulo="Facturas" clase="sc-libre"><DeElCliente /></Seccion>
  if (!L) return <Falta id="facturas" titulo="Facturas" f={falta} />
  return <FacturasVista L={L} sel={sel} elegir={elegir} volver={volver} whats={whats} senal={senal} paga={(F, ya) => (whats ? abreWhats(mensajePago(F, s.nombre, ya)) : void manda(() => pedirServicio(s, 'otro', mensajePago(F, s.nombre, false)), 'Pedida. La oficina te contacta'))} />
}

// ── Garantías ──
/** Cada garantía en la misma escala de años: lo gastado, claro; lo que queda, lleno. */
function Plazos({ E, ancha }: { E: EquipoG[]; ancha: boolean }) {
  const G = E.flatMap((e) => e.garantias), atras = Math.max(0, ...G.map((g) => (g.entera === null ? Math.max(0, -g.quedan) : g.entera - g.quedan))), fin = Math.max(1, ...G.map((g) => g.quedan)), T = atras + fin, X = (d: number) => ((d + atras) / T) * 100, anios = Math.ceil(fin / 365.25), cada = anios > 15 ? (ancha ? 5 : 10) : 2, eje = Array.from({ length: Math.floor(anios / cada) }, (_, i) => (i + 1) * cada).filter((a) => a * 365.25 < fin * 0.97)
  return <div className="bloque pp-gar">{E.map((e) => <div className="celda pp-g" key={e.id}><span className="pp-g-i">{e.eq === null ? <Insignia n="llave" de="galleta4" a="cuadrado" t={48} /> : <ImagenEquipo id={e.eq} alto={56} />}</span><span className="pp-g-n"><b>{e.cantidad > 1 && e.id !== 'obra' ? `${num(e.cantidad, 0)} × ` : ''}{e.id === 'obra' ? e.nombre : e.modelo}</b><small className="tinta2 corta">{[e.id === 'obra' ? 'Mano de obra' : e.nombre, e.instalado].filter(Boolean).join(', ')}</small></span>
    <span className="pp-g-l">{!e.garantias.length && <small className="tinta2">Sin garantía anotada</small>}{e.garantias.map((g) => <span key={g.id} className={`pp-p ${g.estado}`}><span className="pp-p-t"><span className="corta">{g.concepto}{g.condiciones && <small className="tinta2">{g.condiciones}</small>}</span><b>{g.quedan < 0 ? 'Venció' : queda(g.quedan)}<small className="tinta2">{g.vence}</small></b></span><i role="img" aria-label={`${g.concepto}: ${g.quedan < 0 ? 'venció' : `le quedan ${queda(g.quedan)}, hasta ${g.vence}`}`}>{ancha && eje.map((a) => <u key={a} style={{ left: `${X(a * 365.25)}%` }} />)}{(g.entera !== null || g.quedan < 0) && <s style={{ left: `${X(g.entera === null ? g.quedan : g.quedan - g.entera)}%`, right: `${100 - X(Math.min(0, g.quedan))}%` }} />}{g.quedan > 0 && <em style={{ left: `${X(0)}%`, right: `${100 - X(g.quedan)}%` }} />}</i></span>)}</span></div>)}
    <div className="celda pp-eje" aria-hidden><span><b style={{ left: `${X(0)}%` }}>Hoy</b>{eje.map((a) => <b key={a} style={{ left: `${X(a * 365.25)}%` }}>{anioEn(a * 365.25)}</b>)}</span></div></div>
}
export function GarantiasC() {
  const { sistema: s, ancha } = usar(), { L: E, falta } = garantiasDe(s); if (!E) return <Falta id="garantias" titulo="Garantías" f={falta} />
  const P = E.flatMap((e) => e.garantias.map((g) => ({ e, g }))).filter((q) => q.g.quedan >= 0).sort((a, b) => a.g.quedan - b.g.quedan)[0], pronto = P?.g.estado === 'por_vencer', nombre = (e: EquipoG) => (e.id === 'obra' ? 'La mano de obra' : e.modelo)
  return <Papel id="garantias" titulo="Garantías" volver={() => {}} detalle={null} sola lista={!E.some((e) => e.garantias.length) ? <Nada n="escudo" t="Ninguna garantía anotada" /> : <>{P && <div className="bloque"><div className={`celda ${pronto ? 'sol' : ''} pp-ir`}><Insignia n="escudo" de="galleta9" a="flor" t={52} fondo={pronto ? 'var(--sol)' : 'var(--bienCaja)'} tinta={pronto ? '#2B1700' : 'var(--sobreBien)'} /><span className="crece"><b className="titular">{nombre(P.e)}</b><span className="etiqueta tinta2">{P.g.quedan ? `Es la primera en vencer, en ${queda(P.g.quedan)}` : 'Vence hoy'}</span></span></div></div>}<Plazos E={E} ancha={ancha} /></>} />
}

// ── Documentos ──
const DE_DOC: Record<DocumentoC['tipo'], NombreIcono> = { plano: 'plano', manual: 'documento', garantia: 'escudo', contrato: 'factura', permiso: 'poste', factura: 'billete', otro: 'documento' }
/** Una hoja dibujada: dice qué clase de papel es antes de leerlo. */
const Hojeada = ({ d }: { d: DocumentoC }) => <span className="pp-pag"><i /><Icono n={DE_DOC[d.tipo]} t={34} /><i /><i /><i /><i /></span>
function Visor({ d, cerrar }: { d: DocumentoC; cerrar: () => void }) {
  const { sistema: s, avisar } = usar()
  return <Capa abierta cerrar={cerrar} lado="abajo" entera nombre={d.nombre} clase="pp-visor"><div className="pp-v"><header className="fila"><span className="crece"><b className="titular corta">{d.nombre}</b><small className="etiqueta tinta2">{d.formato === 'pdf' ? 'PDF' : 'Foto'}, {pesa(d.bytes)}</small></span>{d.baja ? <a className="ic" href={d.baja} download aria-label="Descargar" title="Descargar"><Icono n="descargar" /></a> : <BotonIcono n="descargar" nombre="Descargar" onClick={() => avisar(`Descargando ${d.nombre.toLowerCase()}`)} />}<BotonIcono n="cerrar" nombre="Cerrar" onClick={cerrar} /></header>
    <div className="pp-v-c">{d.abre ? <a className="pp-v-i" href={d.abre} target="_blank" rel="noopener" aria-label={`Abrir ${d.nombre} aparte`}><FotoApi src={d.abre} alt={d.nombre} /></a> : d.vista ? <FotoVisita f={d.vista} x={itemDelCliente(s)} alto={Math.min(620, innerHeight * 0.66)} /> : <article className="pp-v-h"><span className="fila entre"><b>Electsun</b><small>{d.subido}</small></span><h3>{d.nombre}</h3><p>{[s.nombre, s.sector].filter(Boolean).join(', ')}</p>{Array.from({ length: 13 }, (_, i) => <i key={i} style={{ width: `${[96, 88, 93, 54][i % 4]}%` }} />)}</article>}</div></div></Capa>
}
export function DocumentosC() {
  const { sistema: s, ver, ir } = usar(), { senal } = useSenal(), { L, falta } = documentosDe(s); if (!L) return <Falta id="documentos" titulo="Documentos" f={falta} />
  const d = L.find((x) => x.id === ver.de && x.vista) ?? L.find((x) => x.id === ver.de && !x.abre) ?? null, x = itemDelCliente(s)
  return <><Papel id="documentos" titulo="Documentos" volver={() => {}} sola detalle={null} lista={<>{tapado() && <DeElCliente />}{!L.length ? <Nada n="documento" t="Ningún documento todavía" /> : <div className="pp-docs">{L.map((q) => { const D = <><span className="pp-doc-v">{q.vista ? <FotoVisita f={q.vista} x={x} alto={132} /> : <Hojeada d={q} />}</span><span className="pp-doc-t"><b>{q.nombre}</b><small className="tinta2">{senal ? `${NOMBRE_DOC[q.tipo] === 'Otro' ? 'Foto' : NOMBRE_DOC[q.tipo]}, ${q.subido}` : segunFalla('Sin conexión')}</small></span></>; return q.abre && !q.vista && senal ? <a key={q.id} className="pp-doc" href={q.abre} target="_blank" rel="noopener">{D}</a> : <button type="button" key={q.id} className="pp-doc" disabled={!senal} onClick={() => ir({ id: 'documentos', de: q.id })}>{D}</button> })}</div>}</>} />{d && <Visor d={d} cerrar={() => ir({ id: 'documentos' }, true)} />}</>
}
