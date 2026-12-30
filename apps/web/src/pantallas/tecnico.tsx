import { BotonAvisos } from './avisos/Sistema'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ponPedido } from '../datos/vinculo.ts'
import { muelles } from '../../tokens'
import { ConSistema, usar, useResumen } from '../contexto'
import { aguanta, calorDe, dabaAntes, dibujoDe, fechaEn, garantiasCerca, hayFlota, kmTexto, marcarLleva, mesesPorVenir, nDe, necesidad, necesitan, porQueNoRinde, rangoV, SIN_ITEM, sinTelefono, telefonoDe } from '../datos/app.ts'
import { actividadDe, agendaDe, avisoHace, calladoHace, diaFlota, estadoDe, FLOTA, comoLlegar, fuenteDe, linkDeItem, NOMBRE_ESTADO, nombreEstado, proximaDe, sistemaDe, enlace, totalFlota, vivoDe, type EstadoFlota, type Fuente, type Item, type Parada } from '../datos/flota.ts'
import { azar, duracion, en, num, PONE, reloj, SALE, sol, vanEn, type Van } from '../datos/modelo.ts'
import { lineaDe, porLinea, redDe } from '../datos/red.ts'
import { calleDe, lecturas, SISTEMAS } from '../datos/sistemas.ts'
import { enPalabras } from '../datos/dicho.ts'
import { horaParada } from '../datos/jornada.ts'
import { DibujoEquipo, type NombreEquipo } from '../dibujos/equipos'
import { CasaViva } from '../escena/CasaViva'
import { Vista } from '../escena/Escena'
import { trazo, type Forma } from '../formas'
import { Chispa, Noches } from '../graficas/comun'
import { FichasDia, GraficaDia, type Serie } from '../graficas/Dia'
import { sigueHora } from '../graficas/elige.ts'
import { Enjambre, type Grano } from '../graficas/Enjambre'
import { FORMA_ESTADO, Mapa, TONO, type Manejo } from '../graficas/Mapa'
import { useMapaGrande } from '../graficas/abreMapa'
import { Rango } from '../graficas/Varias'
import { Icono, type NombreIcono } from '../iconos'
import { useMuelle } from '../movimiento'
import { BotonIcono, Cifra, Grupo, Insignia, Llena, Faltan } from '../ui/base'
import { navega } from '../ui/Navegacion'
import { useNegocio, useOficina } from './admin/comun'
import { FotoEstudio, piezaDe, usePieza } from './estudio'
import { Burbuja } from './sistema/piezas'
import { Agendar } from './sistema/Sistema'
import { BotonVisita } from './visita/Boton'
import { visitaHoy } from './visita/datos.ts'
import { rotulosDebajo } from '../ui/rotulos.ts'
import { cuantoHace, decimales, queEnsena } from '../ui/tarjeta.ts'
import { deCuantos, sinEnteros, tantosPaneles } from '../ui/van.ts'
import { PrimerPaso } from './PrimerPaso'

const ICONO_ESTADO: Record<EstadoFlota, NombreIcono> = { bien: 'hecho', aviso: 'alerta', falla: 'alerta', sinluz: 'sinluz', sindatos: 'sindatos' }
export const PildoraEstado = ({ x, corta }: { x: Item; corta?: boolean }) => <span className={`pildora ${x.estado === 'bien' ? 'bien' : x.estado === 'aviso' ? 'aviso' : x.estado === 'sindatos' ? 'gris' : 'mal'}`}><Icono n={ICONO_ESTADO[x.estado]} t={14} />{corta ? nombreEstado(x) : x.asunto ?? NOMBRE_ESTADO[x.estado]}</span>
/** Miniatura de un sistema: siempre su edificio entero o casi, para reconocerlo de un vistazo. Cambian la luz, el lado y un poco el encuadre, para que dos vecinos no salgan iguales. */
export const VistaItem = ({ x, zoom = 1.3, ancho = 480 }: { x: Item; zoom?: number; ancho?: number }) => {
  const { ahora } = usar(), i = nDe(x), noche = sol(ahora).altura < -0.6, hora = noche ? ahora : Math.min(PONE - 0.35, Math.max(SALE + 0.5, ahora + (azar(i * 3 + 1) - 0.5) * 7))
  return <Vista escena={x.escena} tipo={x.tipo} hora={hora} nubes={x.planta.nubes} ancho={ancho} zoom={zoom * (0.9 + azar(i * 7) * 0.2)} gris={x.estado === 'sindatos' ? 0.85 : 0} espejo={azar(i * 5 + 2) > 0.5} hacia={[(azar(i * 11) - 0.5) * 0.4, (azar(i * 13) - 0.5) * 0.3]} />
}
export const tonoSalud = (v: number) => (v > 84 ? 'var(--bien)' : v > 70 ? 'var(--sol)' : 'var(--fallaViva)')
/** Salud en un aro. Sin días suficientes para calcularla, el aro va vacío. */
export const AroSalud = ({ v }: { v: number | null }) => <span className="salud-s" style={{ ['--v' as string]: (v ?? 0) / 100, ['--c' as string]: tonoSalud(v ?? 100) }} title={v === null ? 'Salud: hacen falta 7 días de datos' : 'Salud'}><b>{v ?? '—'}</b></span>
/** Abre el teléfono con el número del cliente. */
export const llama = (x: Item, avisar: (t: string) => void) => { const t = telefonoDe(x); if (t) location.href = `tel:+${t}`; else avisar(sinTelefono(x)) }

