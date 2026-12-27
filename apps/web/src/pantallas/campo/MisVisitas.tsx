/** Las visitas del técnico: las que le quedan y las que ya hizo, con su informe. */
import { useState } from 'react'
import { usar } from '../../contexto'
import { hechas, porHacer, type MiVisita } from '../../datos/misvisitas.ts'
import type { NombreIcono } from '../../iconos'
import { Icono } from '../../iconos'
import { Fichas, TablaA, type ColA } from '../admin/comun'
import { Marco, useSel } from '../admin/Pantallas'
import { abreInforme } from '../cerrada/Cerrada'
import { AroSalud } from '../tecnico'
import { Acciones, Busca, casa, Datos, Espera, Marca, Nombre, useReposo, type Tono } from './comun'

const N: Record<string, NombreIcono> = { Preventiva: 'llave', Correctiva: 'alerta', 'Puesta en marcha': 'link' }, TONO: Record<MiVisita['estado'], Tono> = { falta: 'cal', curso: 'sol', revision: 'bat', hecha: 'bien' }, ESTADO: Record<MiVisita['estado'], string> = { falta: 'Por hacer', curso: 'En curso', revision: 'La revisa la oficina', hecha: 'Hecha' }
const Cara = ({ v, t }: { v: MiVisita; t?: number }) => <Marca n={N[v.tipo] ?? 'visita'} tono={TONO[v.estado]} de="galleta4" t={t} />
export function MisVisitas() {
  const { ancha, ir } = usar(), [p, cambiar] = useState<'falta' | 'hecha'>('falta'), [q, escribir] = useState(''), [tandas, mas] = useState(1), Q = useReposo(q.trim()), F = porHacer(), H = p === 'hecha' ? hechas(Q, tandas) : null, mal = typeof H === 'string' ? H : null
  const L = p === 'falta' ? (F ?? []).filter((v) => casa(q, v.nombre, v.sector, v.tipo, v.motivo)) : H && typeof H === 'object' ? H.L : [], sabe = p === 'falta' ? !!F : !!H, [id, elegir, cerrar] = useSel(L[0]?.id ?? null), v = L.find((x) => x.id === id)
  const pend = p === 'falta', cols: ColA<MiVisita>[] = [
    { id: 'nombre', t: 'Sistema', val: (x) => x.nombre, pinta: (x) => <Nombre marca={<Cara v={x} />} t={x.nombre} sub={x.sector} /> },
    { id: 'tipo', t: 'Visita', w: 220, cede: 600, val: (x) => x.tipo, csv: (x) => [x.tipo, x.motivo].filter(Boolean).join(': '), pinta: (x) => <span className="corta"><b className="corta">{x.tipo}</b><small className="tinta2 corta">{x.motivo ?? ESTADO[x.estado]}</small></span> },
    ...(pend ? [] : [{ id: 'salud', t: 'Salud', w: 74, der: true, cede: 520, val: (x) => x.salud ?? -1, csv: (x) => String(x.salud ?? ''), pinta: (x) => <b className="n">{x.salud ?? '—'}</b> } satisfies ColA<MiVisita>]),
    { id: 'ts', t: 'Fecha', w: 150, der: true, val: (x) => (x.dia ?? 9e5) * 864e5 + (x.ts % 864e5), csv: (x) => [x.cuando, x.hora].filter(Boolean).join(', '), pinta: (x) => <span className="ca-dos"><b>{x.cuando}</b>{x.hora && <small className="tinta2">{x.hora}</small>}</span> },
  ]
  const fichas = <Fichas nombre="Cuáles" v={p} poner={(k) => { cambiar(k); mas(1); cerrar() }} de={[['falta', 'Por hacer', F?.length], ['hecha', 'Hechas']]} />
  const lista = mal ? <Espera mal={mal} /> : <div className="bloque ad-crece"><TablaA key={p} L={L} cols={cols} orden={['ts', pend ? 1 : -1]} sel={ancha ? id : null} elegir={(i) => (!ancha && pend ? ir({ id: 'visita', de: i }) : elegir(i))} nombre="Visitas" archivo="mis-visitas" sabe={sabe} fin={H && typeof H === 'object' && H.mas ? () => mas(tandas + 1) : undefined} vacio={q ? 'Nada con ese nombre' : pend ? 'Sin visitas por delante' : 'Aún no has hecho ninguna'} cabeza={<>{ancha && fichas}<Busca v={q} poner={(t) => { escribir(t); mas(1) }} que="Sistema o motivo" /></>}
    fila={(x) => ({ vista: <Cara v={x} t={46} />, nombre: x.nombre, sub: [x.tipo, x.sector].filter(Boolean).join(', '), der: <b className="n">{x.cuando}</b>, bajo: <span className="tinta2">{x.estado === 'revision' ? 'en revisión' : x.estado === 'curso' ? 'en curso' : x.hora}</span> })} /></div>
  return <Marco titulo="Visitas" nombre="Visita" clase="ca mv" cerrar={cerrar} barra={ancha ? undefined : fichas} lista={lista} detalle={v ? <div className="bloque ca-d" key={v.id}><div className="celda ca-t"><div className="fila"><Cara v={v} t={48} /><div className="crece"><h2 className="titular">{v.nombre}</h2><p className="etiqueta tinta2">{[v.sector, v.x?.cliente].filter(Boolean).join(', ')}</p></div>{v.salud !== null && <AroSalud v={v.salud} />}</div></div>
    <div className="celda"><Datos d={[['Visita', v.tipo], [pend ? 'Cuándo' : 'Fecha', [v.cuando, v.hora].filter(Boolean).join(', ')], ['Estado', ESTADO[v.estado]], ...(v.motivo ? [['Motivo', v.motivo] as [string, string]] : [])]} />{v.resumen && <p className="ca-res">{v.resumen}</p>}</div>
    <div className="celda">{v.estado === 'hecha' || v.estado === 'revision' ? <button type="button" className="bt en-sol" onClick={() => abreInforme(v.id)}><Icono n="documento" t={20} />Ver el informe</button> : <button type="button" className="bt en-sol" onClick={() => ir({ id: 'visita', de: v.id })}><Icono n="visita" t={20} />Abrir la visita</button>}</div>{v.x && <Acciones x={v.x} visita={false} />}</div> : null} />
}
