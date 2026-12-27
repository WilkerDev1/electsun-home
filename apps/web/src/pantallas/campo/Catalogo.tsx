/** Los equipos con los datos de su ficha, sin precios, y en qué sistemas está cada uno. */
import { useMemo, useState } from 'react'
import { usar } from '../../contexto'
import type { QueEquipo } from '../../datos/alta.ts'
import { dondeEsta, modelos, type Modelo } from '../../datos/catalogo.ts'
import { num } from '../../datos/modelo.ts'
import { Icono, type NombreIcono } from '../../iconos'
import { Carga } from '../../ui/base'
import { Fichas, TablaA, type ColA } from '../admin/comun'
import { Marco, useSel } from '../admin/Pantallas'
import { Busca, casa, Datos, Elige, Espera, ListaSistemas, Marca, Nombre, type Tono } from './comun'

const N: Record<QueEquipo, NombreIcono> = { inversor: 'inversor', panel: 'panel', bateria: 'bateria' }, TONO: Record<QueEquipo, Tono> = { inversor: 'cal', panel: 'sol', bateria: 'bat' }, NOMBRE: Record<QueEquipo, string> = { inversor: 'Inversor', panel: 'Panel', bateria: 'Batería' }
const Cara = ({ m, t }: { m: Modelo; t?: number }) => <Marca n={N[m.tipo]} tono={TONO[m.tipo]} de="cuadrado" t={t} />, talla = (m: Modelo) => (m.v === null ? '—' : `${num(m.v, m.v % 1 ? (m.u === 'kWh' ? 2 : 1) : 0)} ${m.u}`), en = (m: Modelo) => (m.sistemas === null ? '—' : m.sistemas === 0 ? 'ninguno' : `${m.sistemas} ${m.sistemas === 1 ? 'sistema' : 'sistemas'}`)
export function Catalogo() {
  const { ancha } = usar(), M = modelos(), T = Array.isArray(M) ? M : null, [f, filtrar] = useState<'todos' | QueEquipo>('todos'), [marca, ponMarca] = useState(''), [q, escribir] = useState('')
  const L = useMemo(() => (T ?? []).filter((m) => (f === 'todos' || m.tipo === f) && (!marca || m.marca === marca) && casa(q, m.marca, m.modelo, m.clase, NOMBRE[m.tipo], talla(m))), [T, f, marca, q]), marcas = [...new Set((T ?? []).filter((m) => f === 'todos' || m.tipo === f).map((m) => m.marca))]
  const [id, elegir, cerrar] = useSel([...L].sort((a, b) => (b.sistemas ?? 0) - (a.sistemas ?? 0))[0]?.id ?? null), m = L.find((x) => x.id === id)
  const cols: ColA<Modelo>[] = [
    { id: 'modelo', t: 'Modelo', val: (x) => `${x.marca} ${x.modelo}`, pinta: (x) => <Nombre marca={<Cara m={x} />} t={x.modelo} sub={x.marca} /> },
    { id: 'clase', t: 'Tipo', w: 230, cede: 700, val: (x) => x.clase, pinta: (x) => <span className="tinta2 corta">{x.clase || '—'}</span> },
    { id: 'v', t: 'Tamaño', w: 100, der: true, val: (x) => x.v ?? -1, csv: talla, pinta: (x) => <b className="n">{talla(x)}</b> },
    { id: 'sistemas', t: 'Sistemas', w: 98, der: true, cede: 420, val: (x) => x.sistemas ?? -1, csv: (x) => String(x.sistemas ?? ''), pinta: (x) => <span className={x.sistemas ? 'n' : 'tinta2'}>{x.sistemas ?? '—'}</span> },
  ]
  const fichas = <Fichas nombre="Tipo" v={f} poner={(k) => { filtrar(k); ponMarca(''); cerrar() }} de={[['todos', 'Todos'], ['inversor', 'Inversores'], ['panel', 'Paneles'], ['bateria', 'Baterías']]} />
  return <Marco titulo="Catálogo" nombre="Equipo" clase="ca ct" cerrar={cerrar} barra={ancha ? undefined : fichas} detalle={m ? <Ficha key={m.id} m={m} /> : null}
    lista={!T ? <Espera mal={typeof M === 'string' ? M : null} /> : <div className="bloque ad-crece"><TablaA key={f} L={L} cols={cols} orden={['sistemas', -1]} sel={ancha ? id : null} elegir={elegir} nombre="Catálogo" archivo="catalogo" vacio="Nada con ese nombre" cabeza={<>{ancha && fichas}<Busca v={q} poner={escribir} que="Marca o modelo" /><div className="ca-fil"><Elige que="Marca" v={marca} poner={(v) => { ponMarca(v); cerrar() }} de={marcas.map((v) => ({ v, t: v }))} /></div></>}
      fila={(x) => ({ vista: <Cara m={x} t={46} />, nombre: x.modelo, sub: x.marca, der: <b className="n">{talla(x)}</b>, bajo: <span className="tinta2">{x.sistemas ? en(x) : ''}</span> })} /></div>} />
}
function Ficha({ m }: { m: Modelo }) {
  const S = m.sistemas ? dondeEsta(m.id) : []
  return <div className="bloque ca-d"><div className="celda ca-t"><div className="fila"><Cara m={m} t={48} /><div className="crece"><h2 className="titular">{m.modelo}</h2><p className="etiqueta tinta2">{[m.marca, m.clase].filter(Boolean).join(', ')}</p></div><b className="cifra-s junto">{talla(m)}</b></div></div>
    <div className="celda"><Datos d={m.datos.map((d) => [d.t, d.v])} />{m.ficha && <a className="bt chico tono ca-pdf" href={m.ficha} target="_blank" rel="noopener noreferrer"><Icono n="documento" t={18} />Ficha del fabricante</a>}</div>
    <div className="celda ca-lis"><div className="cabeza"><h3>Dónde está</h3><span className="etiqueta tinta2">{en(m)}{m.unidades !== null && m.unidades > (m.sistemas ?? 0) ? `, ${num(m.unidades, 0)} unidades` : ''}</span></div>{!S ? <Carga t={36} /> : S.length > 0 && <ListaSistemas nombre="Sistemas que lo llevan" L={S.map((s) => ({ id: s.sistema, x: s.x, nombre: s.nombre, sub: s.x?.sector, der: s.n > 1 ? <b className="n">{num(s.n, 0)}</b> : null }))} />}</div></div>
}
