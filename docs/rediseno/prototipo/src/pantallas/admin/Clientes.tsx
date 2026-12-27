import { useMemo, useState } from 'react'
import { usar } from '../../contexto'
import { filasClientes, type FilaCliente, type Pendiente, type Cliente } from '../../datos/clientes.ts'
import type { Item } from '../../datos/flota.ts'
import { num } from '../../datos/modelo.ts'
import { fecha, itemDe, sumaDe, tramoDe } from '../../datos/negocio.ts'
import { Enjambre, type Grano } from '../../graficas/Enjambre'
import { Icono, type NombreIcono } from '../../iconos'
import { BotonIcono, Cifra, Llena } from '../../ui/base'
import { VistaItem } from '../tecnico'
import { enDias, enMoneda, rd, TablaA, Total, useElegido, useNegocio, useOficina, type ColA } from './comun'
import { Marco } from './Pantallas'

/** La cara de un cliente son sus sistemas, juntos en un mosaico. Sin ninguno, sus iniciales en un marco por llenar. */
export function Mosaico({ L, lotes = [], nombre, zoom = 1.35, clase = '' }: { L: Item[]; lotes?: Item[]; nombre: string; zoom?: number; clase?: string }) {
  const M = [...L, ...lotes].slice(0, 5)
  return <span className={`cl-mos m${M.length} ${clase}`}>{M.length ? M.map((x) => <span key={x.id} className={x.porInstalar ? 'por' : ''}><VistaItem x={x} zoom={zoom} ancho={M.length > 1 ? 360 : 480} /></span>) : <b aria-hidden>{nombre.split(' ').filter((p) => p.length > 2).slice(0, 2).map((p) => p[0]).join('')}</b>}</span>
}
const N_PEN: Record<Pendiente['que'], NombreIcono> = { averia: 'alerta', factura: 'billete', solicitud: 'chat', contrato: 'documento', agendar: 'calendario', cotizacion: 'factura', visita: 'llave', garantia: 'escudo', acceso: 'telefono' }
/** Lo que se puede hacer hoy por él: lo grave primero, y cada cosa con su botón. */
export function ListaPendiente({ P, haz, tope = 99 }: { P: Pendiente[]; haz: (p: Pendiente) => void; tope?: number }) {
  return <ul className="cl-pen">{P.slice(0, tope).map((p) => <li key={p.id}><button type="button" data-pen={p.que} onClick={() => haz(p)}><i className={`e-${p.tono || 'no'}`}><Icono n={N_PEN[p.que]} t={18} /></i><span className="crece"><b>{p.t}</b><small className="tinta2">{p.d}</small></span><span className="cl-haz">{p.haz}</span></button></li>)}</ul>
}
/** Hacer algo de la lista: lo que se resuelve aquí mismo se hace; lo demás abre su pantalla con ello elegido. */
export function useHaz(c: Cliente | undefined) {
  const { ir, verSistema, avisar } = usar(), O = useOficina()
  return (p: Pendiente) => { if (!c) return; if (p.que === 'acceso') O.invitar(c.id, c.contactos[0]!.nombre); else if (p.que === 'visita') O.confirmar(p.id); else if (p.que === 'cotizacion' && p.haz === 'Enviar') O.enviar(p.id); else if (p.que === 'cotizacion') avisar(`Recordatorio listo para ${c.contactos[0]!.nombre}`); else if (p.que === 'contrato') O.renovar(p.sistema!); else if (p.va?.id === 'sistema') verSistema(p.va.de!); else if (p.va) ir(p.va) }
}
export const ACCESO = { entra: { n: 'hecho', t: 'Usa la app' }, invitado: { n: 'reloj', t: 'Invitado, no ha entrado' }, sin: { n: 'menos', t: 'Sin acceso a la app' } } as const
const deQue = (q: FilaCliente) => (q.L.length === 1 ? q.L[0]!.nombre : q.L.length ? `${q.L.length} sistemas` : q.c.lotes.length ? `${itemDe(q.c.lotes[0]!).nombre}, por instalar` : 'Sin sistema')
const vencida = (q: FilaCliente) => q.vieja > 30, urge = (q: FilaCliente) => q.P.some((p) => p.tono !== '')
type Filtro = 'todos' | 'urge' | 'debe' | 'plan' | 'app'
const FILTROS: Record<Filtro, (q: FilaCliente) => boolean> = { todos: () => true, urge, debe: vencida, plan: (q) => q.L.length > q.planes, app: (q) => q.c.acceso.estado !== 'entra' }

