/** La agenda de la oficina: la semana de todo el equipo, lo que espera día y lo que pide una decisión. El orden es lo que se decide; las horas salen de él. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as Puntero } from 'react'
import { usar } from '../../contexto'
import { num, reloj } from '../../datos/modelo.ts'
import { cosaDe, cuando, diaMes, fecha, itemDe, mesDe, sem, tecnico } from '../../datos/negocio.ts'
import { acepta, lunesDe, probar, semanaDe, visitaEn, type AvisoS, type CeldaS, type DiaS, type FilaS, type Hecho, type OpcionS, type SemanaS, type SitioS, type VisitaS } from '../../datos/semana.ts'
import { Icono } from '../../iconos'
import { BotonIcono, Carga } from '../../ui/base'
import { Escritorio } from '../../ui/Escritorio'
import { VistaItem } from '../tecnico'
import { Avatar, Fichas, useElegido, useNegocio } from './comun'
import { Confirma, LadoCasa, LadoTecnico } from './AgendaLado'
import { Marco } from './Pantallas'
import { SinTecnicos } from '../PrimerPaso'
import { pasos, tacto } from '../../nativo/tacto.ts'

export const aprox = (h: number) => Math.round(h * 12) / 12
export const horaS = (h: number, real: boolean) => (real ? reloj(h) : `≈ ${reloj(aprox(h))}`)
export const duracion = (m: number) => { const h = Math.floor(m / 60), q = Math.round(m % 60); return h ? `${h} h${q ? ` ${q}` : ''}` : `${q} min` }
/** Hace algo de la agenda y lo dice, con su «Deshacer». */
export function useDecide() {
  const { avisar } = usar()
  return useCallback(async (p: Promise<Hecho>, t: string): Promise<boolean> => { const r = await p; if ('mal' in r) { avisar(r.mal); return false } avisar(t, () => void r.deshacer().then((mal) => mal && avisar(mal))); return true }, [avisar])
}
/** Lo que se arrastra: una visita puesta o algo que espera día. */
interface Coge { casa: string; nombre: string; visita: string | null; de?: { tecnico: string; dia: number } }
interface Lleva extends Coge { x: number; y: number; w: number; a: SitioS | null }
export interface Prueba { casa: string; nombre: string; o: OpcionS }

