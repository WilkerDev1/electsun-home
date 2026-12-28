import { LoQueVe } from '../../ui/VerComo.tsx'
import { DarAcceso } from './Acceso'
import { Documentos } from './Documentos'
import { BotonGarantias } from './Garantias'
import { TecnicoDelSistema } from './Tecnico'
import { EdificioDelSistema } from './Edificio'
import { Cambios } from './Cambios'
import { inicioHace, type EventoL } from '../../datos/alerta.ts'
import { Historia } from '../alerta/Historia'
import type { Propio } from '../alerta/Tarjeta'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { usarQuieto } from '../../contexto'
import { LinkDelSistema } from '../vincular/Vincular'
import { encendida } from '../../datos/funciones.ts'
import { anioEn, enlaceDe, escanea, escaneoDe, escribeA, estaSinLink, haceDe, puertoDe, pulsa, rejillaDe, type SeccionE } from '../../datos/app.ts'
import { abiertosDe, cortesDe, fechaHace, haceTexto, hechosHasta, historialDe, linkDatos, NOMBRE_CORTE, puestosDe, servicioDe, type Foto, type Hecho, linksDe, type LinkUno } from '../../datos/ficha.ts'
import { comoLlegar, type Item } from '../../datos/flota.ts'
import { duracion, num, reloj } from '../../datos/modelo.ts'
import { stringsDe } from '../../datos/sistemas.ts'
import { Vista } from '../../escena/Escena'
import type { Forma } from '../../formas'
import { horaEje } from '../../graficas/comun'
import { Icono, type NombreIcono } from '../../iconos'
import { quieto, useAncho } from '../../movimiento'
import { BotonIcono, Carga, Cifra, Insignia } from '../../ui/base'
import { FotoEstudio, piezaDe } from '../estudio'
import { Senal } from '../equipos'
import { nombreRed } from '../../datos/red.ts'
import { ponPedido } from '../../datos/vinculo.ts'
import { Aro } from './piezas'
import { useRed } from './Red'
import { abreCotizar, CotizarAveria } from '../admin/CotizarHoja'
import { PlanNuevoForm } from '../admin/Cuota'
import { rd, useNegocio } from '../admin/comun'
import { abreInforme } from '../cerrada/Cerrada'
import { FotoApi } from '../../ui/FotoApi.tsx'

// ── Equipos ──
/** Lo instalado, con su garantía sobre un mismo calendario: se ve de una vez qué vence primero. */
export function Equipos({ x, sel, elegir }: { x: Item; sel: string | null; elegir: (id: string) => void }) {
  const { sistema: s } = usarQuieto(), red = useRed(x), P = puestosDe(x), [ref, { w }] = useAncho<HTMLDivElement>(900), ancha = w > 760, ini = Math.max(0, ...P.map((p) => p.dias || 0)) / 365, fin = 11, X = (a: number) => Math.min(100, Math.max(0, ((a + ini) / (fin + ini)) * 100)), anio = anioEn, al = { paneles: 's0', inversor: 'inversor', bateria: 'bateria', medidor: 'medidor', link: 'link' }
  return <div className="bloque eqs" ref={ref} data-ancha={ancha} data-dos={w > 1560 && P.length > 2}>{P.map((p, i) => { const q = p.sinGarantia ? 0 : p.garantia.dias / 365, suyo = p.cuerdas?.[0] ?? al[p.id as 'link'], vencida = !p.sinGarantia && q <= 0, cerca = !vencida && !p.sinGarantia && p.garantia.dias < 90, propio = p.id === 'medidor' || p.id === 'link', sinG = p.sinGarantia || Number.isNaN(q); return <button type="button" key={`${p.id + p.e.modelo}${i}`} className="celda eq-f" aria-pressed={!!sel && (sel === suyo || (p.id === 'paneles' && /^s\d/.test(sel) && (!p.cuerdas?.length || p.cuerdas.includes(sel))))} onClick={() => elegir(suyo)}>
    <span className="eq-foto"><FotoEstudio id={piezaDe(p.e, s.tipo)} alto={ancha ? 62 : 70} vista="tres-cuartos" luz={x.estado === 'sindatos' ? (p.id === 'link' ? 'falla' : null) : 'bien'} pantalla={x.estado !== 'sindatos'} /></span>
    <span className="eq-n"><b className="subtitulo">{p.e.cantidad > 1 ? `${p.e.cantidad} × ` : ''}{propio ? p.e.nombre : p.e.modelo}</b><small className="tinta2">{p.strings ? `${p.e.marca}, ${p.strings.length > 1 ? `strings ${p.strings.at(-1)! - p.strings[0]! === p.strings.length - 1 && p.strings.length > 2 ? `${p.strings[0]! + 1} a ${p.strings.at(-1)! + 1}` : `${p.strings.slice(0, -1).map((i) => i + 1).join(', ')} y ${p.strings.at(-1)! + 1}`}` : `string ${p.strings[0]! + 1}`}` : p.id === 'medidor' ? (!red ? 'Red sin anotar' : `${red.origen === 'propuesta' ? '≈ ' : ''}${nombreRed(red)}`) : propio ? p.e.modelo : p.e.marca}{p.firmware ? `, ${p.firmware}` : ''}</small></span>
    <span className="eq-s"><b className="copia">{p.serie}</b><small className="tinta2">Serie</small></span><span className="eq-s"><b>{p.quien}</b><small className="tinta2">{p.dias < 1 ? 'Hoy' : fechaHace(p.dias)}{p.nuevo ? ', cambiado' : ''}</small></span>
    <span className="eq-g"><span className={`eq-b ${p.sinGarantia ? 'sin' : ''}`}>{!sinG && <i style={{ left: `${X(-(p.dias || 0) / 365)}%`, width: `${X(q) - X(-(p.dias || 0) / 365)}%`, background: cerca ? 'var(--fallaViva)' : vencida ? 'var(--calle)' : undefined }} data-sigue={q > fin} />}<em style={{ left: `${X(0)}%` }} /></span><b className={cerca ? 'mal-t' : p.sinGarantia ? 'tinta2' : ''}>{sinG ? '—' : vencida ? 'Vencida' : cerca ? `${Math.round(p.garantia.dias)} días` : anio(p.garantia.dias)}</b></span></button> })}<BotonGarantias x={x} /></div>
}

