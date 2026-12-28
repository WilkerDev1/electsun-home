import { useSenal } from './visita/almacen.ts'
import { avisosDe } from '../datos/app.ts'
import { avisoDe } from '../datos/hogar.ts'
import { reloj } from '../datos/modelo.ts'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect } from 'react'
import { muelles } from '../../tokens'
import { usar, usarQuieto } from '../contexto'
import { CasaViva } from '../escena/CasaViva'
import { Icono } from '../iconos'
import { BotonIcono, Brota, Cifra } from '../ui/base'
import { Corrida } from '../panel/Corrida'
import { useVistaCliente } from '../panel/vivas'
import { Capa, irA } from '../ui/Navegacion'
import { AvisoEstado } from './bloques'
import { Capas } from './cliente/Capas'
import { piezasDe } from './cliente/piezas'
import { FichaEquipo, ICONO, lecturasDe } from './equipos'
import { InicioMovil } from '../ui/InicioMovil'

const DE: Record<string, 'paneles' | 'inversor' | 'bateria' | 'medidor' | null> = { paneles: 'paneles', inversor: 'inversor', bateria: 'bateria', red: 'medidor', medidor: 'medidor', casa: null }
/** Lo que se ve al acercarse a un equipo: sus lecturas encima de la casa y la puerta a su ficha. */
function Cerca() {
  const c = usar(), { foco, enfocar, abrir, sistema: s } = c, id = foco ? DE[foco] : null, e = s.equipos.find((x) => x.id === id), L = id ? lecturasDe(id, c).slice(0, 3) : [], t = e ? (e.modelos ? `${e.cantidad} ${id === 'paneles' ? 'paneles' : e.nombre.toLowerCase()}` : e.modelo) : id === 'medidor' ? 'Red eléctrica' : s.nombre
  return <AnimatePresence>{foco && <motion.div className="cerca" initial={{ y: 90, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 60, opacity: 0, transition: { duration: 0.16 } }} transition={{ type: 'spring', ...muelles.espacio.normal }}>
    <div className="bloque"><div className="celda fila" style={{ flexDirection: 'row', padding: '10px 10px 10px 14px' }}><Icono n={id ? ICONO[id] : 'casa'} /><span className="crece"><span className="subtitulo corta" style={{ display: 'block' }}>{t}</span></span>{e && <button type="button" className="bt chico tono" onClick={() => abrir({ tipo: 'equipo', id: e.id })}>Ficha</button>}<BotonIcono n="cerrar" nombre="Alejar" chico claro onClick={() => enfocar(null)} /></div>
      <div className="bloque" style={{ borderRadius: 0, gridTemplateColumns: `repeat(${Math.max(1, L.length || 1)}, 1fr)` }}>{id ? L.map((l) => <div key={l.nombre} className="celda dato" style={{ padding: 12 }}><span className="cifra-s">{l.texto ?? <Cifra v={l.v} dec={l.dec > 1 ? 1 : l.dec} u={l.u} roza={l.roza} />}</span><span className="mini tinta2">{l.nombre}</span></div>) : <div className="celda dato" style={{ padding: 12 }}><span className="cifra-s"><Cifra v={c.m.casa} u="kW" /></span><span className="mini tinta2">gastando</span></div>}</div></div>
  </motion.div>}</AnimatePresence>
}
export function ClienteMovil() {
  const { ponerMenu, sistema: s, enfocar, panel, abrir, estado, ahora } = usarQuieto(), hay = !!avisoDe(s, estado, ahora), E = useVistaCliente('inicio-cliente', false), P = piezasDe(s, false), { senal } = useSenal()
  useEffect(() => enfocar(null), [s.id]) // eslint-disable-line
  return <InicioMovil titulo={`${s.nombre}, inicio`} avisos={{ cuantos: avisosDe('cliente'), nombre: `Avisos: ${avisosDe('cliente')} sin leer`, abrir: () => irA('avisos') }}
    centro={<button type="button" className="m-sis" onClick={() => ponerMenu(true)}><span className="corta">{s.nombre}{!senal && <small><Icono n="sindatos" t={13} />{reloj(ahora)}</small>}</span><Icono n="abajo" t={18} /></button>}
    heroe={<section className="m-heroe" aria-label="Tu casa ahora"><CasaViva modo="movil" /><Cerca /></section>}
    destinos={[{ n: 'grafica', id: 'energia', t: 'Energía' }, { n: 'equipos', id: 'equipos', t: 'Equipos' }]} accion={{ n: 'llave', nombre: 'Pedir servicio', t: 27, hacer: () => irA('pedir') }}
    capas={<><Capas /><Capa abierta={panel?.tipo === 'equipo'} cerrar={() => abrir(null)} lado="abajo" nombre="Ficha del equipo">{panel?.tipo === 'equipo' && <FichaEquipo id={panel.id as 'link'} />}</Capa></>}>
    {hay && <Brota><AvisoEstado /></Brota>}
    <Corrida E={E} piezas={P} donde={s.nombre} primeras={3} />
  </InicioMovil>
}
