/** Qué me avisa: si llega a este teléfono, lo general, los míos, mis grupos, los sistemas con nivel propio, y la noche y la pausa. */
import { useMemo, useRef, useState } from 'react'
import { usar } from '../../contexto'
import { alasH, avisosDeSistema, dicePausa, enHoras, grupoDe, ponGeneral, sinSubir, sistemasAvisan, type MisAvisos } from '../../datos/avisos.ts'
import { reloj } from '../../datos/modelo.ts'
import { Icono } from '../../iconos'
import { Capa } from '../../ui/Navegacion'
import { Despliega } from '../../ui/Despliega'
import { decide, NIVEL } from '../../ui/avisos.ts'
import { mirando } from '../../ui/mirar.ts'
import { Espera, Pagina } from '../campo/comun'
import { Seccion } from '../cliente/comun'
import { deA, EditaRegla, Fila, Llave, useAvisos, useGuarda } from './comun'
import { Elegir } from './Elegir'
import { borrador, cuantos, DetalleGrupo, diceCriterio, FormaGrupo, type Borrador } from './Grupo'
import { DeSistema } from './Sistema'
import { Telefono } from './Telefono'

type Abierta = { que: 'general' | 'mios' | 'elige' | 'otro' | 'forma' } | { que: 'grupo'; id: string } | { que: 'sistema'; s: { id: string; nombre: string } }
const deDir = (de?: string): Abierta | null => (!de ? null : de === 'general' || de === 'mios' ? { que: de } : { que: 'grupo', id: de })
const GRUPOS = 20

/** La fila de Ajustes que lleva aquí. */
export function EntradaAvisos() {
  const { papel, ir } = usar(), A = useAvisos(), solo = papel === 'cliente' && sistemasAvisan().length < 2, p = A && typeof A !== 'string' ? dicePausa(A) : null
  if (papel === 'cliente' && !sistemasAvisan().length) return null
  return <button type="button" className="celda pb-ir" onClick={() => ir({ id: 'misavisos' })}><Icono n="campana" t={22} /><span className="crece"><b className="subtitulo">Avisos</b><small className="etiqueta tinta2">{!A || typeof A === 'string' ? '—' : p ? `En pausa hasta ${p}` : solo ? (decide(A, sistemasAvisan()[0]!).de === 'general' ? NIVEL[A.general.nivel].t : 'Con nivel propio') : [`En general: ${NIVEL[A.general.nivel].t}`, A.mios.sistemas.length && `los míos: ${NIVEL[A.mios.regla.nivel].t}`].filter(Boolean).join(', ')}</small></span><Icono n="derecha" t={20} /></button>
}