/** Qué semana es la de un día. */
const deDia = (d: number) => Math.round((lunesDe(d) - lunesDe(0)) / 7)
export function Agenda() {
  const c = usar(), { ancha, ir, avisar } = c, N = useNegocio(), [k, semana] = useState(0), S = semanaDe(k), [de, elegir] = useElegido(null), haz = useDecide(), [prueba, probando] = useState<Prueba | null>(null), cerrar = useCallback(() => { probando(null); ir({ id: 'agenda' }, true) }, [ir]) // eslint-disable-line
  // Se llega aquí desde otras pantallas con una visita, una solicitud, una cotización o un sistema.
  const v = de && S ? visitaEn(S, de) : null, casa = v?.casa.id ?? (de && S ? S.filas.find((f) => f.casa.id === de || f.visita === de)?.casa.id ?? cosaDe(N, de)?.sistema : undefined)
  // Su visita puede estar en otra semana: se va a ella.
  const esta = !!S && (!!v || S.tecnicos.some((t) => t.celdas.some((q) => q.V.some((x) => x.casa.id === casa && x.estado !== 'terminada'))) || S.filas.some((f) => f.casa.id === casa)), lejos = !esta && de ? N.visitas.find((q) => q.id === de && !q.cancelada) ?? N.visitas.filter((q) => casa && q.sistema === casa && !q.cancelada && q.estado !== 'cerrada' && q.dia >= 0).sort((a, b) => a.dia - b.dia)[0] : undefined
  const otra = lejos ? deDia(lejos.dia) : null, ido = useRef<string | null>(null)
  useEffect(() => { if (otra !== null && otra !== k && ido.current !== de) { ido.current = de; semana(otra) } }, [otra, de]) // eslint-disable-line
  const suya = v ?? (casa && S ? S.tecnicos.flatMap((t) => t.celdas.flatMap((q) => q.V)).find((q) => q.casa.id === casa && q.estado !== 'terminada') ?? null : null), fila = casa && S ? S.filas.find((f) => f.casa.id === casa) ?? null : null, tec = de && S ? S.tecnicos.find((t) => t.id === de) : undefined
  const pon = useCallback(async (q: Coge, s: SitioS) => {
    const r = await probar(q.casa, s); if (typeof r === 'string') return avisar(r)
    if (r.o.limpia) { if (await haz(acepta(r.o), `${q.nombre}, ${cuando(s.dia).toLowerCase()} con ${tecnico(s.tecnico).nombre}`) && r.o.visita) elegir(r.o.visita) } else { elegir(q.visita ?? q.casa); probando({ casa: q.casa, nombre: q.nombre, o: r.o }) }
  }, [haz, avisar]) // eslint-disable-line
  const toca = (id: string) => { probando(null); elegir(id) }
  const lado = !S ? null : prueba ? <div className="as-h"><Confirma o={prueba.o} titulo={prueba.nombre} cerrar={() => probando(null)} hecho={(id) => { probando(null); if (id) elegir(id) }} /></div> : tec ? <LadoTecnico key={tec.id} t={tec} S={S} k={k} cerrar={cerrar} /> : casa && !(lejos && otra !== k) ? <LadoCasa key={casa} casa={casa} v={suya} fila={suya ? null : fila} k={k} cerrar={cerrar} abrir={toca} /> : de && lejos ? <div className="ad-nada celda"><Carga /></div> : null
  const nav = <div className="as-nav" role="group" aria-label="Semana"><BotonIcono n="izquierda" nombre="Semana anterior" chico claro onClick={() => semana(k - 1)} /><button type="button" className="bt chico tono" aria-pressed={k === 0} onClick={() => semana(0)}>Esta semana</button><BotonIcono n="derecha" nombre="Semana siguiente" chico claro onClick={() => semana(k + 1)} /></div>
  const l = lunesDe(0) + k * 7, titulo = mesDe(l) === mesDe(l + 6) ? `${diaMes(l)} al ${fecha(l + 6)}` : `${fecha(l)} al ${fecha(l + 6)}`, falta = <div className="bloque llena"><div className="celda ad-nada"><Carga /></div></div>
  if (ancha) return <Escritorio recogida titulo={titulo} barra={nav}><div className="adm as"><div className="adm-l">{S ? <div className="bloque llena"><Semana S={S} sel={v?.id ?? suya?.id ?? de} elegir={toca} pon={pon} /></div> : falta}</div><aside className="adm-d" aria-label="Detalle"><div className="bloque llena ad-pasa"><div className="celda ad-h-c">{lado ?? (S && <LadoInicio S={S} elegir={toca} />)}</div></div></aside></div></Escritorio>
  return <Marco titulo="Agenda" barra={<div className="as-b">{nav}<b>{titulo}</b></div>} nombre="Visita" clase="as" entera cerrar={cerrar} lista={S ? <EnTelefono S={S} elegir={toca} /> : falta} detalle={lado} />
}

// ── La semana ──
const IDO = (d: number) => (d === 0 ? 'hoy' : d < 0 ? 'ido' : '')
/** El domingo solo sale si alguien lo trabaja o hay algo puesto. */
const diasDe = (S: SemanaS): { x: DiaS; i: number }[] => S.dias.map((x, i) => ({ x, i })).filter(({ i }) => i < 6 || S.tecnicos.some((t) => t.celdas[i]!.turno || t.celdas[i]!.V.length))
const porque = (c: CeldaS, x: DiaS) => (c.ausencia ? c.ausencia.nota ?? 'No viene' : x.feriado ?? (c.turno ? null : 'Libre'))
const claseDe = (v: VisitaS) => (v.estado === 'terminada' ? 'hecho' : v.estado === 'en_curso' || v.estado === 'en_camino' ? 'curso' : v.confirmo ? '' : 'falta')
let recien = false

