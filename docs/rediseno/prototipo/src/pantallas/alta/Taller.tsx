import { AnimatePresence, motion } from 'motion/react'
import { createPortal } from 'react-dom'
import { useEffect, useMemo, useRef, useState } from 'react'
import { muelles } from '../../../../tokens'
import { usar } from '../../contexto'
import { alCambiar, conBateria, corrige, descarta, kwDe, kwhDe, kwpDe, listo, pendientes, plantillaDe, PLANTILLAS, vuelveAComo, type Borrador, type Momento, type Pendiente } from '../../datos/alta.ts'
import type { QueEquipo } from '../../datos/catalogo.ts'
import { FLOTA, type Item } from '../../datos/flota.ts'
import { reloj } from '../../datos/modelo.ts'
import { cuando, tecnico, visitaAbierta, type Visita } from '../../datos/negocio.ts'
import { Icono } from '../../iconos'
import { Dibujo, type Mando } from '../../instalacion/Dibujo'
import { FichaPieza } from '../../instalacion/FichaPieza'
import { useMesa } from '../../instalacion/Pantalla'
import { Simbolo } from '../../instalacion/simbolos'
import { quieto, useMedia } from '../../movimiento'
import { enCapa, useAtras } from '../../ui/atras'
import { BotonIcono, Cifra } from '../../ui/base'
import { Escritorio } from '../../ui/Escritorio'
import { Hoja } from '../../ui/Hoja'
import { Capa } from '../../ui/Navegacion'
import { HojaVisita } from '../admin/Hoja'
import { useNegocio } from '../admin/comun'
import { ConItem, type useFicha } from '../sistema/Sistema'
import { VistaItem } from '../tecnico'
import { Guardado, useVolver } from './comun'
import { Conectar } from './Conectar'
import { FichaEquipo } from './Equipo'
import { FichaServicio, FichaSitio } from './Sitio'

/** Qué ficha abre cada sitio del dibujo. Los equipos, el sitio, la calle y el Link tienen la suya; lo demás es una pieza o un cable. */
export const queAbre = (id: string, aislado: boolean): QueEquipo | 'sitio' | 'servicio' | 'link' | 'pieza' => (id.includes('>') ? 'pieza' : id === 'sitio' ? 'sitio' : /^(panel|s\d|string:)/.test(id) ? 'panel' : /^(inversor|i\d)/.test(id) ? 'inversor' : /^bateria/.test(id) ? 'bateria' : /^(monitoreo|link)/.test(id) ? 'link' : /^(calle|poste)/.test(id) || (aislado && /^(carga|casa)/.test(id)) ? 'servicio' : 'pieza')
type Mesa = ReturnType<typeof useMesa>
/** Todo lo que enseña el taller, en un solo objeto. En la app lo arma quien habla con el servidor. */
export interface DatosTaller { x: Item; b: Borrador | null; Q: Mesa; sel: string | null; elegir: (id: string | null) => void; P: Pendiente[]; kwp: number | null; kw: number | null; kwh: number | null; bateria: boolean; como: string; porAgendar: boolean; conectado: boolean; visita: Visita | null; oficina: boolean }
function useTaller(x: Item, b: Borrador | null): DatosTaller {
  const { ver, papel, ancha, ahora } = usar(), S = useNegocio(), [sel, elegir] = useState<string | null>(ver.eq === 'conectar' ? 'monitoreo' : ver.eq ?? null)
  const Q = useMesa(x, { sel, elegir, paso: null, caso: null } as unknown as ReturnType<typeof useFicha>, ancha ? 'montaje' : 'alta', true), { D } = Q, conectado = !x.sinLink, visita = visitaAbierta(S, x.id, ahora), primera = useRef(D.p)
  // Lo que se cambia aquí se ve en las listas, en la agenda y en la ficha sin tener que terminar nada.
  useEffect(() => { if (primera.current === D.p) return; primera.current = D.p; b ? alCambiar(x.id) : corrige(x.id) }, [D.p]) // eslint-disable-line
  const P = useMemo(() => pendientes(D.p, D.inst, D.e, D.faltan, b?.sitio ?? null, conectado), [D.p, D.inst, D.e, D.faltan, b?.sitio, conectado])
  return { x, b, Q, sel, elegir, P, kwp: kwpDe(D.p), kw: kwDe(D.p), kwh: kwhDe(D.p), bateria: conBateria(D.p), como: PLANTILLAS.find((q) => q.id === plantillaDe(D.p.como))!.t, porAgendar: papel === 'admin' && !!b && !conectado && listo(D.p) && b.sitio.lat !== null && !visita, conectado, visita, oficina: papel === 'admin' }
}