// ── La visita que toca ──
/** Qué llevar: se toca y queda en el carro. */
export function Lleva({ p }: { p: Parada }) {
  const { avisar } = usar(), [listo, poner] = useState<string[]>([]), [todo, abrir] = useState(false), L = todo || p.lleva.length <= 6 ? p.lleva : p.lleva.slice(0, 5), mas = p.lleva.slice(L.length)
  useEffect(() => { poner([]); abrir(false) }, [p.item.id])
  return <div className="lleva" role="group" aria-label="Qué llevar" data-muchas={p.lleva.length > 6 || undefined}>{L.map((l) => { const on = l.visita ? !!l.listo : listo.includes(l.id); return <button type="button" key={l.id} className="lleva-i" aria-pressed={on} onClick={() => (l.visita ? void marcarLleva(l.visita, l.id, !on).then((m) => m && avisar(m)) : poner(on ? listo.filter((q) => q !== l.id) : [...listo, l.id]))}><Herramienta n={dibujoDe(l)} on={on} /><span>{l.n > 1 ? `${l.n} ` : ''}{l.nombre}</span></button> })}{mas.length > 0 && <button type="button" className="lleva-i" aria-label={`Ver ${mas.length} más: ${mas.map((l) => l.nombre).join(', ')}`} onClick={() => abrir(true)}><span className="lleva-d lleva-m"><b>+{mas.length}</b></span><span>{mas.every((l) => listo.includes(l.id)) ? 'Listas' : 'Ver todas'}</span></button>}</div>
}
function Herramienta({ n, on }: { n: { d: NombreEquipo } | { i: NombreIcono }; on: boolean }) {
  const k = useMuelle(on ? 1 : 0, muelles.espacio.rapido)
  return <span className="lleva-d"><svg viewBox="-50 -50 100 100" aria-hidden><path d={trazo('cuadrado', 'galleta9', k, 50, k * 0.35)} fill={on ? 'var(--bienCaja)' : 'color-mix(in srgb, currentColor 9%, transparent)'} /></svg>{'d' in n ? <DibujoEquipo n={n.d} t={46} /> : <Icono n={n.i} t={30} />}<i style={{ scale: String(Math.max(0, k)) }}><Icono n="hecho" t={14} /></i></span>
}
/** El botón de la visita que toca: salgo, llegué o seguir, según lo que ya marcó. */
export function Empezar({ p, mapa }: { p: Parada; mapa?: boolean }) {
  const { ahora } = usar(), manana = agendaDe(ahora).manana
  return p.id ? <BotonVisita id={p.id} manana={manana} mapa={mapa} /> : null
}
export function CeldasVisita({ p, faltan, enCurso, manana, cuando, sola, boton }: { p: Parada; faltan: number; enCurso: boolean; manana: boolean; cuando?: string; sola?: boolean; boton?: ReactNode }) {
  return <><div className="celda vis-c"><div className="fila entre" style={{ alignItems: 'flex-start', gap: 12 }}><div className="crece"><h2 className="titular" data-largo={p.item.nombre.length > 22 || undefined}>{p.item.nombre}</h2><p className="tinta2 etiqueta">{[p.item.sector, p.item.cliente].filter(Boolean).join(', ')}</p></div><span className="vis-h"><b>{horaParada(p.hora, p.real)}</b><small className="tinta2">{enCurso ? 'llegaste' : p.estado === 'camino' ? 'llegas' : manana ? cuando ?? 'mañana' : sola && faltan > 0 ? `en ${duracion(Math.round(faltan * 12) / 12)}` : 'hoy'}</small></span></div>{(sola || !!p.tarde) && <div className="fila" style={{ marginTop: 10 }}>{sola && <PildoraEstado x={p.item} />}{!!p.tarde && <span className="pildora mal"><Icono n="reloj" t={14} />Se le dijo {enPalabras(p.dicho!)}</span>}</div>}</div>
    {boton}<div className="dos"><a className="celda dato toca" href={comoLlegar(p.item)} target="_blank" rel="noreferrer"><Icono n="ruta" t={20} /><span className="cifra-s junto">{p.km === null ? '' : '≈'}<Cifra v={p.km} dec={0} u="km" /></span><span className="etiqueta tinta2">Cómo llegar</span></a><div className="celda dato"><Icono n="reloj" t={20} /><span className="cifra-s">{duracion(p.dura)}</span><span className="etiqueta tinta2">{p.tipo}</span></div></div></>
}
/** Lo que se recorre en el día, sumado; vacío si de ninguna parada se sabe. */
export const kmRuta = (lista: Parada[]) => kmTexto(lista.some((p) => p.km !== null) ? lista.reduce((a, p) => a + (p.km ?? 0), 0) : null)
/** La ruta del día: carretera de puntos, con lo hecho, lo que toca y lo que falta. */
export function Ruta({ compacta }: { compacta?: boolean }) {
  const { ahora, tocarSistema, ancha, papel, ir } = usar(), { lista, k, manana, enCurso } = agendaDe(ahora)
  return <ol className={`ruta ${compacta ? 'compacta' : ''}`}>{lista.map((p, i) => { const hecho = !manana && i < k, toca = i === k; return <li key={p.visita ?? p.item.id} className={hecho ? 'hecho' : toca ? 'toca' : ''}><span className="ruta-km etiqueta tinta2">{p.km === null ? '' : `≈ ${p.km} km`}</span>
    <button type="button" onClick={(e) => (!ancha && papel === 'tecnico' && p.id ? ir({ id: 'visita', de: p.id }) : tocarSistema(p.item.id, e.currentTarget))}><span className="ruta-n"><Insignia n={p.estado === 'no' ? 'cerrar' : hecho ? 'hecho' : toca && enCurso ? 'llave' : undefined} de={hecho ? 'circulo' : toca ? 'galleta9' : 'circulo'} a="galleta9" t={toca ? 34 : 28} icono={17} fondo={p.estado === 'no' ? 'var(--celda4)' : hecho ? 'var(--bien)' : toca ? 'var(--sol)' : 'var(--celda4)'} tinta={hecho ? 'var(--celda)' : '#2B1700'} />{!hecho && !(toca && enCurso) && <b>{i + 1}</b>}</span><span className="ruta-v" data-escena={p.item.id}><VistaItem x={p.item} zoom={1.35} ancho={360} /></span><span className="crece corta"><b className="subtitulo">{p.item.nombre}</b><small className="tinta2 corta">{p.estado === 'no' ? 'No se hizo' : p.item.sector}</small></span><span className="ruta-h">{p.estado === 'no' ? '' : horaParada(p.hora, p.real, false)}</span></button></li> })}</ol>
}

