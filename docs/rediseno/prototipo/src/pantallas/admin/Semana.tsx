import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as Puntero } from 'react'
import { motion } from 'motion/react'
import { muelles } from '../../../../tokens'
import { usar } from '../../contexto'
import { Clima } from '../../dibujos/clima'
import { climaDe, SISTEMAS } from '../../datos/sistemas.ts'
import { num, reloj } from '../../datos/modelo.ts'
import { ABRE, activas, aprieta, caminoDe, CIERRA, cuando, deTecnico, diaMes, estadoVisita, horasDe, hueco, itemDe, kmHasta, porAgendar, sem, SEMANA_H, TECNICOS, tecnico, type PorAgendar, type Visita } from '../../datos/negocio.ts'
import { Icono } from '../../iconos'
import { quieto } from '../../movimiento'
import { VistaItem } from '../tecnico'
import { Avatar, useNegocio, useOficina } from './comun'
import { BarraCarga, DIAS_SEMANA } from './piezas'

interface Destino { tecnico: string; dia: number; hora: number }
interface Lleva { id: string; cola: boolean; sistema: string; dura: number; x: number; y: number; ox: number; oy: number; w: number; h: number; va: boolean; a: Destino | null; no: boolean }
const H = CIERRA - ABRE
/**
 * La semana del equipo: una fila por técnico, una columna por día, y dentro de cada casilla el día de 8 a 6.
 * Se arrastra una visita a otra hora, otro día u otra persona; cae siempre en el hueco libre más cercano. Con teclado, las flechas.
 */