export function MisAvisos() {
  const { papel, ver, ir } = usar(), A = useAvisos(), volver = () => (history.length > 1 ? history.back() : ir({ id: 'ajustes' }))
  const dentro = !A || typeof A === 'string' ? <Espera mal={A} /> : <Dentro A={A} de={ver.de} />
  return papel === 'cliente' ? <Seccion titulo="Avisos" clase="ca-pag" atras={volver}>{dentro}</Seccion> : <Pagina titulo="Avisos" atras={volver}>{dentro}</Pagina>
}
function Dentro({ A, de }: { A: MisAvisos; de?: string }) {
  const { papel, ancha, ir, ver } = usar(), S = sistemasAvisan(), g = useGuarda(), [abierta, abrir] = useState<Abierta | null>(() => deDir(de)), [b, ponB] = useState<Borrador | null>(null), [tope, subir] = useState(20)
  const cerrar = () => { abrir(null); if (ver.de) ir({ id: ver.id }, true) }, deRegla = (id: string) => abrir(deDir(id))
  const sueltos = useMemo(() => S.filter((s) => decide(A, s).de === 'general').length, [S, A]), mios = useMemo(() => new Set(A.mios.sistemas.map((s) => s.id)), [A])
  const uno = papel === 'cliente' && S.length < 2 ? S[0] ?? null : null, solo = papel === 'cliente' && S.length < 2, u = uno && avisosDeSistema(uno.id)
  // Lo de un cliente con una sola casa sale de lo general, salvo que ya tuviera un nivel puesto o siga en un grupo de cuando eran varias.
  const suya = uno && u && typeof u !== 'string' && u.de !== 'general'
  const nuevo = () => { if (!b || b.id) ponB(borrador()); abrir({ que: 'forma' }) }, grupo = abierta?.que === 'grupo' ? grupoDe(A, abierta.id) : undefined
  const nombre = !abierta ? 'Avisos' : abierta.que === 'general' ? 'En general' : abierta.que === 'mios' || abierta.que === 'elige' ? 'Los míos' : abierta.que === 'sistema' ? abierta.s.nombre : abierta.que === 'otro' ? 'Elegir sistema' : 'Grupo'
  return <>
    {sinSubir() && <p className="celda avs-sin" role="status"><Icono n="sindatos" t={20} />Guardado aquí. Sube al volver la conexión.</p>}
    {!mirando && <Telefono A={A} />}
    {solo ? <div className="bloque"><div className="celda avs-uno">{suya ? <DeSistema s={uno} ir={deRegla} solo /> : <EditaRegla A={A} general regla={A.general} antes={A.general} poner={(r, seguro) => g.general(A, { general: r }, seguro)} />}</div></div> : <>
      <section className="bloque" aria-label="En general"><Fila A={A} general n="capas" t="En general" sub={cuantos(sueltos)} r={A.general} al={() => abrir({ que: 'general' })} /></section>
      <section className="bloque" aria-label="Los míos"><Fila A={A} n="casa" t="Los míos" sub={A.mios.sistemas.length ? `${A.mios.sistemas.slice(0, 3).map((s) => s.nombre).join(', ')}${A.mios.sistemas.length > 3 ? ` y ${A.mios.sistemas.length - 3} más` : ''}` : 'Tu casa o la de los tuyos'} r={A.mios.regla} al={() => abrir({ que: 'mios' })} /><button type="button" className="celda avs-mas" onClick={() => abrir({ que: 'elige' })}><Icono n={A.mios.sistemas.length ? 'asa' : 'mas'} t={20} />{A.mios.sistemas.length ? 'Elegir cuáles' : 'Elegir mi casa'}</button></section>
      <section className="bloque" aria-label="Grupos"><div className="celda avs-cab"><div className="cabeza"><h2>Grupos</h2>{A.grupos.length > 0 && <span className="etiqueta tinta2">{A.grupos.length} de {GRUPOS}</span>}</div></div>
        {A.grupos.map((q) => <Fila key={q.id} A={A} n="personas" t={q.nombre} sub={[cuantos(q.cuantos), diceCriterio(q.criterio)].filter(Boolean).join(', ')} r={q.regla} al={() => abrir({ que: 'grupo', id: q.id })} />)}
        {A.grupos.length < GRUPOS && <button type="button" className="celda avs-mas" onClick={nuevo}><Icono n="mas" t={20} />{b && !b.id ? 'Seguir con el grupo nuevo' : 'Grupo nuevo'}</button>}</section>
      <section className="bloque" aria-label="Sistemas con nivel propio"><div className="celda avs-cab"><div className="cabeza"><h2>Con nivel propio</h2>{A.sistemas.length > 0 && <span className="etiqueta tinta2">{A.sistemas.length}</span>}</div></div>
        {A.sistemas.slice(0, tope).map((q) => <Fila key={q.sistemaId} A={A} n="inversor" t={q.nombre} r={q.regla} al={() => abrir({ que: 'sistema', s: { id: q.sistemaId, nombre: q.nombre } })} />)}
        {A.sistemas.length > tope && <button type="button" className="celda avs-mas" onClick={() => subir(tope + 40)}><Icono n="abajo" t={20} />Ver más, quedan {A.sistemas.length - tope}</button>}
        <button type="button" className="celda avs-mas" onClick={() => abrir({ que: 'otro' })}><Icono n="mas" t={20} />Otro sistema</button></section>
    </>}
    <Noche A={A} solo={solo} /><Pausa A={A} />
    <Capa abierta={!!abierta && (abierta.que !== 'grupo' || !!grupo)} cerrar={cerrar} lado={ancha ? 'der' : 'abajo'} entera nombre={nombre} clase="cl-capa">
      {abierta?.que === 'general' && <div className="cl-h avs-h"><div><h2 className="titular">En general</h2><p className="tinta2">{cuantos(sueltos)} sin otra regla</p></div><EditaRegla A={A} general regla={A.general} antes={A.general} poner={(r, seguro) => g.general(A, { general: r }, seguro)} /></div>}
      {abierta?.que === 'mios' && <div className="cl-h avs-h"><h2 className="titular">Los míos</h2><EditaRegla A={A} regla={A.mios.regla} antes={A.mios.regla} poner={(r, seguro) => g.general(A, { mios: r }, seguro)} /></div>}
      {abierta?.que === 'elige' && <div className="cl-h avs-h"><h2 className="titular">Los míos</h2><Elegir on={mios} alterna={(s) => g.mio(s, !mios.has(s.id))} /></div>}
      {abierta?.que === 'otro' && <div className="cl-h avs-h"><h2 className="titular">Elegir sistema</h2><Elegir uno alterna={(s) => abrir({ que: 'sistema', s })} /></div>}
      {abierta?.que === 'sistema' && <DeSistema s={abierta.s} ir={deRegla} />}
      {grupo && <DetalleGrupo A={A} g={grupo} cerrar={cerrar} cambiar={() => { ponB(borrador(grupo)); abrir({ que: 'forma' }) }} />}
      {abierta?.que === 'forma' && b && <FormaGrupo A={A} b={b} poner={ponB} cerrar={() => { ponB(null); cerrar() }} />}
    </Capa></>
}