// ── Historial ──
/** Foto de una visita. En el prototipo la hacen el estudio y la escena; en la app, las que subió el técnico. */
export function FotoVisita({ f, x, alto }: { f: Foto; x: Item; alto: number }) {
  const { ahora } = usarQuieto()
  if (f.url) return <span className="fv" style={{ height: alto }}><FotoApi src={f.url} alt={f.t} loading="lazy" draggable={false} /></span>
  if (f.pieza) return <span className={`fv ${f.antes ? 'sucia' : ''}`} style={{ height: alto }}><FotoEstudio id={f.pieza} estado={f.estado} vista="tres-cuartos" alto={alto * 0.86} /></span>
  return <span className="fv" style={{ height: alto }}><Vista escena={x.escena} tipo={x.tipo} hora={Math.min(16, Math.max(8.5, ahora))} ancho={480} zoom={1.3} hacia={f.escena} cerca /></span>
}
/** Antes y después, con una sola mano: se arrastra el corte. */
function AntesDespues({ a, b, x, alto }: { a: Foto; b: Foto; x: Item; alto: number }) {
  const [k, poner] = useState(50), ref = useRef<HTMLDivElement>(null), va = (cx: number) => { const r = ref.current!.getBoundingClientRect(); poner(Math.min(96, Math.max(4, ((cx - r.left) / r.width) * 100))) }
  return <div ref={ref} className="ad" style={{ height: alto }} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); va(e.clientX) }} onPointerMove={(e) => e.buttons && va(e.clientX)}><FotoVisita f={b} x={x} alto={alto} /><div style={{ clipPath: `inset(0 ${100 - k}% 0 0)` }}><FotoVisita f={a} x={x} alto={alto} /></div><span className="ad-t">Antes</span><span className="ad-t der">Después</span><button type="button" className="ad-b" role="slider" aria-label="Corte entre antes y después" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(k)} style={{ left: `${k}%` }} onKeyDown={(e) => { const d = { ArrowLeft: -5, ArrowRight: 5 }[e.key]; if (d) { e.preventDefault(); poner(Math.min(96, Math.max(4, k + d))) } }}><i><Icono n="comparar" t={18} /></i></button></div>
}
/** Una visita, un cambio o una cotización por dentro. `partida`: con mucho ancho, las fotos a un lado y lo medido al otro. */
function Detalle({ q, x, elegir, partida = 0, suelto }: { q: Hecho; x: Item; elegir: (id: string) => void; /** El alto que tiene al lado: con él, las fotos van a la izquierda y lo llenan. */ partida?: number; /** Su tarjeta ya dice qué es y cuándo. */ suelto?: boolean }) {
  const F = q.fotos ?? [], par = (a: Foto) => F.some((f) => !f.antes && (f.pieza ?? f.lugar) === (a.pieza ?? a.lugar)), a = F.find((f) => f.antes && par(f)) ?? F.find((f) => f.antes), b = a && F.find((f) => !f.antes && (f.pieza ?? f.lugar) === (a.pieza ?? a.lugar)), resto = F.filter((f) => f !== a && f !== b), top = Math.max(...(q.strings ?? [1])), caras = q.caras ? [...new Set(q.caras)] : [''], dos = partida > 0 && F.length > 0, filas = 1 + +!!q.de + +!!q.medidas + (q.hallazgos?.length ?? 0) + +((q.que === 'visita' || q.que === 'puesta') && !!q.visita), pila = dos && partida > 440 && !!a && resto.length > 0, alto = !dos ? 190 : pila ? (partida - 32) / 2 : Math.max(230, partida - 24)
  return <div className="bloque hist-d" data-dos={dos || undefined} data-pila={pila || undefined} style={{ ['--n' as string]: filas, ['--m' as string]: filas - 1 }}>{(!suelto || q.quien || q.salud || q.detalle) && <div className="celda"><div className="fila entre" style={{ gap: 12 }}><div className="crece">{!suelto && <><h3 className="titular">{q.titulo}</h3><p className="etiqueta tinta2">{q.hace < 1 ? 'Hoy' : `${fechaHace(q.hace)}, ${haceTexto(q.hace)}`}</p></>}{q.quien && <p className="fila hist-q"><Icono n="personas" t={18} />{q.quien}{q.dura ? `, ${duracion(Math.round(q.dura * 12) / 12)}` : ''}</p>}{q.detalle && <p className="hist-q">{q.detalle}</p>}</div>{q.salud && <span className="hist-s"><span><Aro f={q.salud / 100} t={44} c={q.salud > 84 ? 'var(--bien)' : 'var(--sol)'} /><b>{q.salud}</b></span><small className="tinta2">Salud</small></span>}</div></div>}
    {q.de && <div className="celda cambio"><span><small className="tinta2">Retirado</small><b>{q.de}</b></span><Icono n="derecha" t={22} /><span><small className="tinta2">Instalado</small><b>{q.a}</b></span></div>}
    {F.length > 0 && <div className="celda fotos">{a && b && <AntesDespues a={a} b={b} x={x} alto={alto} />}<div className="fotos-r" data-n={(a && b ? resto : F).length}>{(a && b ? resto : F).map((f) => <figure key={f.t}><FotoVisita f={f} x={x} alto={alto} /><figcaption>{f.t}</figcaption></figure>)}</div></div>}
    {q.medidas && <div className="celda med-c" data-muchas={q.medidas.length > 4 || undefined}><div className="med-v">{q.medidas.map((m) => <span key={m.t}><small className="tinta2">{m.t}</small><b>{m.v}</b></span>)}</div>{q.strings && <div className="med-s" role="img" aria-label={`Corriente por string: ${q.strings.map((v) => num(v)).join(', ')} A`}><small className="tinta2">Corriente por string, A</small><div>{caras.map((k) => { const G = q.strings!.map((v, i) => ({ v, i })).filter(({ i }) => !k || q.caras![i] === k), alto = Math.max(...G.map((z) => z.v)); return <div key={k} className="med-g" style={{ flexGrow: G.length }}><div>{G.map(({ v, i }) => <span key={i} className={v < alto * 0.7 ? 'mal' : ''}><i style={{ height: `${(v / top) * 34}px` }} />{num(v, 0)}</span>)}</div>{k && <small className="tinta2">{k}</small>}</div> })}</div></div>}</div>}
    {q.hallazgos?.map((h, i) => <button type="button" className="celda hall" key={`${i}${h.titulo}`} onClick={() => elegir(h.eq === 'paneles' ? 's0' : h.eq)}><span className={`t-est ${h.estado === 'resuelto' ? 'bien' : 'aviso'}`}><Icono n={h.estado === 'resuelto' ? 'hecho' : 'alerta'} t={16} /></span><span className="crece">{h.titulo}</span><span className="pildora">{h.estado === 'resuelto' ? 'Resuelto' : 'Abierto'}</span></button>)}
    {(q.que === 'visita' || q.que === 'puesta') && q.visita && <div className="celda" style={{ flexDirection: 'row', gap: 8 }}><button type="button" className="bt chico tono" onClick={() => abreInforme(q.visita!)}><Icono n="documento" t={18} />Informe</button></div>}</div>
}
/** Lo de una visita, un cambio o un papel, que llega aparte de la lista. */
function DeEse({ e, x, elegir, ancho }: { e: EventoL; x: Item; elegir: (id: string) => void; ancho: number }) {
  const { M, falta } = hechosHasta(x, e.desde), q = M.get(e.id), { papel, ir } = usarQuieto(), coti = papel === 'admin' && /^cotizacion:(.+)/.exec(e.id)?.[1]
  if (!q && falta) return <div className="celda ht-c espera"><Carga t={36} /></div>
  return <>{q ? <Detalle q={q} x={x} elegir={elegir} suelto={!ancho} partida={ancho > 980 ? 440 : 0} /> : <div className="celda ht-c">{ancho > 0 && <h3 className="titular">{e.t}</h3>}<p>{[e.cuando, e.dato].filter(Boolean).join(', ')}</p></div>}{coti && <div className="celda ht-c"><div className="ht-b"><button type="button" className="bt chico tono" onClick={() => ir({ id: 'cotizaciones', de: coti })}><Icono n="factura" t={18} />Ver cotización</button></div></div>}</>
}
/** Lo que una visita dejó abierto, a la vista sin abrirla. */
function Abiertos({ e, x }: { e: EventoL; x: Item }) { const n = hechosHasta(x, e.desde).M.get(e.id)?.hallazgos?.filter((h) => h.estado !== 'resuelto').length; return n ? <span className="pildora aviso">{n} abierto{n > 1 && 's'}</span> : null }
export function Historial({ x, elegir, pide }: { x: Item; elegir: (id: string) => void; pide?: string | null }) {
  const propio: Propio = { dentro: (e, ancho) => (e.alerta || e.carril === 'conexion' ? null : <DeEse key={e.id} e={e} x={x} elegir={elegir} ancho={ancho} />), marca: (e) => e.carril === 'visitas' && <Abiertos e={e} x={x} /> }, q = pide ? historialDe(x).find((h) => h.id === pide) : undefined
  return <><Historia key={x.id} sistema={x.id} papeles propio={propio} pide={q ? { id: q.id, ms: inicioHace(q.hace, x.id) + 432e5 } : null} /><Cambios x={x} /></>
}

