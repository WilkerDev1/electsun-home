import { animate, motion, useMotionValue, type MotionValue } from 'motion/react'
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as Puntero, type ReactNode } from 'react'
import { muelles } from '../../tokens'
import { Icono } from '../iconos'
import { quieto, useAncho } from '../movimiento'
import { BotonIcono } from '../ui/base'
import { Galeria } from './Galeria'
import { acomoda, altoDe, cierra, COLS, mete, puestoHacia, puestoPara, recoge, tallaCerca, type Pieza, type Rumbo, type Talla } from './rejilla.ts'
import type { PanelVivo, Tarjeta } from './usePanel'
import { AjustaGrafica } from './Ajusta'
import { OpcionesCarta } from './DeOficina'
import { Previa } from './Previa'
import { GRAFICA, seElige } from './useEditor'
import type { ConfigGrafica } from '@electsun/vistas'
import { createPortal } from 'react-dom'

export const JUNTA = 12
/** Doce filas hacen la primera pantalla: lo que se ve sin bajar crece con la ventana. */
const filaDe = (H: number) => Math.min(74, Math.max(55.6, (Math.max(800, H - 80) - 11 * JUNTA) / 12))
const useFila = () => { const [f, poner] = useState(() => filaDe(innerHeight)); useEffect(() => { const g = () => poner(filaDe(innerHeight)); addEventListener('resize', g); return () => removeEventListener('resize', g) }, []); return f }
/** Dibujo de una talla: el mismo rectángulo, a escala, dentro de su media rejilla. */
const Tallita = ({ t }: { t: Talla }) => { const w = Math.max(5, (t.w / COLS) * 26), h = Math.max(5, Math.min(18, (t.h / 12) * 20)); return <svg width="30" height="22" viewBox="0 0 30 22" aria-hidden><rect x="1" y="1" width="28" height="20" rx="5" fill="none" stroke="currentColor" strokeOpacity=".35" strokeWidth="1.500" /><rect x="3" y="3" width={Math.min(24, w)} height={Math.min(16, h)} rx="2.500" fill="currentColor" /></svg> }
const nombreTalla = (i: number, n: number) => (n === 1 ? 'única' : n === 2 ? ['chica', 'grande'][i]! : n === 3 ? ['chica', 'mediana', 'grande'][i]! : ['chica', 'mediana', 'grande', 'enorme'][Math.min(3, i)]!)