// ── Te necesitan: cada problema con su propio dibujo ──
/** Sin sol todos marcan cero y la falla no se vería: entonces se enseña la lectura del mediodía. */
const horaStrings = (h: number) => (sol(h).altura > 8 ? h : 12)
function Strings({ x }: { x: Item }) {
  const { ahora } = usar(), S = lecturas(sistemaDe(x), diaFlota(x, ahora), horaStrings(ahora), 'falla').strings, A = (i: number) => S[i]!.a
  return <div className="strings" role="img" aria-label={`Corriente por string. ${S.map((q) => `${q.nombre}: ${num(q.a, 0)} A`).join(', ')}`}>{S.map((q, i) => <span key={i} className={q.caido ? 'mal' : ''}><b>{num(A(i), 0)}</b><i><em style={{ height: `${((A(i) ?? 0) / 13.5) * 100}%` }} /></i><small>{q.nombre.replace(/^Strings? /, '')}</small></span>)}</div>
}
function Apagon({ x }: { x: Item }) {
  const { ahora } = usar(), d = diaFlota(x, ahora), soc = en(d.soc, ahora), t = aguanta(x, d, ahora)
  const f = Math.min(1, (t ?? 0) / 12), n = 24
  return <div className="reloj-b"><svg viewBox="-60 -60 120 120" aria-hidden>{Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 - Math.PI / 2, on = i / n < f; return <path key={i} d={`M${Math.cos(a) * 44} ${Math.sin(a) * 44}L${Math.cos(a) * 55} ${Math.sin(a) * 55}`} stroke={on ? 'var(--bateria)' : 'currentColor'} opacity={on ? 1 : 0.2} strokeWidth="5" strokeLinecap="round" /> })}</svg><span><b className="cifra-s">{t === null ? '—' : t >= 23.9 ? '+24 h' : duracion(Math.round(t * 2) / 2)}</b><small>{num(soc, 0)} %</small></span></div>
}
const Mudo = () => <div className="mudo-l"><DibujoEquipo n="link" t={96} vivo={false} /><svg width="150" height="60" viewBox="0 0 150 60" aria-hidden><path d="M2 30h26l8-18 12 36 9-26 6 8h15" fill="none" stroke="currentColor" strokeWidth="3.500" strokeLinecap="round" strokeLinejoin="round" /><path d="M84 30h64" stroke="currentColor" strokeWidth="3.500" strokeLinecap="round" strokeDasharray=".1 9" opacity=".5" /></svg></div>
const Calentura = ({ x }: { x: Item }) => { const q = calorDe(x); return q && <div className="calor-t"><b className="cifra-l">{num(q.v, 0)}<span className="u">°C</span></b><Rango v={q.v} a={0} b={q.tope} bueno={[0, q.limite]} u="°C" /></div> }
function Flojo({ x }: { x: Item }) { const { ahora } = usar(), v = vivoDe(x, ahora); return <div style={{ alignSelf: 'end', width: '100%' }}><Chispa v={v.serie} esperado={v.esperado} color="var(--solTrazo)" relleno="var(--sol)" alto={92} hasta={Math.round(ahora * 6)} /></div> }
/** Hay luz y no se usa: lo que marca la calle, y el tramo abierto. */
function Suelto({ x }: { x: Item }) { const { ahora } = usar(), r = redDe(x), q = calleDe(sistemaDe(x), ahora, false, true); return <div className="nec-suelto"><Icono n="poste" t={44} /><svg width="86" height="30" viewBox="0 0 86 30" aria-hidden fill="none" stroke="currentColor" strokeWidth="3.500" strokeLinecap="round"><path d="M4 22h24M58 22h24" /><path d="M28 22 52 7" /><circle cx="28" cy="22" r="3" fill="currentColor" /><circle cx="58" cy="22" r="3" fill="currentColor" /></svg><span><b className="cifra-m">{num(porLinea(r, q.tension), 0)}<span className="u">V</span></b><small>{lineaDe(r)}</small></span></div> }
/** El inversor parado: su foto con la luz en rojo, y lo que estaba dando antes de pararse. */
function Parado({ x }: { x: Item }) {
  const e = sistemaDe(x).equipos.find((q) => q.id === 'inversor'), antes = dabaAntes(x)
  return <div className="nec-par"><FotoEstudio id={piezaDe(e!, x.tipo)} alto={104} vista="frontal" luz="falla" pantalla={false} /><span><b className="cifra-l">0<span className="u">kW</span></b>{antes !== null && <small>daba {num(antes, antes < 10 ? 1 : 0)}</small>}</span></div>
}
const VISUAL: Record<ReturnType<typeof necesidad>['visual'], (x: Item) => ReactNode> = { strings: (x) => <Strings x={x} />, inversor: (x) => <Parado x={x} />, apagon: (x) => <Apagon x={x} />, mudo: () => <Mudo />, sinlink: () => <div className="mudo-l sin"><DibujoEquipo n="link" t={96} vivo={false} /></div>, calor: (x) => <Calentura x={x} />, dias: (x) => <Flojo x={x} />, suelto: (x) => <Suelto x={x} /> }
export function TeNecesitan() {
  const { tocarSistema, panel, ahora } = usar(), L = necesitan().map((x) => ({ x, q: necesidad(x, ahora, horaStrings(ahora) !== ahora) }))
  return <div className="necesitan" role="list" data-n={L.length}>{!L.length && hayFlota() && <p className="celda b-nada"><Icono n="hecho" t={26} />Nada pendiente</p>}{L.map(({ x, q }) => { const rojo = x.estado === 'falla' || x.estado === 'sinluz'; return <button type="button" role="listitem" key={x.id} className={`celda nec ${x.estado === 'falla' ? 'mal' : x.estado === 'sinluz' ? 'bat' : x.estado === 'aviso' ? 'sol' : 'cal'}`} aria-pressed={panel?.id === x.id} onClick={(e) => tocarSistema(x.id, e.currentTarget)}>
    <span className="cabeza"><Insignia n={q.icono} de={x.estado === 'falla' ? 'estallido' : x.estado === 'sinluz' ? 'gema' : x.estado === 'sindatos' ? 'galleta6' : 'pentagono'} a="galleta9" t={40} fondo={rojo ? 'var(--fallaViva)' : undefined} tinta={rojo ? '#1A0300' : undefined} /><span className="crece nec-n"><b className="subtitulo">{x.nombre}</b><small className="etiqueta tinta2">{x.asunto}</small></span></span>
    <span className="nec-v">{VISUAL[q.visual](x)}</span><span className="fila entre nec-p"><span>{q.detalle[0]}</span><b>{q.detalle[1]}</b></span></button> })}</div>
}

