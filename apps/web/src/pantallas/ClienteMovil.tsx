import { useSenal } from './visita/almacen.ts'
import { avisosDe } from '../datos/app.ts'
import { avisoDe, haLeido, hayClima } from '../datos/hogar.ts'
import { reloj } from '../datos/modelo.ts'
import { refrescar } from '../fuentes/motor.ts'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { muelles } from '../../tokens'
import { usar, usarQuieto } from '../contexto'
import { CasaViva } from '../escena/CasaViva'
import { Icono } from '../iconos'
import { quieto } from '../movimiento'
import { BotonIcono, Brota, Carga, Cifra, Insignia } from '../ui/base'
import { Bloques } from '../panel/Bloques'
import { Capa, irA, navega } from '../ui/Navegacion'
import { AvisoEstado, CarruselEquipos, CeldaAhorro, CeldaBalance, CeldaBateria, CeldaCalle, CeldaCalor, CeldaClima, CeldaDia, CeldaGeneracion, CeldaHoras, CeldaMes, CeldaPendiente, CeldaPropia, CeldaSalud, CeldaSemana, CeldasHoy } from './bloques'
import { Capas } from './cliente/Capas'
import { FichaEquipo, ICONO, lecturasDe } from './equipos'
import { tacto } from '../nativo/tacto.ts'
import { Velo } from '../ui/Velo'

