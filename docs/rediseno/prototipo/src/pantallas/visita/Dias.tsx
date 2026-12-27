import { useMemo, useState } from 'react'
import { usar } from '../../contexto'
import { horaParada, type ParadaDia } from '../../datos/jornada.ts'
import { duracion, num } from '../../datos/modelo.ts'
import { enPalabras } from '../../datos/dicho.ts'
import { Icono } from '../../iconos'
import { Insignia } from '../../ui/base'
import { Escritorio } from '../../ui/Escritorio'
import { BotonIcono } from '../../ui/base'
import { Emblema } from '../../ui/Marca'
import { BarraAdmin } from '../admin/Barra'
import { Mapa } from '../../graficas/Mapa'
import { useMedia } from '../../movimiento'
import { usePuntos, VistaItem } from '../tecnico'
import { useDias } from './almacen.ts'
import { BotonVisita } from './Boton'
import { Guardado } from './Guardado'

export interface DiaTecnico { dia: number; nombre: string; fecha: string; km: number; paradas: ParadaDia[]; /** La que toca; solo hoy. */ toca: string | null }
/** La carretera de un día: en orden, con la hora estimada de cada parada, que se corre sola. La que toca se abre con su botón. */
export function DiaEnLista({ d, abrir }: { d: DiaTecnico; abrir: (p: ParadaDia) => void }) {
  if (!d.paradas.length) return <div className="celda vi-dl-n"><b className="tinta2">Libre</b></div>
  return <ol className="celda vi-dl">{d.paradas.map((p, i) => { const toca = p.id === d.toca, no = p.estado === 'no', hecha = p.estado === 'hecha'; return <li key={p.id} data-estado={p.estado} className={toca ? 'toca' : ''}><span className="vi-dl-km etiqueta tinta2">≈ {p.km} km</span>
    <button type="button" onClick={() => abrir(p)}><span className="vi-dl-p"><Insignia n={hecha ? 'hecho' : no ? 'cerrar' : p.estado === 'sitio' ? 'llave' : p.estado === 'camino' ? 'ruta' : undefined} de={hecha || no ? 'circulo' : 'galleta9'} a="galleta9" t={toca ? 44 : 34} icono={toca ? 22 : 18} fondo={hecha ? 'var(--bien)' : no ? 'var(--celda4)' : toca ? 'var(--sol)' : 'var(--celda4)'} tinta={hecha ? 'var(--celda)' : toca ? '#2B1700' : 'var(--tinta)'} />{p.estado === 'falta' && <b>{i + 1}</b>}</span><span className="vi-dl-v" data-escena={p.item.id}><VistaItem x={p.item} zoom={1.35} ancho={360} /></span>
      <span className="crece vi-dl-t"><span className="vi-dl-h">{horaParada(p.h, p.real)}</span><b className="corta">{p.item.nombre}</b><small className="tinta2 corta">{no ? 'No se hizo' : `${p.tipo === 'Preventiva' ? 'Mantenimiento' : p.tipo}, ${duracion(p.dura)}`}</small>{p.dicho && p.estado === 'falta' && !p.tarde && !p.noCabe && <small className="tinta2 corta">Se le dijo {enPalabras(p.dicho)}</small>}</span><Icono n="derecha" t={20} /></button>
    {(p.tarde > 0 || p.noCabe) && <p className="pildora mal"><Icono n="reloj" t={14} />{p.noCabe ? 'No cabe en el día' : `Se le dijo ${enPalabras(p.dicho!)}`}</p>}
    {toca && <BotonVisita id={p.id} />}</li> })}</ol>
}
/** Por dónde va el día elegido: sus paradas en orden, sobre el mapa. */
function Recorrido({ d, abrir }: { d: DiaTecnico; abrir: (p: ParadaDia) => void }) {
  const suyas = useMemo(() => new Set(d.paradas.map((p) => p.item.id)), [d]), puntos = usePuntos().filter((q) => suyas.has(q.x.id)), prov = useMemo(() => [...new Set(d.paradas.map((p) => p.item.provincia))], [d])
  return <section className="bloque vi-rec" aria-label={`Recorrido de ${d.nombre}`}><div className="celda"><div className="cabeza"><h2>{d.nombre}</h2><span className="etiqueta tinta2">≈ {num(d.km, 0)} km</span></div><div className="crece"><Mapa key={d.dia} puntos={puntos} sel={d.toca ? d.paradas.find((p) => p.id === d.toca)!.item.id : null} elegir={(id) => { const p = d.paradas.find((q) => q.item.id === id); if (p) abrir(p) }} provincia={null} ponerProvincia={() => {}} encuadre={prov} ruta={d.paradas.map((p) => ({ item: p.item, hora: p.h, dura: p.dura, tipo: p.tipo, km: p.km, lleva: [] }))} rotulos margen={[10, 40, 20, 20]} /></div></div></section>
}
/** La agenda del técnico: su lista de cada día, en orden. En el teléfono, un día; en la computadora, la semana en columnas. */
export function Dias() {
  const c = usar(), D = useDias(c.ahora), [v, ver] = useState(0), d = D[v] ?? D[0]!, abrir = (p: ParadaDia) => c.ir({ id: 'visita', de: p.id }), total = useMemo(() => D.reduce((a, q) => a + q.paradas.length, 0), [D])
  const cab = (q: DiaTecnico, t = 'h2', al?: () => void) => { const H = t as 'h2'; return <div className="celda vi-dl-c"><H className="titular">{al ? <button type="button" aria-label={`Ver ${q.nombre} en el mapa`} onClick={al}>{q.nombre}<Icono n="ruta" t={20} /></button> : q.nombre}</H><span className="tinta2">{q.paradas.length ? `≈ ${num(q.km, 0)} km` : ''}</span></div> }
  // Los días libres del final no gastan columna entera: debajo de ellos cabe el recorrido del día elegido.
  const libres = D.length - 1 - D.findLastIndex((q) => q.paradas.length > 0), corte = D.length - libres, mapa = useMedia('(min-width: 1720px)') && libres > 0 && libres < D.length
  const col = (q: DiaTecnico, i: number) => <section key={q.dia} className={`bloque ${q.dia === 0 ? 'hoy' : ''}`} data-ve={mapa && q.paradas.length ? v === i : undefined} aria-label={q.nombre}>{cab(q, 'h2', mapa && q.paradas.length ? () => ver(i) : undefined)}<DiaEnLista d={q} abrir={abrir} /></section>
  if (c.ancha) return <Escritorio titulo="Agenda" barra={<Guardado />}><div className="vi-sem" data-mapa={mapa || undefined} aria-label={`${total} visitas`}>{D.slice(0, mapa ? corte : undefined).map(col)}{mapa && <div className="vi-sem-m"><div className="vi-sem-l">{D.slice(corte).map((q, i) => col(q, corte + i))}</div><Recorrido d={d} abrir={abrir} /></div>}</div></Escritorio>
  return <div className="adm-m con-barra"><header className="adm-mb"><Emblema alto={38} /><h1 className="titular">Agenda</h1><Guardado /><BotonIcono n="menu" nombre="Menú" onClick={() => c.ponerMenu(true)} /></header>
    <main className="adm-mc"><div className="vi-dias" role="group" aria-label="Días">{D.map((q, i) => <button type="button" key={q.dia} aria-pressed={i === v} aria-label={`${q.nombre}, ${q.paradas.length} visitas`} onClick={() => ver(i)}><small>{q.fecha.split(' ')[0]!.slice(0, 3)}</small><b>{q.fecha.split(' ')[1]}</b><i>{q.paradas.map((p) => <em key={p.id} className={p.estado} />)}</i></button>)}</div>
      <section className="bloque" aria-label={d.nombre}>{cab(d)}<DiaEnLista d={d} abrir={abrir} /></section></main><BarraAdmin /></div>
}