// ── La flota ──
const FUENTES: { id: Fuente; nombre: string; n: NombreIcono }[] = [{ id: 'sol', nombre: 'Con sol', n: 'sol' }, { id: 'bateria', nombre: 'Con batería', n: 'bateria' }, { id: 'calle', nombre: 'Con red', n: 'poste' }]
export function usePuntos(filtro: (x: Item) => boolean = () => true) { const { ahora } = usar(); return useMemo(() => FLOTA.filter(filtro).map((x) => ({ x, f: fuenteDe(x, ahora), kw: vivoDe(x, ahora).pv ?? 0 })), [ahora, filtro]) }
/** Todos los sistemas como piezas. El color es de dónde sale su energía; el tamaño, su techo; la forma, si algo va mal. */
export function Piezas({ sel, elegir, filas = 4 }: { sel: string | null; elegir: (id: string) => void; filas?: number }) {
  const { ahora } = usar(), P = usePuntos(), n = Math.max(Math.ceil(P.length / filas), Math.ceil(36 / filas)), [sobre, pasar] = useState<string | null>(null), en2 = P.find((q) => q.x.id === (sobre ?? sel)) ?? [...P].sort((a, b) => b.kw - a.kw)[0]
  return <div className="piezas"><div role="listbox" aria-label="Sistemas" tabIndex={0} style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }} onKeyDown={(e) => { const i = P.findIndex((q) => q.x.id === sel), d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: n, ArrowUp: -n }[e.key]; if (d) { e.preventDefault(); elegir(P[(i + d + P.length) % P.length]!.x.id) } }} onPointerLeave={() => pasar(null)}>
    {P.map(({ x, f, kw }) => { const r = 17 + Math.min(33, Math.sqrt(x.kwp || 1) * 3.1); return <span key={x.id} role="option" aria-selected={sel === x.id} aria-label={`${x.nombre}, ${NOMBRE_ESTADO[x.estado]}`} onClick={() => elegir(x.id)} onPointerEnter={() => pasar(x.id)}><svg viewBox="-52 -52 104 104"><path d={trazo(x.estado === 'bien' ? (x.kwp > 25 ? 'galleta9' : 'circulo') : FORMA_ESTADO[x.estado], 'circulo', 0, x.estado === 'bien' ? r : 44)} fill={x.estado === 'falla' ? 'var(--fallaViva)' : f ? TONO[f] : 'transparent'} stroke={x.estado === 'sinluz' ? 'var(--fallaViva)' : x.estado === 'sindatos' ? 'var(--tinta2)' : 'none'} strokeWidth="7" strokeDasharray={x.estado === 'sindatos' ? '9 8' : undefined} opacity={f === 'sol' && x.estado === 'bien' ? 0.5 + 0.5 * Math.min(1, Math.max(0, kw / (x.kwp || 1) - 0.35) / 0.35) : 1} />{(sel === x.id || sobre === x.id) && <circle r="50" fill="none" stroke="currentColor" strokeWidth="4" />}</svg></span> })}</div>
    <p className="fila entre piezas-p">{en2 ? <><b className="corta">{en2.x.nombre}</b><span>{num(vivoDe(en2.x, ahora).pv)} de {num(en2.x.kwp)} kW<Faltan van={vivoDe(en2.x, ahora).van} /></span></> : null}</p></div>
}
export function LeyendaFuentes() { const P = usePuntos(); return <div className="fuentes">{FUENTES.map((q) => { const n = P.filter((p) => p.f === q.id).length; return <span key={q.id}><i style={{ background: TONO[q.id] }} /><b><Cifra v={n} dec={0} /></b>{q.nombre}</span> })}</div> }
export function CeldaFlota() {
  const { ahora } = usar(), T = useMemo(() => totalFlota(ahora), [ahora])
  const n = sol(ahora).altura < -0.6 && T.capacidad > 0
  return <div className="celda"><div className="fila entre" style={{ alignItems: 'flex-start' }}><div><span className="cifra-l">{n ? <Cifra v={(T.almacen / T.capacidad) * 100} dec={0} u="%" /> : <Cifra v={T.ahora} dec={0} u="kW" />}</span><p className="etiqueta tinta2">{n ? `${num(T.almacen, 0)} kWh en baterías` : `${FLOTA.length} sistemas, ${num(T.kwp, 0)} kWp`}{!n && T.incompletos ? `, ${sinEnteros(T.incompletos)}` : ''}</p></div><div style={{ textAlign: 'right' }}><span className="cifra-m"><Cifra v={T.hoy} dec={0} u="kWh" /></span><p className="etiqueta tinta2">hoy</p></div></div></div>
}
/** El día sumado de toda la flota, con la misma gráfica del cliente. */
export function DiaFlota({ alto = 190, acercar, libre }: { alto?: number; acercar?: boolean; libre?: boolean }) {
  const { ahora } = usar(), T = useMemo(() => totalFlota(ahora), [ahora]), [v, poner] = useState<Serie[]>(['pv', 'casa']), s = useMemo(() => ({ ...SISTEMAS[0]!, id: 'flota', nombre: 'Flota' }), [])
  const d = useMemo(() => ({ pv: T.pv, casa: T.casa, esperado: T.esperado, margen: T.esperado.map((x, i) => (x ?? 0) * Math.min(0.2, 0.03 + Math.max(0, i - ahora * 6) * 0.004)), bateria: T.pv.map(() => null), calle: T.pv.map(() => null), soc: T.pv.map(() => null), sinLuz: T.pv.map(() => false) }), [T]) // eslint-disable-line
  return <ConSistema sistema={s} dia={d} estado="normal"><div className="celda dia flota-d"><FichasDia vistas={v} poner={poner} />{libre ? <Llena min={110}>{(h) => <GraficaDia alto={h} vistas={v} acercar={acercar} />}</Llena> : <GraficaDia alto={alto} vistas={v} acercar={acercar} />}</div></ConSistema>
}
export const FILTROS: [EstadoFlota | 'todos' | 'mal', string][] = [['todos', 'Todos'], ['mal', 'Con avisos'], ['bien', 'Bien']]
/** La misma forma y el mismo color con que sale en el mapa: de lejos se ve cuál va mal y cómo de mal. */
const Senal = ({ x }: { x: Item }) => { const rojo = x.estado === 'falla' || x.estado === 'sinluz', mudo = x.estado === 'sindatos'; return <span className="tar-s" style={{ color: mudo ? 'var(--tinta2)' : rojo ? '#1A0300' : '#2B1700' }}><svg viewBox="-54 -54 108 108" aria-hidden><path d={trazo(FORMA_ESTADO[x.estado], FORMA_ESTADO[x.estado], 0, 50)} fill={mudo ? 'none' : rojo ? 'var(--fallaViva)' : 'var(--sol)'} stroke={mudo ? 'var(--tinta2)' : 'none'} strokeWidth="6" strokeDasharray="11 11" /></svg><Icono n={ICONO_ESTADO[x.estado]} t={15} /><span className="oculto">{NOMBRE_ESTADO[x.estado]}</span></span> }
const MANDA = { sol: ['sol', 'Da el sol', 'var(--solTrazo)', 'kW'], casa: ['casa', 'Gasta la casa', 'var(--casa)', 'kW'], dia: ['sol', 'Dio hoy el sol', 'var(--solTrazo)', 'kWh hoy'] } as const
/** Lo pequeño de la tarjeta: su icono, su cifra y, para quien la oye, de qué es. */
const Dicho = ({ n, que, color, fuerte, van, children }: { n: NombreIcono; que: string; color: string; fuerte?: boolean; van?: Van | null; children?: ReactNode }) => <span className="tar-d" data-fuerte={fuerte || undefined}><Icono n={n} t={16} style={{ color }} /><span className="oculto">{que}</span>{children}<Faltan van={van} /></span>
/** Tarjeta de un sistema: su casa a esta hora, lo que da el sol, lo que gasta y su batería. Qué va primero lo decide `queEnsena`. */
export function TarjetaSistema({ x }: { x: Item }) {
  const { ahora, tocarSistema } = usar(), v = vivoDe(x, ahora), q = queEnsena({ sinLink: x.sinLink, estado: x.estado, bateria: x.planta.bateriaKwh > 0 }, v, sol(ahora).altura), h = avisoHace(x, ahora), M = q && MANDA[q.manda.que], b = q?.bateria, kw = (n: number | null, aprox?: boolean) => (n === null ? '—' : `${aprox ? '≈ ' : ''}${num(n, decimales(n))} kW`)
  return <button type="button" className="celda tar" data-estado={x.estado} onClick={(e) => tocarSistema(x.id, e.currentTarget)}><span className="tar-v" data-escena={x.id}><VistaItem x={x} zoom={1.35} ancho={360} /></span><span className="crece tar-t">
    <span className="fila entre"><b className="subtitulo corta">{x.nombre}</b>{x.estado !== 'bien' && <Senal x={x} />}</span>
    <small className="tar-a" data-largo={(x.asunto?.length ?? 0) > 20 || undefined}><span className="corta">{x.asunto ?? x.sector}</span>{x.asunto && h !== null && <span>, <i>hace </i>{cuantoHace(h)}</span>}</small>
    {!q || !M ? <small className="tar-n corta">{x.sector}</small> : <>
      <span className="tar-c"><span className="tar-m"><Icono n={M[0]} t={20} style={{ color: M[2] }} /><span className="oculto">{M[1]}</span><span className={`cifra-s ${q.manda.aprox ? 'junto' : ''}`}>{q.manda.aprox && '≈'}<Cifra v={q.manda.v} dec={q.manda.que === 'dia' && (q.manda.v ?? 0) >= 9.95 ? 0 : decimales(q.manda.v)} u={M[3]} van={q.manda.van} /></span></span>{v.serie.some((p) => p !== null) && <span className="tar-g"><Chispa v={v.serie} color={x.estado === 'sindatos' ? 'var(--tinta2)' : 'var(--solTrazo)'} relleno={x.estado === 'sindatos' ? 'var(--tinta2)' : 'var(--sol)'} alto={24} hasta={Math.round(ahora * 6)} /></span>}</span>
      <span className="tar-p">{q.casa && <Dicho n="casa" que="Gasta la casa" color="var(--casa)" van={q.casa.van}>{kw(q.casa.v, q.casa.aprox)}</Dicho>}{q.red && <Dicho n="poste" que="Con la" color="var(--tinta2)" fuerte>Red</Dicho>}{b && <Dicho n="bateria" que={b.usa ? 'Con la batería' : 'Batería'} color="var(--bateriaTrazo)" fuerte={b.usa}>{b.soc === null ? '—' : `${num(b.soc, 0)} %`}{b.dura !== null && <span>≈ {duracion(b.dura < 2 ? b.dura : Math.round(b.dura))}</span>}</Dicho>}{q.hoy && <span className="tar-h"><Dicho n="sol" que="Dio hoy el sol" color="var(--solTrazo)" van={q.hoy.van}>{q.hoy.v === null ? '—' : `${num(q.hoy.v, q.hoy.v < 9.95 ? 1 : 0)} kWh`}</Dicho></span>}</span></>}</span></button>
}
export function Sistemas() {
  const { panel, tocarSistema, } = usar(), [prov, poner] = useState<string | null>(null), [f, filtrar] = useState<(typeof FILTROS)[number][0]>('todos'), [todos, ver] = useState(false), P = usePuntos(), mapa = useRef<Manejo>(null), [cerca, acercado] = useState(false), grande = useMapaGrande(mapa)
  const L = FLOTA.filter((x) => (!prov || x.provincia === prov) && (f === 'todos' || (f === 'mal' ? x.estado !== 'bien' : x.estado === f))).sort((a, b) => +(b.estado !== 'bien') - +(a.estado !== 'bien'))
  if (!FLOTA.length) return <section aria-label="Sistemas"><PrimerPaso /></section>
  return <section className="bloque" aria-label="Sistemas"><div className="celda mapa-c"><div className="cabeza" style={{ padding: '14px 18px 0' }}><h2>{prov ?? 'Todo el país'}</h2><span className="fila mapa-b">{cerca || prov ? <button type="button" className="bt chico tono" onClick={() => mapa.current!.todo()}>Ver todo</button> : <span className="etiqueta tinta2">{FLOTA.length}</span>}{grande.boton}</span></div><div style={{ height: 262 }}><Mapa puntos={P} sel={panel?.tipo === 'sistema' ? panel.id : null} elegir={(id) => tocarSistema(id)} provincia={prov} ponerProvincia={poner} margen={[4, 14, 10, 14]} manejo={mapa} alCercar={acercado} alJuntos={grande.abre} /></div><LeyendaFuentes /></div>
    <div className="celda" style={{ padding: 12 }}><Grupo bajo nombre="Filtrar" v={f} poner={filtrar} de={FILTROS as [typeof f, string][]} /></div>
    {L.slice(0, todos ? 99 : 5).map((x) => <TarjetaSistema key={x.id} x={x} />)}
    {L.length > 5 && <button type="button" className="celda ver-mas" aria-expanded={todos} onClick={() => ver(!todos)}>{todos ? 'Ver menos' : `Ver los ${L.length}`}<Icono n="abajo" t={18} style={{ rotate: todos ? '180deg' : undefined }} /></button>}
    {!L.length && <div className="celda" style={{ alignItems: 'center', padding: 28 }}><Icono n="hecho" t={28} /><span className="etiqueta tinta2">Nada aquí</span></div>}</section>
}

