import { Fragment, useMemo, useState } from 'react'
import { usar } from '../../contexto'
import { encendida } from '../../datos/funciones.ts'
import { filasClientes, paraLlamar, refresca, type FilaCliente, type Pendiente } from '../../datos/clientes.ts'
import { itemPor, type Item } from '../../datos/flota.ts'
import { num } from '../../datos/modelo.ts'
import { fecha } from '../../datos/negocio.ts'
import { Enjambre, type Grano } from '../../graficas/Enjambre'
import { Icono, type NombreIcono } from '../../iconos'
import { Carga, Cifra, Llena } from '../../ui/base'
import { VistaItem } from '../tecnico'
import { enDias, rd, TablaA, Total, useElegido, useNegocio, useOficina, verVisita, type ColA } from './comun'
import { abreAcceso, abreCliente, HojasCliente } from './ClienteHojas'
import { Marco } from './Pantallas'

const iniciales = (n: string) => n.split(' ').filter((p) => p.length > 2).slice(0, 2).map((p) => p[0]).join('')
/** La cara de un cliente son sus sistemas, juntos en un mosaico. Sin ninguno, sus iniciales en un marco por llenar. */
export function Mosaico({ ids, nombre, zoom = 1.35, clase = '' }: { ids: string[]; nombre: string; zoom?: number; clase?: string }) {
  const M = ids.map((i) => itemPor(i)).filter((x): x is Item => !!x).slice(0, 5)
  return <span className={`cl-mos m${M.length} ${clase}`}>{M.length ? M.map((x) => <span key={x.id}><VistaItem x={x} zoom={zoom} ancho={M.length > 1 ? 360 : 480} /></span>) : <b aria-hidden>{iniciales(nombre)}</b>}</span>
}
const N_PEN: Record<Pendiente['que'], NombreIcono> = { averia: 'alerta', factura: 'billete', solicitud: 'chat', contrato: 'documento', agendar: 'calendario', cotizacion: 'factura', visita: 'llave', garantia: 'escudo', acceso: 'telefono' }
/** Lo que se puede hacer hoy por él: lo grave primero, y cada cosa con su botón. */
export function ListaPendiente({ P, haz, tope = 99 }: { P: Pendiente[]; haz: (p: Pendiente) => void; tope?: number }) {
  return <ul className="cl-pen">{P.slice(0, tope).map((p) => <li key={p.id}><button type="button" data-pen={p.que} onClick={() => haz(p)}><i className={`e-${p.tono || 'no'}`}><Icono n={N_PEN[p.que]} t={18} /></i><span className="crece"><b>{p.t}</b><small className="tinta2">{p.d}</small></span><span className="cl-haz">{p.haz}</span></button></li>)}</ul>
}
/** Hacer algo de la lista: lo que se resuelve aquí mismo se hace; lo demás abre su pantalla con ello elegido. */
export function useHaz(cliente: string) {
  const c = usar(), O = useOficina()
  return (p: Pendiente) => {
    if (p.que === 'acceso') abreAcceso(cliente)
    else if (p.que === 'visita') { O.confirmar(p.id); refresca(cliente) }
    else if (p.que === 'contrato') { O.renovar(p.sistema!); refresca(cliente) }
    else if (p.va?.id === 'agenda') verVisita(c, p.va.de!)
    else if (p.va?.id === 'sistema') c.verSistema(p.va.de!)
    else if (p.va) c.ir(p.va)
    else if (p.que === 'cotizacion') c.ir({ id: 'cliente', de: cliente })
  }
}
export const ACCESO = { entra: { n: 'hecho', t: 'Usa la app' }, invitado: { n: 'reloj', t: 'Invitado, no ha entrado' }, sin: { n: 'menos', t: 'Sin acceso a la app' } } as const
/** Llamar, escribir por WhatsApp o por correo. Lo que falta no sale apagado: no sale. */
export function Hablar({ telefono, correo, nombre }: { telefono: string | null; correo: string | null; nombre: string }) {
  const t = paraLlamar(telefono)
  return <div className="fila cl-hab">{t && <><a className="bt chico tono" href={`tel:+${t}`}><Icono n="telefono" t={18} />Llamar</a><a className="bt chico tono" href={`https://wa.me/${t}`} target="_blank" rel="noopener noreferrer"><Icono n="chat" t={18} />WhatsApp</a></>}{correo && <a className="ic chico claro" href={`mailto:${correo}`} aria-label={`Escribir a ${correo}`} title={`Escribir a ${nombre}`}><Icono n="correo" t={20} /></a>}</div>
}