function Semana({ S, sel, elegir, pon }: { S: SemanaS; sel: string | null; elegir: (id: string) => void; pon: (q: Coge, s: SitioS) => Promise<void> }) {
  const D = diasDe(S), [lleva, llevar] = useState<Lleva | null>(null), [espera, esperar] = useState<{ casa: string; a: SitioS } | null>(null), ref = useRef<HTMLDivElement>(null), g = useRef<Lleva | null>(null), foco = useRef<string | null>(null)
  const suelta = useCallback(async (q: Coge, a: SitioS) => { esperar({ casa: q.casa, a }); await pon(q, a); esperar(null) }, [pon])
  /** En qué casilla está el puntero y delante de quién caería. */
  const donde = useCallback((x: number, y: number, casa: string): SitioS | null => {
    const n = (document.elementsFromPoint(x, y) as HTMLElement[]).find((e) => e.dataset?.casilla); if (!n) return null
    const [t, d] = n.dataset.casilla!.split('|') as [string, string]; if (+d < 0) return null
    const j = [...n.querySelectorAll<HTMLElement>('[data-mueve]')].filter((e) => e.dataset.casa !== casa).find((e) => { const r = e.getBoundingClientRect(); return y < r.top + r.height / 2 })
    return { tecnico: t, dia: +d, antesDe: j?.dataset.v ?? null }
  }, [])
  const coge = useCallback((e: Puntero, q: Coge) => {
    // Con el dedo se desplaza la página: para mover una visita se mantiene pulsada. Con ratón o lápiz, se arrastra sin más.
    if (e.button) return
    const dedo = e.pointerType === 'touch', nota = pasos(); let listo = !dedo; const pulsa = dedo ? setTimeout(() => { listo = true; tacto('largo'); const n = donde(x0, y0, q.casa); nota.por(n && `${n.tecnico}|${n.dia}`); llevar((g.current = { ...q, x: x0, y: y0, w, a: null })) }, 380) : 0, frena = (t: TouchEvent) => { if (listo && t.cancelable) t.preventDefault() }
    const x0 = e.clientX, y0 = e.clientY, p = e.pointerId, w = (ref.current?.querySelector('[data-casilla]')?.clientWidth ?? 150) - 8; g.current = null
    const mueve = (m: PointerEvent) => { if (m.pointerId !== p) return; if (!listo) { if (Math.hypot(m.clientX - x0, m.clientY - y0) > 9) fin(false); return } if (!g.current && Math.hypot(m.clientX - x0, m.clientY - y0) < 5) return; document.documentElement.classList.add('tirando'); const F = ref.current?.querySelector('.as-filas'), R = F?.getBoundingClientRect(); if (F && R && m.clientX < R.right) F.scrollTop += m.clientY > R.bottom - 40 ? 14 : m.clientY < R.top + 30 ? -14 : 0; llevar((g.current = { ...q, x: m.clientX, y: m.clientY, w, a: donde(m.clientX, m.clientY, q.casa) })); const a = g.current!.a; nota.por(a && `${a.tecnico}|${a.dia}`) }
    const fin = (deja: boolean) => { clearTimeout(pulsa); removeEventListener('touchmove', frena); removeEventListener('pointermove', mueve); removeEventListener('pointerup', arriba); removeEventListener('pointercancel', no); removeEventListener('keydown', esc, true); document.documentElement.classList.remove('tirando'); const l = g.current; g.current = null; llevar(null); if (l) { recien = true; setTimeout(() => (recien = false), 60); if (deja && l.a && !mismo(S, q, l.a)) void suelta(q, l.a) } }
    const arriba = (m: PointerEvent) => m.pointerId === p && fin(true), no = () => fin(false), esc = (m: globalThis.KeyboardEvent) => { if (m.key === 'Escape') { m.preventDefault(); m.stopPropagation(); fin(false) } }
    if (dedo) addEventListener('touchmove', frena, { passive: false }); addEventListener('pointermove', mueve); addEventListener('pointerup', arriba); addEventListener('pointercancel', no); addEventListener('keydown', esc, true)
  }, [donde, suelta, S])
  useEffect(() => { const f = (e: Event) => { const d = (e as CustomEvent<{ e: Puntero; q: Coge }>).detail; coge(d.e, d.q) }; addEventListener('coge-cola', f); return () => removeEventListener('coge-cola', f) }, [coge])
  useLayoutEffect(() => { if (foco.current) { const n = ref.current?.querySelector<HTMLElement>(`[data-v="${foco.current}"]`); if (n) { n.focus({ preventScroll: true }); foco.current = null } } }, [S])
  /** Flechas: antes o después en su día, un día a los lados; con Mayús, el técnico de arriba o el de abajo. */
  const tecla = (e: KeyboardEvent, v: VisitaS) => {
    if (!e.key.startsWith('Arrow') || !v.mueve) return; e.preventDefault()
    const pas = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1, i = S.tecnicos.findIndex((t) => t.id === v.tecnico), q: Coge = { casa: v.casa.id, nombre: v.casa.nombre, visita: v.id }, L = S.tecnicos[i]!.celdas.find((c) => c.V.includes(v))!.V.filter((x) => x.mueve), n = L.indexOf(v); let a: SitioS | null = null
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const d = D.map((y) => y.x.d).filter((d) => d >= 0 && (d - v.dia) * pas > 0); a = d.length ? { tecnico: v.tecnico, dia: pas > 0 ? d[0]! : d.at(-1)!, antesDe: null } : null }
    else if (e.shiftKey) { const t = S.tecnicos[i + pas]; a = t ? { tecnico: t.id, dia: v.dia, antesDe: null } : null }
    else if (L[n + pas]) a = { tecnico: v.tecnico, dia: v.dia, antesDe: pas < 0 ? L[n - 1]!.id : L[n + 2]?.id ?? null }
    if (a) { foco.current = v.id; void suelta(q, a) }
  }
  const raya = (a: SitioS | undefined | null, t: string, d: number, antes: string | null) => a?.tecnico === t && a.dia === d && a.antesDe === antes
  return <div className="celda as-sem" ref={ref} data-lleva={!!lleva} style={{ ['--n' as string]: D.length }}>
    <div className="as-c" role="row"><span />{D.map(({ x }) => <span key={x.d} className={IDO(x.d)}><b>{sem(x.d)} {diaMes(x.d)}</b>{x.feriado && <small className="corta" title={x.feriado}>{x.feriado}</small>}</span>)}</div>
    <div className="as-filas">{S.tecnicos.map((t) => <div key={t.id} className="as-f"><button type="button" className="as-q" aria-pressed={sel === t.id} onClick={() => elegir(t.id)}><Avatar id={t.id} t={36} /><span><b>{t.nombre.split(' ')[0]}</b><small className="tinta2 junto">{t.horas ? `≈ ${num(t.horas, 0)} h` : 'Libre'}</small></span></button>
      {D.map(({ x, i }) => { const q = t.celdas[i]!, no = porque(q, x), a = lleva?.a ?? espera?.a, linea = <i className={`as-raya ${espera ? 'va' : ''}`} key="raya" />; return <div key={x.d} data-casilla={`${t.id}|${x.d}`} className={`as-cas ${IDO(x.d)} ${no ? 'no' : ''} ${lleva?.a?.tecnico === t.id && lleva.a.dia === x.d ? 'aqui' : ''}`}>
        {no && !q.V.length && <small className="as-no tinta2">{q.ausencia ? no : ''}</small>}
        {q.V.map((v) => <div key={v.id} className="as-p">{raya(a, t.id, x.d, v.id) && linea}<button type="button" data-v={v.id} data-casa={v.casa.id} data-mueve={v.mueve || undefined} data-fuera={lleva?.casa === v.casa.id || espera?.casa === v.casa.id || undefined} className={`as-vis ${claseDe(v)}`} aria-pressed={sel === v.id} aria-label={`${v.casa.nombre}, ${cuando(v.dia)}, ${horaS(v.llega, v.real.llega)}, con ${t.nombre}. ${v.motivos.map((m) => m.texto).join(', ')}${v.mueve && !v.confirmo ? '. Sin confirmar' : ''}${v.avisos.length ? `. ${v.avisos.join('. ')}` : ''}`}
          title={v.avisos.join('. ') || undefined} onPointerDown={(e) => v.mueve && coge(e, { casa: v.casa.id, nombre: v.casa.nombre, visita: v.id, de: { tecnico: t.id, dia: x.d } })} onClick={() => !recien && elegir(v.id)} onKeyDown={(e) => tecla(e, v)}><b>{v.casa.nombre}</b><small>{horaS(v.llega, v.real.llega)}{v.estado === 'terminada' ? <Icono n="hecho" t={13} /> : v.avisos.length ? <Icono n="alerta" t={14} className="as-av" /> : v.confirmo ? <Icono n="hecho" t={13} /> : null}</small></button></div>)}
        {raya(a, t.id, x.d, null) && linea}</div> })}</div>)}{!S.tecnicos.length && <SinTecnicos />}</div>
    {lleva && <span className={`ad-fant dos as-fant ${lleva.a ? '' : 'no'}`} style={{ left: lleva.x - 24, top: lleva.y - 18, width: lleva.w }}><b className="corta">{lleva.nombre}</b><small>{lleva.a ? `${cuando(lleva.a.dia)}, ${tecnico(lleva.a.tecnico).nombre.split(' ')[0]}` : 'Ahí no'}</small></span>}</div>
}
/** Se soltó donde estaba. */
const mismo = (S: SemanaS, q: Coge, a: SitioS) => { if (q.de?.tecnico !== a.tecnico || q.de.dia !== a.dia) return false; const L = S.tecnicos.find((t) => t.id === a.tecnico)!.celdas[S.dias.findIndex((x) => x.d === a.dia)]!.V.filter((v) => v.mueve), i = L.findIndex((v) => v.id === q.visita); return (L[i + 1]?.id ?? null) === a.antesDe }

