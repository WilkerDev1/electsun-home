import { AnimatePresence, motion, useDragControls } from 'motion/react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { muelles } from '../../../tokens'
import { transita, usar, useResumen } from '../../contexto'
import { correctivaDe, escribeA, fichaLista, SIN_ITEM } from '../../datos/app.ts'
import { puestaDe } from '../../datos/ficha.ts'
import { comoLlegar, FLOTA, type Item } from '../../datos/flota.ts'
import { num } from '../../datos/modelo.ts'
import { lecturasDia, parametrosDe, serie } from '../../datos/parametros.ts'
import { Diagrama, LENTES, type Lente } from '../../diagrama/Diagrama'
import { Tiempo } from '../../diagrama/Tiempo'
import { Icono } from '../../iconos'
import { quieto, useMedia } from '../../movimiento'
import { BotonIcono, Cifra, Grupo } from '../../ui/base'
import { usePrimero } from '../../panel/primero'
import { Esperando } from '../../entrada/Esperando'
import { Capa } from '../../ui/Navegacion'
import { AroSalud, PildoraEstado } from '../tecnico'
import { Analisis, Parametros } from './Analisis'
import { Diagnostico } from './Diagnostico'
import { Inspector } from './Inspector'
import { Equipos, Historial, Monitoreo, Servicio } from './Secciones'
import { Agendar, Averiar, ConItem, irASeccion, Panorama, Sec, FIJABLES, nombreSec, Strings, useFicha, useSeccion, useVecinos } from './Sistema'

