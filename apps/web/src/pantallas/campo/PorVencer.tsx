/** Garantías, planes y mantenimientos por fecha, con lo vencido aparte. */
import { useMemo, useState } from 'react'
import { usar } from '../../contexto'
import { encendida } from '../../datos/funciones.ts'
import { mesesPorVenir } from '../../datos/app.ts'
import { cuantoVence, nombreVence, porVencer, preciosPorVencer, type QueVence, type Vence } from '../../datos/vencer.ts'
import { Enjambre, type Grano } from '../../graficas/Enjambre'
import type { NombreIcono } from '../../iconos'
import { enDias, Fichas, TablaA, type ColA } from '../admin/comun'
import { Marco, useSel } from '../admin/Pantallas'
import { Acciones, Busca, casa, Datos, Espera, Marca, Nombre, type Tono } from './comun'

const N: Record<QueVence, NombreIcono> = { garantia: 'escudo', plan: 'documento', mantenimiento: 'llave' }, COLOR: Record<QueVence, string> = { garantia: 'var(--bateria)', plan: 'var(--casa)', mantenimiento: 'var(--sol)' }
const tono = (v: Vence): Tono => (v.dias < 0 ? 'mal' : v.pide ? 'sol' : 'cal'), Cara = ({ v, t, viva }: { v: Vence; t?: number; viva?: boolean }) => <Marca viva={viva} n={N[v.que]} tono={tono(v)} de={v.dias < 0 ? 'estallido' : 'galleta6'} t={t} />
const plazo = (v: Vence) => (v.dias < 0 ? <b className="ad-mal">{enDias(v.dias)}</b> : <b className={v.pide ? 'ad-ojo' : ''}>{enDias(v.dias)}</b>)
/** Lo cercano, con más sitio, a los dos lados de hoy. Lo de dentro de más de tres meses está en la lista. */
const A = -30, B = 90, eje = (d: number) => (d < 0 ? Math.sqrt(Math.min(365, -d) / 365) * A : Math.sqrt(Math.min(B, d) / B) * B)
export function PorVencer() {
  const { ancha } = usar(), T = porVencer(), [f, filtrar] = useState<'todo' | QueVence>('todo'), [q, escribir] = useState(''), L = useMemo(() => (T ?? []).filter((v) => (f === 'todo' || v.que === f) && casa(q, v.nombre, v.t, v.x?.cliente, v.x?.sector, v.x?.provincia, v.tecnico)), [T, f, q])
  const vencido = L.filter((v) => v.dias < 0), primero = vencido[0] ?? L[0], [id, elegir, cerrar] = useSel(primero?.id ?? null), v = L.find((x) => x.id === id), [sobre, pasar] = useState<string | null>(null)
  const G = useMemo<Grano[]>(() => L.filter((x) => x.dias <= B).map((x) => ({ id: x.id, v: x.dias, c: x.dias < 0 ? 'var(--fallaViva)' : COLOR[x.que], nombre: `${x.nombre}, ${nombreVence(x.que).toLowerCase()}, ${enDias(x.dias)}`, r: 6 })), [L])
  const cols: ColA<Vence>[] = [
    { id: 'nombre', t: 'Sistema', val: (x) => x.nombre, pinta: (x) => <Nombre marca={<Cara v={x} />} t={x.nombre} sub={x.x?.cliente ?? ''} /> },
    { id: 'que', t: 'Qué vence', w: 230, cede: 620, val: (x) => nombreVence(x.que) + x.t, csv: (x) => `${nombreVence(x.que)}: ${x.t}`, pinta: (x) => <span className="corta"><b className="corta">{nombreVence(x.que)}</b><small className="tinta2 corta">{x.t}</small></span> },
    { id: 'visita', t: 'Visita', w: 128, cede: 800, val: (x) => x.visita?.cuando ?? '', pinta: (x) => <span className="tinta2 corta">{x.visita?.cuando ?? '—'}</span> },
    { id: 'fecha', t: 'Fecha', w: 104, cede: 480, val: (x) => x.dias, csv: (x) => x.fecha, pinta: (x) => <span className="tinta2">{x.fecha}</span> },
    { id: 'dias', t: 'Vence', w: 112, der: true, val: (x) => x.dias, pinta: plazo },
  ]
  const n = (k?: QueVence) => (T ? cuantoVence(k) : undefined), fichas = <Fichas nombre="Qué vence" v={f} poner={(k) => { filtrar(k); cerrar() }} de={([['todo', 'Todo', n()], ['garantia', 'Garantías', n('garantia')], ['plan', 'Planes', n('plan')], ['mantenimiento', ancha ? 'Mantenimientos' : 'Mantenim.', n('mantenimiento')]] as ['todo' | QueVence, string, number | undefined][]).filter(([k]) => k !== 'plan' || encendida('planes'))} />
  const precios = preciosPorVencer()
  const lista = !T ? <Espera /> : <>{precios.length > 0 && <div className="bloque"><div className="celda"><h2 className="subtitulo">Precios de la luz</h2><Datos d={precios.map((p) => [p.t, `${p.dias < 0 ? 'Vencidos' : 'Vencen'} el ${p.fecha}, ${enDias(p.dias)}`])} /><p className="etiqueta tinta2">Falta el cuadro siguiente de la SIE. Mientras, el ahorro sale con estos.</p></div></div>}<div className="bloque ca-eje"><div className="celda"><Enjambre d={G} a={A} b={B} pos={eje} alto={ancha ? 108 : 92} marcas={[{ v: -365, t: 'Vencido' }, { v: 0, t: 'Hoy' }, { v: 7, t: '1 sem.' }, ...mesesPorVenir()]} nombre="Lo que vence, por fecha" sel={sobre ?? (ancha ? id : null)} elegir={pasar} leer={(g) => { const x = L.find((y) => y.id === g.id); return x ? <>{x.nombre}<b>{enDias(x.dias)}</b></> : null }} /></div></div>
    <div className="bloque ad-crece"><TablaA key={f} L={L} cols={cols} orden={['dias', 1]} sel={ancha ? id : null} elegir={elegir} nombre="Por vencer" archivo="por-vencer" vacio={q ? 'Nada con ese nombre' : 'Nada por vencer'} hoy={{ t: 'Vencido', es: (x) => x.dias < 0, resto: 'Por vencer' }} cabeza={<>{ancha && fichas}<Busca v={q} poner={escribir} que="Sistema, cliente o equipo" /></>}
      fila={(x) => ({ vista: <Cara v={x} t={46} />, nombre: x.nombre, sub: x.que === 'mantenimiento' ? nombreVence(x.que) : `${nombreVence(x.que)}, ${x.t}`, der: plazo(x), bajo: <span className="tinta2">{x.visita ? `visita ${x.visita.cuando.split(',')[0]}` : x.fecha}</span> })} /></div></>
  return <Marco titulo="Por vencer" nombre="Lo que vence" clase="ca ve" cerrar={cerrar} barra={ancha ? undefined : fichas} lista={lista} detalle={v ? <div className="bloque ca-d" key={v.id}><div className={`celda ca-t ${v.dias < 0 ? 'mal' : ''}`}><div className="fila"><Cara v={v} t={48} viva /><div className="crece"><h2 className="titular">{v.nombre}</h2><p className="etiqueta tinta2">{[v.x?.sector, v.x?.cliente].filter(Boolean).join(', ')}</p></div></div></div>
    <div className="celda"><Datos d={[[nombreVence(v.que), v.t], [v.dias < 0 ? 'Venció' : 'Vence', `${v.fecha}, ${enDias(v.dias)}`], ['Técnico', v.tecnico]]} /></div>{v.x && <Acciones x={v.x} />}</div> : null} />
}