export function Semana({ s, sel, elegir }: { s: number; sel: string | null; elegir: (id: string) => void }) {
  const { ahora } = usar(), S = useNegocio(), O = useOficina(), D = DIAS_SEMANA(s), [lleva, llevar] = useState<Lleva | null>(null), [dicho, decir] = useState(''), ref = useRef<HTMLDivElement>(null), g = useRef<Lleva | null>(null), tiempo = useMemo(() => climaDe(SISTEMAS[0]!, 12).dias, [])
  const vivo = useRef({ S, ahora, O }); vivo.current = { S, ahora, O }
  const donde = useCallback((x: number, y: number, oy: number, dura: number, menos?: string): { a: Destino | null; no: boolean } => {
    const c = (document.elementsFromPoint(x, y) as HTMLElement[]).find((n) => n.dataset?.casilla); if (!c) return { a: null, no: false }
    const [t, d] = c.dataset.casilla!.split('|') as [string, string], r = c.getBoundingClientRect(), pide = ABRE + ((y - oy - r.top) / r.height) * H, h = hueco(vivo.current.S.visitas, t, +d, pide, dura, vivo.current.ahora, menos)
    return h === null ? { a: null, no: true } : { a: { tecnico: t, dia: +d, hora: h }, no: false }
  }, [])
  const coge = useCallback((e: Puntero, q: { id: string; cola: boolean; sistema: string; dura: number }) => {
    if (e.button) return
    const r = (e.currentTarget as Element).getBoundingClientRect(), casilla = ref.current!.querySelector('[data-casilla]')!.getBoundingClientRect(), alto = (q.dura / H) * casilla.height, k: Lleva = { ...q, x: e.clientX, y: e.clientY, ox: q.cola ? casilla.width / 2 : e.clientX - r.left, oy: q.cola ? Math.min(14, alto / 2) : e.clientY - r.top, w: casilla.width - 8, h: Math.max(26, alto), va: false, a: null, no: false }, x0 = e.clientX, y0 = e.clientY, p = e.pointerId
    g.current = k
    const mueve = (m: PointerEvent) => { const l = g.current; if (!l || m.pointerId !== p) return; if (!l.va && Math.hypot(m.clientX - x0, m.clientY - y0) < 5) return; document.documentElement.classList.add('tirando'); g.current = { ...l, va: true, x: m.clientX, y: m.clientY, ...donde(m.clientX, m.clientY, l.oy, l.dura, l.cola ? undefined : l.id) }; llevar(g.current) }
    const fin = (deja: boolean) => { removeEventListener('pointermove', mueve); removeEventListener('pointerup', arriba); removeEventListener('pointercancel', no); removeEventListener('keydown', esc, true); document.documentElement.classList.remove('tirando'); const l = g.current; g.current = null; llevar(null); if (deja && l?.va) { quitaClic(); if (l.a) { if (l.cola) { const a = vivo.current.O.agendar(l.id, l.a); if (a) elegir(a.visita) } else { vivo.current.O.mover(l.id, l.a); elegir(l.id) } } else if (l.no) decir('Ahí no cabe') } }
    const arriba = (m: PointerEvent) => m.pointerId === p && fin(true), no = () => fin(false), esc = (m: globalThis.KeyboardEvent) => { if (m.key === 'Escape') { m.preventDefault(); m.stopPropagation(); fin(false) } }
    addEventListener('pointermove', mueve); addEventListener('pointerup', arriba); addEventListener('pointercancel', no); addEventListener('keydown', esc, true)
  }, [donde, elegir])
  useEffect(() => { const f = (e: Event) => { const d = (e as CustomEvent<{ e: Puntero; q: PorAgendar }>).detail; coge(d.e, { id: d.q.id, cola: true, sistema: d.q.sistema, dura: d.q.dura }) }; addEventListener('coge-cola', f); return () => removeEventListener('coge-cola', f) }, [coge])
  // Al cambiar de casilla la visita es otro nodo: el foco la sigue.
  const enfoca = useRef<string | null>(null)
  useLayoutEffect(() => { if (enfoca.current) { ref.current?.querySelector<HTMLElement>(`[data-v="${enfoca.current}"]`)?.focus({ preventScroll: true }); enfoca.current = null } }, [S])
  /** Flechas: media hora arriba o abajo, un día a los lados; con Mayús, el técnico de arriba o el de abajo. */
  const tecla = (e: KeyboardEvent, v: Visita) => {
    const k = e.key; if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); elegir(v.id); requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-cancela]')?.click()); return }
    if (!k.startsWith('Arrow')) return; e.preventDefault(); if (estadoVisita(v, ahora) !== 'programada') return decir('Ya empezó: no se mueve')
    const a: Destino = { tecnico: v.tecnico, dia: v.dia, hora: v.hora }, i = TECNICOS.findIndex((t) => t.id === v.tecnico), pas = k === 'ArrowDown' || k === 'ArrowRight' ? 1 : -1; let r: ReturnType<typeof O.mover> = null
    if (k === 'ArrowLeft' || k === 'ArrowRight') { for (let d = v.dia + pas; d >= 0 && d <= 11 && !r; d += pas) r = O.mover(v.id, { ...a, dia: d }) }
    else if (e.shiftKey) { for (let j = i + pas; j >= 0 && j < TECNICOS.length && !r; j += pas) r = O.mover(v.id, { ...a, tecnico: TECNICOS[j]!.id }) }
    else for (let h = v.hora + pas * 0.5; h >= ABRE && h <= CIERRA && !r; h += pas * 0.5) { const c = hueco(S.visitas, v.tecnico, v.dia, h, v.dura, ahora, v.id); if (c !== null && (c - v.hora) * pas > 0.01) r = O.mover(v.id, { ...a, hora: c }) }
    if (!r) decir('No hay hueco por ahí'); else enfoca.current = v.id
  }
  const alto = (d: number) => `${(d / H) * 100}%`, y = (h: number) => alto(h - ABRE)
  return <div className="celda ad-sem" ref={ref} data-lleva={!!lleva} style={{ ['--h' as string]: H }}>
    <div className="ad-sem-c"><span />{D.map((d) => { const w = tiempo[d]; return <span key={d} className={d === 0 ? 'hoy' : d < 0 ? 'ido' : ''}><b>{sem(d)} {diaMes(d)}</b>{w && d >= 0 && <span className="fila" title={`Lluvia, ${num(w.lluvia, 0)} %`}><Clima c={w.cielo} t={26} /></span>}</span> })}</div>
    {TECNICOS.map((t) => { const h = horasDe(S.visitas, t.id, s) + caminoDe(S.visitas, t.id, s); return <div key={t.id} className="ad-fila"><div className="ad-quien v"><Avatar id={t.id} t={40} /><b>{t.nombre}</b><small className="tinta2">{t.zona}</small><BarraCarga id={t.id} s={s} /><small className="tinta2 junto">≈ {num(h, 0)} de {SEMANA_H} h</small></div>
      {D.map((d) => { const aqui = lleva?.a?.tecnico === t.id && lleva.a.dia === d ? lleva.a : null; return <div key={d} data-casilla={`${t.id}|${d}`} className={`ad-cas ${d === 0 ? 'hoy' : ''} ${d < 0 ? 'ido' : ''}`} style={d === 0 ? { ['--ido' as string]: y(Math.min(CIERRA, Math.max(ABRE, ahora))) } : undefined}>
        {aqui && lleva && <span className="ad-hueco" style={{ top: y(aqui.hora), height: alto(lleva.dura) }}><b>{reloj(aqui.hora)}</b><small>≈ {num(kmHasta(S.visitas, { ...aqui, sistema: lleva.sistema, id: lleva.id }).km, 0)} km</small></span>}
        {deTecnico(S.visitas, t.id, d).map((v) => { const e = estadoVisita(v, ahora), x = itemDe(v.sistema), justo = e === 'programada' && aprieta(S.visitas, v), fijo = e !== 'programada'; return <motion.button type="button" key={v.id} layout={quieto() || lleva?.id === v.id ? false : 'position'} transition={{ type: 'spring', ...muelles.espacio.rapido }} data-v={v.id} className={`ad-vis b ${e === 'cerrada' ? 'hecho' : e === 'en_curso' ? 'curso' : ''} ${v.porConfirmar ? 'falta' : ''} ${v.dura >= 1.9 ? 'dos' : ''}`} aria-pressed={sel === v.id} data-fuera={lleva?.id === v.id || undefined}
          title={`${x.nombre}, ${reloj(v.hora)}. ${v.motivo}`} aria-label={`${x.nombre}, ${cuando(v.dia)}, ${reloj(v.hora)}, con ${tecnico(v.tecnico).nombre}. ${v.motivo}${v.porConfirmar ? '. Sin confirmar' : ''}${justo ? '. Va justo de tiempo' : ''}`} style={{ top: y(v.hora), height: `calc(${alto(v.dura)} - 2px)`, cursor: fijo ? 'pointer' : 'grab' }} onPointerDown={(q) => !fijo && coge(q, { id: v.id, cola: false, sistema: v.sistema, dura: v.dura })} onClick={() => !recien && elegir(v.id)} onKeyDown={(q) => tecla(q, v)}><b className="corta">{x.nombre}</b><small>{reloj(v.hora, false)}{v.tipo === 'Correctiva' && <Icono n="llave" t={12} />}{justo && <Icono n="alerta" t={13} className="ad-ojo" />}</small></motion.button> })}
        {d === 0 && ahora > ABRE && ahora < CIERRA && <i className="ad-linea" style={{ top: y(ahora) }} />}</div> })}</div> })}
    {lleva && <span className={`ad-fant ${lleva.no ? 'no' : ''} ${lleva.h >= 34 ? 'dos' : ''}`} style={{ left: lleva.x - lleva.ox, top: lleva.y - lleva.oy, width: lleva.w, height: lleva.h }}><b className="corta">{itemDe(lleva.sistema).nombre}</b><small>{lleva.no ? 'No cabe' : lleva.a ? reloj(lleva.a.hora) : ''}</small></span>}
    <span className="oculto" role="status">{dicho}</span></div>
}
/** Tras soltar, el clic que manda el navegador no cuenta. */
let recien = false
const quitaClic = () => { recien = true; setTimeout(() => (recien = false), 60) }