// ── La lista ──
const deQue = (q: FilaCliente) => (q.sistemas.length === 1 ? q.sistemas[0]!.nombre : q.sistemas.length ? `${q.sistemas.length} sistemas` : 'Sin sistema')
const vencida = (q: FilaCliente) => q.vieja > 30, urge = (q: FilaCliente) => q.P.some((p) => p.tono !== '')
const Debe = ({ q, corto }: { q: FilaCliente; corto?: boolean }) => (!q.debe.length ? <span className="tinta2">{corto ? '' : '—'}</span> : <span className={`cl-debe ${q.vieja > 60 ? 'ad-mal' : q.vieja > 30 ? 'ad-ojo' : ''}`}>{q.debe.map((d) => <b key={d.moneda} className="n">{rd(d.total, d.moneda)}</b>)}</span>)
type Filtro = 'todos' | 'urge' | 'debe' | 'plan' | 'app'
const FILTROS: Record<Filtro, (q: FilaCliente) => boolean> = { todos: () => true, urge, debe: vencida, plan: (q) => q.planes.de > q.planes.vigentes, app: (q) => q.acceso.estado !== 'entra' }
const NOMBRE_FILTRO: Record<Filtro, string> = { todos: 'Todos', urge: 'Con algo por hacer', debe: 'Deben hace más de 30 días', plan: 'Sin plan', app: 'Sin entrar a la app' }
const llano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Pasados los seis meses la escala se aprieta: quien lleva un año o dos sin visita cabe igual, y en su orden. */
const lejos = (d: number) => (d <= 182 ? d : 182 + 56 * (1 - Math.exp((182 - d) / 200)))
/** Un punto por cliente, en los días que hace que no se le visita y tan grande como lo que tiene instalado. Pasados los seis meses, ya toca. */
function UltimaVisita({ L, sel, elegir }: { L: FilaCliente[]; sel: string | null; elegir: (id: string) => void }) {
  const [sobre, pasar] = useState<string | null>(null), D = useMemo<Grano[]>(() => L.filter((q) => q.ultima !== null).map((q) => ({ id: q.id, v: lejos(q.ultima!), c: vencida(q) ? 'var(--fallaViva)' : urge(q) ? 'var(--sol)' : 'var(--bateria)', nombre: `${q.nombre}, última visita ${enDias(-q.ultima!)}`, r: 5 + Math.sqrt(q.kwp ?? 4) * 1.5 })), [L])
  return <Llena min={96}>{(h) => <div onClick={() => sobre && elegir(sobre)}><Enjambre crece d={D} a={0} b={240} alto={h} bueno={[0, 182]} marcas={[{ v: 0, t: 'Hoy' }, { v: 61, t: '2 meses' }, { v: 122, t: '4 meses' }, { v: 182, t: '6 meses' }]} nombre="Clientes por los días desde su última visita" sel={sobre ?? sel} elegir={pasar} leer={(g) => { const q = L.find((y) => y.id === g.id); return q ? <>{q.nombre}<b>{enDias(-q.ultima!)}</b></> : null }} /></div>}</Llena>
}