const Cuerpo = memo(({ q, w, h, t }: { q: Tarjeta; w: number; h: number; t: number }) => <>{q.pinta({ w, h, t })}</>)
interface Mando { x: MotionValue<number>; y: MotionValue<number>; w: MotionValue<number>; h: MotionValue<number> }
interface CajaP { q: Tarjeta; t: number; x: number; y: number; w: number; h: number; suave: boolean; editando: boolean; lleva: 'mueve' | 'estira' | null; orden: number; total: number; nace?: { x: number; y: number } | null; apunta: (id: string, m: Mando | null) => void; coge: (id: string, e: Puntero, que: 'mueve' | 'estira') => void; tecla: (id: string, e: KeyboardEvent) => void; quitar: (id: string) => void; talla: (id: string, t: number) => void; ajustar: (id: string) => void; /** De la oficina: qué puede hacer el cliente con ella. */ opinar?: ((id: string) => void) | undefined; fija?: boolean }
/** Una tarjeta en su sitio. El marco se mueve con muelles; el contenido solo se vuelve a dibujar si cambia de talla. */
const Caja = memo(function Caja({ q, t, x, y, w, h, suave, editando, lleva, orden, total, nace, apunta, coge, tecla, quitar, talla, ajustar, opinar, fija }: CajaP) {
  const X = useMotionValue(nace?.x ?? x), Y = useMotionValue(nace?.y ?? y), W = useMotionValue(w), H = useMotionValue(h), vez = useRef(!nace), n = q.tallas.length
  useLayoutEffect(() => { apunta(q.id, { x: X, y: Y, w: W, h: H }); return () => apunta(q.id, null) }, [q.id]) // eslint-disable-line
  useLayoutEffect(() => {
    const M: [MotionValue<number>, number][] = [[X, x], [Y, y], [W, w], [H, h]]; if (lleva === 'mueve') M.splice(0, 2); if (lleva === 'estira') M.splice(2, 2)
    if (vez.current || !suave || quieto()) { vez.current = false; for (const [m, v] of M) { m.stop(); m.set(v) } return }
    for (const [m, v] of M) if (m.get() !== v) animate(m, v, { type: 'spring', ...muelles.espacio.normal })
  }, [x, y, w, h, lleva, suave]) // eslint-disable-line
  return <motion.section className="tj" data-tj={q.id} data-lleva={lleva ?? undefined} aria-label={q.nombre} style={{ x: X, y: Y, width: W, height: H }}>
    <div className="tj-c" style={{ width: w, height: h }} inert={editando}><Cuerpo q={q} w={Math.round(w)} h={Math.round(h)} t={t} /></div>
    {editando && <><button type="button" className="tj-m" aria-roledescription="tarjeta que se mueve" aria-label={`${q.nombre}, ${orden} de ${total}, talla ${nombreTalla(t, n)}`} aria-describedby="tj-ayuda" onPointerDown={(e) => coge(q.id, e, 'mueve')} onKeyDown={(e) => tecla(q.id, e)} />
      <span className="tj-n"><Icono n={q.n} t={18} />{q.nombre}</span>
      <button type="button" className="tj-x" tabIndex={-1} aria-label={`Quitar ${q.nombre}`} title="Quitar (Supr)" onClick={() => quitar(q.id)}><Icono n="cerrar" t={18} /></button>
      {q.config && <button type="button" className="tj-g" aria-label={`Cambiar ${q.nombre}`} title="Qué mide" onClick={() => ajustar(q.id)}><Icono n="ajustes" t={18} /></button>}
      {opinar && <button type="button" className="tj-g tj-o" data-fija={fija} aria-label={`Opciones de ${q.nombre}${fija ? ', fija' : ''}`} title="Fijar, ocultar" onClick={() => opinar(q.id)}><Icono n={fija ? 'candado' : 'puntos'} t={18} /></button>}
      {n > 1 && <span className="tj-t" role="group" aria-label={`Talla de ${q.nombre}`}>{q.tallas.map((z, i) => <button type="button" key={i} tabIndex={-1} aria-pressed={i === t} aria-label={`Talla ${nombreTalla(i, n)}`} title={`${nombreTalla(i, n)[0]!.toUpperCase()}${nombreTalla(i, n).slice(1)}`} onClick={() => talla(q.id, i)}><Tallita t={z} /></button>)}</span>}
      {n > 1 && <span className="tj-e" aria-hidden onPointerDown={(e) => coge(q.id, e, 'estira')}><svg viewBox="0 0 30 30"><path d="M26 6v8A12 12 0 0 1 14 26H6" fill="none" stroke="currentColor" strokeWidth="4.500" strokeLinecap="round" /></svg></span>}</>}
  </motion.section>
})