/** Un punto por cliente, en los días que hace que no se le visita y tan grande como lo que tiene instalado. Pasados los seis meses, ya toca. */
function UltimaVisita({ L, sel, elegir }: { L: FilaCliente[]; sel: string | null; elegir: (id: string) => void }) {
  const [sobre, pasar] = useState<string | null>(null), D = useMemo<Grano[]>(() => L.filter((q) => q.ultima !== null).map((q) => ({ id: q.id, v: Math.min(238, q.ultima!), c: vencida(q) ? 'var(--fallaViva)' : urge(q) ? 'var(--sol)' : 'var(--bateria)', nombre: `${q.c.nombre}, última visita ${enDias(-q.ultima!)}`, r: 5 + Math.sqrt(q.kwp) * 1.5 })), [L])
  return <Llena min={96}>{(h) => <div onClick={() => sobre && elegir(sobre)}><Enjambre crece d={D} a={0} b={240} alto={h} bueno={[0, 182]} marcas={[{ v: 0, t: 'Hoy' }, { v: 61, t: '2 meses' }, { v: 122, t: '4 meses' }, { v: 182, t: '6 meses' }]} nombre="Clientes por los días desde su última visita" sel={sobre} marcado={sel} elegir={pasar} leer={(g) => { const q = L.find((y) => y.id === g.id)!; return <>{q.c.nombre}<b>{enDias(-q.ultima!)}</b></> }} /></div>}</Llena>
}
const Debe = ({ q, corto }: { q: FilaCliente; corto?: boolean }) => (!q.debe.length ? <span className="tinta2">{corto ? '' : '—'}</span> : <span className={`cl-debe ${q.debe.some((f) => tramoDe(f) === 2) ? 'ad-mal' : vencida(q) ? 'ad-ojo' : ''}`}>{(['DOP', 'USD'] as const).map((m) => { const L = enMoneda(q.debe, m); return L.length > 0 && <b key={m} className="n">{rd(sumaDe(L), m)}</b> })}</span>)