// ── Links, vencimientos y actividad ──
const COLOR_VIA = { 'Wi-Fi': 'var(--bateria)', LTE: 'var(--sol)', Ethernet: 'var(--casa)' } as const
/** Cuántos Links contestan, con su foto. */
export function CeldaEnLinea({ alto = 156 }: { alto?: number }) {
  const { ahora } = usar(), on = useMemo(() => FLOTA.filter((x) => linkDeItem(x).enLinea).length, [ahora]), pieza = usePieza('link') // eslint-disable-line react/exhaustive-deps
  return <div className="celda mar links-c"><div className="crece"><h2 className="subtitulo">Electsun Link</h2><p style={{ marginTop: 8 }}><span className="cifra-xl"><Cifra v={on} dec={0} /></span><span className="tinta2 cifra-s"> de {FLOTA.length}</span></p><p className="etiqueta tinta2">en línea</p></div><div className="links-d">{pieza ? <FotoEstudio id="link" alto={alto} luz="bien" /> : <><DibujoEquipo n="link" t={128} /><i className="luz-link on" /></>}</div></div>
}
export function CeldasLinks({ ancha }: { ancha?: boolean }) {
  const { tocarSistema, ahora } = usar(), K = useMemo(() => FLOTA.map((x) => ({ x, k: linkDeItem(x) })), [ahora]), sabe = K.every((q) => q.k.via || !q.k.enLinea), mudos = K.filter((q) => !q.k.enLinea).sort((a, b) => (calladoHace(ahora, b.x) || 0) - (calladoHace(ahora, a.x) || 0)), [sel, elegir] = useState<string | null>(null) // eslint-disable-line react/exhaustive-deps
  const G = useMemo<Grano[]>(() => K.filter((q) => q.k.dbm !== null).map((q) => ({ id: q.x.id, v: q.k.dbm!, c: COLOR_VIA[q.k.via ?? 'Wi-Fi'], nombre: `${q.x.nombre}, ${q.k.dbm} dBm`, r: ancha ? 6.5 : 6 })), [K, ancha]), flojos = K.filter((q) => q.k.dbm !== null && q.k.dbm < -82).length
  return <><CeldaEnLinea alto={ancha ? 168 : 156} />
    <div className="celda"><div className="fila entre"><h3 className="subtitulo">Señal</h3><span className="fila mini">{(['Wi-Fi', 'LTE'] as const).map((v) => <span key={v} className="fila" style={{ gap: 5 }}><i className="punto" style={{ background: COLOR_VIA[v] }} />{v} {sabe ? K.filter((q) => q.k.via === v).length : '—'}</span>)}<span className="fila tinta2" style={{ gap: 5 }}>Cable {sabe ? K.filter((q) => q.k.via === 'Ethernet').length : '—'}</span></span></div><Enjambre d={G} a={-104} b={-40} alto={ancha ? 150 : 118} bueno={[-82, -40]} marcas={[{ v: -100, t: '−100' }, { v: -82, t: '−82' }, { v: -60, t: '−60' }, { v: -40, t: '−40 dBm' }]} nombre="Señal de cada Link" sel={sel} elegir={elegir} leer={(g) => { const q = K.find((z) => z.x.id === g.id)!; return <>{q.x.nombre}<b>{num(q.k.dbm, 0)} dBm</b></> }} /></div>
    <div className="dos">{mudos[0] ? <button type="button" className="celda dato cal" onClick={(e) => tocarSistema(mudos[0]!.x.id, e.currentTarget)}><Icono n="sindatos" t={20} /><span className="cifra-s">{mudos[0].x.nombre}</span><span className="etiqueta tinta2">{Number.isNaN(calladoHace(ahora, mudos[0].x)) ? 'sin ninguna lectura' : `sin respuesta hace ${duracion(Math.round(calladoHace(ahora, mudos[0].x) * 12) / 12)}`}</span></button> : <div className="celda dato"><Icono n="link" t={20} /><span className="cifra-s">{hayFlota() ? 'Ninguno' : '—'}</span><span className="etiqueta tinta2">sin respuesta</span></div>}<div className="celda dato"><Icono n="pulso" t={20} /><span className="cifra-s"><Cifra v={sabe ? flojos : null} dec={0} /></span><span className="etiqueta tinta2">con señal débil</span></div></div></>
}
export const fechaA = fechaEn
export function CeldaVence({ alto = 112, libre }: { alto?: number; libre?: boolean }) {
  const [t, poner] = useState<'mant' | 'gar'>('mant'), [sel, elegir] = useState<string | null>(null), { tocarSistema, ahora } = usar(), H = Math.floor(ahora * 4) / 4, cerca = useMemo(() => garantiasCerca(), [ahora]) // eslint-disable-line react/exhaustive-deps
  const G = useMemo<Grano[]>(() => (t === 'mant' ? FLOTA.filter((x) => !enlace.hecha?.(x, H)).flatMap((x) => { const d = proximaDe(x); return d === null || d > 90 ? [] : [{ id: x.id, v: d, c: d < 15 ? 'var(--sol)' : 'var(--calle)', nombre: `${x.nombre}, ${fechaA(d)}`, r: 6 }] }) : cerca.map(({ x, v }) => ({ id: x.id, v, c: 'var(--bateria)', nombre: x.nombre, r: 6 }))), [t, ahora]), pronto = [...G].sort((a, b) => a.v - b.v).slice(0, 3) // eslint-disable-line react/exhaustive-deps
  return <div className="celda vence"><div className="cabeza"><Insignia n="calendario" de="cuadrado" a="galleta4" t={36} /><h2>Por venir</h2><Grupo bajo nombre="Qué vence" v={t} poner={(v) => { poner(v); elegir(null) }} de={[['mant', 'Visitas'], ['gar', 'Garantías']]} /></div>
    {[(h: number) => <Enjambre key="e" d={G} a={0} b={90} pos={(d) => Math.sqrt(Math.max(0, d) / 90) * 90} alto={h} marcas={[{ v: 0, t: 'Hoy' }, { v: 7, t: '1 sem.' }, ...mesesPorVenir()]} nombre={t === 'mant' ? 'Mantenimientos que tocan' : 'Garantías por vencer'} sel={sel} elegir={elegir} leer={(g) => <>{FLOTA.find((x) => x.id === g.id)!.nombre}<b>{fechaA(g.v)}</b></>} />].map((f) => (libre ? <Llena key="l" min={90}>{f}</Llena> : f(alto)))}
    <ul className="pronto">{pronto.map((g) => { const x = FLOTA.find((q) => q.id === g.id)!; return <li key={g.id}><button type="button" onClick={(e) => tocarSistema(x.id, e.currentTarget)}><b>{fechaA(g.v)}</b><span className="crece corta">{x.nombre}</span><span className="tinta2 etiqueta">{t === 'mant' ? (enlace.tipo?.(x) ?? 'Preventiva').toLowerCase() : cerca.find((q) => q.x.id === x.id)?.que}</span></button></li> })}</ul></div>
}
const QUE: Record<string, [NombreIcono, Forma, string]> = { suelto: ['poste', 'gema', 'var(--calleCaja)'], sinluz: ['sinluz', 'gema', 'var(--fallaCaja)'], sindatos: ['sindatos', 'galleta6', 'var(--calleCaja)'], falla: ['alerta', 'estallido', 'var(--fallaCaja)'], visita: ['visita', 'galleta4', 'var(--bienCaja)'], vinculo: ['link', 'galleta6', 'var(--bateriaCaja)'], cotizacion: ['factura', 'pentagono', 'var(--solCaja)'] }
export function CeldaActividad() {
  const { tocarSistema, ahora } = usar()
  return <div className="celda activ"><div className="cabeza"><h2>Actividad</h2></div><ul>{actividadDe(ahora).map((a) => { const [n, f, c] = QUE[a.que]!, x = FLOTA.find((q) => (a.id ? q.id === a.id : q.nombre === a.quien)); return <li key={a.quien + a.h + a.texto}><button type="button" onClick={(e) => x && tocarSistema(x.id, e.currentTarget)}><Insignia n={n} de={f} a="circulo" t={38} fondo={c} icono={19} /><span className="crece corta"><b>{a.quien}</b><small className="tinta2">{a.texto}</small></span><span className="etiqueta tinta2">{a.ayer ? a.dia ?? 'ayer' : reloj(a.h)}</span></button></li> })}</ul></div>
}
export function Atajos() {
  const c = usar(), A: [string, NombreIcono, string, Forma][] = [['alertas', 'alerta', 'var(--solCaja)', 'pentagono'], ['visitas', 'visita', 'var(--bienCaja)', 'galleta4'], ['garantias', 'escudo', 'var(--bateriaCaja)', 'galleta6'], ['equipos', 'equipos', 'var(--celda4)', 'galleta9']], nombre: Record<string, string> = { alertas: 'Alertas', visitas: 'Visitas', garantias: 'Por vencer', equipos: 'Catálogo' }
  return <div className="bloque atajos"><button type="button" className="celda sol at-g" onClick={() => ponPedido({})}><Insignia n="link" de="soleada" a="galleta12" t={76} fondo="var(--sol)" tinta="#2B1700" icono={34} /><span className="titular">Vincular Link</span></button><div className="dos">{A.map(([id, n, f, de]) => <button type="button" key={id} className="celda at-c" onClick={() => navega(c, id)}><Insignia n={n} de={de} a="soleada" t={46} fondo={f} icono={24} /><span className="etiqueta">{nombre[id]}</span></button>)}</div></div>
}