interface Gesto { id: string; que: 'mueve' | 'estira'; nueva: boolean; ox: number; oy: number; cx: number; cy: number; px: number; py: number; va: boolean; id0: number; t: number }
/** El tablero de un papel. Fuera de «Personalizar» es un tablero corriente; dentro, cada tarjeta se arrastra, se estira, se quita y se añade. */
export function Panel({ p, dobla }: { p: PanelVivo; /** Tarjeta recogida a un riel; las de al lado se quedan con su sitio. */ dobla?: string }) {
  const [ref, { w: ancho }] = useAncho<HTMLDivElement>(typeof innerWidth === 'undefined' ? 1200 : innerWidth - (innerWidth >= 1360 ? 288 : 112)), fila = useFila(), col = (ancho - (COLS - 1) * JUNTA) / COLS, pasoX = col + JUNTA, pasoY = fila + JUNTA, { T, editando } = p
  const [tira, tirar] = useState<{ id: string; i: number; t: number; que: 'mueve' | 'estira'; nueva: boolean; fuera: boolean } | null>(null), gesto = useRef<Gesto | null>(null), mandos = useRef(new Map<string, Mando>()), [dicho, decir] = useState(''), [opina, opinar] = useState<string | null>(null), [mira, verla] = useState<{ id: string; t: number } | null>(null), vista = useRef(mira), raf = useRef(0)
  const pieza = useCallback((id: string, t: number): Pieza => ({ id, ...T.get(id)!.tallas[t]! }), [T])
  const L = useMemo(() => { if (!tira) return p.L; const r = p.L.filter((q) => q.id !== tira.id); return tira.fuera ? r : mete(r, tira.i, { id: tira.id, t: tira.t }) }, [p.L, tira]), S = useMemo(() => { const A = acomoda(L.map((q) => pieza(q.id, q.t))); if (editando) return A; const C = cierra(A); return dobla ? recoge(C, dobla) : C }, [L, pieza, dobla, editando]), sitio = new Map(S.map((s) => [s.id, s]))
  const px = (s: { x: number; y: number; w: number; h: number }) => { const x = Math.round(s.x * pasoX), y = Math.round(s.y * pasoY); return { x, y, w: Math.round((s.x + s.w) * pasoX - JUNTA) - x, h: Math.round((s.y + s.h) * pasoY - JUNTA) - y } }
  // Los cambios de ventana colocan de golpe; los de la persona, con muelle.
  const geo = `${ancho}|${fila}`, antes = useRef(geo), suave = antes.current === geo; useEffect(() => { antes.current = geo }, [geo])
  const vivo = useRef({ p, L, tira, pasoX, pasoY, pieza }); vivo.current = { p, L, tira, pasoX, pasoY, pieza }

  const sigue = useCallback(() => {
    const g = gesto.current, z = ref.current; if (!g || !z) return
    const v = vivo.current, r = z.getBoundingClientRect(), bandeja = document.querySelector('.gal')?.getBoundingClientRect(), m = mandos.current.get(g.id), q = v.p.T.get(g.id)!
    if (g.que === 'mueve') {
      const x = g.cx - r.left - g.ox, y = g.cy - r.top - g.oy; m?.x.set(x); m?.y.set(y)
      const fuera = !!bandeja && g.cy > bandeja.top && g.cy < bandeja.bottom, resto = v.p.L.filter((k) => k.id !== g.id).map((k) => v.pieza(k.id, k.t)), i = fuera ? v.tira?.i ?? 0 : puestoPara(resto, v.pieza(g.id, g.t), { x: x / v.pasoX, y: y / v.pasoY }, v.tira?.i ?? null)
      if (!v.tira || v.tira.i !== i || v.tira.fuera !== fuera) tirar({ id: g.id, i, t: g.t, que: 'mueve', nueva: g.nueva, fuera })
    } else if (m) {
      const w = Math.max(90, g.cx - r.left - m.x.get() + g.ox), h = Math.max(80, g.cy - r.top - m.y.get() + g.oy); m.w.set(w); m.h.set(h)
      const t = tallaCerca(q.tallas as Talla[], (w + JUNTA) / v.pasoX, (h + JUNTA) / v.pasoY), i = v.p.L.findIndex((k) => k.id === g.id); if (!v.tira || v.tira.t !== t) tirar({ id: g.id, i, t, que: 'estira', nueva: false, fuera: false })
    }
  }, []) // eslint-disable-line
  const rueda = useCallback(() => { const g = gesto.current; if (!g) return; const techo = 92, suelo = (document.querySelector('.gal')?.getBoundingClientRect().top ?? innerHeight) - 30, k = g.cy < techo ? (g.cy - techo) / 7 : g.cy > suelo && g.cy < suelo + 30 ? (g.cy - suelo) / 3 : 0; if (k) { scrollBy(0, k); sigue() } raf.current = requestAnimationFrame(rueda) }, [sigue])
  const suelta = useCallback((cancela: boolean) => {
    const g = gesto.current, { tira: t, p: P } = vivo.current; gesto.current = null; cancelAnimationFrame(raf.current); document.documentElement.classList.remove('tirando')
    if (!g?.va || !t) return tirar(null)
    if (!cancela) { if (t.fuera) { if (!g.nueva) { P.quitar(g.id); decir(`${P.T.get(g.id)!.nombre}, quitada`) } } else if (g.que === 'estira') P.talla(g.id, t.t); else P.poner(g.id, t.i, t.t) }
    tirar(null)
  }, [])
  const arranca = useCallback((g: Gesto) => {
    gesto.current = g
    const mueve = (e: PointerEvent) => { const k = gesto.current; if (!k || e.pointerId !== k.id0) return; k.cx = e.clientX; k.cy = e.clientY; if (!k.va) { if (Math.hypot(k.cx - k.px, k.cy - k.py) < 5) return; k.va = true; document.documentElement.classList.add('tirando'); raf.current = requestAnimationFrame(rueda) } sigue() }
    const fin = (e: PointerEvent | globalThis.KeyboardEvent, c: boolean) => { if (e instanceof PointerEvent && e.pointerId !== g.id0) return; removeEventListener('pointermove', mueve); removeEventListener('pointerup', arriba); removeEventListener('pointercancel', cancela); removeEventListener('keydown', esc, true); suelta(c) }
    const arriba = (e: PointerEvent) => fin(e, false), cancela = (e: PointerEvent) => fin(e, true), esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fin(e, true) } }
    addEventListener('pointermove', mueve); addEventListener('pointerup', arriba); addEventListener('pointercancel', cancela); addEventListener('keydown', esc, true)
  }, [rueda, sigue, suelta])
  const coge = useCallback((id: string, e: Puntero, que: 'mueve' | 'estira') => { if (e.button) return; const r = (e.currentTarget as Element).closest('.tj')!.getBoundingClientRect(), t = vivo.current.p.L.find((q) => q.id === id)!.t; arranca({ id, que, nueva: false, ox: que === 'mueve' ? e.clientX - r.left : r.right - e.clientX, oy: que === 'mueve' ? e.clientY - r.top : r.bottom - e.clientY, cx: e.clientX, cy: e.clientY, px: e.clientX, py: e.clientY, va: false, id0: e.pointerId, t }) }, [arranca])
  /** De la galería sale agarrada por el centro. */
  const saca = useCallback((id: string, t: number, e: Puntero) => { if (e.button) return; const v = vivo.current, q = v.pieza(id, t); arranca({ id, que: 'mueve', nueva: true, ox: (q.w * v.pasoX) / 2, oy: Math.min(60, (q.h * v.pasoY) / 2), cx: e.clientX, cy: e.clientY, px: e.clientX, py: e.clientY, va: false, id0: e.pointerId, t }) }, [arranca])
  const apunta = useCallback((id: string, m: Mando | null) => { m ? mandos.current.set(id, m) : mandos.current.delete(id) }, [])

  const ensena = (id: string) => requestAnimationFrame(() => { const n = document.querySelector<HTMLElement>(`[data-tj="${id}"] .tj-m`); n?.focus({ preventScroll: true }); setTimeout(() => n?.closest('.tj')?.scrollIntoView({ block: 'nearest', behavior: quieto() ? 'auto' : 'smooth' }), 60) })
  const quitar = useCallback((id: string) => { const P = vivo.current.p, i = P.L.findIndex((q) => q.id === id), sig = P.L[i + 1] ?? P.L[i - 1], teclado = document.activeElement?.closest(`[data-tj="${id}"]`); P.quitar(id); decir(`${P.T.get(id)!.nombre}, quitada`); if (sig && teclado) ensena(sig.id) }, [])
  const talla = useCallback((id: string, t: number) => { const P = vivo.current.p, q = P.T.get(id)!; if (t < 0 || t >= q.tallas.length) return; P.talla(id, t); decir(`${q.nombre}, talla ${nombreTalla(t, q.tallas.length)}`) }, [])
  const tecla = useCallback((id: string, e: KeyboardEvent) => {
    const { p: P, pieza: Z } = vivo.current, q = P.L.find((k) => k.id === id)!, r = ({ ArrowUp: 'arriba', ArrowDown: 'abajo', ArrowLeft: 'izquierda', ArrowRight: 'derecha' } as Record<string, Rumbo>)[e.key], n = P.T.get(id)!.tallas.length
    if (r && e.shiftKey) { e.preventDefault(); return talla(id, q.t + (r === 'derecha' || r === 'abajo' ? 1 : -1)) }
    if (r) { e.preventDefault(); const i = puestoHacia(P.L.map((k) => Z(k.id, k.t)), id, r); if (i === null) return decir('Ya está en el borde'); P.poner(id, i, q.t); const s = acomoda(mete(P.L.filter((k) => k.id !== id), i, q).map((k) => Z(k.id, k.t))).find((k) => k.id === id)!; decir(`${P.T.get(id)!.nombre}, fila ${s.y + 1}, columna ${s.x + 1}`); return ensena(id) }
    if (e.key === '+' || e.key === '-') { e.preventDefault(); return talla(id, Math.min(n - 1, Math.max(0, q.t + (e.key === '+' ? 1 : -1)))) }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); quitar(id) }
  }, [talla, quitar])
  /** Al pulsarla en la galería entra donde se está mirando, no al final de la página. */
  const anadir = useCallback((id: string, t: number, config?: ConfigGrafica) => { const v = vivo.current, y = Math.max(0, -(ref.current!.getBoundingClientRect().top - 90) / v.pasoY), resto = v.p.L.map((k) => v.pieza(k.id, k.t)), i = puestoPara(resto, v.pieza(id, t), { x: 0, y }, null); const n = v.p.poner(id, i, t, config); verla(null); decir(`${v.p.T.get(id)!.nombre}, añadida`); ensena(n) }, []) // eslint-disable-line

  if (mira) vista.current = mira
  const Q = vista.current && T.get(vista.current.id), M = Q && px({ x: 0, y: 0, ...Q.tallas[vista.current!.t]! }), elige = !!mira && seElige(mira.id), pon = (config?: ConfigGrafica) => anadir(vista.current!.id, vista.current!.t, config)
  const hueco = tira && !tira.fuera ? px(sitio.get(tira.id)!) : null, alto = altoDe(S) * pasoY - JUNTA, orden = tira?.nueva ? [...p.L, { id: tira.id, t: tira.t }] : p.L
  const propia = (c: ConfigGrafica) => <div className="tj cr-tj" style={{ height: 300 }}><div className="tj-c" style={{ width: '100%', height: 300 }}>{T.get('grafica')?.pinta({ w: 420, h: 300, t: 0, config: c })}</div></div>
  return <><div ref={ref} className="panel-e" data-edita={editando} style={{ height: alto + (editando ? 280 : 0), ['--col' as string]: `${pasoX}px`, ['--fil' as string]: `${pasoY}px` }}>
    {editando && <svg className="panel-r" width={ancho} height={Math.max(alto, (altoDe(S) + 3) * pasoY)} aria-hidden><defs><pattern id="celdas" width={pasoX} height={pasoY} patternUnits="userSpaceOnUse"><rect width={Math.max(1, col)} height={fila} rx="8" fill="currentColor" /></pattern></defs><rect width="100%" height="100%" fill="url(#celdas)" /></svg>}
    {hueco && <span className="tj-h" style={{ transform: `translate(${hueco.x}px, ${hueco.y}px)`, width: hueco.w, height: hueco.h }} />}
    {orden.map((q, i) => { const s = sitio.get(q.id), t = tira?.id === q.id ? tira.t : q.t, mia = tira?.id === q.id, g = gesto.current, z = s ? px(s) : px({ x: 0, y: 0, ...T.get(q.id)!.tallas[t]! }), r = ref.current?.getBoundingClientRect()
      return <Caja key={q.id} q={T.get(q.id)!} t={t} {...z} suave={suave} editando={editando} lleva={mia ? tira!.que : null} orden={i + 1} total={orden.length} nace={mia && tira!.nueva && g && r ? { x: g.cx - r.left - g.ox, y: g.cy - r.top - g.oy } : null} apunta={apunta} coge={coge} tecla={tecla} quitar={quitar} talla={talla} ajustar={p.ajustar} opinar={p.E.oficina ? opinar : undefined} fija={p.E.oficina && !!p.E.cartas.find((k) => k.id === q.id)?.fija} /> })}
  </div>
    {createPortal(<AjustaGrafica config={(p.ajusta && T.get(p.ajusta)?.config) || null} cerrar={(c) => { if (c && p.ajusta) p.configurar(p.ajusta, c); p.ajustar(null) }} ancha pinta={propia} />, document.body)}
    {createPortal(<><Previa abierta={!!mira && !elige} cerrar={() => verla(null)} nombre={Q?.nombre ?? ''} icono={Q?.n ?? 'mas'} ancha W={M?.w ?? 600} poner={() => pon()} pinta={() => Q && M && <div className="tj cr-tj" style={{ height: M.h }}><div className="tj-c" style={{ width: M.w, height: M.h }}>{Q.pinta({ w: M.w, h: M.h, t: vista.current!.t })}</div></div>} />
      <AjustaGrafica config={elige ? GRAFICA : null} nueva cerrar={(c, hecho) => (hecho ? pon(c ?? GRAFICA) : verla(null))} ancha pinta={propia} /></>, document.body)}
    {p.E.oficina && <OpcionesCarta E={p.E} id={opina} cerrar={() => opinar(null)} ancha />}
    {editando && <><p id="tj-ayuda" className="oculto">Flechas para moverla, más y menos para cambiar la talla, suprimir para quitarla, control Z para deshacer.</p><span className="oculto" role="status">{dicho}</span><Galeria p={p} saca={saca} mirar={(id, t) => verla({ id, t })} anadir={(id, t) => (seElige(id) ? verla({ id, t }) : anadir(id, t))} soltar={!!tira && !tira.nueva && tira.que === 'mueve'} encima={!!tira?.fuera} pasoX={pasoX} pasoY={pasoY} /></>}</>
}
/** Lo que la barra de arriba necesita saber para mandar, sea un tablero o una página. */
export interface Mandos { editando: boolean; editar: (v: boolean) => void; puedeAtras: boolean; puedeAlante: boolean; deshacer: () => void; rehacer: () => void; deFabrica: boolean; original: () => void; /** Se añade desde un cajón, y no desde la bandeja de abajo. */ abreGaleria?: ((v: boolean) => void) | undefined; libres: readonly unknown[] }
/** Los mandos de «Personalizar», en el sitio del buscador. */
export function BarraPanel({ p }: { p: Mandos }): ReactNode {
  return <div className="panel-b"><BotonIcono n="deshacer" nombre="Deshacer (Ctrl Z)" disabled={!p.puedeAtras} onClick={p.deshacer} /><BotonIcono n="rehacer" nombre="Rehacer (Ctrl Mayús Z)" disabled={!p.puedeAlante} onClick={p.rehacer} />{p.abreGaleria && <button type="button" className="bt tono" disabled={!p.libres.length} onClick={() => p.abreGaleria!(true)}><Icono n="mas" t={20} />Añadir</button>}<button type="button" className="bt tono" disabled={p.deFabrica} onClick={p.original}>Original</button><button type="button" className="bt en-sol" onClick={() => p.editar(false)}><Icono n="hecho" t={20} />Listo</button></div>
}
