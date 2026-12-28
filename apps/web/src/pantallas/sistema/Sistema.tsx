import { useAtras } from '../../ui/atras.ts'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { muelles } from '../../../tokens'
import { ConSistema, recordado, transita, usar, usarQuieto, useResumen } from '../../contexto'
import { AGENDA, averiadoDe, correctivaDe, encargadoDe, esNueva, fichaLista, marcarAveria, numeroDe, saludDesde, SIN_ITEM, yoId } from '../../datos/app.ts'
import { instalacionLista } from '../../datos/instalacion.ts'
import { casoDe, corteDe, historialDe, partesDe } from '../../datos/ficha.ts'
import { diaFlota, estadoDe, FLOTA, NOMBRE_ESTADO, sistemaDe, type Item } from '../../datos/flota.ts'
import { fraccionDia, num, reloj, sol } from '../../datos/modelo.ts'
import { cuando, DURA_VISITA, huecosPara, idSuelta, tecnico, visitaAbierta, type Hueco, type Negocio, type TipoVisita } from '../../datos/negocio.ts'
import { enPalabras } from '../../datos/dicho.ts'
import { Dibujo, type Mando } from '../../instalacion/Dibujo'
import { FichaPieza } from '../../instalacion/FichaPieza'
import { Faltan, LENTES, marcasDe, porAnotar, useMesa } from '../../instalacion/Pantalla'
import { PlanoSvg } from '../../instalacion/Plano'
import { Tiempo } from '../../diagrama/Tiempo'
import { guardarImagen } from '../../diagrama/Unifilar'
import { Cielo, suelo } from '../../escena/Cielo'
import { esNoche, Luces, temaDe, usePaquete } from '../../escena/Escena'
import { trazo } from '../../formas'
import { Icono } from '../../iconos'
import { quieto, useAncho, useMedia } from '../../movimiento'
import { BotonIcono, Carga, Cifra, Grupo } from '../../ui/base'
import { Escritorio } from '../../ui/Escritorio'
import { Avatar, ponHoja, useNegocio, useOficina, verVisita } from '../admin/comun'
import { Chincheta, usePrimero } from '../../panel/primero'
import { HistorialEnergia } from './HistorialEnergia'
import { PorQueSalud } from './PorQueSalud'
import { AroSalud, fechaA, llama, PildoraEstado, tonoSalud, Visitar, VistaItem } from '../tecnico'
import { Analisis, INICIAL } from './Analisis'
import { nuevoTramo } from '../../graficas/useZoom'
import { inicial } from '../../graficas/ventana.ts'
import { Diagnostico } from './Diagnostico'
import { Inspector } from './Inspector'
import { Lado } from './Lado'
import { Nubes, Ruta } from './Partes'
import { leidosDe } from '../../datos/sistemas.ts'
import { Burbuja } from './piezas'
import { Equipos, Historial, Monitoreo, Servicio } from './Secciones'

export const SECCIONES = [['diagrama', 'Diagrama'], ['analisis', 'Análisis'], ['energia', 'Energía'], ['equipos', 'Equipos'], ['historial', 'Historial'], ['servicio', 'Servicio'], ['monitoreo', 'Monitoreo']] as const
export type Seccion = (typeof SECCIONES)[number][0]
/** Las que se pueden fijar: todas menos el diagrama. */
export const FIJABLES = SECCIONES.slice(1).map((q) => q[0]) as Exclude<Seccion, 'diagrama'>[]
export const str = (id: string | null) => (id && /^s\d+$/.test(id) ? id : null)
export const nombreSec = (id: Seccion) => SECCIONES.find((q) => q[0] === id)![1]
export const irASeccion = (id: string) => { dispatchEvent(new CustomEvent('seccion', { detail: id })); document.getElementById(`sec-${id}`)?.scrollIntoView({ behavior: quieto() ? 'auto' : 'smooth', block: 'start' }) }

