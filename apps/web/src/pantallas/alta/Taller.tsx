import { AnimatePresence, motion } from 'motion/react'
import { createPortal } from 'react-dom'
import { useEffect, useMemo, useRef, useState } from 'react'
import { muelles } from '../../../tokens'
import { usar } from '../../contexto'
import { fichaLista, SIN_ITEM } from '../../datos/app.ts'
import { FLOTA, type Item } from '../../datos/flota.ts'
import { instalacionLista } from '../../datos/instalacion.ts'
import { reloj } from '../../datos/modelo.ts'
import { cuando, idSuelta, tecnico, visitaAbierta, type Visita } from '../../datos/negocio.ts'
import { equiposDe, esHueco, pendientesDe, perdidosDe, totales, type Cuando, type Pendiente, type QueEquipo } from '../../datos/taller.ts'
import { Esperando } from '../../entrada/Esperando'
import { Icono } from '../../iconos'
import { Dibujo, type Mando } from '../../instalacion/Dibujo'
import { FichaPieza } from '../../instalacion/FichaPieza'
import { useMesa } from '../../instalacion/Pantalla'
import { Simbolo } from '../../instalacion/simbolos'
import { quieto, useMedia } from '../../movimiento'
import { useAtras } from '../../ui/atras'
import { BotonIcono, Cifra } from '../../ui/base'
import { Escritorio } from '../../ui/Escritorio'
import { Hoja } from '../../ui/Hoja'
import { Capa } from '../../ui/Navegacion'
import { useNegocio } from '../admin/comun'
import { HojaVisita } from '../admin/Hoja'
import { ConItem, type useFicha } from '../sistema/Sistema'
import { VistaItem } from '../tecnico'
import { Guardado } from '../visita/Guardado'
import { FichaEquipo } from './Equipo'
import { FichaComo, FichaLink, FichaServicio, FichaSitio, nombreComo } from './Fichas'
import { BotonProblema } from '../../ui/problema.tsx'

/** Qué ficha abre cada sitio del dibujo. Los equipos, el sitio, la calle y el Link tienen la suya; lo demás es una pieza o un cable. */
export const queAbre = (id: string, aislado: boolean): QueEquipo | 'sitio' | 'como' | 'servicio' | 'link' | 'pieza' => (id.includes('>') ? 'pieza' : id === 'sitio' || id === 'como' ? id : /^(panel|s\d|string:)/.test(id) ? 'panel' : /^(inversor|i\d)/.test(id) ? 'inversor' : /^bateria/.test(id) ? 'bateria' : /^(monitoreo|link)/.test(id) ? 'link' : /^(calle|poste)/.test(id) || (aislado && /^(carga|casa)/.test(id)) ? 'servicio' : 'pieza')
type Mesa = ReturnType<typeof useMesa>
/** Todo lo que enseña el taller, en un solo objeto. */
interface DatosTaller { x: Item; Q: Mesa; sel: string | null; elegir: (id: string | null) => void; P: Pendiente[]; T: ReturnType<typeof totales>; visita: Visita | null; porAgendar: boolean; oficina: boolean }
function useTaller(x: Item): DatosTaller {
  const { ver, papel, ancha, ahora } = usar(), S = useNegocio(), [sel, elegir] = useState<string | null>(ver.eq ?? null)
  const Q = useMesa(x, { sel, elegir, paso: null, caso: null } as unknown as ReturnType<typeof useFicha>, ancha ? 'montaje' : 'alta', true, undefined, true), { D } = Q, visita = visitaAbierta(S, x.id, ahora), oficina = papel === 'admin'
  const P = useMemo(() => pendientesDe(x, D.p, D.e, D.faltan), [x, D.p, D.e, D.faltan]), sabe = (q: QueEquipo) => { const L = equiposDe(D.p, q); return L.length > 0 && L.every((e) => e.modelo) }
  return { x, Q, sel, elegir, P, T: totales(D.p), visita, oficina, porAgendar: oficina && !!x.sinLink && !visita && sabe('inversor') && sabe('panel') }
}

