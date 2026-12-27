import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { muelles } from '../../../tokens'
import { transita, usar, usarQuieto, useResumen } from '../../contexto'
import { correctivaDe, escribeA, fichaLista, SIN_ITEM } from '../../datos/app.ts'
import { instalacionLista } from '../../datos/instalacion.ts'
import { cuandoCaso, puestaDe } from '../../datos/ficha.ts'
import { comoLlegar, FLOTA, type Item } from '../../datos/flota.ts'
import { num } from '../../datos/modelo.ts'
import { lecturasDia, parametrosDe, serie } from '../../datos/parametros.ts'
import { MiniInstalacion, PantallaInstalacion } from '../../instalacion/Pantalla'
import { Tiempo } from '../../diagrama/Tiempo'
import { Icono } from '../../iconos'
import { quieto, useMedia } from '../../movimiento'
import { BotonIcono, Cifra, Grupo } from '../../ui/base'
import { usePrimero } from '../../panel/primero'
import { Esperando } from '../../entrada/Esperando'
import { Hoja } from '../../ui/Hoja'
import { Capa } from '../../ui/Navegacion'
import { AroSalud, PildoraEstado } from '../tecnico'
import { HistorialEnergia } from './HistorialEnergia'
import { PorQueSalud } from './PorQueSalud'
import { Analisis, Parametros } from './Analisis'
import { Diagnostico } from './Diagnostico'
import { Inspector } from './Inspector'
import { Equipos, Historial, Monitoreo, Servicio } from './Secciones'
import { visitaHoy } from '../visita/datos.ts'
import { Agendar, Averiar, ConItem, irASeccion, Panorama, str, Sec, FIJABLES, nombreSec, Strings, useFicha, useSeccion, useVecinos } from './Sistema'
import { useAtras } from '../../ui/atras.ts'
import { cieloArriba, useBarra } from '../../nativo/barras.ts'
import { viste } from '../../ui/tema.ts'
import { deCuantos } from '../../ui/van.ts'
import { BotonProblema } from '../../ui/problema.tsx'
import { FilasVerComo } from '../../ui/VerComo.tsx'
import { mirando } from '../../ui/mirar.ts'