/** Contraste máximo para leer al sol: blanco puro, negro puro, sin sombras y con filos. Se recuerda en el teléfono. */
export function usePleno() {
  const [v, poner] = useState(() => { try { return localStorage.getItem('pleno') === '1' || new URLSearchParams(location.search).get('pleno') === '1' } catch { return false } }), { tema } = usar()
  useEffect(() => { const r = document.documentElement; if (v) { r.dataset.pleno = 'si'; r.dataset.tema = 'dia' } else { delete r.dataset.pleno; r.dataset.tema = tema } return () => { delete r.dataset.pleno; r.dataset.tema = tema } }, [v, tema])
  return [v, (x: boolean) => { try { localStorage.setItem('pleno', x ? '1' : '0') } catch { /* sin almacén */ } poner(x) }] as const
}
/** Hoja con tres alturas: asomada, media y entera. Se tira del asa; con el impulso salta a la que toca. */
function Hoja({ altura, poner, asoma, cabeza, children }: { altura: 0 | 1 | 2; poner: (a: 0 | 1 | 2) => void; asoma: number; cabeza: ReactNode; children?: ReactNode }) {
  const tira = useDragControls(), H = typeof innerHeight === 'undefined' ? 800 : innerHeight, alto = Math.round(H * 0.92), Y = [alto - asoma, alto - Math.round(H * 0.5), 0] as const
  return <motion.div className="hoja-t" style={{ height: alto }} initial={false} animate={{ y: Y[altura] }} transition={quieto() ? { duration: 0 } : { type: 'spring', ...muelles.espacio.normal }} drag="y" dragListener={false} dragControls={tira} dragConstraints={{ top: 0, bottom: Y[0] }} dragElastic={0.06}
    onDragEnd={(_, i) => { const y = Y[altura] + i.offset.y + i.velocity.y * 0.18, c = [0, 1, 2].reduce((a, k) => (Math.abs(Y[k as 0]! - y) < Math.abs(Y[a as 0]! - y) ? k : a), 0) as 0 | 1 | 2; poner(!children && c > 0 ? 0 : c) }}>
    <div className="hoja-a" onPointerDown={(e) => { if (!(e.target as Element).closest('button, svg[role=slider], a')) tira.start(e) }}><button type="button" className="asa-b" aria-label={altura === 2 ? 'Bajar la hoja' : 'Subir la hoja'} onClick={() => children && poner(altura === 2 ? 1 : altura === 1 ? 2 : 1)}><i /></button>{cabeza}</div>
    <div className="hoja-c" style={{ height: altura === 2 ? alto - 26 : Math.round(H * 0.5) - 26 }}>{children}</div></motion.div>
}
/** El diagrama a pantalla completa, con la ficha del equipo en una hoja que sube al tocarlo. */
function PantallaDiagrama({ x, f, cerrar, alta }: { x: Item; f: ReturnType<typeof useFicha>; cerrar: () => void; alta: boolean }) {
  const [lente, mirarCon] = useState<Lente>('kw'), [modo, ponerModo] = useState<'real' | 'plano'>('real'), [altura, subir] = useState<0 | 1 | 2>(0), { sel, elegir } = f, H = typeof innerHeight === 'undefined' ? 800 : innerHeight
  useEffect(() => { document.documentElement.style.overflow = 'hidden'; const t = (e: KeyboardEvent) => e.key === 'Escape' && (sel ? elegir(null) : cerrar()); addEventListener('keydown', t); return () => { document.documentElement.style.overflow = ''; removeEventListener('keydown', t) } }, [sel]) // eslint-disable-line
  useEffect(() => subir(sel ? 1 : 0), [sel])
  // En el teléfono entra acercado a lo que se tocó, en el hueco que deja la hoja. En la tableta el circuito entero cabe en ese hueco: se encoge y no se corta nada.
  useEffect(() => { if (!sel) return; const t = setTimeout(() => (alta ? f.mando.current?.centra(f.paso ? `marca${f.paso}` : sel) : f.mando.current?.encaja()), 60); return () => clearTimeout(t) }, [sel, f.paso]) // eslint-disable-line
  return <div className="dg-todo" role="dialog" aria-modal="true" aria-label={`Diagrama de ${x.nombre}`}><Diagrama alta={alta} margen={{ t: 78, r: 14, b: sel ? Math.round(H * 0.5) : 104, l: 14 }} sel={sel} elegir={(id) => elegir(id)} lente={lente} modo={modo} marcas={f.marcas} mando={(m) => { f.mando.current = m }} />
    <div className="dg-arriba"><BotonIcono n="cerrar" nombre="Cerrar el diagrama" onClick={cerrar} /><Grupo nombre="Qué leer" v={lente} poner={mirarCon} de={LENTES} /><BotonIcono n={modo === 'real' ? 'plano' : 'equipos'} nombre={modo === 'real' ? 'Ver el plano' : 'Ver los equipos'} onClick={() => ponerModo(modo === 'real' ? 'plano' : 'real')} /></div>
    <Hoja altura={altura} poner={(a) => { if (!a && sel) elegir(null); subir(a) }} asoma={92} cabeza={sel ? null : <Tiempo compacto />}>{sel ? <Inspector x={x} id={sel} cerrar={() => elegir(null)} elegir={elegir} abrirAnalisis={(ids) => { f.elegirVe(ids); cerrar(); requestAnimationFrame(() => irASeccion('analisis')) }} /> : undefined}</Hoja></div>
}
/** Lo que cambia al desplazar vive aparte: el diagrama y las gráficas no se vuelven a dibujar por mover la página. */
function Barra({ x, mas }: { x: Item; mas: () => void }) {
  const c = usar(), V = useVecinos(x.id), [lejos, alejar] = useState(false), volver = () => (history.length > 1 ? history.back() : c.ir({ id: 'inicio' })), pasa = (id: string) => { c.ir({ id: 'sistema', de: id }, true); scrollTo(0, 0) }
  useEffect(() => { const g = () => alejar(scrollY > 190); g(); addEventListener('scroll', g, { passive: true }); return () => removeEventListener('scroll', g) }, [])
  return <><div className="m-velo" data-on={lejos} aria-hidden />
    <header className="m-barra"><BotonIcono n="izquierda" nombre="Volver" onClick={volver} /><AnimatePresence initial={false} mode="popLayout">{lejos ? <motion.button type="button" key="n" className="m-sis" onClick={() => scrollTo({ top: 0, behavior: quieto() ? 'auto' : 'smooth' })} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} style={{ paddingRight: 20 }}><span className="corta">{x.nombre}</span></motion.button> : <motion.span key="v" className="m-sis m-pasa" initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}><BotonIcono n="izquierda" nombre="Sistema anterior" chico claro onClick={() => pasa(V.antes)} /><span>{V.i + 1} de {V.n}</span><BotonIcono n="derecha" nombre="Sistema siguiente" chico claro onClick={() => pasa(V.luego)} /></motion.span>}</AnimatePresence><BotonIcono n="ajustes" nombre="Más" onClick={mas} /></header></>
}
function Chips() {
  const [O, F] = usePrimero(FIJABLES), IDS = useMemo(() => ['diagrama', 'diagnostico', ...O], [O]), sec = useSeccion(true, IDS, '-130px 0px -60% 0px'), tira = useRef<HTMLDivElement>(null)
  useEffect(() => { const n = tira.current?.querySelector<HTMLElement>('[aria-current]'), t = tira.current; if (n && t) t.scrollTo({ left: n.offsetLeft - 60, behavior: quieto() ? 'auto' : 'smooth' }) }, [sec])
  return <nav className="m-chips" aria-label="Secciones" ref={tira}><div>{IDS.map((id) => <button type="button" key={id} className={F.includes(id as 'analisis') ? 'fijada' : ''} aria-current={sec === id ? 'true' : undefined} onClick={() => irASeccion(id)}>{F.includes(id as 'analisis') && <Icono n="chincheta" t={15} />}{id === 'diagnostico' ? 'Qué pasa' : nombreSec(id as 'analisis')}</button>)}</div></nav>
}
function Muelle({ children }: { children: ReactNode }) {
  const [baja, bajar] = useState(false), antes = useRef(0)
  useEffect(() => { const g = () => { const y = scrollY; if (Math.abs(y - antes.current) > 8) { bajar(y > antes.current && y > 300); antes.current = y } }; addEventListener('scroll', g, { passive: true }); return () => removeEventListener('scroll', g) }, [])
  return <nav className={`flota ${baja ? 'corta-b' : ''}`} aria-label="Acciones">{children}</nav>
}
function Cuerpo({ x }: { x: Item }) {
  const c = usar(), { m, estado, papel, dia, sistema: s, ahora, fin } = c, { b } = useResumen(), f = useFicha(x), a = f.acciones, v = a.visita, tableta = useMedia('(min-width: 720px)'), [todo, abrirTodo] = useState(() => new URLSearchParams(location.search).get('todo') === '1'), [hoja, abrir] = useState<'visita' | 'mas' | 'params' | 'averia' | null>(null), [pide, pedir] = useState<string | null>(null), [pleno, ponerPleno] = usePleno()
  const [O] = usePrimero(FIJABLES), tocar = (id: string) => { f.elegir(id); transita(() => abrirTodo(true)) }
  const S: Record<(typeof FIJABLES)[number], ReactNode> = {
    analisis: <><Analisis x={x} ve={f.ve} poner={f.elegirVe} movil abrirLista={() => abrir('params')} /><Strings x={x} f={f} tocar={tocar} /></>, equipos: <Equipos x={x} sel={null} elegir={tocar} />, historial: <Historial x={x} elegir={tocar} pide={pide} />,
    servicio: <Servicio x={x} llamar={a.llamar} />, monitoreo: <Monitoreo x={x} arranca={a.barrido} />,
  }
  const P = parametrosDe(s, estado), L = lecturasDia(s, dia, estado, `hoy${ahora}`), valores = new Map(P.map((p) => [p.id, serie(p, L, dia)[Math.round(Math.min(ahora, fin) * 6)] ?? null]))
  return <div className="movil sis-m" data-tableta={tableta}>
    <Barra x={x} mas={() => abrir('mas')} />
    <div className="m-pano"><Panorama x={x} alto={tableta ? 330 : 286} ancho={1} techo={92} /></div>
    <div className="m-cuerpo ficha-m"><section className="bloque m-cab"><div className="celda"><div className="fila entre" style={{ alignItems: 'flex-start', gap: 12 }}><div className="crece"><div className="fila" style={{ marginBottom: 6 }}>{a.averiado ? <span className="pildora mal"><Icono n="alerta" t={14} />Averiado</span> : x.desde ? <span className="pildora bien"><Icono n="link" t={14} />Recién instalado</span> : <PildoraEstado x={x} corta />}</div><h1 className="titular">{x.nombre}</h1><p className="etiqueta tinta2">{x.cliente}, {x.sector}</p></div><AroSalud v={x.salud} /></div></div>
        {f.caso && <button type="button" className={`celda m-caso ${f.caso.tono}`} onClick={() => irASeccion('diagnostico')}><Icono n={f.caso.tono === 'mal' ? 'alerta' : x.desde ? 'link' : x.estado === 'sindatos' ? 'sindatos' : 'alerta'} t={22} /><span className="crece"><b className="subtitulo">{x.desde ? 'Puesta en marcha' : f.caso.titulo}</b><small>{x.desde ? `${puestaDe(x, ahora).filter((q) => q.on).length} de ${puestaDe(x, ahora).length} listos` : f.caso.desde !== '—' && <>{/\d (am|pm)/.test(f.caso.desde) ? 'desde las' : 'desde el'} {f.caso.desde}</>}</small></span><Icono n="abajo" t={20} /></button>}
        <div className="tres"><div className="celda dato"><span className="cifra-s"><Cifra v={m.pv} u="kW" /></span><span className="etiqueta tinta2">{m.pv === null ? (fichaLista(x) === true ? 'sin lectura' : 'cargando') : `de ${num(x.kwp)}`}</span></div><div className="celda dato"><span className="cifra-s"><Cifra v={b.sol} dec={(b.sol ?? 0) > 99 ? 0 : 1} u="kWh" /></span><span className="etiqueta tinta2">hoy</span></div><button type="button" className={`celda dato ${v.nueva ? 'sol' : ''}`} onClick={() => abrir('visita')}><span className="cifra-s corta">{v.cuando.replace(/, .*/, '')}</span><span className="etiqueta tinta2 corta">{v.cuando.includes(',') ? v.cuando.replace(/^[^,]*, /, '') : 'visita'}</span></button></div></section></div>
    {fichaLista(x) !== true ? <Esperando x={x} /> : <><Chips />
    <div className="m-cuerpo ficha-m">
      <section id="sec-diagrama" className="sec" aria-label="Diagrama"><div className="bloque"><div className="celda mini-d" style={{ height: tableta ? 470 : 560 }}><div inert><Diagrama alta={!tableta} margen={{ t: 40, r: 8, b: 22, l: 8 }} sel={null} elegir={() => {}} lente="kw" modo="real" marcas={f.marcas} mini quieto={todo} /></div><button type="button" className="mini-b" aria-label="Abrir el diagrama a pantalla completa" onClick={() => transita(() => abrirTodo(true))}><span className="mini-a"><Icono n="ampliar" t={20} /></span></button></div><div className="celda" style={{ padding: 10 }}><Tiempo compacto /></div></div></section>
      <section id="sec-diagnostico" className="sec" aria-label="Qué pasa"><Diagnostico x={x} sel={f.sel} elegir={tocar} paso={f.paso} pisar={(n) => { const p = f.caso?.pasos.find((q) => q.n === n); if (p) { tocar(p.en.replace('!', '')); f.pisar(n) } }} agendar={() => abrir('visita')} verHistoria={() => { pedir(correctivaDe(x)); irASeccion('historial') }} ancha={tableta} /></section>
      {O.map((id) => <Sec key={id} id={id} titulo={nombreSec(id)}>{S[id]}</Sec>)}</div></>}
    <Muelle><div className="flota-b acc"><button type="button" onClick={() => abrir('visita')} aria-current="true"><Icono n="visita" /><span>{papel === 'admin' ? 'Asignar' : 'Visitar'}</span></button><button type="button" aria-label="Llamar" onClick={a.llamar}><Icono n="telefono" /></button><a aria-label="Cómo llegar, en el mapa" href={comoLlegar(x)} target="_blank" rel="noreferrer"><Icono n="ruta" /></a><button type="button" aria-label="Escanear" onClick={a.escanear}><Icono n="escanear" /></button></div></Muelle>
    <AnimatePresence>{todo && <motion.div key="todo" initial={quieto() ? false : { opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ type: 'spring', ...muelles.espacio.normal }} style={{ position: 'fixed', inset: 0, zIndex: 50 }}><PantallaDiagrama x={x} f={f} alta={!tableta} cerrar={() => { f.elegir(null); abrirTodo(false) }} /></motion.div>}</AnimatePresence>
    <Capa abierta={!!hoja} cerrar={() => abrir(null)} lado="abajo" nombre={hoja === 'params' ? 'Parámetros' : hoja === 'visita' ? 'Agendar' : 'Más'}><div className="hoja-m">
      {hoja === 'visita' && <Agendar x={x} cerrar={() => abrir(null)} agendar={a.agendar} />}{hoja === 'averia' && <Averiar a={a} cerrar={() => abrir(null)} />}
      {hoja === 'params' && <Parametros P={P} ve={f.ve} valores={valores} alternar={(q) => f.elegirVe(q.every((i) => f.ve.includes(i)) ? f.ve.filter((i) => !q.includes(i)) : [...f.ve, ...q.filter((i) => !f.ve.includes(i))])} />}
      {hoja === 'mas' && <div className="mas-m"><button type="button" role="switch" aria-checked={pleno} onClick={() => ponerPleno(!pleno)}><Icono n="sol" /><span className="crece">Pleno sol</span><i /></button><button type="button" onClick={() => abrir('averia')}><Icono n="alerta" /><span className="crece">{a.averiado ? 'Quitar la marca de averiado' : 'Marcar averiado'}</span></button><button type="button" onClick={() => { abrir(null); c.avisar(escribeA(x)) }}><Icono n="ayuda" /><span className="crece">Escribir por WhatsApp</span></button></div>}</div></Capa>
  </div>
}
export function SistemaMovil() { const { ver } = usar(), x = FLOTA.find((q) => q.id === ver.de) ?? SIN_ITEM; return <ConItem x={x}><Cuerpo key={x.id} x={x} /></ConItem> }
