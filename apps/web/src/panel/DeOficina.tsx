/** «Personalizar para este cliente»: la barra de arriba, lo que se puede hacer con cada tarjeta y las opciones de la pantalla entera. */
import { CATALOGO, disponiblesDe } from '@electsun/vistas'
import { useEffect, useRef, useState, type Ref } from 'react'
import { createPortal } from 'react-dom'
import { cuentaDe } from '../datos/app.ts'
import { FLOTA } from '../datos/flota.ts'
import { puedeAjustar, sistemasDePlantilla } from '../datos/vistas.ts'
import { dejarDeMirar, dirDe } from '../fuentes/motor.ts'
import { Icono } from '../iconos'
import { useMedia } from '../movimiento'
import { BotonIcono, Grupo } from '../ui/base'
import { mirando, NOMBRE_COMO } from '../ui/mirar.ts'
import { Capa } from '../ui/Navegacion'
import { esApp } from '../nativo/puente.ts'
import { corrigePlantilla, descartaAjuste, editorDe, eligePlantilla, empiezaAjuste, enMarco, guardaTodo, haySinGuardar, loCambiado, nuevaPlantilla, plantillaDe, ponAjuste, ponPlantilla, quitaPlantilla, useAjuste, VISTAS_C, type Ajuste, type VistaC } from './ajuste.ts'
import { iconoDe } from './piezas'
import type { Editor } from './useEditor'

/** Se llegó desde la ficha con «Personalizar para este cliente»: se abre ya editando. */
let pedido = tomaPedido()
function tomaPedido(): boolean {
  if (typeof location === 'undefined') return false
  const u = new URL(location.href); if (u.searchParams.get('ajusta') !== '1') return false
  u.searchParams.delete('ajusta'); history.replaceState(history.state, '', u.pathname + u.search); return true
}
const deQue = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

/** La franja está fuera del contexto de la página, y el teléfono es otra: se les pide que cambien de pantalla. */
const llevaA = (id: string, a: Window) => a.dispatchEvent(new CustomEvent('pantalla', { detail: id }))