// ── Al lado, sin nada elegido ──
function LadoInicio({ S, elegir }: { S: SemanaS; elegir: (id: string) => void }) {
  return <div className="as-ini">{S.avisos.length > 0 && <Avisos A={S.avisos} elegir={elegir} tope={3} />}<Cola F={S.filas} elegir={elegir} /></div>
}
function Avisos({ A, elegir, tope = 99 }: { A: AvisoS[]; elegir: (id: string) => void; tope?: number }) {
  const [todo, ver] = useState(false), L = todo ? A : A.slice(0, tope)
  return <section aria-label="Por decidir"><div className="cabeza"><h2 className="subtitulo">Por decidir</h2><b className="cuenta-g">{A.length}</b></div><ul className="as-avs">{L.map((a) => <li key={a.visita + a.que}><button type="button" onClick={() => elegir(a.visita)}><i><Icono n="alerta" t={18} /></i><span className="crece"><b>{a.casa || 'Una visita'}</b><small className="tinta2">{a.texto}</small></span><small className="tinta2 junto">{cuando(a.dia).replace(/^\S+ (\d+)$/, (t) => t)}<br />{tecnico(a.tecnico).nombre.split(' ')[0]}</small></button></li>)}</ul>
    {A.length > tope && <button type="button" className="cl-mas" onClick={() => ver(!todo)}>{todo ? 'Ver menos' : `Ver los ${A.length}`}<Icono n="abajo" t={18} style={{ rotate: todo ? '180deg' : undefined }} /></button>}</section>
}
const esperaS = (f: FilaS) => (f.espera > 0 ? `hace ${f.espera} día${f.espera === 1 ? '' : 's'}` : f.espera === 0 ? 'hoy' : `en ${-f.espera} día${f.espera === -1 ? '' : 's'}`)
function Cola({ F, elegir }: { F: FilaS[]; elegir: (id: string) => void }) {
  const [busca, escribir] = useState(''), llano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), L = useMemo(() => { const q = llano(busca.trim()); return q ? F.filter((f) => llano(`${f.casa.nombre} ${f.casa.cliente} ${f.casa.sector} ${f.casa.provincia ?? ''} ${f.motivos.map((m) => m.texto).join(' ')}`).includes(q)) : F }, [F, busca])
  return <section aria-label="Por agendar"><div className="cabeza"><h2 className="subtitulo">Por agendar</h2><b className="cuenta-g">{F.length}</b></div>{F.length > 8 && <label className="cl-bus as-bus"><Icono n="buscar" t={18} /><input type="search" value={busca} placeholder="Casa, zona o motivo" aria-label="Buscar en lo que espera día" onChange={(e) => escribir(e.target.value)} /></label>}
    <ul className="ad-sol as-cola">{L.map((f) => <li key={f.casa.id}><button type="button" onPointerDown={(e) => dispatchEvent(new CustomEvent('coge-cola', { detail: { e, q: { casa: f.casa.id, nombre: f.casa.nombre, visita: f.visita } } }))} onClick={() => !recien && elegir(f.casa.id)}><span className="fil-v"><VistaItem x={itemDe(f.casa.id)} zoom={1.3} ancho={360} />{f.grave && <i className="as-grave"><Icono n="alerta" t={15} /></i>}</span><span className="crece"><b>{f.casa.nombre}</b><small className="tinta2">{f.motivos.map((m) => m.texto).join(', ')}</small></span><span className="etiqueta tinta2 as-der">{duracion(f.minutos)}<br /><span className={f.espera > 14 ? 'ad-ojo' : ''}>{esperaS(f)}</span></span></button></li>)}{!L.length && <li className="b-nada"><Icono n="hecho" t={26} />{busca ? 'Nada con eso' : 'Nada por agendar'}</li>}</ul></section>
}