// ── Servicio: cada cosa, su tarjeta ──
export function Contrato({ x }: { x: Item }) {
  const { papel } = usarQuieto(), S = servicioDe(x), admin = papel === 'admin', [creaPara, crear] = useState<string | null>(null)
  return <div className="bloque llena serv">{S.plan === null ? <div className="celda serv-p">{admin && creaPara === x.id ? <PlanNuevoForm sistema={x.id} cerrar={() => crear(null)} /> : <><h3 className="titular">Sin contrato</h3><p className="etiqueta tinta2">{admin ? 'Las visitas se cobran sueltas' : 'Pregunta en la oficina antes de una visita sin cobrar'}</p>{admin && <button type="button" className="bt chico en-sol" onClick={() => crear(x.id)}><Icono n="mas" t={18} />Crear plan</button>}</>}</div> : <div className="celda mar serv-p"><div className="fila entre" style={{ alignItems: 'flex-start' }}><div><h3 className="titular">{S.plan ?? 'Sin contrato'}</h3>{S.plan && <p className="etiqueta tinta2">{S.queda < 0 ? 'venció el' : 'hasta el'} {S.vence}</p>}</div>{S.plan && <span className="serv-a"><Aro f={S.queda / 365} t={64} c={S.queda < 45 ? 'var(--sol)' : 'var(--bateria)'} /><b>{Math.max(0, S.queda)}<small>días</small></b></span>}</div>{S.visitas !== null && S.usadas !== null && <div className="serv-v" aria-label={`${S.usadas} de ${S.visitas} visitas usadas`}>{Array.from({ length: S.visitas }, (_, i) => <i key={i} className={i < S.usadas! ? 'on' : ''}>{i < S.usadas! && <Icono n="hecho" t={16} />}</i>)}<span>{Math.max(0, S.visitas - S.usadas)} visita{S.visitas - S.usadas === 1 ? '' : 's'} por usar</span></div>}</div>}</div>
}
export function Cliente({ x, llamar }: { x: Item; llamar: () => void }) {
  const { avisar } = usarQuieto()
  return <div className="bloque llena serv serv-c"><div className="celda"><h3 className="etiqueta tinta2">Cliente</h3><b className="titular">{x.cliente}</b><p className="etiqueta tinta2">{[x.sector, x.provincia].filter(Boolean).join(', ')}</p><div className="fsis-b"><button type="button" className="bt chico" onClick={llamar}><Icono n="telefono" t={18} />Llamar</button><button type="button" className="bt chico tono" onClick={() => avisar(escribeA(x))}>WhatsApp</button><a className="ic chico claro" aria-label="Cómo llegar, en el mapa" title="Cómo llegar" href={comoLlegar(x)} target="_blank" rel="noreferrer"><Icono n="ruta" t={20} /></a></div><DarAcceso x={x} /><TecnicoDelSistema key={`t${x.id}`} x={x} /><EdificioDelSistema key={`e${x.id}`} x={x} /><LoQueVe sistema={x.id} /></div></div>
}
export function Cotizaciones({ x }: { x: Item }) {
  const { papel, ir } = usarQuieto(), S = servicioDe(x), admin = papel === 'admin', sinEnviar = useNegocio().cotizaciones.filter((q) => q.sistema === x.id && q.estado === 'borrador'), TONO = { aceptada: 'bien', enviada: 'aviso', vencida: 'gris', borrador: 'gris', rechazada: 'gris' }
  return <div className="bloque llena serv"><div className="celda serv-l"><div className="cabeza"><h3>Cotizaciones</h3>{admin && <button type="button" className="bt chico tono" onClick={() => abreCotizar({ sistema: x.id })}><Icono n="mas" t={18} />Nueva</button>}</div>{admin && sinEnviar.map((q) => <button type="button" key={q.id} className="serv-f" onClick={() => ir({ id: 'cotizaciones', de: q.id })}><span className="crece"><b>{q.motivo}</b><small className="tinta2">{q.numero}, sin enviar</small></span><b className="cifra-s">{rd(q.total, q.moneda)}</b><span className="pildora gris">Borrador</span></button>)}{S.cotizaciones.map((q) => <div key={q.n} className="serv-f"><span className="crece"><b>{q.t}</b><small className="tinta2">{[q.n, haceTexto(q.hace)].filter((t) => t !== '—').join(', ')}</small></span>{admin && q.monto !== null && <b className="cifra-s">{rd(q.monto, q.moneda)}</b>}<span className={`pildora ${TONO[q.estado]}`}>{q.estado[0]!.toUpperCase() + q.estado.slice(1)}</span></div>)}{!S.cotizaciones.length && !(admin && sinEnviar.length) && <p className="vacia"><Icono n="factura" t={22} />Ninguna</p>}</div></div>
}
export function Hallazgos({ x }: { x: Item }) {
  const A = abiertosDe(x)
  return <div className="bloque llena serv"><div className="celda serv-l"><div className="cabeza"><h3>Hallazgos abiertos</h3></div>{A.map((h, i) => <div key={`${i}${h.titulo}`} className="serv-f"><span className="t-est aviso"><Icono n="alerta" t={16} /></span><span className="crece"><b>{h.titulo}</b><small className="tinta2">{haceTexto(h.hace)}</small></span><CotizarAveria q={{ id: h.id, titulo: h.titulo, sistema: x.id }} /></div>)}{!A.length && <p className="vacia"><Icono n="hecho" t={22} />Ninguno</p>}</div></div>
}
export function Papeles({ x }: { x: Item }) {
  const S = servicioDe(x)
  return <div className="bloque llena serv"><Documentos key={x.id} x={x} hayInformes={S.documentos.length > 0} informes={S.documentos.map((d) => <button type="button" key={d.visita ?? d.t} className="serv-f" onClick={() => d.visita && abreInforme(d.visita)} disabled={!d.visita}><span className="doc-i"><Icono n={d.n} t={20} /></span><span className="crece"><b>{d.t}</b><small className="tinta2">{d.d < 1 ? 'Hoy' : fechaHace(d.d)}</small></span>{d.visita && <Icono n="derecha" t={18} />}</button>)} /></div>
}