/** La franja de «Ver como». Como cliente y desde la oficina, además se ajusta lo que ve. */
export function Franja() {
  const A = useAjuste(), pc = useMedia('(min-width: 900px)') && !esApp, telefono = pc && A.telefono, marco = useRef<HTMLIFrameElement>(null), [hoja, abrir] = useState<'opciones' | 'salir' | null>(null), puede = puedeAjustar() && !enMarco
  useEffect(() => { if (pedido && puede) { pedido = false; void empiezaAjuste() } }, [puede])
  const sucio = A.activo && haySinGuardar(A)
  useEffect(() => { if (!sucio || enMarco) return; const f = (e: BeforeUnloadEvent) => e.preventDefault(); addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f) }, [sucio])
  if (!mirando || enMarco) return null
  const planta = FLOTA.find((x) => x.id === mirando!.sistema)?.nombre ?? 'Mirando'
  if (!A.activo) return <aside className="pu-como" aria-label="Ver como"><Icono n="ojo" t={16} /><span><b>{planta}</b>, como {NOMBRE_COMO[mirando.como]}</span>{puede && <button type="button" className="claro" disabled={A.cargando} onClick={() => void empiezaAjuste()}>{A.cargando ? 'Abriendo' : 'Personalizar'}</button>}<button type="button" onClick={dejarDeMirar}>Salir</button>{A.mal && <em role="alert">{A.mal}</em>}</aside>
  const vista = A.donde, idDe = (v: VistaC | null) => VISTAS_C.find(([k]) => k === v)?.[2] ?? 'inicio'
  const lleva = (v: string) => { const w = marco.current?.contentWindow; llevaA(idDe(v as VistaC), telefono && w ? w : window) }
  // Al volver a la computadora, la página de aquí se pone donde se quedó el teléfono.
  const aparato = (si: boolean) => { ponAjuste({ telefono: si }); if (!si) llevaA(idDe(vista), window) }
  const salir = () => (sucio ? abrir('salir') : dejarDeMirar())
  return <><aside className="of-b" aria-label="Personalizar para este cliente">
    <span className="of-q"><small>Lo que ve</small><b>{cuentaDe('cliente').nombre}</b><small>{planta}</small></span>
    <Grupo bajo nombre="Pantalla" v={vista ?? ''} poner={lleva} de={VISTAS_C.map(([v, t]) => [v as string, t] as const)} />
    {pc && <Grupo bajo nombre="Aparato" v={A.telefono ? 'telefono' : 'ancho'} poner={(v) => aparato(v === 'telefono')} de={[['ancho', 'Computadora'], ['telefono', 'Teléfono']]} />}
    <span className="of-m"><BotonIcono n={A.editando ? 'ojo' : 'personalizar'} nombre={A.editando ? 'Ver como queda' : 'Colocar tarjetas'} chico onClick={() => ponAjuste({ editando: !A.editando, con: null })} /><BotonIcono n="ajustes" nombre="Opciones" chico onClick={() => abrir('opciones')} />
      <button type="button" className="bt chico en-sol" disabled={!sucio || A.guardando} onClick={() => void guardaTodo()}>{A.guardando ? 'Guardando' : sucio ? 'Guardar' : 'Guardado'}</button><BotonIcono n="cerrar" nombre="Salir" chico onClick={salir} /></span>
    {A.mal && <em role="alert">{A.mal}</em>}</aside>
    {telefono && createPortal(<Marco ref={marco} ruta={dirDe({ id: idDe(vista) })} />, document.body)}
    {createPortal(<><Capa abierta={hoja === 'opciones'} cerrar={() => abrir(null)} lado={pc ? 'der' : 'abajo'} nombre="Opciones" clase="gh" entera><Opciones A={A} vista={vista ?? 'inicio-cliente'} planta={planta} /></Capa>
    <Capa abierta={hoja === 'salir'} cerrar={() => abrir(null)} lado={pc ? 'der' : 'abajo'} nombre="Salir sin guardar"><div className="hoja-m of-c"><h2 className="titular">Hay cambios sin guardar</h2><div className="mas-m" style={{ marginTop: 14 }}><button type="button" onClick={() => void guardaTodo().then((ok) => { abrir(null); if (ok) setTimeout(dejarDeMirar, 60) })}><Icono n="hecho" /><span className="crece">Guardar y salir</span></button><button type="button" onClick={() => { descartaAjuste(); abrir(null); setTimeout(dejarDeMirar, 60) }}><Icono n="cerrar" /><span className="crece">Salir sin guardar</span></button></div></div></Capa></>, document.body)}</>
}
/** El teléfono del cliente, de verdad: la misma página a 390 px, sobre el mismo borrador. */
function Marco({ ruta, ref }: { ruta: string; ref: Ref<HTMLIFrameElement> }) {
  // La dirección, la de al abrirlo: después se mueve solo, sin volver a cargar.
  const [de] = useState(ruta)
  useEffect(() => { document.documentElement.dataset.marco = 'si'; return () => { delete document.documentElement.dataset.marco } }, [])
  return <div className="of-tel"><iframe ref={ref} src={de} title="Su teléfono" /></div>
}

/** Lo que se decide de una tarjeta puesta. */
export function OpcionesCarta({ E, id, cerrar, ancha }: { E: Editor; id: string | null; cerrar: () => void; ancha: boolean }) {
  const ultima = useRef(id); if (id) ultima.current = id; const q = E.cartas.find((x) => x.id === ultima.current), t = q ? E.nombre(q.id) : ''
  const fila = (n: 'candado' | 'menos' | 'ampliar' | 'ojono', que: string, dice: string, f: () => void) => <button type="button" onClick={() => { f(); cerrar() }}><Icono n={n} /><span className="crece">{que}<small className="tinta2">{dice}</small></span></button>
  return createPortal(<Capa abierta={!!id && !!q} cerrar={cerrar} lado={ancha ? 'der' : 'abajo'} nombre={t}>{q && <div className="hoja-m of-c"><h2 className="titular">{t}</h2><div className="mas-m" style={{ marginTop: 14 }}>
    {E.deLaPlantilla(q.id) ? <button type="button" disabled><Icono n="candado" /><span className="crece">Fija<small className="tinta2">La fija su plantilla</small></span></button> : fila('candado', q.fija ? 'Soltar' : 'Fijar', q.fija ? 'El cliente la podrá quitar' : 'El cliente no la puede quitar', () => E.fijar(q.id, !q.fija))}
    {E.vista !== 'inicio-cliente' || !ancha ? fila(q.recogida ? 'ampliar' : 'menos', q.recogida ? 'Abrir' : 'Recoger', q.recogida ? 'Se ve entera' : 'Una fila con su dato', () => E.recoger(q.id, !q.recogida)) : null}
    {!q.config && fila('ojono', 'Ocultar', 'Ni la ve ni la puede añadir', () => E.ocultar(q.tarjeta))}</div></div>}</Capa>, document.body)
}