export function Clientes() {
  const c = usar(), { ancha, ahora, ir } = c, S = useNegocio(), L = useMemo(() => filasClientes(S, rd), [S, ahora]), [f, filtrar] = useState<Filtro>('todos'), [busca, escribir] = useState('') // eslint-disable-line
  const q0 = llano(busca.trim()).split(/\s+/).filter(Boolean), V = useMemo(() => (L ?? []).filter(FILTROS[f]).filter((q) => { if (!q0.length) return true; const t = llano([q.nombre, q.contacto?.nombre, q.telefono, q.correo, ...q.sistemas.map((s) => s.nombre), ...q.provincias].filter(Boolean).join(' ')); return q0.every((w) => t.includes(w)) }), [L, f, busca]) // eslint-disable-line
  const [de, elegir] = useElegido(ancha ? V.find(urge)?.id ?? V[0]?.id ?? null : null), q = (L ?? []).find((x) => x.id === de), n = (k: Filtro) => (L ?? []).filter(FILTROS[k]).length
  const ficha = (id: string) => ir({ id: 'cliente', de: id }), toca = (id: string) => (ancha && id !== de ? elegir(id) : ficha(id))
  const cols = ([
    { id: 'nombre', t: 'Cliente', val: (x) => x.nombre, pinta: (x) => <span className="fila"><Mosaico ids={x.sistemas.map((s) => s.id)} nombre={x.nombre} /><span className="corta"><b className="corta" style={{ display: 'block' }}>{x.nombre}</b><small className="tinta2 corta">{deQue(x)}</small></span></span> },
    { id: 'kwp', t: 'kWp', w: 68, der: true, cede: 640, val: (x) => x.kwp ?? -1, csv: (x) => String(x.kwp ?? ''), pinta: (x) => <span className="n">{x.kwp ? num(x.kwp, x.kwp < 100 ? 1 : 0) : '—'}</span> },
    { id: 'plan', t: 'Plan', w: 62, der: true, cede: 720, val: (x) => (x.planes.de ? x.planes.vigentes / x.planes.de : 2), csv: (x) => `${x.planes.vigentes} de ${x.planes.de}`, pinta: (x) => (!x.planes.de ? <span className="tinta2">—</span> : x.planes.de === 1 ? (x.planes.vigentes ? <Icono n="hecho" t={18} style={{ color: 'var(--bien)' }} /> : <span className="tinta2">No</span>) : <span className={x.planes.vigentes < x.planes.de ? 'ad-ojo' : ''}>{x.planes.vigentes} de {x.planes.de}</span>) },
    { id: 'ultima', t: 'Última visita', w: 112, der: true, cede: 560, val: (x) => x.ultima ?? -1, csv: (x) => (x.ultima === null ? '' : fecha(-x.ultima)), pinta: (x) => <span className={(x.ultima ?? 0) > 182 ? 'ad-ojo' : 'tinta2'}>{x.ultima === null ? '—' : enDias(-x.ultima)}</span> },
    { id: 'proxima', t: 'Próxima', w: 78, der: true, cede: 800, val: (x) => x.proxima ?? 999, csv: (x) => (x.proxima === null ? '' : fecha(x.proxima)), pinta: (x) => (x.proxima === null ? <span className="tinta2">—</span> : <span>{x.proxima === 0 ? 'Hoy' : fecha(x.proxima)}</span>) },
    { id: 'debe', t: 'Debe', w: 104, der: true, val: (x) => -x.vieja, csv: (x) => x.debe.map((d) => rd(d.total, d.moneda)).join(' + '), pinta: (x) => <Debe q={x} /> },
    { id: 'app', t: 'App', w: 46, der: true, cede: 480, val: (x) => ['entra', 'invitado', 'sin'].indexOf(x.acceso.estado), csv: (x) => ACCESO[x.acceso.estado].t, pinta: (x) => <span className={`cl-app ${x.acceso.estado}`} title={ACCESO[x.acceso.estado].t}><Icono n={ACCESO[x.acceso.estado].n} t={15} /><span className="oculto">{ACCESO[x.acceso.estado].t}</span></span> },
  ] as ColA<FilaCliente>[]).filter((q) => (q.id !== 'plan' || encendida('planes')) && (q.id !== 'debe' || encendida('cobros')))
  const FIL = ([['urge', 'con algo por hacer', 'cl-ojo'], ['debe', 'deben hace más de 30 días', 'cl-mal'], ['plan', 'sin plan', ''], ['app', 'sin entrar a la app', '']] as [Filtro, string, string][]).filter(([k]) => (k !== 'plan' || encendida('planes')) && (k !== 'debe' || encendida('cobros')))
  const celda = (k: Filtro, t: string, clase: string) => <button type="button" className={`celda dato ${clase}`} aria-pressed={f === k} onClick={() => filtrar(f === k ? 'todos' : k)}><span className="cifra-m"><Cifra v={L ? n(k) : null} dec={0} /></span><span className="etiqueta tinta2">{t}</span></button>
  const cabeza = <><h2 className="subtitulo cl-tit">{NOMBRE_FILTRO[f]}</h2><label className="cl-bus"><Icono n="buscar" t={18} /><input type="search" value={busca} placeholder="Nombre, teléfono o sistema" aria-label="Buscar cliente" onChange={(e) => escribir(e.target.value)} /></label><button type="button" className="bt chico en-sol cl-nuevo" onClick={() => abreCliente(null)}><Icono n="mas" t={18} />Cliente</button></>
  const lista = !L ? <div className="bloque llena"><div className="celda ad-nada"><Carga /></div></div> : <><div className="bloque cl-res"><div className="celda cl-ult"><div className="cabeza"><h2>Última visita</h2></div><UltimaVisita L={V} sel={ancha ? de : null} elegir={toca} /></div><div className="cl-fil" data-n={FIL.length} role="group" aria-label="Filtrar">{FIL.map(([k, t, clase]) => <Fragment key={k}>{celda(k, t, clase)}</Fragment>)}</div></div>
    <div className="bloque ad-crece"><TablaA L={V} cols={cols} fila={(x) => ({ vista: <Mosaico ids={x.sistemas.map((s) => s.id)} nombre={x.nombre} />, nombre: x.nombre, sub: deQue(x), der: encendida('cobros') ? <Debe q={x} corto /> : null, bajo: urge(x) ? <span className="cl-n">{x.P.filter((p) => p.tono !== '').length} por hacer</span> : x.proxima !== null ? <span className="tinta2">{x.proxima === 0 ? 'visita hoy' : `visita ${fecha(x.proxima)}`}</span> : null })} hoy={f === 'todos' || f === 'debe' ? { t: 'Con algo por hacer', es: urge } : undefined} orden={['nombre', 1]} sel={ancha ? de : null} elegir={toca} nombre="Clientes" archivo="clientes" vacio={busca ? 'Nada con ese nombre' : 'Ningún cliente'} cabeza={cabeza} /></div></>
  return <><Marco titulo="Clientes" nombre="Cliente" clase="cl" cerrar={() => {}} lista={lista} detalle={q && ancha ? <Resumen q={q} abrir={() => ficha(q.id)} /> : null} /><HojasCliente /></>
}
/** Al lado de la lista: quién es, cómo llamarle y lo que tiene por hacer. */
function Resumen({ q, abrir }: { q: FilaCliente; abrir: () => void }) {
  const haz = useHaz(q.id), ids = q.sistemas.map((s) => s.id)
  return <div className="bloque llena cl-lado" key={q.id}><button type="button" className="celda ad-foto-c" aria-label={`Abrir la ficha de ${q.nombre}`} onClick={abrir}><Mosaico ids={ids} nombre={q.nombre} zoom={ids.length > 1 ? 1.1 : 0.86} clase="grande" /></button>
    <div className="celda cl-quien"><h2 className="titular">{q.nombre}</h2><p className="etiqueta tinta2">{q.contacto ? `${q.contacto.nombre}${q.contacto.que ? `, ${q.contacto.que.toLowerCase()}` : ''}` : deQue(q)}</p><Hablar telefono={q.telefono} correo={q.correo} nombre={q.contacto?.nombre ?? q.nombre} /><button type="button" className="bt en-sol" onClick={abrir}>Abrir la ficha<Icono n="derecha" t={20} /></button></div>
    <div className={encendida('cobros') ? 'dos' : 'bloque'}>{encendida('cobros') && <div className="celda dato"><Total L={q.debe} sabe className="cifra-s" /><span className="etiqueta tinta2">debe</span></div>}<div className="celda dato"><span className="cifra-s"><Cifra v={q.kwp} dec={1} u="kWp" /></span><span className="etiqueta tinta2">{q.sistemas.length === 1 ? '1 sistema' : `${q.sistemas.length} sistemas`}</span></div></div>
    <div className="celda cl-porh">{q.P.length ? <ListaPendiente P={q.P} haz={haz} /> : <p className="b-nada"><Icono n="hecho" t={26} />Nada por hacer</p>}</div></div>
}