// ── Lo que comparten el escritorio y el móvil ──
/** La próxima visita de este sistema: la de la agenda; si no hay, el mantenimiento que le toca con quien lleva su provincia. `nueva`: se puso desde aquí. */
export function visitaDe(x: Item, S: Negocio, ahora: number) {
  const v = visitaAbierta(S, x.id, ahora)
  return v ? { id: v.id, cuando: `${cuando(v.dia)}${v.dicho ? `, ${enPalabras(v.dicho)}` : ''}`, quien: tecnico(v.tecnico).nombre, tipo: v.tipo as string, nueva: esNueva(v) } : { id: null, cuando: fechaA(x.proxima), quien: encargadoDe(x), tipo: 'Preventiva', nueva: false }
}
export interface Acciones { visita: ReturnType<typeof visitaDe>; agendar: (g: Hueco & { que?: TipoVisita }) => void; averiado: boolean; averiar: (v: boolean) => void; llamar: () => void; escanear: () => void; barrido: number }
export function useFicha(x: Item) {
  const c = usarQuieto(), [sel, ponerSel] = useState<string | null>(null), [paso, pisar] = useState<number | null>(null), [ve, elegirVe] = useState<string[]>(() => INICIAL), S = useNegocio(), O = useOficina(), marcado = averiadoDe(x), [puesta, poner] = useState<boolean | null>(null), averiado = puesta ?? marcado, [barrido, barrer] = useState(0), caso = useMemo(() => casoDe(x, c.ahora), [x, c.ahora]), mando = useRef<Mando | null>(null)
  useEffect(() => { ponerSel(null); pisar(null); barrer(0) }, [x.id]); useEffect(() => poner(null), [x.id, marcado])
  const elegir = (id: string | null) => { ponerSel(id); pisar((n) => (id && caso?.pasos.find((p) => p.n === n)?.en.replace('!', '') === id ? n : null)) }
  const acciones: Acciones = { visita: visitaDe(x, S, c.ahora), averiado, barrido, agendar: (g) => void O.agendar(x.id, g), averiar: (v) => { poner(v); void marcarAveria(x, v).then((mal) => { if (mal) poner(null); c.avisar(mal ?? (v ? 'Marcado como averiado' : 'Ya no está averiado')) }) }, llamar: () => llama(x, c.avisar), escanear: () => { irASeccion('monitoreo'); barrer((n) => n + 1) } }
  const tramo = useMemo(() => nuevoTramo(inicial(c.dia.pv, corteDe(x, c.ahora))), [x.id]) // eslint-disable-line
  return { sel, elegir, paso, pisar, ve, elegirVe, acciones, caso, mando, tramo }
}
/** Cielo de esta hora con la casa del sistema: la misma escena que en la lista, en ancho. El sol pasa por encima a su hora. */
export function Panorama({ x, alto, ancho: parte, techo = 30 }: { x: Item; alto: number; ancho?: number; techo?: number }) {
  const { h, m, estado } = usar(), [ref, { w }] = useAncho<HTMLDivElement>(1200), pq = usePaquete(x.escena), c = pq?.caja ?? [0.15, 0.3, 0.92, 0.85], zona = Math.min(620, Math.max(270, w * (parte ?? (w < 1060 ? 0.28 : 0.34)))), W = Math.min(((alto - (techo > 40 ? techo : 48)) * 1.2) / (c[3]! - c[1]!), (zona - 20) / (c[2]! - c[0]!)), H = (W * 1250) / 1500, ox = zona / 2 - ((c[0]! + c[2]!) / 2) * W + 4, oy = alto - 10 - c[3]! * H, noche = esNoche(h), d = fraccionDia(h), alt = sol(h).altura, sx = noche ? zona * 0.84 : 34 + Math.min(1, Math.max(0, d)) * (zona - 68), sy = noche ? Math.max(42, techo + 20) : alto * 0.62 - (Math.max(0, alt) / 50) * (alto * 0.62 - techo), r = 25
  return <div ref={ref} className="pano" style={{ height: alto }}><Cielo h={h} nubes={Math.min(0.85, (x.planta.nubes ?? 0.2) * 0.9)} corte={34} ancho={w} hasta={parte === 1 ? undefined : suelo(h)} /><span className={`pano-s ${noche ? 'luna' : ''}`} style={{ left: sx - r, top: sy - r, width: r * 2, height: r * 2 }}><svg viewBox="-50 -50 100 100" className={noche || !m.pv ? '' : 'rueda'}><path d={trazo(noche ? 'circulo' : 'galleta12', 'galleta12', 0, noche ? 38 : 50)} fill={noche ? '#DCE7F8' : '#F7A230'} /></svg></span>
    <div className="pano-e" style={{ left: ox, top: oy, width: W, height: H }}><Luces ancho={[480, 960].find((q) => q >= W * Math.min(3, devicePixelRatio || 1))} escena={x.escena} tipo={x.tipo} d={d} nubes={0.15} luces={m.sinLuz && !x.planta.bateriaKwh ? 0 : 1} gris={estado === 'sindatos' ? 0.85 : 0} /></div></div>
}
const QUE_VISITA: [TipoVisita, string][] = [['Puesta en marcha', 'Puesta en marcha'], ['Preventiva', 'Mantenimiento'], ['Correctiva', 'Reparación']]
/** Los huecos libres de la agenda, para poner la visita sin salir de aquí. */
export function Agendar({ x, cerrar, agendar }: { x: Item; cerrar: () => void; agendar: Acciones['agendar'] }) {
  const { papel, ahora, avisar, ir } = usarQuieto(), admin = papel === 'admin', S = useNegocio(), v = visitaAbierta(S, x.id, ahora), [dicho, elegir] = useState<TipoVisita | null>(null), [todos, verTodos] = useState(false)
  // Lo más lógico, marcado: dejarlo andando si está recién instalado y nunca se hizo; si no, el mantenimiento.
  const que: TipoVisita = dicho ?? (x.desde !== undefined && !historialDe(x).some((h) => h.que === 'puesta') ? 'Puesta en marcha' : 'Preventiva'), dura = DURA_VISITA[que], H = useMemo(() => huecosPara(S.visitas, x.id, dura, ahora, todos ? 12 : 3, undefined, admin ? undefined : yoId()), [S.visitas, x.id, dura, ahora, admin, todos]), abre = (de: string) => { cerrar(); admin && !AGENDA ? v && verVisita({ ir }, v.id) : ir({ id: 'agenda', de: admin ? de : undefined }) }
  return <div className="agendar"><div className="ad-chips" role="radiogroup" aria-label="Qué visita">{QUE_VISITA.map(([k, t]) => <button type="button" role="radio" key={k} aria-checked={que === k} onClick={() => elegir(k)}>{t}</button>)}</div>
    {v && <button type="button" className="ad-ya-va" onClick={() => abre(v.id)}><Avatar id={v.tecnico} t={40} /><span className="crece"><b>Ya tiene visita</b><small className="tinta2">{cuando(v.dia)}{v.dicho ? `, ${enPalabras(v.dicho)}` : ''}, {tecnico(v.tecnico).nombre}</small></span><Icono n="derecha" t={20} /></button>}
    <div className={`ad-mej ${todos ? 'largo' : ''}`} role="group" aria-label={todos ? 'Huecos' : 'Mejores huecos'}>{H === null && <Carga />}{H?.length === 0 && <p className="etiqueta tinta2">Sin huecos que proponer</p>}{(todos && H ? [...H].sort((p, q) => p.dia - q.dia || p.hora - q.hora) : H)?.map((g) => <button type="button" key={g.tecnico + g.dia} onClick={() => { agendar({ ...g, que }); cerrar() }}><Avatar id={g.tecnico} t={38} /><span className="crece"><b>{cuando(g.dia)}, ≈ {reloj(g.hora)}</b><small>{[admin && tecnico(g.tecnico).nombre, g.km !== null && `≈ ${g.km} km`].filter(Boolean).join(', ')}</small></span><Icono n="mas" t={20} /></button>)}</div>
    {/* El tipo elegido va con ella: la agenda pondría lo que el sistema tenga pendiente. El técnico elige aquí mismo entre más días. */}
    {admin ? AGENDA && <button type="button" className="bt chico tono" onClick={() => { cerrar(); ponHoja(idSuelta(que, x.id)) }}><Icono n="calendario" t={18} />Otra fecha</button> : !todos && (H?.length ?? 0) >= 3 && <button type="button" className="bt chico tono" onClick={() => verTodos(true)}><Icono n="calendario" t={18} />Más días</button>}</div>
}
export function Averiar({ a, cerrar }: { a: Acciones; cerrar: () => void }) {
  return <div className="agendar"><b className="subtitulo">{a.averiado ? 'Quitar la marca de averiado' : 'Marcar como averiado'}</b><p className="etiqueta tinta2">{a.averiado ? 'La salud vuelve a calcularse.' : 'El cliente lo verá en su inicio.'}</p><div className="fila"><button type="button" className={`bt chico ${a.averiado ? '' : 'rojo'}`} onClick={() => { a.averiar(!a.averiado); cerrar() }}>{a.averiado ? 'Quitar' : 'Marcar'}</button><button type="button" className="bt chico tono" onClick={cerrar}>Cancelar</button></div></div>
}
/** Dentro del sistema: su día, su estado y su foco, para todo lo que cuelga de aquí. */
export function ConItem({ x, children }: { x: Item; children: ReactNode }) { const { ahora } = usarQuieto(); return <ConSistema sistema={sistemaDe(x)} dia={diaFlota(x, ahora)} estado={estadoDe(x)}>{children}</ConSistema> }
/** Anterior y siguiente en el mismo orden en que estaba la lista. */
export function useVecinos(id: string) { const L = recordado<string[]>('tec-orden', FLOTA.map((x) => x.id)), O = L.includes(id) ? L : FLOTA.map((x) => x.id), i = O.indexOf(id); return { i, n: O.length, antes: O[(i - 1 + O.length) % O.length]!, luego: O[(i + 1) % O.length]! } }
/** De unas secciones con su sitio en la pantalla, cuál se está viendo. */
export function seccionVista(R: { s: string; a: number; b: number }[], arriba: number, alto: number, raya: number): string | undefined {
  const i = R.findLastIndex((r) => r.a <= raya), q = R[i], z = R[i + 1], seVe = (r: { a: number; b: number }) => Math.max(0, Math.min(alto, r.b) - Math.max(arriba, r.a))
  return q && z && q.a < arriba - 8 && seVe(q) < (q.b - q.a) / 2 && seVe(z) > alto * 0.3 && seVe(z) > seVe(q) ? z.s : q?.s
}
/**
 * Qué sección se está viendo: la que cruza una línea que va arriba y, en la última pantalla, baja hasta el borde de abajo. Si de la de arriba solo queda el final y la siguiente ya ocupa más, es la siguiente. `activa` cambia cuando se cambian las secciones por otras: hay que volver a mirarlas. Así una
 * última sección corta también se marca. La que se tocó en las pestañas se queda marcada hasta que se desplace a mano.
 */