/** Una hora en punto, con lista nuestra. La que hubiera a medias también sale. */
function Hora({ que, v, no, poner }: { que: string; v: number; /** La del otro lado: iguales no sería noche. */ no: number; poner: (v: number) => void }) {
  const [abierta, abrir] = useState(false), boton = useRef<HTMLButtonElement>(null), H = [...new Set([...Array.from({ length: 24 }, (_, i) => i * 60), v])].filter((m) => m !== no).sort((a, b) => a - b)
  return <><button ref={boton} type="button" className="avs-hr" aria-haspopup="listbox" aria-expanded={abierta} onClick={() => abrir(true)}><small className="tinta2">{que}</small><b>{reloj(v / 60, false)}</b><Icono n="abajo" t={16} /></button>
    <Despliega abierta={abierta} cerrar={() => abrir(false)} ancla={boton} nombre={que} clase="el-c"><ul className="el" role="listbox" aria-label={que}>{H.map((m) => <li key={m} role="presentation"><button type="button" role="option" aria-selected={m === v} ref={(n) => { if (n && m === v) n.scrollIntoView({ block: 'nearest' }) }} onClick={() => { abrir(false); if (m !== v) poner(m) }}><span className="crece">{reloj(m / 60, false)}</span><span className="el-s">{m === v && <Icono n="hecho" t={20} />}</span></button></li>)}</ul></Despliega></>
}
function Noche({ A, solo }: { A: MisAvisos; solo: boolean }) {
  const { avisar } = usar(), n = A.noche, pon = (noche: MisAvisos['noche']) => { ponGeneral({ noche }); if (!mirando) avisar(noche ? deA(noche) : 'Suena igual de noche', () => ponGeneral({ noche: n })) }
  return <section className="bloque" aria-label="De noche"><div className="celda avs-no"><Llave n="luna" t="De noche, solo lo grave" sub={n && !solo && A.mios.regla.noche ? 'Y lo de los míos' : null} on={!!n} al={() => pon(n ? null : { desde: 21 * 60, hasta: 7 * 60 })} />{n && <div className="fila avs-hs"><Hora que="Desde" v={n.desde} no={n.hasta} poner={(desde) => pon({ ...n, desde })} /><Hora que="Hasta" v={n.hasta} no={n.desde} poner={(hasta) => pon({ ...n, hasta })} /></div>}</div></section>
}
function Pausa({ A }: { A: MisAvisos }) {
  const { avisar } = usar(), hasta = dicePausa(A), pon = (pausa: string | null) => { const antes = hasta ? A.pausa : null; ponGeneral({ pausa }); if (!mirando) avisar(pausa ? 'En pausa: solo suena lo grave' : 'Sin pausa', () => ponGeneral({ pausa: antes })) }
  return <section className="bloque" aria-label="Pausa"><div className={`celda avs-pa ${hasta ? 'sol' : ''}`}><div className="fila"><Icono n="pausa" t={22} /><span className="crece"><b>{hasta ? `En pausa hasta ${hasta}` : 'Pausa'}</b><small className="tinta2">Solo suena lo grave</small></span>{hasta && <button type="button" className="bt chico tono" onClick={() => pon(null)}>Quitar</button>}</div>{!hasta && <div className="ad-chips" role="group" aria-label="Pausar">{([['1 hora', () => enHoras(1)], ['4 horas', () => enHoras(4)], ['Hasta las 7 am', () => alasH(7)], ['Una semana', () => enHoras(168)]] as const).map(([t, f]) => <button type="button" key={t} onClick={() => pon(f())}>{t}</button>)}</div>}</div></section>
}