// ── La lista ──
export function Clientes() {
  const c = usar(), { ancha, pie, ahora, ir } = c, S = useNegocio(), L = useMemo(() => filasClientes(S, ahora, rd), [S, ahora]), [f, filtrar] = useState<Filtro>('todos'), V = L.filter(FILTROS[f]), [de, elegir] = useElegido(ancha && !pie ? V.find(urge)?.id ?? V[0]?.id ?? null : null), q = L.find((x) => x.id === de), n = (k: Filtro) => L.filter(FILTROS[k]).length
  const ficha = (id: string) => ir({ id: 'cliente', de: id }), toca = (id: string) => (ancha && !pie && id !== de ? elegir(id) : ficha(id))
  const cols: ColA<FilaCliente>[] = [
    { id: 'nombre', t: 'Cliente', val: (x) => x.c.nombre, pinta: (x) => <span className="fila"><Mosaico L={x.L} lotes={x.c.lotes.map(itemDe)} nombre={x.c.nombre} /><span className="corta"><b className="corta" style={{ display: 'block' }}>{x.c.nombre}</b><small className="tinta2 corta">{deQue(x)}</small></span></span> },
    { id: 'kwp', t: 'kWp', w: 68, der: true, cede: 640, val: (x) => x.kwp, pinta: (x) => <span className="n">{x.kwp ? num(x.kwp, x.kwp < 100 ? 1 : 0) : '—'}</span> },
    { id: 'plan', t: 'Plan', w: 62, der: true, cede: 720, val: (x) => (x.L.length ? x.planes / x.L.length : 2), csv: (x) => `${x.planes} de ${x.L.length}`, pinta: (x) => (!x.L.length ? <span className="tinta2">—</span> : x.L.length === 1 ? (x.planes ? <Icono n="hecho" t={18} style={{ color: 'var(--bien)' }} /> : <span className="tinta2">No</span>) : <span className={x.planes < x.L.length ? 'ad-ojo' : ''}>{x.planes} de {x.L.length}</span>) },
    { id: 'ultima', t: 'Última visita', w: 112, der: true, cede: 560, val: (x) => x.ultima ?? -1, csv: (x) => (x.ultima === null ? '' : fecha(-x.ultima)), pinta: (x) => <span className={(x.ultima ?? 0) > 182 ? 'ad-ojo' : 'tinta2'}>{x.ultima === null ? '—' : enDias(-x.ultima)}</span> },
    { id: 'proxima', t: 'Próxima', w: 78, der: true, cede: 800, val: (x) => x.proxima?.dia ?? 999, csv: (x) => (x.proxima ? fecha(x.proxima.dia) : ''), pinta: (x) => (x.proxima ? <span>{x.proxima.dia === 0 ? 'Hoy' : fecha(x.proxima.dia)}</span> : <span className="tinta2">—</span>) },
    { id: 'debe', t: 'Debe', w: 104, der: true, val: (x) => -x.vieja, csv: (x) => x.debe.map((y) => rd(y.total, y.moneda)).join(' + '), pinta: (x) => <Debe q={x} /> },
    { id: 'app', t: 'App', w: 46, der: true, cede: 480, val: (x) => ['entra', 'invitado', 'sin'].indexOf(x.c.acceso.estado), csv: (x) => ACCESO[x.c.acceso.estado].t, pinta: (x) => <span className={`cl-app ${x.c.acceso.estado}`} title={ACCESO[x.c.acceso.estado].t}><Icono n={ACCESO[x.c.acceso.estado].n} t={15} /><span className="oculto">{ACCESO[x.c.acceso.estado].t}</span></span> },
  ]
  const celda = (k: Filtro, t: string, clase: string) => <button type="button" className={`celda dato ${clase}`} aria-pressed={f === k} onClick={() => filtrar(f === k ? 'todos' : k)}><span className="cifra-m"><Cifra v={n(k)} dec={0} /></span><span className="etiqueta tinta2">{t}</span></button>
  const lista = <><div className="bloque cl-res"><div className="celda cl-ult"><div className="cabeza"><h2>Última visita</h2></div><UltimaVisita L={V} sel={ancha && !pie ? de : null} elegir={toca} /></div><div className="cl-fil" role="group" aria-label="Filtrar">{celda('urge', 'con algo por hacer', 'p-sol')}{celda('debe', 'deben hace más de 30 días', 'p-mal')}{celda('plan', 'sin plan', '')}{celda('app', 'sin entrar a la app', '')}</div></div>
    <div className="bloque ad-crece"><TablaA L={V} cols={cols} fila={(x) => ({ vista: <Mosaico L={x.L} lotes={x.c.lotes.map(itemDe)} nombre={x.c.nombre} />, nombre: x.c.nombre, sub: deQue(x), der: <Debe q={x} corto />, bajo: urge(x) ? <span className="cl-n">{x.P.filter((p) => p.tono !== '').length} por hacer</span> : x.proxima ? <span className="tinta2">{x.proxima.dia === 0 ? 'visita hoy' : `visita ${fecha(x.proxima.dia)}`}</span> : null })} hoy={f === 'todos' || f === 'debe' ? { t: 'Con algo por hacer', es: urge } : undefined} orden={['nombre', 1]} sel={ancha && !pie ? de : null} elegir={toca} nombre="Clientes" archivo="clientes" dibujo="cliente" vacio="Ningún cliente así" cabeza={<h2 className="subtitulo" style={{ paddingLeft: 8 }}>{f === 'todos' ? 'Todos' : { urge: 'Con algo por hacer', debe: 'Deben hace más de 30 días', plan: 'Sin plan', app: 'Sin entrar a la app' }[f]}</h2>} /></div></>
  return <Marco titulo="Clientes" barra={<button type="button" className="bt chico tono" onClick={() => ir({ id: 'alta' })}><Icono n="mas" t={18} />Sistema nuevo</button>} nombre="Cliente" clase="cl" cerrar={() => {}} lista={lista} detalle={q && ancha && !pie ? <Resumen q={q} abrir={() => ficha(q.id)} /> : null} />
}
/** Al lado de la lista: quién es, cómo llamarle y lo que tiene por hacer. */
function Resumen({ q, abrir }: { q: FilaCliente; abrir: () => void }) {
  const { avisar } = usar(), haz = useHaz(q.c), t = q.c.contactos[0]!
  return <div className="bloque llena cl-lado" key={q.id}><button type="button" className="celda ad-foto-c" aria-label={`Abrir la ficha de ${q.c.nombre}`} onClick={abrir}><Mosaico L={q.L} lotes={q.c.lotes.map(itemDe)} nombre={q.c.nombre} zoom={q.L.length > 1 ? 1.1 : 0.86} clase="grande" /></button>
    <div className="celda cl-quien"><h2 className="titular">{q.c.nombre}</h2><p className="etiqueta tinta2">{q.c.empresa ? `${t.nombre}, ${t.que.toLowerCase()}` : deQue(q)}</p><Hablar c={q.c} avisar={avisar} /><button type="button" className="bt en-sol" onClick={abrir}>Abrir la ficha<Icono n="derecha" t={20} /></button></div>
    <div className="dos"><div className="celda dato"><Total L={q.debe} className="cifra-s" /><span className="etiqueta tinta2">debe</span></div><div className="celda dato"><span className="cifra-s"><Cifra v={q.kwp || null} dec={1} u="kWp" /></span><span className="etiqueta tinta2">{q.L.length === 1 ? '1 sistema' : `${q.L.length} sistemas`}</span></div></div>
    <div className="celda cl-porh">{q.P.length ? <ListaPendiente P={q.P} haz={haz} /> : <p className="b-nada"><Icono n="hecho" t={26} />Nada por hacer</p>}</div></div>
}
/** Llamar, escribir por WhatsApp o por correo. Lo que falta no sale apagado: no sale. */
export function Hablar({ c, avisar, de = c.contactos[0]! }: { c: Cliente; avisar: (t: string) => void; de?: Cliente['contactos'][number] }) {
  return <div className="fila cl-hab">{de.telefono && <><button type="button" className="bt chico tono" onClick={() => avisar(`Llamando a ${de.nombre}`)}><Icono n="telefono" t={18} />Llamar</button><button type="button" className="bt chico tono" onClick={() => avisar(`WhatsApp a ${de.nombre}`)}><Icono n="chat" t={18} />WhatsApp</button></>}{de.correo && <BotonIcono n="correo" nombre={`Escribir a ${de.correo}`} chico claro onClick={() => avisar(`Correo a ${de.correo}`)} />}</div>
}