// ── Ficha viva de un sistema ──
/** Si hoy le toca, abre la visita; si no, busca un hueco. */
export function Visitar({ x }: { x: Item }) {
  const { papel, ahora, ir } = usar(), O = useOficina(), v = visitaHoy(papel, x.id, ahora); useNegocio()
  if (v) return <button type="button" className="bt chico" onClick={() => ir({ id: 'visita', de: v })}><Icono n="visita" t={18} />Visitar</button>
  return <Burbuja nombre="Agendar visita" lado="izq" boton={(p) => <button type="button" className="bt chico" aria-expanded={p.abierta} onClick={p.alternar}><Icono n="visita" t={18} />{papel === 'admin' ? 'Asignar' : 'Visitar'}</button>}>{(c) => <Agendar x={x} cerrar={c} agendar={(g) => void O.agendar(x.id, g)} />}</Burbuja>
}
function Dentro({ x, ancha, plegar, escena }: { x: Item; ancha?: boolean; plegar?: () => void; escena?: number }) {
  const c = usar(), { m, sistema: s, dia, h, estado, avisar, ahora } = c, { b } = useResumen(), L = lecturas(s, dia, h, estado), [v, poner] = useState<Serie[]>(['pv', 'casa']), k = linkDeItem(x), sin = m.pv === null, u = vivoDe(x, ahora), q = (n: number | null | undefined) => (sin || n === undefined ? null : n)
  const D: [string, number | null, number, string, { a: number; b: number; bueno: [number, number] }?][] = [
    ['Inversor', q(L.inversorTemp), 0, '°C', { a: 0, b: 90, bueno: [0, 60] }], ...(x.planta.bateriaKwh ? [['Batería', q(L.bateriaV), 1, 'V', rangoV(L.bateriaV)], ['Entre celdas', q(L.celdaMax === null || L.celdaMin === null ? null : (L.celdaMax - L.celdaMin) * 1000), 0, 'mV', { a: 0, b: 60, bueno: [0, 30] }]] as typeof D : []),
    [u.rinde === null && porQueNoRinde(x) ? `Rendimiento, ${porQueNoRinde(x)}` : 'Rendimiento', u.rinde === null ? null : u.rinde * 100, 0, '%', { a: 40, b: 120, bueno: [85, 110] }]]
  return <div className="fsis">
    <div className="fsis-e" style={{ height: escena ?? (ancha ? 300 : 340) }}><CasaViva modo="ficha" />{plegar && <BotonIcono n="recoger" nombre="Plegar la ficha" chico className="fsis-p" onClick={plegar} />}</div>
    <div className="bloque"><div className="celda"><div className="fila entre" style={{ alignItems: 'flex-start', gap: 10 }}><div className="crece"><h2 className="titular" data-largo={x.nombre.length > 22 || undefined}>{x.nombre}</h2><p className="etiqueta tinta2">{[x.cliente, x.sector].filter(Boolean).join(', ')}</p></div><AroSalud v={x.salud} /></div>{x.estado !== 'bien' && <div style={{ marginTop: 10 }}><PildoraEstado x={x} /></div>}
        <div className="fsis-b"><Visitar x={x} /><button type="button" className="bt chico tono" onClick={() => llama(x, avisar)}><Icono n="telefono" t={18} />Llamar</button><a className="ic chico claro" aria-label="Cómo llegar, en el mapa" title="Cómo llegar" href={comoLlegar(x)} target="_blank" rel="noreferrer"><Icono n="ruta" t={20} /></a><BotonAvisos s={x} chico claro /></div><button type="button" className="bt en-sol abrir-f" onClick={(e) => c.verSistema(x.id, e.currentTarget.closest('.fsis')?.querySelector('.fsis-e'))}>Abrir la ficha<Icono n="derecha" t={20} /></button></div>
      <div className="tres"><div className="celda dato"><span className="cifra-s"><Cifra v={b.sol} dec={(b.sol ?? 0) > 99 ? 0 : 1} u="kWh" /></span><span className="etiqueta tinta2">{b.van ? `hoy, ${deCuantos(b.van)}` : 'hoy'}</span></div><div className="celda dato"><span className="cifra-s"><Cifra v={x.kwp} u="kWp" /></span><span className="etiqueta tinta2">{tantosPaneles(s.equipos[0]!.cantidad)}</span></div><div className="celda dato"><span className="cifra-s corta">{k.enLinea ? (k.via === 'Ethernet' ? 'Cable' : k.via ?? '—') : '—'}</span><span className="etiqueta tinta2">{k.dbm ? `${num(k.dbm, 0)} dBm` : `hace ${k.enLinea ? k.hace : duracion(Math.round(calladoHace(ahora, x) * 12) / 12)}`}</span></div></div></div>
    {x.estado === 'falla' && <div className="bloque"><div className="celda mal"><div className="cabeza"><h2>Corriente por string</h2><span className="etiqueta tinta2">{horaStrings(ahora) === ahora ? 'A' : 'A, a las 12 pm'}</span></div><Strings x={x} /></div></div>}
    <div className="bloque"><div className="celda dia"><FichasDia vistas={v} poner={poner} /><GraficaDia alto={170} vistas={v} /></div></div>
    <div className="bloque">{D.map(([n, val, dec, un, r]) => <div className="celda lectura" key={n}><div className="fila entre"><span className="etiqueta tinta2">{n}</span><span className="cifra-s"><Cifra v={val} dec={dec} u={un} /></span></div>{r && <Rango v={val} {...r} u={un} />}</div>)}</div>
  </div>
}
export function FichaSistema({ id, ancha, plegar, escena }: { id: string; ancha?: boolean; plegar?: () => void; /** Alto de la casa, cuando la tarjeta manda. */ escena?: number }) {
  const { ahora } = usar(), x = FLOTA.find((q) => q.id === id) ?? FLOTA[0] ?? SIN_ITEM, s = sistemaDe(x), d = diaFlota(x, ahora)
  return <ConSistema sistema={s} dia={d} estado={estadoDe(x)} foco><Dentro x={x} ancha={ancha} plegar={plegar} escena={escena} /></ConSistema>
}
/** Hasta cuatro sistemas en la misma escala: kW por cada kWp puesto. */
const LINEAS = [{ c: 'var(--sol)', d: undefined }, { c: 'var(--bateria)', d: undefined }, { c: 'var(--casa)', d: undefined }, { c: 'var(--calle)', d: '6 5' }] as const
export function Comparar({ ids, quitar }: { ids: string[]; quitar: (id: string) => void }) {
  const { ahora, h, mirar, mirada } = usar(), X = ids.flatMap((i) => FLOTA.find((x) => x.id === i) ?? []), W = 340, H = 210, x = (q: number) => 6 + ((q - 6) / 13) * (W - 12), y = (v: number) => H - 24 - (v / 0.85) * (H - 40), i0 = Math.round(ahora * 6)
  return <div className="fsis"><div className="bloque"><div className="celda"><h2 className="titular">Comparar</h2><p className="etiqueta tinta2">kW por cada kWp instalado</p>
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', marginTop: 10, touchAction: 'pan-y', cursor: 'crosshair' }} role="img" aria-label="Comparación del día" {...sigueHora((e) => { const r = e.currentTarget.getBoundingClientRect(); return Math.min(ahora, Math.max(6, 6 + (((e.clientX - r.left) / r.width) * W - 6) / (W - 12) * 13)) }, mirar)}><clipPath id="cmp-n"><rect x="6" width={W - 12} height={H} /></clipPath><g clipPath="url(#cmp-n)"><Noches v={[6, 19]} x={x} y={8} alto={y(0) - 8} /></g>{[0, 0.4, 0.8].map((v) => <path key={v} d={`M6 ${y(v)}H${W - 6}`} stroke="var(--rejilla)" />)}{[9, 12, 15, 18].map((v) => <text key={v} x={x(v)} y={H - 6} textAnchor="middle" className="eje">{v === 12 ? '12 pm' : v < 12 ? `${v} am` : `${v - 12} pm`}</text>)}
      {X.map((s, k) => { const d = vivoDe(s, ahora).serie; let p = ''; for (let i = 36; i <= Math.min(i0, 114); i++) if (d[i] !== null && d[i] !== undefined) p += `${p ? 'L' : 'M'}${x(i / 6).toFixed(1)} ${y(d[i]! / s.kwp).toFixed(1)}`; return <path key={s.id} d={p} fill="none" stroke={LINEAS[k]!.c} strokeWidth="2.600" strokeLinejoin="round" strokeDasharray={LINEAS[k]!.d} /> })}
      {h >= 6 && h <= 19 && <path d={`M${x(h)} 8V${y(0)}`} stroke="var(--tinta)" opacity=".35" strokeWidth="1.500" />}{X.map((s, k) => { const v = h <= ahora + 0.05 && s.estado !== 'sindatos' ? en(diaFlota(s, ahora).pv, h) : null; return v !== null && h >= 6 && h <= 19 && <circle key={s.id} cx={x(h)} cy={y(v / s.kwp)} r="5" fill={LINEAS[k]!.c} stroke="var(--celda)" strokeWidth="2" /> })}</svg></div>
    {X.map((s, k) => { const v = vivoDe(s, ahora), D = diaFlota(s, ahora), a = s.estado === 'sindatos' ? null : en(D.pv, mirada ?? ahora), van = a === null && s.estado !== 'sindatos' ? vanEn(D, mirada ?? ahora)?.pv : null; return <div key={s.id} className="celda comp"><i style={{ background: LINEAS[k]!.d ? `repeating-linear-gradient(90deg, ${LINEAS[k]!.c} 0 6px, transparent 6px 10px)` : LINEAS[k]!.c }} /><span className="crece corta"><b className="subtitulo corta">{s.nombre}</b><small className="tinta2">{num(v.kwhKwp, 2)} kWh/kWp hoy</small></span><span className="cifra-s"><Cifra v={a === null ? (van?.v == null ? null : van.v / s.kwp) : a / s.kwp} dec={2} van={van} /></span><BotonIcono n="cerrar" nombre={`Quitar ${s.nombre}`} chico claro onClick={() => quitar(s.id)} /></div> })}</div>
    <div className="bloque">{([['Rendimiento', '%', 0, 120, (s: Item) => { const r = vivoDe(s, ahora).rinde; return r === null ? null : r * 100 }], ['Batería', '%', 0, 100, (s: Item) => (s.planta.bateriaKwh ? vivoDe(s, ahora).soc : null)], ['Salud', '', 0, 100, (s: Item) => s.salud], ['Lecturas que llegan', '%', 1, 100, (s: Item) => linkDeItem(s).llegan]] as [string, string, number, number, (s: Item) => number | null][]).map(([n, u, dec, top, f]) => <div key={n} className="celda versus"><span className="etiqueta tinta2">{n}</span>{X.map((s, k) => { const v = f(s); return <span key={s.id} title={s.nombre}><i><em style={{ width: `${Math.min(100, ((v ?? 0) / top) * 100)}%`, background: LINEAS[k]!.c }} /></i><b>{v === null ? '—' : `${num(v, dec)}${u ? ' ' + u : ''}`}</b></span> })}</div>)}</div></div>
}

