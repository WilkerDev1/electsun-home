/** Equipos, Ahorro y los papeles del cliente: lo que salió del inicio, cada cosa en su página. Con las mismas piezas. */
import { usar } from '../../contexto'
import { haLeido, papelesDe } from '../../datos/hogar.ts'
import { Icono } from '../../iconos'
import { Insignia } from '../../ui/base'
import { Capa, navega } from '../../ui/Navegacion'
import { CarruselEquipos, CeldaAhorro, CeldaBateria, CeldaCO2, CeldaGeneracion, CeldaRetorno, CeldaSalud, CeldasBateria } from '../bloques'
import { FichaAlLado, TablaEquipos } from '../ClienteEscritorio'
import { FichaEquipo } from '../equipos'
import { Seccion } from './comun'
import { abreInforme } from '../cerrada/Cerrada'

export function Equipos() {
  const { ancha, ver, sistema: s, panel, abrir } = usar(), gar = ver.id === 'garantias', lee = haLeido(s), lado = <>{lee && s.planta.bateriaKwh > 0 && <div className="bloque"><CeldaBateria /><div className="tres apretada"><CeldasBateria /></div></div>}{lee && <div className="bloque"><CeldaSalud /></div>}</>
  return <Seccion titulo={gar ? 'Garantías' : 'Equipos'} clase="sc-libre">{ancha ? <div className="cp cp-dos"><div className="bloque"><TablaEquipos key={ver.id} por={gar ? 'garantia' : 'nombre'} /></div><div className="cp-lado">{lado}</div><FichaAlLado /></div>
    : <><CarruselEquipos />{lado}<Capa abierta={panel?.tipo === 'equipo'} cerrar={() => abrir(null)} lado="abajo" nombre="Ficha del equipo">{panel?.tipo === 'equipo' && <FichaEquipo id={panel.id as 'link'} />}</Capa></>}</Seccion>
}
export function Ahorro() {
  const { ancha } = usar(), A = <div className="bloque"><CeldaAhorro alto={ancha ? 240 : 120} /></div>, B = <div className="bloque"><CeldaRetorno /><CeldaCO2 /></div>, G = <div className="bloque"><CeldaGeneracion alto={ancha ? 260 : 170} /></div>
  return <Seccion titulo="Ahorro" clase="sc-libre">{ancha ? <div className="cp"><div className="cp cp-dos">{A}{B}</div>{G}</div> : <>{A}{B}{G}</>}</Seccion>
}
const CUALES: Record<string, { t: string; de: string[]; nada: string }> = { visitas: { t: 'Visitas e informes', de: ['Visita', 'Informe'], nada: 'Sin visitas' }, cotizaciones: { t: 'Cotizaciones', de: ['Cotización'], nada: 'Sin cotizaciones' }, facturas: { t: 'Facturas', de: ['Factura'], nada: 'Sin facturas' }, documentos: { t: 'Documentos', de: ['Documento', 'Informe'], nada: 'Sin documentos' } }
export function Papeles() {
  const c = usar(), q = CUALES[c.ver.id] ?? CUALES.documentos!, T = papelesDe(c.sistema), L = T?.filter((p) => q.de.includes(p.t))
  return <Seccion titulo={q.t} clase="sc-libre"><div className="cp cp-papeles"><div className="bloque">{L?.length ? <div className="celda pp-l">{L.map((p) => <div key={p.id}><Icono n={p.n} t={24} /><span className="crece"><b>{p.d}</b><small>{[q.de.length > 1 && p.t !== q.de[0] ? p.t : '', p.f].filter(Boolean).join(', ')}</small></span><span className="pp-d">{p.i && <b className="cifra-s">{p.i}</b>}{p.e !== 'Listo' && <span className={`pildora ${p.tono}`}>{p.e}</span>}{p.t === 'Informe' && <button type="button" className="bt chico tono" onClick={() => abreInforme(p.id)}>Ver</button>}</span></div>)}</div>
    : <div className="celda cp-nada">{T ? <><Insignia n="documento" de="gema" a="galleta6" t={56} fondo="var(--calleCaja)" tinta="var(--sobreCalle)" /><b className="subtitulo">{q.nada}</b>{c.ver.id === 'visitas' && <button type="button" className="bt chico tono" onClick={() => navega(c, 'pedir', 'Pedir servicio')}>Pedir servicio</button>}</> : <span className="cifra-m">—</span>}</div>}</div></div></Seccion>
}