// ── En el teléfono: un día, técnico a técnico ──
function EnTelefono({ S, elegir }: { S: SemanaS; elegir: (id: string) => void }) {
  const [f, filtrar] = useState<'dia' | 'cola' | 'avisos'>('dia'), [pide, dia] = useState(0), D = diasDe(S), i = Math.max(0, D.findIndex(({ x }) => x.d === pide)), hoy = D[i]!, con = S.tecnicos.filter((t) => t.celdas[hoy.i]!.V.length), sin = S.tecnicos.filter((t) => !t.celdas[hoy.i]!.V.length)
  return <><Fichas nombre="Qué ver" v={f} poner={filtrar} de={[['dia', 'Semana'], ['cola', 'Por agendar', S.filas.length], ['avisos', 'Por decidir', S.avisos.length]]} />
    {f === 'cola' ? <div className="bloque"><div className="celda"><Cola F={S.filas} elegir={elegir} /></div></div> : f === 'avisos' ? <div className="bloque"><div className="celda">{S.avisos.length ? <Avisos A={S.avisos} elegir={elegir} /> : <p className="b-nada"><Icono n="hecho" t={26} />Nada por decidir</p>}</div></div> : <>
      <div className="ad-dias m as-dias" role="group" aria-label="Día">{D.map(({ x, i: j }) => <button type="button" key={x.d} aria-pressed={x.d === hoy.x.d} className={IDO(x.d)} onClick={() => dia(x.d)}><small>{sem(x.d)}</small><b>{diaMes(x.d)}</b><span className="as-n">{S.tecnicos.reduce((a, t) => a + t.celdas[j]!.V.length, 0) || ''}</span></button>)}</div>
      {hoy.x.feriado && <p className="as-fer etiqueta">{hoy.x.feriado}</p>}
      {!S.tecnicos.length && <SinTecnicos />}
      {con.map((t) => { const q = t.celdas[hoy.i]!; return <section key={t.id} className="bloque" aria-label={t.nombre}><button type="button" className="celda ad-t-m" onClick={() => elegir(t.id)}><Avatar id={t.id} t={44} activo={q.V.some((v) => v.estado === 'en_curso')} /><span className="crece"><b className="subtitulo">{t.nombre}</b><small className="etiqueta tinta2" style={{ display: 'block' }}>{q.ausencia ? 'No viene' : `≈ ${num(q.horas, 0)} h`}</small></span><Icono n="derecha" t={18} /></button>{q.V.map((v) => <button type="button" key={v.id} className={`celda ad-v-m ${v.estado === 'terminada' ? 'cerrada' : v.mueve ? '' : 'en_curso'}`} onClick={() => elegir(v.id)}><span className="ad-v-h">{horaS(v.llega, v.real.llega)}</span><span className="crece"><b>{v.casa.nombre}</b><small className={v.avisos.length ? 'ad-ojo' : 'tinta2'}>{v.avisos[0] ?? (v.mueve && !v.confirmo ? 'Sin confirmar' : v.motivos.map((m) => m.texto).join(', ') || v.casa.sector)}</small></span>{v.estado === 'terminada' ? <Icono n="hecho" t={20} /> : v.estado === 'en_curso' ? <span className="pildora aviso">Allí</span> : v.estado === 'en_camino' ? <span className="pildora aviso">De camino</span> : v.avisos.length ? <Icono n="alerta" t={20} className="ad-ojo" /> : v.confirmo ? <Icono n="hecho" t={18} style={{ color: 'var(--bien)' }} /> : null}</button>)}</section> })}
      {sin.length > 0 && <div className="bloque"><div className="celda"><b className="etiqueta tinta2">Sin visitas</b><div className="as-sin">{sin.map((t) => <button type="button" key={t.id} onClick={() => elegir(t.id)}><Avatar id={t.id} t={40} /><small>{t.nombre.split(' ')[0]}</small>{t.celdas[hoy.i]!.ausencia && <small className="tinta2">No viene</small>}</button>)}</div></div></div>}</>}</>
}