/** Lo que espera fecha. Se toca para ver huecos o se arrastra a la semana. */
export function ColaAgenda({ sel, elegir, arrastra }: { sel: string | null; elegir: (id: string) => void; arrastra?: boolean }) {
  const Q = porAgendar(useNegocio())
  return <div className="celda ad-cola"><div className="cabeza"><h2 className="subtitulo">Por agendar</h2><span className="cifra-s">{Q.length}</span></div><ul className="ad-sol">{Q.map((q) => { const x = itemDe(q.sistema); return <li key={q.id}><button type="button" aria-pressed={sel === q.id} style={arrastra ? { cursor: 'grab', touchAction: 'none' } : undefined} onPointerDown={(e) => arrastra && dispatchEvent(new CustomEvent('coge-cola', { detail: { e, q } }))} onClick={() => !recien && elegir(q.id)}><span className="fil-v"><VistaItem x={x} zoom={1.3} ancho={360} /></span><span className="crece"><b>{x.nombre}</b><small className="tinta2">{q.motivo}</small></span><span className="etiqueta tinta2 junto">{num(q.dura, q.dura % 1 ? 1 : 0)} h</span></button></li> })}{!Q.length && <li className="b-nada"><Icono n="hecho" t={26} />Nada por agendar</li>}</ul></div>
}
export { activas }