const MOMENTO: Record<Momento, string> = { oficina: 'Para empezar', casa: 'En la casa', monitoreo: 'Al final' }
/** Ya se sabe qué se instala y dónde: lo que toca es ponerle fecha. */
function Agendar({ T }: { T: DatosTaller }) {
  const [abre, abrir] = useState(false), { ancha } = usar(); if (!T.porAgendar) return null
  return <><button type="button" className="bt en-sol al-ag" onClick={() => abrir(true)}><Icono n="calendario" t={20} />Agendar la puesta en marcha</button>{createPortal(<Capa abierta={abre} cerrar={() => abrir(false)} lado={ancha ? 'der' : 'abajo'} nombre="Puesta en marcha" clase={`ad-capa ${ancha ? 'ad-lado' : ''}`}><HojaVisita id={T.x.id} cerrar={() => abrir(false)} alAgendar={() => abrir(false)} /></Capa>, document.body)}</>
}
/** Lo que falta, por cuándo se sabe, y qué se gana con cada cosa. Nunca un porcentaje. */
function PorCompletar({ T }: { T: DatosTaller }) {
  const primero = T.P[0]
  if (!primero) return <div className="bloque"><div className="celda bien al-todo"><Icono n="hecho" t={26} /><b className="subtitulo">No falta nada</b></div></div>
  return <div className="bloque al-pen">{(['oficina', 'casa', 'monitoreo'] as Momento[]).map((m) => { const L = T.P.filter((p) => p.momento === m); return L.length > 0 && <section key={m} className="celda" aria-label={MOMENTO[m]}><h3 className="etiqueta tinta2">{MOMENTO[m]}</h3><ul>{L.map((p) => <li key={p.id}><button type="button" data-on={T.sel === p.donde || undefined} data-ya={(p === primero && !T.porAgendar) || undefined} onClick={() => T.elegir(p.donde)}><i>{p.donde === 'sitio' || p.clase === 'panel' ? <Icono n={p.clase === 'panel' ? 'panel' : 'pin'} t={22} /> : <Simbolo clase={p.clase} t={24} />}</i><span className="crece"><b>{p.t}</b><small className="tinta2">{p.gana}</small></span><Icono n="derecha" t={18} /></button></li>)}</ul></section> })}</div>
}
function Resumen({ T }: { T: DatosTaller }) {
  const { ir } = usar(), s = T.b?.sitio
  return <div className="al-res"><div className="bloque"><button type="button" className="celda al-casa" disabled={!s} onClick={() => T.elegir('sitio')}><VistaItem x={T.x} zoom={0.8} ancho={720} /><span><b className="corta">{s && s.lat === null ? 'Sin ubicar' : [T.x.sector, T.x.provincia].filter((q) => q && q !== 'Sin ubicar').join(', ') || 'Dónde queda'}</b></span></button>
    <div className={T.bateria ? 'al-tres' : 'dos'}><div className="celda dato"><span className="cifra-s"><Cifra v={T.kwp} u="kWp" /></span><span className="etiqueta tinta2">paneles</span></div><div className="celda dato"><span className="cifra-s"><Cifra v={T.kw} dec={0} u="kW" /></span><span className="etiqueta tinta2">inversor</span></div>{T.bateria && <div className="celda dato"><span className="cifra-s"><Cifra v={T.kwh} u="kWh" /></span><span className="etiqueta tinta2">batería</span></div>}</div>
    {T.b && <button type="button" className="celda al-fila" onClick={() => vuelveAComo(T.b!.id)}><span className="crece"><small className="tinta2">Cómo es</small><b>{T.como}</b></span><Icono n="derecha" t={18} /></button>}
    {T.visita && <button type="button" className="celda al-fila" onClick={() => ir({ id: 'agenda', de: T.oficina ? T.visita!.id : undefined })}><span className="crece"><small className="tinta2">Puesta en marcha</small><b>{cuando(T.visita.dia)}, {reloj(T.visita.hora)}, {tecnico(T.visita.tecnico).nombre}</b></span><Icono n="derecha" t={18} /></button>}</div></div>
}
/** Se empezó por error. Pide confirmar: lo escrito se pierde. */
function Descartar({ T }: { T: DatosTaller }) {
  const { ir } = usar(), [fuera, sacar] = useState(false); if (!T.b || T.conectado) return null
  return fuera ? <div className="al-fuera" role="group" aria-label="Descartar"><b>¿Borrar este sistema?</b><button type="button" className="bt chico tono" onClick={() => sacar(false)}>No</button><button type="button" className="bt chico rojo" onClick={() => { const c = T.b!.cliente; descarta(T.b!.id); ir(T.oficina ? { id: 'cliente', de: c } : { id: 'sistemas' }, !enCapa()) }}>Borrar</button></div> : <button type="button" className="bt chico tono al-desc" onClick={() => sacar(true)}>Descartar</button>
}
function Ficha({ T }: { T: DatosTaller }) {
  const { x, b, Q, sel, elegir } = T, cerrar = () => elegir(null), aislado = x.tipo === 'aislado', id = Q.id ?? sel!, k = queAbre(sel!, aislado)
  if (k === 'sitio') return b ? <FichaSitio b={b} x={x} cerrar={cerrar} /> : null
  if (k === 'servicio') return <FichaServicio D={Q.D} A={Q.A} aislado={aislado} cerrar={cerrar} />
  if (k === 'link') return <Conectar x={x} D={Q.D} A={Q.A} cerrar={cerrar} abrir={elegir} />
  if (k !== 'pieza') return <FichaEquipo key={k} q={k} D={Q.D} A={Q.A} tipo={x.tipo} registra={T.conectado || !b} cerrar={cerrar} />
  return <FichaPieza key={id} id={id} D={Q.D} A={Q.A} cerrar={cerrar} />
}
/** El dibujo es el formulario: lo que falta va a trazos, se toca y se llena al lado. */
export function Taller({ x, b }: { x: Item; b: Borrador | null }) {
  const { ancha } = usar(), volver = useSale(x, b)
  return ancha ? <Escritorio recogida titulo={<span className="migas"><BotonIcono n="izquierda" nombre="Volver" onClick={volver} /><span className="al-tit"><h1 className="titular corta">{x.nombre}</h1></span><Guardado /></span>}><ConItem x={x}><Dentro x={x} b={b} Con={TallerAncho} /></ConItem></Escritorio> : <ConItem x={x}><Dentro x={x} b={b} Con={TallerMovil} /></ConItem>
}
/** Lo de dentro trabaja con el día de este sistema; el menú y la barra de fuera, no. */
const Dentro = ({ x, b, Con }: { x: Item; b: Borrador | null; Con: typeof TallerAncho }) => <Con T={useTaller(x, b)} />
function Lienzo({ T, mando, margen, mover }: { T: DatosTaller; mando: React.RefObject<Mando | null>; margen: { t: number; r: number; b: number; l: number }; mover: boolean }) {
  const { D, forma, id, toca, pide, mano } = T.Q
  return <Dibujo key={forma} inst={D.inst} forma={forma} geos={D.geos} disp={D.disp} pintura={D.pintura} foto={D.foto} modo="real" nombre={T.x.nombre} sel={id} elegir={toca} margen={margen} mando={(m) => { mando.current = m }} falta editar={mover ? mano : undefined} pide={pide} tope={forma === 'montaje' ? 0.94 : undefined} />
}
const useSale = (x: Item, b: Borrador | null) => useVolver(!b ? { id: 'sistema', de: x.id } : usar().papel === 'admin' ? { id: 'cliente', de: b.cliente } : { id: 'sistemas' })
function TallerAncho({ T }: { T: DatosTaller }) {
  const { Q, sel, elegir } = T, tres = useMedia('(min-width: 1720px)'), mando = useRef<Mando | null>(null), lado = useRef<HTMLDivElement>(null)
  useAtras(!!Q.pone || !!sel, () => (Q.pone ? Q.poner(null) : elegir(null)))
  useEffect(() => { const t = (e: KeyboardEvent) => { if (e.key !== 'Escape' || e.defaultPrevented || Q.anade || document.querySelector('.sobre')) return; if (Q.pone) Q.poner(null); else if (sel) elegir(null) }; addEventListener('keydown', t); return () => removeEventListener('keydown', t) }, [sel, Q.pone, Q.anade]) // eslint-disable-line
  useEffect(() => { lado.current?.scrollTo(0, 0) }, [sel])
  const ficha = sel ? <Ficha T={T} /> : null
  return <div className={`al-t ${tres ? 'tres' : ''}`}>{tres && <aside className="al-l" aria-label="Por completar"><PorCompletar T={T} /></aside>}
      <div className="esc-d al-d"><Lienzo T={T} mando={mando} mover margen={{ t: 58, r: 14, b: 96, l: 14 }} /><div className="dg-ui dg-bar"><b className="subtitulo dj-dice" role="status">{Q.pone ? Q.dice : ''}</b><span className="crece" /><div className="dg-z"><BotonIcono n="menos" nombre="Alejar (−)" chico claro onClick={() => mando.current?.acerca(1 / 1.5)} /><BotonIcono n="encajar" nombre="Verlo entero (0)" chico claro onClick={() => mando.current?.encaja()} /><BotonIcono n="mas" nombre="Acercar (+)" chico claro onClick={() => mando.current?.acerca(1.5)} /></div>{Q.pone && <button type="button" className="bt chico en-sol" onClick={() => Q.poner(null)}>Cancelar</button>}</div><div className="dg-ui">{Q.herramientas}</div>{Q.anadir('der')}</div>
      <aside ref={lado} className="al-l" aria-label={sel ? 'Lo que se tocó' : 'El sistema'}><AnimatePresence initial={false} mode="popLayout"><motion.div key={sel ? queAbre(sel, T.x.tipo === 'aislado') + (sel.includes('>') ? sel : '') : 'nada'} initial={quieto() ? { opacity: 0 } : { opacity: 0, x: sel ? 36 : -36 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} transition={{ type: 'spring', ...muelles.espacio.normal }}>{ficha ?? <><Resumen T={T} /><Agendar T={T} />{!tres && <PorCompletar T={T} />}<Descartar T={T} /></>}</motion.div></AnimatePresence></aside></div>
}
/** En el teléfono y la tableta de pie: el dibujo es la pantalla y la hoja lleva lo que falta o lo que se tocó. */
function TallerMovil({ T }: { T: DatosTaller }) {
  const { Q, sel, elegir } = T, volver = useSale(T.x, T.b), mando = useRef<Mando | null>(null), [lista, abrir] = useState(false), [tapa, medir] = useState(0), abierta = !!sel || lista, baja = () => (sel ? elegir(null) : abrir(false)), p = T.P[0]
  useAtras(!!Q.pone || abierta, () => (Q.pone ? Q.poner(null) : baja()))
  useEffect(() => { document.documentElement.style.overflow = 'hidden'; const t = (e: KeyboardEvent) => { if (e.key === 'Escape' && !Q.anade) { if (Q.pone) Q.poner(null); else baja() } }; addEventListener('keydown', t); return () => { document.documentElement.style.overflow = ''; removeEventListener('keydown', t) } }) // eslint-disable-line
  useEffect(() => { const t = setTimeout(() => (Q.id ? mando.current?.centra(Q.id) : mando.current?.encaja()), 60); return () => clearTimeout(t) }, [Q.id, tapa]) // eslint-disable-line
  return <div className="dg-todo dj-todo al-movil" data-edita><Lienzo T={T} mando={mando} mover margen={{ t: 84, r: 8, b: abierta && tapa ? tapa : 188, l: 8 }} />
    <div className="dg-arriba al-arriba">{Q.pone ? <><b className="subtitulo dj-dice" role="status">{Q.dice}</b><button type="button" className="bt chico en-sol" onClick={() => Q.poner(null)}>Cancelar</button></> : <><BotonIcono n="izquierda" nombre="Volver" onClick={volver} /><span className="al-tit"><b className="subtitulo corta">{T.x.nombre}</b><Guardado /></span></>}</div>
    {!abierta && <div className="al-herr">{Q.herramientas}</div>}
    {!Q.pone && <Hoja abierta={abierta} cerrar={baja} nombre={sel ? 'Lo que se tocó' : 'Por completar'} alMedir={medir} fija={{ asoma: 92, techo: 76, cabeza: <button type="button" className="al-cab" onClick={() => abrir(true)}><span className="crece"><b>{p ? p.t : 'No falta nada'}</b>{p && <small className="tinta2">{p.gana}</small>}</span>{T.P.length > 0 && <span className="al-cab-n">{T.P.length}</span>}</button> }}>{sel ? <Ficha T={T} /> : <div className="al-hoja"><Agendar T={T} /><PorCompletar T={T} /><Resumen T={T} /><Descartar T={T} /></div>}</Hoja>}
    {Q.anadir('abajo')}</div>
}
