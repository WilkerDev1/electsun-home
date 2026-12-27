/** Los Electsun Link de los sistemas del técnico: cuáles hablan, cuáles callan y qué les falta por subir. */
import { useMemo, useState } from 'react'
import { usar } from '../../contexto'
import { linksFlota, type LinkFila } from '../../datos/links.ts'
import { num } from '../../datos/modelo.ts'
import { ponPedido } from '../../datos/vinculo.ts'
import { Icono } from '../../iconos'
import { Fichas, TablaA, type ColA } from '../admin/comun'
import { Marco, useSel } from '../admin/Pantallas'
import { FotoEstudio } from '../estudio'
import { Acciones, Busca, casa, Datos, Espera, Marca, Nombre, type Tono } from './comun'

type Filtro = 'todos' | 'callados' | 'cola' | 'sin'
const FLOJA = -82, ES: Record<Filtro, (k: LinkFila) => boolean> = { todos: (k) => k.enLinea !== null, callados: (k) => k.enLinea === false, cola: (k) => (k.cola ?? 0) > 0, sin: (k) => k.enLinea === null }
const tono = (k: LinkFila): Tono => (k.enLinea === null ? 'cal' : !k.enLinea ? 'mal' : (k.cola ?? 0) > 100 || (k.dbm ?? 0) < FLOJA ? 'sol' : 'bien'), Cara = ({ k, t }: { k: LinkFila; t?: number }) => <Marca n={k.enLinea === false ? 'sindatos' : 'link'} tono={tono(k)} t={t} />
const estado = (k: LinkFila) => (k.enLinea === null ? 'Sin Link' : k.enLinea ? 'Conectado' : k.lleva ? `Sin respuesta hace ${k.lleva}` : 'Sin ninguna lectura'), senal = (k: LinkFila) => (k.via === 'Ethernet' ? 'Cable' : [k.via, k.dbm === null ? null : `${num(k.dbm, 0)} dBm`].filter(Boolean).join(', ') || '—')
export function Links() {
  const { ancha } = usar(), T = linksFlota(), [f, filtrar] = useState<Filtro>('todos'), [q, escribir] = useState(''), n = (k: Filtro) => (T ?? []).filter(ES[k]).length
  const L = useMemo(() => (T ?? []).filter((k) => ES[f](k) && casa(q, k.nombre, k.x?.cliente, k.x?.sector, k.inversor, k.version)).sort((a, b) => b.callado - a.callado || (b.cola ?? 0) - (a.cola ?? 0) || a.nombre.localeCompare(b.nombre, 'es')), [T, f, q]), orden = useMemo(() => new Map(L.map((k, i) => [k.id, i])), [L]), [id, elegir, cerrar] = useSel(L[0]?.id ?? null), k = L.find((x) => x.id === id)
  const vincula = <button type="button" className="bt chico en-sol cl-nuevo" onClick={() => ponPedido({})}><Icono n="mas" t={18} />Vincular</button>
  const cols: ColA<LinkFila>[] = [
    { id: 'estado', t: 'Sistema', val: (x) => orden.get(x.id) ?? 0, csv: (x) => x.nombre, pinta: (x) => <Nombre marca={<Cara k={x} />} t={x.nombre} sub={estado(x)} /> },
    { id: 'inversor', t: 'Lee', w: 190, cede: 640, val: (x) => x.inversor ?? '', pinta: (x) => <span className="tinta2 corta">{x.inversor ?? '—'}</span> },
    { id: 'senal', t: 'Señal', w: 128, cede: 760, val: (x) => x.dbm ?? -999, csv: senal, pinta: (x) => <span className={(x.dbm ?? 0) < FLOJA ? 'ad-ojo' : 'tinta2'}>{senal(x)}</span> },
    { id: 'version', t: 'Versión', w: 88, cede: 540, val: (x) => x.version ?? '', pinta: (x) => <span className="tinta2">{x.version ?? '—'}</span> },
    { id: 'cola', t: 'Sin subir', w: 92, der: true, val: (x) => x.cola ?? -1, csv: (x) => String(x.cola ?? ''), pinta: (x) => <b className={`n ${(x.cola ?? 0) > 0 ? 'ad-ojo' : ''}`}>{x.cola === null ? '—' : num(x.cola, 0)}</b> },
  ]
  const fichas = <Fichas nombre="Cuáles" v={f} poner={(v) => { filtrar(v); cerrar() }} de={[['todos', 'Todos', n('todos')], ['callados', 'Sin respuesta', n('callados')], ['cola', 'Sin subir', n('cola')], ['sin', 'Sin Link', n('sin')]]} />
  return <Marco titulo="Electsun Link" nombre="Electsun Link" clase="ca li" cerrar={cerrar} barra={ancha ? vincula : fichas} detalle={k ? <div className="bloque ca-d" key={k.id}><div className={`celda ca-t ca-link ${k.enLinea === false ? 'mal' : ''}`}><div className="crece"><h2 className="titular">{k.nombre}</h2><p className="etiqueta tinta2">{[k.x?.sector, k.x?.cliente].filter(Boolean).join(', ')}</p><p className="ca-est"><b>{estado(k)}</b>{k.desde && <span className="tinta2">{k.desde}</span>}</p></div><FotoEstudio id="link" alto={104} luz={k.enLinea ? 'bien' : k.enLinea === null ? null : 'falla'} /></div>
      {k.enLinea === null ? <div className="celda"><button type="button" className="bt en-sol" onClick={() => ponPedido({ sistema: k.sistema })}><Icono n="escanear" t={20} />Vincular un Link</button></div> : <div className="celda"><Datos d={[['Lee', k.inversor], ['Última lectura', k.ultima], ['Señal', senal(k)], ['Sin subir', k.cola === null ? null : num(k.cola, 0)], ['Llegan', k.llegan === null ? null : `${num(k.llegan * 100, 0)} %`], ['Versión', k.version]]} /></div>}{k.x && <Acciones x={k.x} visita={k.enLinea !== true} />}</div> : null}
    lista={!T ? <Espera /> : <div className="bloque ad-crece"><TablaA key={f} L={L} cols={cols} orden={['estado', 1]} sel={ancha ? id : null} elegir={elegir} nombre="Electsun Link" archivo="links" vacio={q ? 'Nada con ese nombre' : f === 'callados' ? 'Todos responden' : f === 'cola' ? 'Todo subido' : f === 'sin' ? 'Todos tienen Link' : 'Ningún Link'} cabeza={<>{ancha && fichas}<Busca v={q} poner={escribir} que="Sistema o inversor" />{!ancha && vincula}</>}
      fila={(x) => ({ vista: <Cara k={x} t={46} />, nombre: x.nombre, sub: x.inversor ?? '—', der: <b className="n">{x.enLinea ? 'En línea' : x.enLinea === null ? 'Sin Link' : x.lleva || '—'}</b>, bajo: <span className="tinta2">{x.cola ? `${num(x.cola, 0)} sin subir` : x.enLinea === false ? 'sin respuesta' : x.enLinea ? senal(x) : ''}</span> })} /></div>} />
}