function Opciones({ A, vista, planta }: { A: Ajuste; vista: VistaC; planta: string }) {
  const u = A.vistas[vista]!, E = editorDe(vista), [paso, ir] = useState<'nueva' | 'poner' | null>(null), [mal, decir] = useState<string | null>(null), [va, llevar] = useState(false)
  const de = plantillaDe(A, vista), D = disponiblesDe(vista, 'cliente', [de?.cambios, u.mio]), puestas = new Set(E?.cartas.map((q) => q.tarjeta)), suya = CATALOGO.filter((x) => x.vistas.includes(vista) && x.nivel !== 'interna' && !x.config && !puestas.has(x.id)), hace = async (f: () => Promise<string | null>) => { llevar(true); const m = await f(); llevar(false); decir(m); return !m }
  const P = A.plantillas?.plantillas ?? [], deEl = P.find((p) => p.id === de?.id), sucio = VISTAS_C.some(([v]) => Object.keys(A.vistas[v]?.mio ?? {}).length > 0)
  if (paso) return <ConSistemas A={A} nueva={paso === 'nueva'} de={deEl ?? null} planta={planta} hace={hace} mal={mal} va={va} volver={() => { decir(null); ir(null) }} />
  return <div className="gh-d of-o"><h2 className="titular">Opciones</h2>
    {u.de.delCliente.map((q) => <section key={q.quien}><h3 className="etiqueta tinta2">Lo que cambió {q.quien}</h3><div className="of-cam"><ul>{loCambiado([q.todos, q.mio]).map((t) => <li key={t}>{t}</li>)}</ul><small className="tinta2">Se queda como lo dejó.</small><button type="button" className="bt chico tono" aria-pressed={!A.editando && A.con === q.quien} onClick={() => ponAjuste(A.con === q.quien && !A.editando ? { con: null, editando: true } : { con: q.quien, editando: false })}>{A.con === q.quien && !A.editando ? 'Volver a editar' : 'Verla como la tiene'}</button></div></section>)}
    <section><h3 className="etiqueta tinta2">Plantilla</h3><div className="mas-m">{[{ id: null, nombre: 'Ninguna', sistemas: null }, ...P].map((p) => { const si = (de?.id ?? null) === p.id; return <button type="button" key={p.id ?? ''} role="radio" aria-checked={si} disabled={va} onClick={() => eligePlantilla(p.id)}><span className="crece">{p.nombre}{p.sistemas && <small className="tinta2">{deQue(p.sistemas.length, 'sistema', 'sistemas')}</small>}</span>{si && <Icono n="hecho" />}</button> })}</div>
      <div className="of-p"><button type="button" className="bt chico tono" disabled={va} onClick={() => ir('nueva')}><Icono n="mas" t={18} />Guardar como plantilla</button>
        {deEl && <button type="button" className="bt chico tono" disabled={va} onClick={() => ir('poner')}>Sus sistemas</button>}
        {deEl && sucio && <button type="button" className="bt chico tono" disabled={va} onClick={() => void hace(() => corrigePlantilla(deEl.id))}>{`Pasar esto a «${deEl.nombre}», ${deQue(deEl.sistemas.length, 'sistema', 'sistemas')}`}</button>}</div></section>
    {E && suya.length > 0 && <section><h3 className="etiqueta tinta2">Lo que puede añadir</h3><div className="aj-m">{suya.map((x) => { const si = D.has(x.id); return <button type="button" key={x.id} role="checkbox" aria-checked={si} onClick={() => E.abrir(x.id, !si)}><i style={{ ['--c' as string]: 'var(--primario)' }}>{si && <Icono n="hecho" t={13} />}</i><Icono n={iconoDe(x.id)} t={18} />{E.nombre(x.id)}</button> })}</div></section>}
    {mal && <p className="of-mal" role="alert">{mal}</p>}</div>
}
/** El nombre de una plantilla nueva, o en qué sistemas va la que hay. */
function ConSistemas({ A, nueva, de, planta, hace, mal, va, volver }: { A: Ajuste; nueva: boolean; de: { id: string; nombre: string; sistemas: string[] } | null; planta: string; hace: (f: () => Promise<string | null>) => Promise<boolean>; mal: string | null; va: boolean; volver: () => void }) {
  const [L, traer] = useState<{ id: string; nombre: string }[] | null>(null), [nombre, poner] = useState(''), [busca, buscar] = useState(''), [borra, borrar] = useState(false), [van, marcar] = useState(() => new Set(nueva ? [] : de?.sistemas)), yo = mirando!.sistema, propios = new Set(A.plantillas?.ajustados.filter((q) => q.vistas.length).map((q) => q.sistemaId)), otra = new Map(A.plantillas?.plantillas.flatMap((p) => p.sistemas.map((s) => [s, p] as const)))
  useEffect(() => { void sistemasDePlantilla().then((r) => traer('ok' in r ? r.ok : [])) }, [])
  const V = (L ?? []).filter((s) => s.id !== yo && s.nombre.toLowerCase().includes(busca.trim().toLowerCase())), alterna = (id: string) => marcar((M) => { const n = new Set(M); if (!n.delete(id)) n.add(id); return n })
  const listo = async () => {
    if (nueva) return (await hace(() => nuevaPlantilla(nombre.trim(), [...van]))) && volver()
    const mete = [...van].filter((s) => !de!.sistemas.includes(s)), saca = de!.sistemas.filter((s) => !van.has(s))
    if (mete.length && !(await hace(() => ponPlantilla(de!.id, mete)))) return
    if (saca.length && !(await hace(() => ponPlantilla(null, saca)))) return
    volver()
  }
  return <form className="gh-d of-o" onSubmit={(e) => { e.preventDefault(); void listo() }}><div className="fila" style={{ gap: 6 }}><BotonIcono n="izquierda" nombre="Volver" chico claro onClick={volver} /><h2 className="titular">{nueva ? 'Guardar como plantilla' : de!.nombre}</h2></div>
    {nueva && <label className="of-n"><span className="etiqueta tinta2">Nombre</span><input value={nombre} onChange={(e) => poner(e.target.value)} maxLength={60} required placeholder="Negocio con batería" /></label>}
    <section><h3 className="etiqueta tinta2">{nueva ? `En ${planta}${van.size ? ` y ${deQue(van.size, 'sistema más', 'sistemas más')}` : ''}` : deQue(van.size, 'sistema', 'sistemas')}</h3>
      {(L?.length ?? 0) > 8 && <label className="of-n"><input type="search" aria-label="Buscar un sistema" placeholder="Buscar" value={busca} onChange={(e) => buscar(e.target.value)} /></label>}
      <div className="mas-m">{V.slice(0, 60).map((s) => { const p = otra.get(s.id); return <button type="button" key={s.id} role="checkbox" aria-checked={van.has(s.id)} onClick={() => alterna(s.id)}><span className="crece">{s.nombre}{((p && p.id !== de?.id) || propios.has(s.id)) && <small className="tinta2">{[p && p.id !== de?.id && `Ahora «${p.nombre}»`, propios.has(s.id) && 'con ajustes suyos'].filter(Boolean).join(', ')}</small>}</span>{van.has(s.id) && <Icono n="hecho" />}</button> })}</div>{V.length > 60 && <p className="etiqueta tinta2">{V.length - 60} más: búscalos por su nombre</p>}{!L && <p className="etiqueta tinta2">Buscando sistemas</p>}</section>
    {!nueva && <div className="of-p"><button type="button" className="bt chico tono" disabled={va} onClick={() => (borra ? void hace(() => quitaPlantilla(de!.id)).then((ok) => ok && volver()) : borrar(true))}>{borra ? `Sí, borrar. ${deQue(de!.sistemas.length, 'sistema vuelve', 'sistemas vuelven')} a lo de fábrica` : 'Borrar plantilla'}</button></div>}
    {mal && <p className="of-mal" role="alert">{mal}</p>}<button type="submit" className="bt en-sol aj-l" disabled={va || (nueva && !nombre.trim())}>{va ? 'Guardando' : 'Guardar'}</button></form>
}