const DE: Record<string, 'paneles' | 'inversor' | 'bateria' | 'medidor' | null> = { paneles: 'paneles', inversor: 'inversor', bateria: 'bateria', red: 'medidor', medidor: 'medidor', casa: null }
/** Lo que se ve al acercarse a un equipo: sus lecturas encima de la casa y la puerta a su ficha. */
function Cerca() {
  const c = usar(), { foco, enfocar, abrir, sistema: s } = c, id = foco ? DE[foco] : null, e = s.equipos.find((x) => x.id === id), L = id ? lecturasDe(id, c).slice(0, 3) : [], t = e ? (e.modelos ? `${e.cantidad} ${id === 'paneles' ? 'paneles' : e.nombre.toLowerCase()}` : e.modelo) : id === 'medidor' ? 'Red eléctrica' : s.nombre
  return <AnimatePresence>{foco && <motion.div className="cerca" initial={{ y: 90, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 60, opacity: 0, transition: { duration: 0.16 } }} transition={{ type: 'spring', ...muelles.espacio.normal }}>
    <div className="bloque"><div className="celda fila" style={{ flexDirection: 'row', padding: '10px 10px 10px 14px' }}><Icono n={id ? ICONO[id] : 'casa'} /><span className="crece"><span className="subtitulo corta" style={{ display: 'block' }}>{t}</span></span>{e && <button type="button" className="bt chico tono" onClick={() => abrir({ tipo: 'equipo', id: e.id })}>Ficha</button>}<BotonIcono n="cerrar" nombre="Alejar" chico claro onClick={() => enfocar(null)} /></div>
      <div className="bloque" style={{ borderRadius: 0, gridTemplateColumns: `repeat(${Math.max(1, L.length || 1)}, 1fr)` }}>{id ? L.map((l) => <div key={l.nombre} className="celda dato" style={{ padding: 12 }}><span className="cifra-s">{l.texto ?? <Cifra v={l.v} dec={l.dec > 1 ? 1 : l.dec} u={l.u} />}</span><span className="mini tinta2">{l.nombre}</span></div>) : <div className="celda dato" style={{ padding: 12 }}><span className="cifra-s"><Cifra v={c.m.casa} u="kW" /></span><span className="mini tinta2">gastando</span></div>}</div></div>
  </motion.div>}</AnimatePresence>
}
/** El paso de un bloque del inicio a su pantalla. */
function Entra({ a, t }: { a: string; t: string }) { const c = usarQuieto(); return <button type="button" className="celda sc-ir" onClick={() => navega(c, a, t)}><span className="crece">{t}</span><Icono n="derecha" t={18} /></button> }
/** Tirar hacia abajo: la forma se va transformando con el dedo y, al soltar, da vueltas hasta que llega la lectura. */
export function useTirar(al: () => void) {
  // En la app, la forma que baja es la que responde al tirón: la página no se estira además.
  useEffect(() => { const r = document.documentElement; r.dataset.tira = 'si'; return () => { delete r.dataset.tira } }, [])
  const [y, poner] = useState(0), [cargando, cargar] = useState(false), ini = useRef<number | null>(null)
  // Con dos dedos no se tira de la página: se está acercando un mapa.
  const baja = (e: PointerEvent) => { if (!e.isPrimary) { ini.current = null; poner(0); return } if (e.pointerType !== 'mouse' && scrollY <= 0 && !cargando && !(e.target as Element).closest('svg[role=slider]')) ini.current = e.clientY }
  const mueve = (e: PointerEvent) => { if (ini.current !== null) { const d = e.clientY - ini.current; if (d > 0 && scrollY <= 0) { const z = Math.min(110, d * 0.45); if (z > 62 && y <= 62) tacto('umbral'); poner(z) } else { ini.current = null; poner(0) } } }
  const suelta = () => { if (ini.current === null) return; ini.current = null; if (y > 62) { poner(70); cargar(true); setTimeout(() => { cargar(false); poner(0); al() }, quieto() ? 200 : 1700) } else poner(0) }
  return { y, cargando, eventos: { onPointerDown: baja, onPointerMove: mueve, onPointerUp: suelta, onPointerCancel: suelta } }
}
export function ClienteMovil() {
  const c = usarQuieto(), { ponerMenu, sistema: s, enfocar, avisar, panel, abrir, estado, ahora } = c, hay = !!avisoDe(s, estado, ahora), lee = haLeido(s), bat = s.planta.bateriaKwh > 0, { senal } = useSenal(), tirar = useTirar(() => { refrescar(); avisar('Al día') }), [baja, bajar] = useState(false), antes = useRef(0)
  useEffect(() => { const f = () => { const y = scrollY; if (Math.abs(y - antes.current) > 8) { bajar(y > antes.current && y > 240); antes.current = y } }; addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f) }, [])
  useEffect(() => enfocar(null), [s.id]) // eslint-disable-line
  return (
    <div className="movil" {...tirar.eventos}>
      <Velo />
      <header className="m-barra"><BotonIcono n="menu" nombre="Abrir el menú" onClick={() => ponerMenu(true)} /><button type="button" className="m-sis" onClick={() => ponerMenu(true)}><span className="corta">{s.nombre}{!senal && <small><Icono n="sindatos" t={13} />{reloj(ahora)}</small>}</span><Icono n="abajo" t={18} /></button><BotonIcono n="campana" nombre={`Avisos: ${avisosDe('cliente')} sin leer`} aviso={avisosDe('cliente')} onClick={() => irA('avisos')} /></header>
      {(tirar.y > 2 || tirar.cargando) && <div className="m-tirar" style={{ translate: `-50% ${tirar.y}px`, opacity: Math.min(1, tirar.y / 40) }}><Carga gira avance={tirar.cargando ? undefined : tirar.y / 110} /></div>}
      <main style={{ translate: `0 ${tirar.y * 0.5}px`, transition: tirar.y && !tirar.cargando ? 'none' : 'translate var(--espacio)' }}>
        <h1 className="oculto">{s.nombre}, inicio</h1>
        <section className="m-heroe" aria-label="Tu casa ahora"><CasaViva modo="movil" /><Cerca /></section>
        <div className="m-cuerpo">
          {hay && <Brota><AvisoEstado /></Brota>}
          <Bloques L={[
            ...(lee ? [{ id: 'hoy', nombre: 'Hoy', n: 'grafica' as const, ve: <section className="bloque" aria-label="Hoy"><CeldaDia /><div className="tres"><CeldasHoy /></div><Entra a="energia" t="Ver tu energía" /></section> }] : []),
            { id: 'pendiente', nombre: 'Pendiente', n: 'campana', ve: <section className="bloque"><CeldaPendiente /></section> },
            ...(lee && bat ? [{ id: 'bateria', nombre: 'Batería', n: 'bateria' as const, ve: <section className="bloque"><CeldaBateria /></section> }] : []),
            ...(lee ? [{ id: 'mes', nombre: 'Este mes', n: 'calendario' as const, ve: <section className="bloque"><CeldaMes fuerte={!bat} /></section> }] : []),
            ...(hayClima(s) ? [{ id: 'semana', nombre: 'Pronóstico de producción', n: 'sol' as const, ve: <section className="bloque"><CeldaSemana /></section> }] : []),
            ...(lee ? [{ id: 'balance', nombre: 'De dónde a dónde', n: 'rayo' as const, aparte: bat, ve: <section className="bloque"><CeldaBalance /></section> }] : []),
            { id: 'equipos', nombre: 'Tus equipos', n: 'equipos', aparte: lee, ve: <section aria-label="Tus equipos"><h2 className="titular m-t">Tus equipos</h2><CarruselEquipos /></section> },
            ...(lee ? [{ id: 'propia', nombre: 'Energía propia', n: 'escudo' as const, aparte: true, ve: <section className="bloque"><CeldaPropia /></section> },
            { id: 'ahorro', nombre: 'Ahorro', n: 'hoja' as const, aparte: true, ve: <section className="bloque"><CeldaAhorro /><Entra a="dinero" t="Ver tu ahorro" /></section> },
            { id: 'historia', nombre: 'Lo producido', n: 'calendario' as const, aparte: true, ve: <section className="bloque"><CeldaGeneracion /><CeldaCalor /></section> }] : []),
            ...(hayClima(s) ? [{ id: 'clima', nombre: 'Clima', n: 'nube' as const, aparte: lee, ve: <section className="bloque"><CeldaClima /><CeldaHoras /><Entra a="clima" t="Ver el clima" /></section> }] : []),
            ...(lee && s.tipo !== 'aislado' ? [{ id: 'calle', nombre: 'Red eléctrica', n: 'poste' as const, aparte: true, ve: <section className="bloque"><CeldaCalle /><Entra a="calle" t="Ver los cortes" /></section> }] : []),
            ...(lee ? [{ id: 'servicio', nombre: 'Salud del sistema', n: 'corazon' as const, aparte: true, ve: <section className="bloque"><CeldaSalud /></section> }] : []),
          ]} />
        </div>
      </main>
      <nav className={`flota ${baja ? 'corta-b' : ''}`} aria-label="Principal"><div className="flota-b">{([['inicio', 'inicio', 'Inicio'], ['grafica', 'energia', 'Energía'], ['equipos', 'equipos', 'Equipos']] as const).map(([n, id, t]) => <button type="button" key={id} aria-current={id === 'inicio' ? 'page' : undefined} aria-label={t} onClick={() => (id === 'inicio' ? scrollTo({ top: 0, behavior: quieto() ? 'auto' : 'smooth' }) : navega(c, id, t))}><Icono n={n} /><span>{t}</span></button>)}</div>
        <button type="button" className="flota-f" onClick={() => irA('pedir')} aria-label="Pedir servicio"><Insignia n="llave" de="cuadrado" a="galleta4" t={64} fondo="var(--sol)" tinta="#2B1700" icono={27} /></button></nav>
      <Capas />
      <Capa abierta={panel?.tipo === 'equipo'} cerrar={() => abrir(null)} lado="abajo" nombre="Ficha del equipo">{panel?.tipo === 'equipo' && <FichaEquipo id={panel.id as 'link'} />}</Capa>
    </div>
  )
}