/** Contraste máximo para leer al sol: blanco puro, negro puro, sin sombras y con filos. Se recuerda en el teléfono. */
export function usePleno() {
  const [v, poner] = useState(() => { try { return localStorage.getItem('pleno') === '1' || new URLSearchParams(location.search).get('pleno') === '1' } catch { return false } }), { tema } = usarQuieto()
  useEffect(() => { const r = document.documentElement; if (v) { r.dataset.pleno = 'si'; viste('dia') } else { delete r.dataset.pleno; viste(tema) } return () => { delete r.dataset.pleno; viste(tema) } }, [v, tema])
  return [v, (x: boolean) => { try { if (!mirando) localStorage.setItem('pleno', x ? '1' : '0') } catch { /* sin almacén */ } poner(x) }] as const
}
/** Lo que cambia al desplazar vive aparte: el diagrama y las gráficas no se vuelven a dibujar por mover la página. */
function Barra({ x, mas }: { x: Item; mas: () => void }) {
  const c = usarQuieto(), V = useVecinos(x.id), [lejos, alejar] = useState(false), volver = () => (history.length > 1 ? history.back() : c.ir({ id: 'inicio' })), pasa = (id: string) => { c.ir({ id: 'sistema', de: id }, true); scrollTo(0, 0) }
  useEffect(() => { const g = () => alejar(scrollY > 190); g(); addEventListener('scroll', g, { passive: true }); return () => removeEventListener('scroll', g) }, [])
  useBarra(lejos ? null : cieloArriba(c.ahora, 0.2))
  return <><div className="m-velo" data-on={lejos} aria-hidden />
    <header className="m-barra"><BotonIcono n="izquierda" nombre="Volver" onClick={volver} /><AnimatePresence initial={false} mode="popLayout">{lejos ? <motion.button type="button" key="n" className="m-sis" onClick={() => scrollTo({ top: 0, behavior: quieto() ? 'auto' : 'smooth' })} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} style={{ paddingRight: 20 }}><span className="corta">{x.nombre}</span></motion.button> : <motion.span key="v" className="m-sis m-pasa" initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}><BotonIcono n="izquierda" nombre="Sistema anterior" chico claro onClick={() => pasa(V.antes)} /><span>{V.i + 1} de {V.n}</span><BotonIcono n="derecha" nombre="Sistema siguiente" chico claro onClick={() => pasa(V.luego)} /></motion.span>}</AnimatePresence><span className="fila"><BotonProblema /><BotonIcono n="ajustes" nombre="Más" onClick={mas} /></span></header></>
}
function Chips() {
  const [O, F] = usePrimero(FIJABLES), IDS = useMemo(() => ['diagrama', 'diagnostico', ...O], [O]), sec = useSeccion(usarQuieto().ver.de ?? true, IDS, 130), tira = useRef<HTMLDivElement>(null)
  useEffect(() => { const n = tira.current?.querySelector<HTMLElement>('[aria-current]'), t = tira.current; if (n && t) t.scrollTo({ left: n.offsetLeft - 60, behavior: quieto() ? 'auto' : 'smooth' }) }, [sec])
  return <nav className="m-chips" aria-label="Secciones" ref={tira}><div>{IDS.map((id) => <button type="button" key={id} className={F.includes(id as 'analisis') ? 'fijada' : ''} aria-current={sec === id ? 'true' : undefined} onClick={() => irASeccion(id)}>{F.includes(id as 'analisis') && <Icono n="chincheta" t={15} />}{id === 'diagnostico' ? 'Qué pasa' : nombreSec(id as 'analisis')}</button>)}</div></nav>
}
function Muelle({ children }: { children: ReactNode }) {
  const [baja, bajar] = useState(false), antes = useRef(0)
  useEffect(() => { const g = () => { const y = scrollY; if (Math.abs(y - antes.current) > 8) { bajar(y > antes.current && y > 300); antes.current = y } }; addEventListener('scroll', g, { passive: true }); return () => removeEventListener('scroll', g) }, [])
  return <nav className={`flota ${baja ? 'corta-b' : ''}`} aria-label="Acciones">{children}</nav>
}
/** Lo que marca a la hora que se mira. Aparte, para que llevarla con el dedo no vuelva a dibujar la ficha entera. */
function DatosAhora({ x, v, abrir }: { x: Item; v: ReturnType<typeof useFicha>['acciones']['visita']; abrir: () => void }) {
  const { m } = usar(), { b } = useResumen()
  return <div className="tres"><div className="celda dato"><span className="cifra-s"><Cifra v={m.pv} u="kW" /></span><span className="etiqueta tinta2">{m.pv === null ? (fichaLista(x) === true ? 'sin lectura' : 'cargando') : m.van?.pv ? `${deCuantos(m.van.pv)} inversores` : `de ${num(x.kwp)}`}</span></div><div className="celda dato"><span className="cifra-s"><Cifra v={x.sinLink ? null : b.sol} dec={(b.sol ?? 0) > 99 ? 0 : 1} u="kWh" /></span><span className="etiqueta tinta2">{b.van ? `hoy, ${deCuantos(b.van)}` : 'hoy'}</span></div><button type="button" className={`celda dato ${v.nueva ? 'sol' : ''}`} onClick={abrir}><span className="cifra-s corta">{v.cuando.replace(/, .*/, '').replace(/^(\p{L}{3})\p{L}+(?= \d)/u, '$1')}</span><span className="etiqueta tinta2 corta">{v.cuando.includes(',') ? v.cuando.replace(/^[^,]*, /, '') : 'visita'}</span></button></div>
}
function Params({ P, f, valores }: { P: ReturnType<typeof parametrosDe>; f: ReturnType<typeof useFicha>; valores: Map<string, number | null> }) {
  const { m } = usar()
  return <Parametros van={{ pv: m.van?.pv, bat: m.van?.bateria, casa: m.van?.casa }} P={P} ve={f.ve} valores={valores} alternar={(q) => f.elegirVe(q.every((i) => f.ve.includes(i)) ? f.ve.filter((i) => !q.includes(i)) : [...f.ve, ...q.filter((i) => !f.ve.includes(i))])} />
}
function Cuerpo({ x }: { x: Item }) {
  const c = usarQuieto(), { estado, papel, dia, sistema: s, ahora, fin } = c, f = useFicha(x), a = f.acciones, v = a.visita, hoy = visitaHoy(papel, x.id, ahora), tableta = useMedia('(min-width: 720px)'), forma = useMedia('(min-width: 900px)') ? 'montaje' as const : tableta ? 'ancha' as const : 'alta' as const, tumbada = useMedia('(min-width: 720px) and (min-aspect-ratio: 1/1)'), [todo, abrirTodo] = useState(() => new URLSearchParams(location.search).get('todo') === '1'), [hoja, abrir] = useState<'visita' | 'mas' | 'params' | 'averia' | 'salud' | null>(null), [pide, pedir] = useState<string | null>(null), [pleno, ponerPleno] = usePleno()
  const [O] = usePrimero(FIJABLES), tocar = (id: string) => { f.elegir(id); transita(() => abrirTodo(true)) }
  const S: Record<(typeof FIJABLES)[number], ReactNode> = {
    analisis: x.sinLink ? <div className="bloque"><div className="celda b-nada nada-g"><Icono n="sindatos" t={30} />Sin lecturas todavía</div></div> : <><Analisis x={x} ve={f.ve} poner={f.elegirVe} tramo={f.tramo} sel={str(f.sel)} movil abrirLista={() => abrir('params')} /><Strings x={x} f={f} tocar={tocar} /></>, energia: <HistorialEnergia nombre={x.nombre} />, equipos: <Equipos x={x} sel={null} elegir={tocar} />, historial: <Historial x={x} elegir={tocar} pide={pide} />,
    servicio: <Servicio x={x} llamar={a.llamar} />, monitoreo: <Monitoreo x={x} arranca={a.barrido} />,
  }
  const P = parametrosDe(s, estado), L = lecturasDia(s, dia, estado, `hoy${ahora}`), valores = new Map(P.map((p) => [p.id, serie(p, L, dia)[Math.round(Math.min(ahora, fin) * 6)] ?? null]))
  return <div className="movil sis-m" data-tableta={tableta}>
    <Barra x={x} mas={() => abrir('mas')} />
    <div className="m-pano"><Panorama x={x} alto={tableta ? 330 : 286} ancho={1} techo={92} /></div>
    <div className="m-cuerpo ficha-m"><section className="bloque m-cab"><div className="celda"><div className="fila entre" style={{ alignItems: 'flex-start', gap: 12 }}><div className="crece"><div className="fila" style={{ marginBottom: 6 }}>{a.averiado ? <span className="pildora mal"><Icono n="alerta" t={14} />Averiado</span> : x.desde ? <span className="pildora bien"><Icono n="link" t={14} />Recién instalado</span> : <PildoraEstado x={x} corta />}</div><h1 className="titular">{x.nombre}</h1><p className="etiqueta tinta2">{[x.cliente, x.sector].filter(Boolean).join(', ')}</p></div><button type="button" className="salud-b" aria-label={`Salud: ${x.salud ?? 'sin calcular'}. Ver de dónde sale`} onClick={() => abrir('salud')}><AroSalud v={x.salud} /></button></div></div>
        {f.caso && <button type="button" className={`celda m-caso ${f.caso.tono}`} onClick={() => irASeccion('diagnostico')}><Icono n={f.caso.tono === 'mal' ? 'alerta' : x.desde || x.sinLink ? 'link' : x.estado === 'sindatos' ? 'sindatos' : 'alerta'} t={22} /><span className="crece"><b className="subtitulo">{x.desde ? 'Puesta en marcha' : f.caso.titulo}</b><small>{x.sinLink ? 'No tiene Electsun Link' : x.desde ? `${puestaDe(x, ahora).filter((q) => q.on).length} de ${puestaDe(x, ahora).length} listos` : `${cuandoCaso(f.caso).cuando}, ${cuandoCaso(f.caso).lapso}`}</small></span><Icono n="abajo" t={20} /></button>}
        <DatosAhora x={x} v={v} abrir={() => abrir('visita')} /></section></div>
    {!instalacionLista(x) || fichaLista(x) !== true ? <Esperando x={x} /> : <><Chips />
    <div className="m-cuerpo ficha-m">
      <section id="sec-diagrama" className="sec" aria-label="Diagrama"><div className="bloque"><div className="celda mini-d"><div inert><MiniInstalacion x={x} f={f} forma={forma} quieto={todo} /></div><button type="button" className="mini-b" aria-label="Abrir el diagrama a pantalla completa" onClick={() => transita(() => abrirTodo(true))}></button></div><div className="celda mini-t"><Tiempo compacto /><BotonIcono n="ampliar" nombre="Abrir el diagrama a pantalla completa" onClick={() => transita(() => abrirTodo(true))} /></div></div></section>
      <section id="sec-diagnostico" className="sec" aria-label="Qué pasa"><Diagnostico x={x} sel={f.sel} elegir={tocar} paso={f.paso} pisar={(n) => { const p = f.caso?.pasos.find((q) => q.n === n); if (p) { tocar(p.en.replace('!', '')); f.pisar(n) } }} agendar={() => abrir('visita')} verHistoria={() => { pedir(correctivaDe(x)); irASeccion('historial') }} ancha={tableta} /></section>
      {O.map((id) => <Sec key={id} id={id} titulo={nombreSec(id)}>{S[id]}</Sec>)}</div></>}
    <Muelle><div className="flota-b acc"><button type="button" onClick={() => (hoy ? c.ir({ id: 'visita', de: hoy }) : abrir('visita'))} aria-current="true"><Icono n="visita" /><span>{papel === 'admin' ? 'Asignar' : 'Visitar'}</span></button><button type="button" aria-label="Llamar" onClick={a.llamar}><Icono n="telefono" /></button><a aria-label="Cómo llegar, en el mapa" href={comoLlegar(x)} target="_blank" rel="noreferrer"><Icono n="ruta" /></a><button type="button" aria-label="Escanear" onClick={a.escanear}><Icono n="escanear" /></button></div></Muelle>
    <AnimatePresence>{todo && <motion.div key="todo" initial={quieto() ? false : { opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ type: 'spring', ...muelles.espacio.normal }} style={{ position: 'fixed', inset: 0, zIndex: 50 }}><PantallaInstalacion x={x} f={f} forma={!tumbada ? 'alta' : forma} cerrar={() => { f.elegir(null); abrirTodo(false) }} /></motion.div>}</AnimatePresence>
    <Capa abierta={!!hoja} cerrar={() => abrir(null)} lado="abajo" nombre={hoja === 'params' ? 'Parámetros' : hoja === 'visita' ? 'Agendar' : hoja === 'salud' ? 'De dónde sale la salud' : 'Más'}><div className="hoja-m">
      {hoja === 'visita' && <Agendar x={x} cerrar={() => abrir(null)} agendar={a.agendar} />}{hoja === 'salud' && <PorQueSalud x={x} />}{hoja === 'averia' && <Averiar a={a} cerrar={() => abrir(null)} />}
      {hoja === 'params' && <Params P={P} f={f} valores={valores} />}
      {hoja === 'mas' && <div className="mas-m"><FilasVerComo sistema={x.id} antes={() => abrir(null)} /><button type="button" role="switch" aria-checked={pleno} onClick={() => ponerPleno(!pleno)}><Icono n="sol" /><span className="crece">Pleno sol</span><i /></button><button type="button" onClick={() => abrir('averia')}><Icono n="alerta" /><span className="crece">{a.averiado ? 'Quitar la marca de averiado' : 'Marcar averiado'}</span></button><button type="button" onClick={() => { abrir(null); c.avisar(escribeA(x)) }}><Icono n="ayuda" /><span className="crece">Escribir por WhatsApp</span></button></div>}</div></Capa>
  </div>
}
export function SistemaMovil() { const { ver } = usarQuieto(), x = FLOTA.find((q) => q.id === ver.de) ?? SIN_ITEM; return <ConItem x={x}><Cuerpo key={x.id} x={x} /></ConItem> }