export function useSeccion(activa: string | boolean, lista: readonly string[], arriba: number) {
  const [v, poner] = useState(lista[0]!), k = lista.join()
  useEffect(() => {
    if (!activa) return
    let pedida: string | null = null, cuadro = 0
    const mide = () => { cuadro = 0; if (pedida) return; const falta = document.documentElement.scrollHeight - innerHeight - scrollY, baja = scrollY > 4 ? Math.min(1, Math.max(0, 1 - falta / innerHeight)) : 0, raya = arriba + 40 + baja * (innerHeight - arriba - 40); const R = lista.flatMap((s) => { const r = document.getElementById(`sec-${s}`)?.getBoundingClientRect(); return r ? [{ s, a: r.top, b: r.bottom }] : [] }); poner(seccionVista(R, arriba, innerHeight, raya) ?? lista[0]!) }
    const rueda = () => { cuadro ||= requestAnimationFrame(mide) }, pide = (e: Event) => { pedida = (e as CustomEvent<string>).detail; if (lista.includes(pedida)) poner(pedida); else pedida = null }, suelta = (e: Event) => { if (e.type === 'keydown' && !/^(Arrow|Page|Home|End| )/.test((e as KeyboardEvent).key)) return; pedida = null }
    mide(); addEventListener('scroll', rueda, { passive: true }); addEventListener('resize', rueda); addEventListener('seccion', pide); for (const t of ['wheel', 'touchmove', 'keydown', 'pointerdown']) addEventListener(t, suelta, { passive: true })
    return () => { cancelAnimationFrame(cuadro); removeEventListener('scroll', rueda); removeEventListener('resize', rueda); removeEventListener('seccion', pide); for (const t of ['wheel', 'touchmove', 'keydown', 'pointerdown']) removeEventListener(t, suelta) }
  }, [activa, k, arriba]) // eslint-disable-line
  return v
}