/** Dónde cae una hora en el arco de la jornada. */
export const enArco = (h: number, w: number, alto: number, x0 = 26) => { const k = Math.min(1, Math.max(0, (h - SALE) / (PONE - SALE))); return { x: x0 + k * (w - 2 * x0), y: alto - 14 - Math.sin(k * Math.PI) * (alto - 74) } }
/** El sol recorre la jornada: el arco es el día, el sol va por la hora y las visitas son paradas en su camino. */
export function ArcoJornada({ w, alto, x0 = 26 }: { w: number; alto: number; x0?: number }) {
  const { ahora, tocarSistema } = usar(), { lista, k, manana } = agendaDe(ahora), noche = sol(ahora).altura < -0.6, a = SALE, b = PONE, hoy = manana ? null : ahora
  const X = (h: number) => enArco(h, w, alto, x0).x, Y = (h: number) => enArco(h, w, alto, x0).y, sx = useMuelle(X(Math.min(b, Math.max(a, hoy ?? a))), muelles.espacio.lento, 0.05), sy = useMuelle(Y(Math.min(b, Math.max(a, hoy ?? a))), muelles.espacio.lento, 0.05), tr = (u: number, v: number) => Array.from({ length: 31 }, (_, i) => { const h = u + ((v - u) * i) / 30; return `${i ? 'L' : 'M'}${X(h).toFixed(1)} ${Y(h).toFixed(1)}` }).join('')
  const giro = useMuelle(ahora * 0.7, muelles.espacio.lento), debajo = rotulosDebajo(lista.map((p) => X(p.hora)))
  return <div className="arco-j" style={{ width: w, height: alto }}><svg width={w} height={alto} aria-hidden><path d={tr(a, b)} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeDasharray=".1 9" opacity=".45" />{hoy !== null && hoy > a && <path d={tr(a, Math.min(b, hoy))} fill="none" stroke="currentColor" strokeWidth="3.500" strokeLinecap="round" opacity=".85" />}
      {!noche && <g transform={`translate(${sx} ${sy})`}><circle r="30" fill="#FFE2A8" opacity=".55" className="late-suave" /><path d={trazo('galleta12', 'galleta12', 0, 19, giro)} fill="#F7A230" stroke="#fff" strokeWidth="2.500" /></g>}</svg>
    {lista.map((p, i) => { const hecho = !manana && i < k, toca = i === k; return <button type="button" key={p.visita ?? p.item.id} className={`parada ${hecho ? 'hecho' : toca ? 'toca' : ''} ${debajo[i] ? 'debajo' : ''}`} data-lado={X(p.hora) > w - 34 ? 'fin' : X(p.hora) < 34 ? 'ini' : undefined} style={{ left: X(p.hora), top: Y(p.hora) }} onClick={(e) => tocarSistema(p.item.id, e.currentTarget)} aria-label={`${p.item.nombre}, ${reloj(p.hora)}${hecho ? ', hecha' : ''}`}><Insignia n={hecho ? 'hecho' : undefined} de={hecho ? 'circulo' : 'galleta9'} a="galleta4" t={toca ? 40 : 30} icono={18} fondo={hecho ? '#0F2C64' : '#fff'} tinta={hecho ? '#fff' : '#0A1B3D'} />{!hecho && <b>{i + 1}</b>}<span>{p.id ? horaParada(p.hora, p.real, false) : reloj(p.hora, false)}</span></button> })}</div>
}
