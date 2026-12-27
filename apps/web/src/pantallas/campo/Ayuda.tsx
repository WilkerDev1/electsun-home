/** Hablar con Electsun. El cliente ve además en qué va lo que pidió. Sin número puesto en el servidor, su botón no sale. */
import { usar } from '../../contexto'
import { cuentaDe } from '../../datos/app.ts'
import { misSolicitudes, type MiSolicitud } from '../../datos/mio.ts'
import { contacto, porWhatsApp } from '../../datos/papeles.ts'
import { Icono } from '../../iconos'
import { Carga } from '../../ui/base'
import { irA } from '../../ui/Navegacion'
import { Seccion } from '../cliente/comun'
import { Marca, Nada, Pagina, type Tono } from './comun'

function Hablar({ hola, children }: { hola: string; children?: React.ReactNode }) {
  const { whatsapp, telefono } = contacto(); if (!whatsapp && !telefono && !children) return null
  return <div className="bloque ca-hab"><div className="celda">{whatsapp && <a className="bt en-sol" href={porWhatsApp(hola)} target="_blank" rel="noopener noreferrer"><Icono n="chat" t={20} />WhatsApp</a>}{telefono && <a className={`bt ${whatsapp ? 'tono' : 'en-sol'}`} href={`tel:+${telefono}`}><Icono n="telefono" t={20} />Llamar</a>}{children}</div></div>
}
const TONO: Record<MiSolicitud['estado'], Tono> = { enviada: 'sol', condia: 'bat', atendida: 'bien' }
export function AyudaCliente() {
  const c = usar(), L = misSolicitudes()
  return <Seccion titulo="Ayuda" clase="ca-pag"><Hablar hola={`Hola, soy ${cuentaDe('cliente').nombre}. `}><button type="button" className="bt tono" onClick={() => irA('pedir')}><Icono n="llave" t={20} />Pedir servicio</button></Hablar>
    <section className="bloque" aria-label="Lo que pediste"><div className="celda ca-sol"><div className="cabeza"><h2>Lo que pediste</h2></div>{typeof L === 'string' ? <p className="etiqueta tinta2">{L}</p> : !L ? <Carga /> : !L.length ? <p className="b-nada"><Icono n="hecho" t={26} />Nada pendiente</p> : <ul>{L.map((q) => { const D = <><Marca n={q.estado === 'atendida' ? 'hecho' : q.estado === 'condia' ? 'calendario' : 'reloj'} tono={TONO[q.estado]} /><span className="crece"><b>{q.que}</b>{q.detalle && <span className="ca-sol-d">{q.detalle}</span>}<small className="tinta2">{[q.sistema, q.cuando].filter(Boolean).join(', ')}</small></span><span className={`pildora ${q.estado === 'atendida' ? 'bien' : q.estado === 'enviada' ? 'aviso' : 'gris'}`}>{q.dice}</span></>; return <li key={q.id}>{q.visita ? <button type="button" onClick={() => { c.ponerSistema(q.de); c.ir({ id: 'visitas', de: q.visita! }) }}>{D}</button> : <div>{D}</div>}</li> })}</ul>}</div></section></Seccion>
}
export function AyudaTecnico() {
  const { whatsapp, telefono } = contacto()
  return <Pagina titulo="Ayuda">{whatsapp || telefono ? <section aria-label="La oficina"><h2 className="titular ca-h">La oficina</h2><Hablar hola={`Hola, soy ${cuentaDe('tecnico').nombre}. `} /></section> : <Nada n="telefono" t="La oficina no ha puesto su número" />}</Pagina>
}