// ── Escritorio ──
/** Una ventana baja, como la de un portátil de 1366 × 768: la cabecera se aprieta para que el dibujo y su día quepan enteros. */
const BAJA = '(max-height: 840px)'
/** Con este ancho cabe una columna más al lado del dibujo. */
const ANCHA = '(min-width: 1720px)'
/** Con menos alto que este, la barra del día va estrecha y lo que ahorra es para el dibujo. */
const CORTA = '(max-height: 1000px)'
function Cabecera({ x, a, marca }: { x: Item; a: Acciones; marca: RefObject<HTMLElement | null> }) {
  const { m, h, estado, papel } = usar(), { b } = useResumen(), v = a.visita, P = partesDe(x), /** La cabecera entera es la escena: va con la hora que se mira, no con el tema. */ noche = esNoche(h), baja = useMedia(BAJA), le = leidosDe(usarQuieto().sistema, h)
  return <header ref={marca} className="s-cab" data-noche={noche} data-tema={temaDe(h)}><div className="s-pano"><Panorama x={x} alto={baja ? 124 : 184} ancho={baja ? 0.23 : undefined} /></div>
    <div className="s-t"><div className="fila" style={{ gap: 10 }}>{a.averiado ? <span className="pildora mal"><Icono n="alerta" t={14} />Averiado</span> : x.desde ? <span className="pildora bien"><Icono n="link" t={14} />Recién instalado</span> : <PildoraEstado x={x} corta />}</div><h1 className="s-n" data-largo={x.nombre.length > 22 || undefined} title={x.nombre}>{x.nombre}</h1><p title={[x.cliente, x.sector].filter(Boolean).join(', ')}>{[x.cliente, x.sector].filter(Boolean).join(', ')}</p>
      <div className="s-acc"><Visitar x={x} /><button type="button" className="bt chico blanco" onClick={a.llamar}><Icono n="telefono" t={18} />Llamar</button><button type="button" className="bt chico blanco" onClick={a.escanear}><Icono n="escanear" t={18} />Escanear</button><Burbuja nombre="Averiado" boton={(p) => <BotonIcono n="alerta" nombre={a.averiado ? 'Quitar la marca de averiado' : 'Marcar averiado'} chico className={a.averiado ? 'puesto-m' : ''} aria-expanded={p.abierta} onClick={p.alternar} />}>{(c) => <Averiar a={a} cerrar={c} />}</Burbuja></div></div>
    <Burbuja nombre="De dónde sale la salud" lado="izq" boton={(p) => <div className="bloque s-c"><button type="button" className="celda s-sal" data-sin={!P.length || undefined} aria-expanded={p.abierta} aria-label={`Salud: ${x.salud ?? 'sin calcular'}. Ver de dónde sale`} onClick={p.alternar}><AroSalud v={x.salud} />{P.length ? <span className="s-p">{P.map((q) => <span key={q.t}><span>{q.t}</span><i><em style={{ width: `${q.v}%`, background: tonoSalud(q.v) }} /></i></span>)}</span> : <span className="etiqueta tinta2">{x.sinLink ? 'Salud, sin lecturas' : saludDesde(x) ? `Salud, el ${saludDesde(x)}` : 'Salud sin calcular'}</span>}</button>
      <div className="celda s-k"><span className="cifra-m"><Cifra v={m.pv} u="kW" van={m.van?.pv} /></span><small className="tinta2">{m.pv === null ? (fichaLista(x) === true ? `sin lectura, ${num(x.kwp)} kWp` : le ? `${le.n} de ${le.de} inversores` : 'cargando') : `de ${num(x.kwp)} kWp`}</small></div>
      <div className="celda s-k"><span className="cifra-m"><Cifra v={x.sinLink ? null : b.sol} dec={(b.sol ?? 0) > 99 ? 0 : 1} u="kWh" van={b.van} /></span><small className="tinta2">hoy</small></div>
      <div className={`celda s-k s-v ${v.nueva ? 'sol' : ''}`}><span className="s-f">{v.cuando.replace(/, .*/, '')}{v.cuando.includes(',') && <small>{v.cuando.replace(/^[^,]*, /, '')}</small>}</span><small className="tinta2 corta">{v.tipo}, {v.quien}</small></div></div>}>{() => <PorQueSalud x={x} />}</Burbuja></header>
}
/** El puesto de diagnóstico: el circuito al centro y a su lado lo que pasa o lo que se tocó. */
function Puesto({ x, f, verHistoria }: { x: Item; f: ReturnType<typeof useFicha>; verHistoria: () => void }) {
  const { avisar } = usarQuieto(), /** Una pantalla baja: la barra del día se encoge para dejarle sitio al dibujo. */ baja = useMedia('(max-height: 820px)'), Q = useMesa(x, f, 'montaje', new URLSearchParams(location.search).get('editar') === '1', 'ancha'), { D, id, vieja, edita, pone, modo } = Q, [llena, llenar] = useState(false), svg = useRef<SVGSVGElement>(null), lado = useRef<HTMLDivElement>(null), ancha = useMedia(ANCHA) && !llena, corta = useMedia(CORTA) && !llena, { sel, elegir, paso, pisar } = f
  const den = Q.dentro !== null, sube = den ? Q.sube : () => elegir(null)
  useAtras(llena || edita || den, () => (pone ? Q.poner(null) : edita ? Q.termina() : den ? Q.sube() : transita(() => llenar(false))))
  useEffect(() => { lado.current?.scrollTo(0, 0) }, [sel, x.id])
  useEffect(() => { if (!llena) return; document.documentElement.style.overflow = 'hidden'; return () => { document.documentElement.style.overflow = '' } }, [llena])
  useEffect(() => { const t = (e: KeyboardEvent) => { if (e.key !== 'Escape' || e.defaultPrevented || Q.anade) return; if (sel) sube(); else if (pone) Q.poner(null); else if (edita) Q.termina(); else if (llena) transita(() => llenar(false)) }; addEventListener('keydown', t); return () => removeEventListener('keydown', t) }, [llena, sel, edita, pone, Q.anade]) // eslint-disable-line
  const pisa = (n: number | null) => { pisar(n); const p = f.caso?.pasos.find((q) => q.n === n); const en = p && enDibujo(D.inst, D.e, p.en); if (en) f.mando.current?.centra(esString(en) ? 'panel' : en); else f.mando.current?.encaja() }
  const alAnalisis = (ids: string[]) => { f.elegirVe(ids); irASeccion('analisis') }
  // La cabina no crece con el sistema: el dibujo se ajusta a ella y «Ampliar» lo da a toda la pantalla.
  const real = Q.forma === 'montaje', marcas = useMemo(() => marcasDe(f, D), [f.caso, f.paso, D.inst, D.e]) // eslint-disable-line
  return <div className={`cabina ${llena ? 'llena' : ''} ${ancha ? 'tres' : ''}`}><div className="esc-d" data-edita={edita}><Dibujo key={`${Q.forma}${Q.dentro ?? ''}`} dentro={den} inst={D.inst} forma={Q.forma} geos={D.geos} lente={Q.lente} marcas={marcas} disp={D.disp} pintura={D.pintura} foto={D.foto} modo={modo} nombre={x.nombre} sel={id} elegir={Q.toca} margen={real ? { t: den ? 108 : 70, r: 10, b: edita ? 110 : corta ? 87 : 106, l: 10 } : { t: 78, r: 20, b: edita ? 96 : 92, l: 20 }} mando={(m) => { f.mando.current = m }} falta={Q.marca} mira={Q.mira} editar={Q.mano} pide={Q.pide} tope={real && !llena ? 0.94 : undefined}>
      <div className="dg-ui dg-bar">{edita ? <><b className="subtitulo dj-dice" role="status">{Q.dice}</b><span className="crece" /></> : <><Grupo bajo nombre="Qué leer" v={Q.lente} poner={Q.mirarCon} de={LENTES} /><Grupo bajo nombre="Dibujo" v={modo} poner={Q.ponerModo} de={[['real', 'Equipos'], ['plano', 'Plano']]} />{(Q.faltan > 0 || Q.incompleto) && <Faltan Q={Q} />}<span className="crece" /></>}
        <div className="dg-z"><BotonIcono n="menos" nombre="Alejar (−)" chico claro onClick={() => f.mando.current?.acerca(1 / 1.5)} /><BotonIcono n="encajar" nombre="Verlo entero (0)" chico claro onClick={() => f.mando.current?.encaja()} /><BotonIcono n="mas" nombre="Acercar (+)" chico claro onClick={() => f.mando.current?.acerca(1.5)} /></div>
        {!edita && modo === 'plano' && <BotonIcono n="descargar" nombre="Guardar el plano como imagen" chico claro onClick={() => { if (svg.current) { void guardarImagen(svg.current, `${x.nombre}, plano.png`, getComputedStyle(document.documentElement).getPropertyValue('--celda')); bajado(avisar, 'Plano descargado') } }} />}
        {!edita && Q.puede && <BotonIcono n="mover" nombre={porAnotar(D)} chico claro onClick={Q.editar} data-n={D.faltan.length || undefined} />}<BotonIcono n={llena ? 'cerrar' : 'ampliar'} nombre={llena ? 'Salir de pantalla completa' : 'Pantalla completa'} chico claro onClick={() => transita(() => llenar(!llena))} />{edita && <button type="button" className="bt chico en-sol" onClick={() => (pone ? Q.poner(null) : Q.termina())}>{pone ? 'Cancelar' : 'Listo'}</button>}</div>
      <Ruta dentro={Q.dentro} sel={sel} elegir={elegir} clase="dg-ui" />
      {edita ? <div className="dg-ui">{Q.herramientas}</div> : <Tiempo compacto={corta} />}</Dibujo>{modo === 'plano' && <PlanoSvg D={D} titulo={x.nombre} refer={(n) => { svg.current = n }} />}{Q.anadir('der')}</div>
    {ancha && <aside className="cab-l cab-m" aria-label="Al lado"><Lado sel={sel} elegir={elegir} abrir={alAnalisis} /></aside>}
    <aside ref={lado} className="cab-l" aria-label={sel ? 'Equipo elegido' : 'Diagnóstico'}><AnimatePresence initial={false} mode="popLayout"><motion.div key={sel ? 'equipo' : 'diagnostico'} initial={quieto() ? { opacity: 0 } : { opacity: 0, x: sel ? 36 : -36 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} transition={{ type: 'spring', ...muelles.espacio.normal }}>{sel && vieja && !edita ? <Inspector x={x} id={vieja} cerrar={sube} elegir={elegir} abrirAnalisis={alAnalisis} /> : sel && id ? <FichaPieza key={id} id={id} D={D} A={Q.A} cerrar={sube} /> : <Diagnostico x={x} sel={sel} elegir={elegir} paso={paso} pisar={pisa} verHistoria={verHistoria} agendar={() => { document.querySelector<HTMLButtonElement>('.s-acc .burbuja button')?.click(); scrollTo({ top: 0, behavior: quieto() ? 'auto' : 'smooth' }) }} />}</motion.div></AnimatePresence></aside></div>
}
export const Sec = ({ id, titulo, children }: { id: Seccion; titulo?: string; children: ReactNode }) => <section id={`sec-${id}`} className="sec" aria-label={SECCIONES.find((s) => s[0] === id)![1]}>{titulo && <div className="sec-c"><h2 className="titular sec-t">{titulo}</h2><Chincheta id={id} nombre={titulo} /></div>}{children}</section>

function Cuerpo({ x, cab }: { x: Item; cab: RefObject<HTMLElement | null> }) {
  const f = useFicha(x), [O] = usePrimero(FIJABLES), [pide, pedir] = useState<string | null>(null), tocar = (id: string) => { f.elegir(id); irASeccion('diagrama') }
  const S: Record<(typeof FIJABLES)[number], ReactNode> = {
    analisis: x.sinLink ? <div className="bloque"><div className="celda b-nada nada-g"><Icono n="sindatos" t={30} />Sin lecturas todavía</div></div> : <><Analisis x={x} ve={f.ve} poner={f.elegirVe} tramo={f.tramo} sel={str(f.sel)} /><Strings x={x} f={f} tocar={tocar} /></>, energia: <HistorialEnergia nombre={x.nombre} />, equipos: <Equipos x={x} sel={f.sel} elegir={tocar} />, historial: <Historial x={x} elegir={tocar} pide={pide} />,
    servicio: <Servicio x={x} llamar={f.acciones.llamar} />, monitoreo: <Monitoreo x={x} arranca={f.acciones.barrido} />,
  }
  return <div className="sis"><Cabecera x={x} a={f.acciones} marca={cab} />
    {!instalacionLista(x) || fichaLista(x) !== true ? <Esperando x={x} /> : <><Sec id="diagrama"><Puesto x={x} f={f} verHistoria={() => { pedir(correctivaDe(x)); irASeccion('historial') }} /></Sec>
    {O.map((id) => <Sec key={id} id={id} titulo={nombreSec(id)}>{S[id]}</Sec>)}</>}</div>
}
import { Esperando } from '../../entrada/Esperando'
import { MapaStrings } from './Analisis'
import { Parejos } from './Inspector'
import { circuito } from '../../diagrama/circuito'
import { enDibujo, esString } from '../../instalacion/useInstalacion'
import { otroDia } from '../../datos/ficha.ts'
import { parametrosDe } from '../../datos/parametros.ts'
import { bajado } from '../../ui/descarga.ts'
/** Los strings entre sí: cada hora del día y lo que da cada panel ahora. */
export function Strings({ x, f, tocar }: { x: Item; f: ReturnType<typeof useFicha>; tocar: (id: string) => void }) {
  const { sistema: s, dia, h, estado, m, ahora } = usar(), [cual, ver] = useState<'hoy' | 'ayer' | 'mejor'>('hoy'), d = cual === 'hoy' ? dia : otroDia(x, cual), sinSol = sol(h).altura < 8, /** Sin sol, a mediodía; si aún no llega, ahora. */ con = sinSol ? Math.min(12, ahora) : h, nada = sol(con).altura < 8, C = useMemo(() => circuito(s, dia, con, estado, sinSol && m.pv !== null ? { ...m, pv: 1 } : m), [s, dia, con, estado, m, sinSol]), porHora = useMemo(() => parametrosDe(s, estado).some((p) => p.id === 'a0'), [s, estado])
  if (!porHora && C.strings.every((q) => q.kw === null)) return null
  return <div className={`strs ${porHora ? '' : 'solo'}`}>{porHora && <div className="bloque"><div className="celda pru"><div className="fila entre"><h3 className="subtitulo">Strings, hora a hora</h3>{!x.desde && <Grupo bajo nombre="Día" v={cual} poner={ver} de={[['hoy', 'Hoy'], ['ayer', 'Ayer'], ['mejor', 'Mejor día']]} />}</div><MapaStrings x={x} sel={f.sel} elegir={tocar} d={d} clave={cual} tramo={f.tramo} /></div></div>}
    <div className="bloque"><div className="celda pru"><div className="fila entre"><h3 className="subtitulo">Vatios por panel</h3><span className="etiqueta tinta2">{nada ? 'aún sin sol' : con === ahora ? 'ahora' : reloj(con)}</span></div>{C.strings.length > 12 ? <Nubes sel={f.sel} elegir={tocar} /> : <Parejos S={C.strings} sel={f.sel} elegir={tocar} />}</div></div></div>
}
export function SistemaEscritorio() {
  const c = usarQuieto(), { ver, ir } = c, x = FLOTA.find((q) => q.id === ver.de) ?? SIN_ITEM, V = useVecinos(x.id), cab = useRef<HTMLElement>(null), [baja, bajar] = useState(false), [O, F] = usePrimero(FIJABLES), N = useMemo<Seccion[]>(() => ['diagrama', ...O], [O]), s = useSeccion(instalacionLista(x) && fichaLista(x) === true && x.id, N, 96)
  // La sección que se ve y la barra cambian al desplazar; el contenido no tiene por qué volver a dibujarse con ellas.
  const cuerpo = useMemo(() => <ConItem x={x}><Cuerpo key={x.id} x={x} cab={cab} /></ConItem>, [x])
  const pasa = (id: string) => ir({ id: 'sistema', de: id }, true), volver = () => (history.length < 2 ? ir({ id: 'inicio' }) : history.length > 1 ? history.back() : ir({ id: 'inicio' }))
  useEffect(() => { const n = cab.current; if (!n) return; const o = new IntersectionObserver(([e]) => bajar(!e!.isIntersecting), { rootMargin: '-70px 0px 0px 0px' }); o.observe(n); return () => o.disconnect() }, [x.id])
  useEffect(() => { const t = (e: KeyboardEvent) => { if ((e.target as Element).matches('input, textarea') || e.ctrlKey || e.metaKey || e.altKey) return; if (e.key === 'j' || e.key === 'k') pasa(e.key === 'j' ? V.luego : V.antes) }; addEventListener('keydown', t); return () => removeEventListener('keydown', t) }, [x.id]) // eslint-disable-line
  return <Escritorio recogida titulo={<span className="migas"><BotonIcono n="izquierda" nombre="Volver a la lista" onClick={volver} /><AnimatePresence initial={false} mode="popLayout">{baja ? <motion.button type="button" key="n" className="migas-n" onClick={() => scrollTo({ top: 0, behavior: quieto() ? 'auto' : 'smooth' })} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ type: 'spring', ...muelles.espacio.normal }}><span className="fil-v"><VistaItem x={x} zoom={1.4} ancho={360} /></span><b>{x.nombre}</b>{x.estado !== 'bien' && <span className={`pildora ${x.estado === 'aviso' ? 'aviso' : x.estado === 'sindatos' ? 'gris' : 'mal'}`}>{NOMBRE_ESTADO[x.estado]}</span>}</motion.button> : <motion.span key="v" className="migas-v" initial={{ opacity: 0, y: -14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ type: 'spring', ...muelles.espacio.normal }}><BotonIcono n="arriba" nombre="Sistema anterior (K)" chico claro onClick={() => pasa(V.antes)} /><BotonIcono n="abajo" nombre="Sistema siguiente (J)" chico claro onClick={() => pasa(V.luego)} /><span><b>{V.i + 1}</b> de {V.n}</span></motion.span>}</AnimatePresence></span>}
    centro={<nav className="grupo bajo secs" aria-label="Secciones">{N.map((id) => <button type="button" key={id} className={F.includes(id as 'analisis') ? 'fijada' : ''} aria-current={s === id ? 'true' : undefined} aria-pressed={s === id} onClick={() => (id === 'diagrama' && !baja ? scrollTo({ top: 0, behavior: 'smooth' }) : irASeccion(id))}>{F.includes(id as 'analisis') && <Icono n="chincheta" t={14} />}{nombreSec(id)}</button>)}</nav>}>
    {cuerpo}
  </Escritorio>
}