// ── Monitoreo ──
/** Un tramo de la cadena. Va fuera de `Cadena`: dentro sería otro componente en cada lectura, y su luz volvería a empezar. */

const Tramo = ({ t, v, mal, espera }: { t: string; v: ReactNode; mal?: boolean; espera?: boolean }) => <span className={`cad-t ${mal ? 'mal' : espera ? 'espera' : ''}`}><small>{t}</small><i>{!mal && !espera && <em />}</i><b>{v}</b></span>

/** Por dónde pasa cada lectura, y dónde se corta. Con el Link callado, lo de detrás no se sabe: va en gris, ni bien ni mal. */
function Cadena({ x }: { x: Item }) {
  const { sistema: s, ahora } = usarQuieto(), k = linkDatos(x), L = linksDe(x), n = L.length, equipos = new Set(L.map((q) => q.id)).size, roto = !k.enLinea, inv = s.equipos.find((e) => e.id === 'inversor')
  if (x.sinLink) return <div className="celda cadena sin"><span className="cad-n">{inv && <FotoEstudio id={piezaDe(inv, s.tipo)} vista="frontal" alto={84} luz={null} pantalla={false} />}<small>Inversor</small></span><Tramo t="" v="" espera /><span className="cad-n hueco"><FotoEstudio id="electsun-link" vista="frontal" alto={74} luz={null} /><small>Sin Electsun Link</small></span><button type="button" className="bt en-sol" onClick={() => ponPedido({ sistema: x.id })}><Icono n="escanear" t={20} />Vincular un Link</button></div>
  return <div className="celda cadena"><span className="cad-n">{inv && <FotoEstudio id={piezaDe(inv, s.tipo)} vista="frontal" alto={84} luz={roto ? null : 'bien'} pantalla={!roto} />}<small>{n > 1 ? `${n} inversores` : 'Inversor'}</small></span><Tramo t={enlaceDe(s)} v={roto && !estaSinLink(s) ? 'No se sabe' : puertoDe(x)} espera={roto} /><span className="cad-n"><FotoEstudio id="electsun-link" vista="frontal" alto={74} luz={roto ? 'falla' : 'bien'} /><small>{equipos > 1 ? `${equipos} Electsun Link` : 'Electsun Link'}</small></span><Tramo t={k.via === 'Ethernet' ? 'Red' : k.via ?? 'Señal'} v={estaSinLink(s) ? 'Sin Link' : roto ? 'Cortado' : k.dbm === null ? (k.via === 'Ethernet' ? 'Cable' : '—') : <>{num(k.dbm, 0)} dBm <Senal n={k.barras} t={16} /></>} mal={roto} /><span className="cad-n"><Insignia n={k.via === 'LTE' ? 'poste' : 'nube'} de="galleta6" a="circulo" t={62} fondo="var(--celda3)" icono={30} /><small>{k.via === 'LTE' ? 'Antena' : 'Internet'}</small></span><Tramo t="Electsun" v={haceDe(k.hace(ahora))} espera={roto} /><span className="cad-n"><Insignia n="sol" de="galleta12" a="soleada" t={62} fondo="var(--sol)" tinta="#2B1700" icono={34} /><small>Panel</small></span></div>
}
/** Catorce días de lecturas, media hora por cuadro. */
export function Llegada({ x }: { x: Item }) {
  const { ahora, sistema: s } = usarQuieto(), C = cortesDe(x, ahora), G = rejillaDe(x, ahora), [ref, { w }] = useAncho<HTMLDivElement>(600), [q, mira] = useState<{ d: number; i: number } | null>(null), dias = 14, IZQ = 46, cw = (w - IZQ) / 48, ch = 17, H = dias * ch + 24, en = (d: number, h: number) => C.find((c) => c.dia === d && h + 0.25 > c.desde && h + 0.25 < c.hasta), sin = (d: number, h: number) => G(d, h * 2) === null, qc = q && !sin(q.d, q.i / 2) ? en(q.d, q.i / 2) : null
  return <div className="celda pru"><div className="fila entre"><h3 className="subtitulo">Lecturas de 14 días</h3><span className="ley-2"><i style={{ background: 'var(--bien)' }} />Llegó<i style={{ background: 'var(--bateria)' }} />Llegó tarde<i className="hueco" />No llegó</span></div>
    <div ref={ref} style={{ height: H, position: 'relative' }}><svg width={w} height={H} style={{ display: 'block' }} role="img" aria-label={`${C.length} cortes en 14 días`} onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(), i = Math.floor((e.clientX - r.left - IZQ) / cw), d = dias - 1 - Math.floor((e.clientY - r.top) / ch); mira(i >= 0 && i < 48 && d >= 0 && d < dias ? { d, i } : null) }} onPointerLeave={() => mira(null)}>
      {Array.from({ length: dias }, (_, j) => { const d = dias - 1 - j; return <g key={d}><text x="0" y={j * ch + 12.5} className="eje" fontWeight={q?.d === d ? 700 : 500}>{d === 0 ? 'Hoy' : d % 2 ? '' : fechaHace(d, false)}</text>{Array.from({ length: 48 }, (_, i) => { const c = G(d, i); return <rect key={i} x={IZQ + i * cw + 0.75} y={j * ch + 1} width={Math.max(1, cw - 1.5)} height={ch - 2.5} rx="3" fill={c === null ? 'currentColor' : c === 'tarde' ? 'var(--bateria)' : c === 'falta' ? 'transparent' : 'var(--bien)'} opacity={c === null ? 0.06 : c === 'llego' ? 0.5 : 1} stroke={c === 'falta' ? 'var(--fallaViva)' : 'none'} strokeWidth="1.500" /> })}</g> })}
      {[0, 6, 12, 18].map((h) => <text key={h} x={IZQ + h * 2 * cw} y={H - 5} className="eje">{horaEje(h)}</text>)}</svg>{q && qc && <span className="globo" style={{ left: Math.min(w - 120, Math.max(120, IZQ + (q.i + 0.5) * cw)), top: (dias - 1 - q.d) * ch - 4 }}>{NOMBRE_CORTE[qc.que]} <b>{duracion(Math.round((qc.hasta - qc.desde) * 12) / 12)}</b></span>}</div>
    <ul className="cortes">{C.slice(0, 3).map((c, i) => <li key={i}><Icono n={c.que === 'inversor' ? 'inversor' : 'sindatos'} t={18} /><span className="crece">{NOMBRE_CORTE[c.que]}</span><span className="tinta2">{c.dia === 0 ? 'Hoy' : fechaHace(c.dia, false)}, {reloj(c.desde)}</span><b>{duracion(Math.round((c.hasta - c.desde) * 12) / 12)}</b></li>)}{!C.length && <li><Icono n="hecho" t={18} />{estaSinLink(s) ? 'Sin Link' : 'Sin cortes'}</li>}</ul></div>
}
/** Lee todos los registros del inversor, uno por cuadro. Solo lectura: funciones 03 y 04. */
/** Lo que contestó el inversor, por secciones. Lo que está fuera de lo normal va marcado y contado; lo que no contestó, con «—». */
function Contestado({ S }: { S: SeccionE[] }) {
  const [i, ver] = useState(0), q = S[Math.min(i, S.length - 1)]!, mal = (s: SeccionE) => s.filas.filter((f) => f.nivel !== 'normal').length
  return <div className="cont"><div className="desliza"><div className="cont-s" role="tablist" aria-label="Secciones">{S.map((s, k) => <button type="button" role="tab" key={s.titulo} aria-selected={k === i} onClick={() => ver(k)}>{s.titulo}{mal(s) > 0 && <i>{mal(s)}</i>}</button>)}</div></div>
    <dl className="cont-f" role="tabpanel" aria-label={q.titulo}>{q.filas.map((f) => <div key={f.clave} data-nivel={f.nivel}><dt>{f.etiqueta}</dt><dd>{f.antes !== undefined && <><span className="tinta2">{f.antes}</span><Icono n="derecha" t={14} /></>}<b className={f.valor === null ? 'tinta2' : ''}>{f.valor ?? '—'}</b></dd></div>)}</dl></div>
}
export function Escaner({ x, uno, arranca, alAcabar }: { x: Item; /** Con varios inversores, el Link elegido. */ uno?: LinkUno | null; arranca: number; alAcabar?: () => void }) {
  const { avisar } = usarQuieto(), E = escaneoDe(x, uno), [pide, pedir] = useState(false), [n, poner] = useState(0), [corre, ir] = useState(false), roto = x.estado === 'sindatos' || uno?.enLinea === false, C = E.distintos, REGISTROS = E.total, va = corre || pide || E.va, fin = REGISTROS > 0 && n >= REGISTROS && !va, cols = 32, antes = useRef(arranca)
  const lee = () => { poner(0); pedir(true); void escanea(x, uno).then((mal) => { if (mal) { avisar(mal); pedir(false) } else setTimeout(() => pedir(false), 60) }) }, espera = useRef(false)
  // El Link tarda lo suyo: mientras lee se vuelve a preguntar, y cuando acaba los cuadros se llenan.
  useEffect(() => { if (pide || E.va) { espera.current = true; const t = setInterval(pulsa, 1500); return () => clearInterval(t) } if (espera.current) { espera.current = false; if (E.error) avisar(E.error); else ir(true) } }, [pide, E.va]) // eslint-disable-line
  useEffect(() => { if (arranca !== antes.current && !roto && !va) lee(); antes.current = arranca }, [arranca]) // eslint-disable-line
  useEffect(() => { poner(0); ir(false); espera.current = false; pedir(false) }, [x.id, uno?.clave])
  useEffect(() => { if (!corre) return; if (quieto()) { poner(REGISTROS); ir(false); return } const t = setInterval(() => poner((k) => { const z = Math.min(REGISTROS, k + 3); if (z >= REGISTROS) { clearInterval(t); ir(false); alAcabar?.() } return z }), 34); return () => clearInterval(t) }, [corre]) // eslint-disable-line
  return <div className="celda escan"><div className="fila entre"><h3 className="subtitulo">Registros{uno && `, ${uno.nombre.toLowerCase()}`}</h3><span className="etiqueta tinta2">{fin ? `${C.length} distintos` : corre ? `${n} de ${REGISTROS}` : va ? 'Leyendo' : roto ? 'Sin conexión' : E.cuando ? `Último, ${E.cuando}` : 'Sin leer'}</span></div>
    <svg viewBox={`0 0 ${cols * 10} ${Math.ceil((REGISTROS || 96) / cols) * 10}`} role="img" aria-label={`${n} de ${REGISTROS} registros leídos`}>{Array.from({ length: REGISTROS || 96 }, (_, i) => { const cambia = fin && E.malos.includes(i); return <rect key={i} x={(i % cols) * 10 + 1} y={Math.floor(i / cols) * 10 + 1} width="8" height="8" rx={cambia ? 4 : 2.4} fill={cambia ? 'var(--fallaViva)' : i < n ? 'var(--bateria)' : 'currentColor'} opacity={cambia ? 1 : i < n ? 0.75 : 0.14} /> })}</svg>
    {fin && <Contestado S={E.secciones} />}
    <button type="button" className="bt chico tono" disabled={va || roto} onClick={lee}><Icono n="escanear" t={18} />{va ? 'Leyendo' : fin ? 'Leer otra vez' : 'Escanear'}</button></div>
}
/** Una fila por inversor: cuál habla, cuál calla y desde cuándo. El elegido es el que se escanea. */
function Varios({ L, sel, elegir }: { L: LinkUno[]; sel: string; elegir: (id: string) => void }) {
  return <div className="celda links" role="radiogroup" aria-label="Links">{L.map((q) => <button type="button" key={q.clave} role="radio" aria-checked={q.clave === sel} onClick={() => elegir(q.clave)}><Icono n={q.enLinea && !q.calla ? 'link' : 'sindatos'} t={20} /><span><b>{q.nombre}</b><small className="tinta2">{q.id}{q.idModbus !== null && `, dirección ${q.idModbus}`}</small></span><small className={q.enLinea && !q.calla ? 'tinta2' : 'calla'}>{q.enLinea ? (q.calla ? `Sin respuesta, ${haceDe(q.hace)}` : haceDe(q.hace)) : `Sin conexión, ${haceDe(q.hace)}`}</small></button>)}</div>
}
/** El camino de cada lectura y, con varios inversores, cuál habla. */
export function EnlaceLink({ x, sel, elegir }: { x: Item; sel: string | null; elegir: (id: string) => void }) {
  const L = linksDe(x)
  return <div className="bloque"><Cadena x={x} />{!x.sinLink && L.length > 1 && <Varios L={L} sel={(L.find((q) => q.clave === sel) ?? L[0]!).clave} elegir={elegir} />}{!x.sinLink && <LinkDelSistema x={x} />}</div>
}
export function SenalLink({ x }: { x: Item }) {
  const { ahora } = usarQuieto(), k = linkDatos(x)
  return <div className="bloque llena"><div className="dos"><div className="celda dato"><Icono n="pulso" t={20} /><span className="cifra-s"><Cifra v={k.llegan} dec={1} u="%" /></span><span className="etiqueta tinta2">lecturas que llegan</span></div><div className={`celda dato ${k.cola(ahora) ? 'cal' : ''}`}><Icono n="link" t={20} /><span className="cifra-s"><Cifra v={k.cola(ahora)} dec={0} /></span><span className="etiqueta tinta2">guardadas en el Link</span></div></div></div>
}
export { stringsDe }