const MOMENTO: Record<Cuando, string> = { oficina: 'Para empezar', casa: 'En la casa', monitoreo: 'Al final' }
/** Ya se sabe qué se instala: lo que toca es ponerle fecha. */
function Agendar({ T }: { T: DatosTaller }) {
  const [abre, abrir] = useState(false), { ancha } = usar(); if (!T.porAgendar && !abre) return null
  return <><button type="button" className="bt en-sol al-ag" onClick={() => abrir(true)}><Icono n="calendario" t={20} />Agendar la puesta en marcha</button>{createPortal(<Capa abierta={abre} cerrar={() => abrir(false)} lado={ancha ? 'der' : 'abajo'} nombre="Puesta en marcha" clase={`ad-capa ${ancha ? 'ad-lado' : ''}`}><HojaVisita id={idSuelta('Puesta en marcha', T.x.id)} cerrar={() => abrir(false)} alAgendar={() => abrir(false)} /></Capa>, document.body)}</>
}
/** Lo que falta, por cuándo se sabe, y qué se gana con cada cosa. */
function PorCompletar({ T }: { T: DatosTaller }) {
  const primero = T.P[0], perdidos = perdidosDe(T.Q.D.p)
  return <div className="bloque al-pen">{!primero && <div className="celda bien al-todo"><Icono n="hecho" t={26} /><b className="subtitulo">No falta nada</b></div>}
    {(['oficina', 'casa', 'monitoreo'] as Cuando[]).map((m) => { const L = T.P.filter((p) => p.momento === m); return L.length > 0 && <section key={m} className="celda" aria-label={MOMENTO[m]}><h3 className="etiqueta tinta2">{MOMENTO[m]}</h3><ul>{L.map((p) => <li key={p.id}><button type="button" data-on={T.sel === p.donde || undefined} data-ya={(p === primero && !T.porAgendar) || undefined} onClick={() => T.elegir(p.donde)}><i>{p.clase === 'panel' ? <Icono n="panel" t={22} /> : <Simbolo clase={p.clase} t={24} />}</i><span className="crece"><b>{p.t}</b><small className="tinta2">{p.gana}</small></span><Icono n="derecha" t={18} /></button></li>)}</ul></section> })}
    {perdidos.length > 0 && <section className="celda" aria-label="Se quedó sin sitio"><h3 className="etiqueta tinta2">Se quedó sin sitio</h3><ul className="al-his">{perdidos.map((q) => <li key={q.id}><span>{q.porque}</span><small className="tinta2">{q.quien}</small></li>)}</ul></section>}</div>
}
function Resumen({ T }: { T: DatosTaller }) {
  const { ir } = usar(), { x, T: t } = T, D = T.Q.D, bateria = D.p.como.tipo !== 'inyeccion'
  return <div className="al-res"><div className="bloque"><button type="button" className="celda al-casa" onClick={() => T.elegir('sitio')}><VistaItem x={x} zoom={0.8} ancho={720} /><span><b className="corta">{[x.sector, x.provincia].filter((q) => q && q !== '—').join(', ') || 'Dónde queda'}</b></span></button>
    <div className={bateria ? 'al-tres' : 'dos'}><div className="celda dato"><span className="cifra-s"><Cifra v={t.kwp} dec={t.kwp !== null && t.kwp >= 100 ? 0 : 1} u="kWp" /></span><span className="etiqueta tinta2">paneles</span></div><div className="celda dato"><span className="cifra-s"><Cifra v={t.kw} dec={t.kw !== null && t.kw % 1 ? 1 : 0} u="kW" /></span><span className="etiqueta tinta2">{equiposDe(D.p, 'inversor').length > 1 ? `${equiposDe(D.p, 'inversor').length} inversores` : 'inversor'}</span></div>{bateria && <div className="celda dato"><span className="cifra-s"><Cifra v={t.kwh} u="kWh" /></span><span className="etiqueta tinta2">batería</span></div>}</div>
    <button type="button" className="celda al-fila" onClick={() => T.elegir('como')}><span className="crece"><small className="tinta2">Cómo es</small><b>{nombreComo(D.p)}</b></span><Icono n="derecha" t={18} /></button>
    {T.visita && <button type="button" className="celda al-fila" onClick={() => ir({ id: 'agenda', de: T.oficina ? T.visita!.id : undefined })}><span className="crece"><small className="tinta2">{T.visita.tipo}</small><b>{cuando(T.visita.dia)}, {reloj(T.visita.hora)}, {tecnico(T.visita.tecnico).nombre}</b></span><Icono n="derecha" t={18} /></button>}
    <button type="button" className="celda al-fila" onClick={() => ir({ id: 'sistema', de: x.id })}><b className="crece">Ver su ficha</b><Icono n="derecha" t={18} /></button></div></div>
}
function Ficha({ T }: { T: DatosTaller }) {
  const { x, Q, sel, elegir } = T, cerrar = () => elegir(null), aislado = Q.D.p.como.tipo === 'aislado', id = Q.id ?? sel!, falta = esHueco(Q.D.p, id), k = falta && queAbre(sel!, aislado) === 'pieza' ? falta : queAbre(sel!, aislado)
  if (k === 'sitio') return <FichaSitio x={x} cerrar={cerrar} />
  if (k === 'como') return <FichaComo x={x} D={Q.D} A={Q.A} cerrar={cerrar} />
  if (k === 'servicio') return <FichaServicio D={Q.D} A={Q.A} aislado={aislado} cerrar={cerrar} />
  if (k === 'link') return <FichaLink x={x} cerrar={cerrar} abrir={elegir} />
  if (k !== 'pieza') return <FichaEquipo key={k} q={k} en={Q.id} x={x} D={Q.D} A={Q.A} elegir={elegir} cerrar={cerrar} />
  return <FichaPieza key={id} id={id} D={Q.D} A={Q.A} cerrar={cerrar} />
}
const claveDe = (T: DatosTaller) => (T.sel ? queAbre(T.sel, T.Q.D.p.como.tipo === 'aislado') + (T.sel.includes('>') ? T.sel : '') : 'nada')
/** El dibujo es el formulario: lo que falta va a trazos, se toca y se llena al lado. Todo se guarda solo. */
export function Taller() {
  const { ancha, ver } = usar(), x = FLOTA.find((q) => q.id === ver.de) ?? SIN_ITEM, volver = useVolver(x)
  const dentro = !instalacionLista(x) || fichaLista(x) !== true ? <Esperando x={x} /> : null
  return ancha ? <Escritorio recogida titulo={<span className="migas"><BotonIcono n="izquierda" nombre="Volver" onClick={volver} /><span className="al-tit"><h1 className="titular corta">{x.nombre}</h1></span></span>} barra={<Guardado siempre />}>{dentro ?? <ConItem x={x}><Dentro key={x.id} x={x} Con={TallerAncho} /></ConItem>}</Escritorio>
    : dentro ? <div className="adm-m al-m"><header className="adm-mb"><BotonIcono n="izquierda" nombre="Volver" onClick={volver} /><span className="al-tit"><h1 className="titular corta">{x.nombre}</h1></span><BotonProblema /></header><main>{dentro}</main></div> : <ConItem x={x}><Dentro key={x.id} x={x} Con={TallerMovil} /></ConItem>
}
/** Lo de dentro trabaja con el día de este sistema; el menú y la barra de fuera, no. */
const Dentro = ({ x, Con }: { x: Item; Con: typeof TallerAncho }) => <Con T={useTaller(x)} />
function useVolver(x: Item) { const { ir } = usar(); return () => (history.length > 1 && history.state !== null ? history.back() : ir({ id: 'sistema', de: x.id })) }
function Lienzo({ T, mando, margen }: { T: DatosTaller; mando: React.RefObject<Mando | null>; margen: { t: number; r: number; b: number; l: number } }) {
  const { D, forma, id, toca, pide, mano } = T.Q
  return <Dibujo key={forma} inst={D.inst} forma={forma} geos={D.geos} disp={D.disp} pintura={D.pintura} foto={D.foto} modo="real" nombre={T.x.nombre} sel={id} elegir={toca} margen={margen} mando={(m) => { mando.current = m }} falta editar={mano} pide={pide} tope={forma === 'montaje' ? 0.94 : undefined} />
}
function TallerAncho({ T }: { T: DatosTaller }) {
  const { Q, sel, elegir } = T, tres = useMedia('(min-width: 1720px)'), mando = useRef<Mando | null>(null), lado = useRef<HTMLDivElement>(null)
  useAtras(!!Q.pone || !!sel, () => (Q.pone ? Q.poner(null) : elegir(null)))
  useEffect(() => { const t = (e: KeyboardEvent) => { if (e.key !== 'Escape' || e.defaultPrevented || Q.anade || document.querySelector('.sobre')) return; if (Q.pone) Q.poner(null); else if (sel) elegir(null) }; addEventListener('keydown', t); return () => removeEventListener('keydown', t) }, [sel, Q.pone, Q.anade]) // eslint-disable-line
  useEffect(() => { lado.current?.scrollTo(0, 0) }, [sel])
  return <div className={`al-t ${tres ? 'tres' : ''}`}>{tres && <aside className="al-l" aria-label="Por completar"><PorCompletar T={T} /></aside>}
    <div className="esc-d al-d"><Lienzo T={T} mando={mando} margen={{ t: 58, r: 14, b: 96, l: 14 }} /><div className="dg-ui dg-bar"><b className="subtitulo dj-dice" role="status">{Q.pone ? Q.dice : ''}</b><span className="crece" /><div className="dg-z"><BotonIcono n="menos" nombre="Alejar (−)" chico claro onClick={() => mando.current?.acerca(1 / 1.5)} /><BotonIcono n="encajar" nombre="Verlo entero (0)" chico claro onClick={() => mando.current?.encaja()} /><BotonIcono n="mas" nombre="Acercar (+)" chico claro onClick={() => mando.current?.acerca(1.5)} /></div>{Q.pone && <button type="button" className="bt chico en-sol" onClick={() => Q.poner(null)}>Cancelar</button>}</div><div className="dg-ui">{Q.herramientas}</div>{Q.anadir('der')}</div>
    <aside ref={lado} className="al-l" aria-label={sel ? 'Lo que se tocó' : 'El sistema'}><AnimatePresence initial={false} mode="popLayout"><motion.div key={claveDe(T)} initial={quieto() ? { opacity: 0 } : { opacity: 0, x: sel ? 36 : -36 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} transition={{ type: 'spring', ...muelles.espacio.normal }}>{sel ? <Ficha T={T} /> : <><Resumen T={T} /><Agendar T={T} />{!tres && <PorCompletar T={T} />}</>}</motion.div></AnimatePresence></aside></div>
}
/** En el teléfono y la tableta de pie: el dibujo es la pantalla y la hoja lleva lo que falta o lo que se tocó. */
function TallerMovil({ T }: { T: DatosTaller }) {
  const { Q, sel, elegir } = T, volver = useVolver(T.x), mando = useRef<Mando | null>(null), [lista, abrir] = useState(false), [tapa, medir] = useState(0), abierta = !!sel || lista, baja = () => (sel ? elegir(null) : abrir(false)), p = T.P[0]
  useAtras(!!Q.pone, () => Q.poner(null))
  useEffect(() => { document.documentElement.style.overflow = 'hidden'; const t = (e: KeyboardEvent) => { if (e.key === 'Escape' && !Q.anade && !document.querySelector('.sobre')) { if (Q.pone) Q.poner(null); else baja() } }; addEventListener('keydown', t); return () => { document.documentElement.style.overflow = ''; removeEventListener('keydown', t) } }) // eslint-disable-line
  useEffect(() => { const t = setTimeout(() => (Q.id ? mando.current?.centra(Q.id) : mando.current?.encaja()), 60); return () => clearTimeout(t) }, [Q.id, tapa]) // eslint-disable-line
  return <div className="dg-todo dj-todo al-movil" data-edita><Lienzo T={T} mando={mando} margen={{ t: 80, r: 8, b: abierta && tapa ? tapa : 164, l: 8 }} />
    <div className="dg-arriba al-arriba">{Q.pone ? <><b className="subtitulo dj-dice" role="status">{Q.dice}</b><button type="button" className="bt chico en-sol" onClick={() => Q.poner(null)}>Cancelar</button></> : <><BotonIcono n="izquierda" nombre="Volver" onClick={volver} /><span className="al-tit"><b className="subtitulo corta">{T.x.nombre}</b></span><Guardado siempre /><BotonProblema /></>}</div>
    {!abierta && <div className="al-herr">{Q.herramientas}</div>}
    {!Q.pone && <Hoja abierta={abierta} cerrar={baja} nombre={sel ? 'Lo que se tocó' : 'Por completar'} alMedir={medir} fija={{ asoma: 92, techo: 76, cabeza: <button type="button" className="al-cab" onClick={() => abrir(true)}><span className="crece"><b>{p ? p.t : 'No falta nada'}</b>{p && <small className="tinta2">{p.gana}</small>}</span>{T.P.length > 0 && <span className="al-cab-n" aria-label={`Faltan ${T.P.length}`}>{T.P.length}</span>}</button> }}>{sel ? <Ficha T={T} /> : <div className="al-hoja"><Agendar T={T} /><PorCompletar T={T} /><Resumen T={T} /></div>}</Hoja>}
    {Q.anadir('abajo')}</div>
}
