/**
 * Una página hecha de tarjetas, una debajo de otra (en la computadora, dos por fila donde caben): el inicio del teléfono, la ficha
 * de un sistema, y Energía y Equipos del cliente. Lo recogido es una fila con su dato que se abre en su sitio. Al personalizar,
 * las mismas tarjetas se encogen para poder llevarlas: se empieza manteniendo una pulsada o con «Personalizar».
 */
import { tarjetaDe } from '@electsun/vistas'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as Puntero} from 'react'
import { createPortal, flushSync } from 'react-dom'
import { usarQuieto } from '../contexto'
import { Icono } from '../iconos'
import { quieto, useAncho, useMedia } from '../movimiento'
import { tacto } from '../nativo/tacto.ts'
import { BotonIcono } from '../ui/base'
import { mirando, negar } from '../ui/mirar.ts'
import { AjustaGrafica } from './Ajusta'
import { empuje, enFilas, enTramos, porColumnas, puestoEn } from './filas.ts'
import { OpcionesCarta } from './DeOficina'
import { GaleriaHoja } from './GaleriaHoja'
import { iconoDe, midio, Muestra, Perezosa, type Piezas } from './piezas'
import type { Carta, Editor } from './useEditor'

/** Cuánto hay que mantenerla pulsada. Menos se confunde con tocar; más parece que no responde. */
const PULSA = 450, /** Lo que puede temblar el dedo sin que sea otra cosa. */ TIEMBLA = 9, JUNTA = 8
/** Lo que ya hace algo al mantenerlo pulsado o al arrastrarlo: ahí no se empieza a personalizar. */
const SUYO = '[role=slider], [data-propio], input, textarea, select, a, video, .copia, .leaflet-container, .maplibregl-map, canvas, .desliza'
interface Cogida { id: string; pid: number; x: number; y: number }

export function Corrida({ E, piezas, donde, primeras = 2 }: { E: Editor; piezas: Piezas; /** De qué se está editando, dicho en la barra: «En todos los sistemas». */ donde?: string; /** Cuántas se pintan sin esperar. */ primeras?: number }) {
  const { ancha } = usarQuieto(), caja = useRef<HTMLDivElement>(null), [cogida, coger] = useState<Cogida | null>(null), vivo = useRef(E); vivo.current = E
  const personaliza = useCallback((c?: Cogida) => {
    if (mirando && !vivo.current.oficina) return negar()
    const y0 = caja.current?.getBoundingClientRect().top ?? 0
    flushSync(() => { coger(c ?? null); vivo.current.editar(true) })
    if (!c) { if (y0 < 0 || y0 > innerHeight * 0.6) scrollBy(0, (caja.current?.getBoundingClientRect().top ?? 0) - 96); return }
    // La que se cogió queda bajo el dedo: al encogerse, la página se corre lo que haga falta.
    const n = caja.current?.querySelector(`[data-ficha="${c.id}"]`)?.getBoundingClientRect(); if (n) scrollBy(0, n.top + 24 - c.y)
  }, [])
  useEffect(() => { const f = () => personaliza(); addEventListener('personalizar', f); return () => removeEventListener('personalizar', f) }, [personaliza])
  // La oficina entra ya colocando: se le ponen delante, que en el teléfono están debajo de la casa.
  const deOficina = !!E.oficina && E.editando
  useEffect(() => { if (!deOficina) return; const y = caja.current?.getBoundingClientRect().top ?? 0; if (y > innerHeight * 0.5) scrollBy(0, y - 150) }, [deOficina])
  usePulsada(caja, !E.editando && (!mirando || E.oficina), (id, e) => { tacto('largo'); personaliza({ id, pid: e.pointerId, x: e.clientX, y: e.clientY }) })
  return <div ref={caja} className="cr" data-edita={E.editando}>
    {E.editando ? <Mesa E={E} piezas={piezas} cogida={cogida} ancha={ancha} donde={donde} /> : <><Ver E={E} piezas={piezas} primeras={primeras} />{!ancha && !mirando && <button type="button" className="bt tono or-pie" onClick={() => personaliza()}><Icono n="personalizar" t={20} />Personalizar</button>}</>}
  </div>
}
/** Mantener pulsada una tarjeta. Con dos dedos, si el dedo se mueve o si lo de debajo ya tiene su gesto, no. */
function usePulsada(caja: React.RefObject<HTMLElement | null>, activa: boolean, al: (id: string, e: PointerEvent) => void) {
  const hace = useRef(al); hace.current = al
  useEffect(() => {
    const n = caja.current; if (!n || !activa) return
    let t = 0, p: { x: number; y: number; id: number } | null = null, blanco: EventTarget | null = null, va = false
    const deja = () => { clearTimeout(t); p = null }
    const baja = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return
      if (!e.isPrimary) return deja()
      const q = e.target as Element, s = q.closest<HTMLElement>('[data-carta]'); if (!s || q.closest(SUYO)) return
      p = { x: e.clientX, y: e.clientY, id: e.pointerId }; blanco = q
      t = window.setTimeout(() => { if (!p) return; va = true; frena(blanco); document.documentElement.classList.add('tirando'); getSelection()?.removeAllRanges(); hace.current(s.dataset.carta!, e); p = null }, PULSA)
    }
    const mueve = (e: PointerEvent) => { if (p && e.pointerId === p.id && Math.hypot(e.clientX - p.x, e.clientY - p.y) > TIEMBLA) deja() }
    // Mientras se espera, la página es libre de desplazarse: el toque solo se queda cuando ya se cogió. Hay que escucharlo desde el principio o el navegador no pregunta.
    const toque = (e: TouchEvent) => { if (e.touches.length > 1) deja(); if (va) e.preventDefault() }
    const menu = (e: Event) => { if (p || va) e.preventDefault() }
    n.addEventListener('pointerdown', baja); n.addEventListener('touchmove', toque, { passive: false }); n.addEventListener('contextmenu', menu)
    for (const k of ['pointermove'] as const) addEventListener(k, mueve, { passive: true }); addEventListener('pointerup', deja); addEventListener('pointercancel', deja); addEventListener('scroll', deja, { passive: true })
    return () => { deja(); n.removeEventListener('pointerdown', baja); n.removeEventListener('touchmove', toque); n.removeEventListener('contextmenu', menu); removeEventListener('pointermove', mueve); removeEventListener('pointerup', deja); removeEventListener('pointercancel', deja); removeEventListener('scroll', deja) }
  }, [activa]) // eslint-disable-line
}
/** Lo que se tocó desaparece al encogerse, pero sus toques le siguen llegando a él: ahí es donde hay que decir que no se desplace. */
function frena(q: EventTarget | null) {
  const no = (e: Event) => { if (e.cancelable) e.preventDefault() }, fin = () => { for (const k of ['touchmove', 'contextmenu'] as const) q?.removeEventListener(k, no); for (const k of ['touchend', 'touchcancel'] as const) q?.removeEventListener(k, fin); document.documentElement.classList.remove('tirando') }
  q?.addEventListener('touchmove', no, { passive: false }); q?.addEventListener('contextmenu', no); q?.addEventListener('touchend', fin); q?.addEventListener('touchcancel', fin)
}

// ── Lo de todos los días ──
function Ver({ E, piezas, primeras }: { E: Editor; piezas: Piezas; primeras: number }) {
  const { ancha, avisar } = usarQuieto(), [abiertas, abrir] = useState<ReadonlySet<string>>(new Set()), [hasta, llegar] = useState(primeras), /** Una que no está puesta y a la que se saltó: sale al final, sin guardarse. */ [asoma, asomar] = useState<string | null>(null)
  const C: Pick<Carta, 'id' | 'tarjeta' | 'config' | 'recogida' | 'nueva' | 'fija' | 'quitable'>[] = E.cartas.filter((q) => piezas[q.tarjeta] && !piezas[q.tarjeta]!.sin); if (asoma && !C.some((q) => q.id === asoma)) C.push({ id: asoma, tarjeta: asoma, recogida: false, nueva: false, fija: false, quitable: true })
  const T = enTramos(C, (q) => q.recogida && !!piezas[q.tarjeta]), W = useMemo(() => enFilas(C.filter((q) => !q.recogida).map((q) => ({ id: q.id, w: piezas[q.tarjeta]?.w ?? 12 }))), [C.map((q) => `${q.id}${q.recogida}${piezas[q.tarjeta]?.w}`).join()]) // eslint-disable-line
  const vivo = useRef({ C, piezas }); vivo.current = { C, piezas }
  useEffect(() => {
    const f = (e: Event) => { const id = (e as CustomEvent<string>).detail, { C, piezas } = vivo.current, i = C.findIndex((q) => q.id === id)
      if (!piezas[id]) return
      // Antes de llegar: lo de arriba ya pintado y ella abierta, para que no se mueva al alcanzarla.
      flushSync(() => { if (i < 0) asomar(id); else if (C[i]!.recogida) abrir((A) => new Set(A).add(id)); llegar((n) => Math.max(n, (i < 0 ? C.length : i) + 1)) }) }
    addEventListener('seccion', f); return () => removeEventListener('seccion', f)
  }, [])
  const alterna = (id: string) => abrir((A) => { const n = new Set(A); if (!n.delete(id)) n.add(id); return n }), orden = new Map(C.map((q, i) => [q.id, i])), clave = (id: string) => `${E.vista}|${E.forma}|${id}`
  const sube = (q: { id: string }) => { E.arriba(q.id); avisar(`${E.nombre(q.id)}, arriba en ${/^sistema/.test(E.vista) ? 'todos los sistemas' : 'esta página'}`, E.deshacer); requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(`sec-${q.id}`)?.scrollIntoView({ behavior: quieto() ? 'auto' : 'smooth', block: 'start' }))) }
  const dentro = (q: (typeof C)[number]) => <Perezosa clave={clave(q.id)} alto={piezas[q.tarjeta]!.alto} ya={orden.get(q.id)! < hasta}>{() => piezas[q.tarjeta]!.ve({ id: q.id, config: q.config })}</Perezosa>
  const tableta = useMedia('(min-width: 720px)') && !ancha, carta = new Map(C.map((q) => [q.id, q]))
  const base = C.filter((q) => tarjetaDe(q.id)?.imprescindible).length
  const una = (q: (typeof C)[number]) => { const p = piezas[q.tarjeta]!; return <section key={q.id} id={`sec-${q.id}`} className="sec" data-carta={q.id} aria-label={E.nombre(q.id)} style={ancha ? { gridColumn: `span ${W.get(q.id) ?? 12}` } : undefined}>
    {p.titulo && <div className="sec-c"><h2 className="titular sec-t">{E.nombre(q.id)}</h2>{!mirando && orden.get(q.id)! > base && <BotonIcono n="chincheta" nombre={`Subir ${E.nombre(q.id)}`} chico className="chin" onClick={() => sube(q)} />}</div>}{q.nueva && <em className="cr-n suelta">Nueva</em>}{dentro(q)}</section> }
  return <>{T.map((g) => (g.recogidas
    ? <div className="cr-r" key={`r${g.de[0]!.id}`}>{g.de.map((q) => { const p = piezas[q.tarjeta]!, si = abiertas.has(q.id); return <section key={q.id} id={`sec-${q.id}`} className="sec cr-f" data-carta={q.id} data-abierta={si} aria-label={E.nombre(q.id)}>
      <button type="button" className="cr-fb" aria-expanded={si} onClick={() => alterna(q.id)}><Icono n={iconoDe(q.tarjeta)} t={22} /><b>{E.nombre(q.id)}</b>{q.nueva && <em className="cr-n">Nueva</em>}<span className="cr-d">{!si && p.dato?.()}</span><Icono n="abajo" t={20} className="cr-ab" /></button>
      {si && <div className="cr-fc">{p.ve({ id: q.id, config: q.config })}</div>}</section> })}</div>
    : <div className="cr-a" key={`a${g.de[0]!.id}`}>{!tableta ? g.de.map(una) : porColumnas(g.de.map((q) => ({ id: q.id, w: piezas[q.tarjeta]?.w ?? 12, alto: midio(clave(q.id), piezas[q.tarjeta]?.alto) }))).map((f) => ('ancha' in f ? una(carta.get(f.ancha)!) : <div className="cr-2" key={f.a[0]}>{[f.a, f.b].map((L, i) => <div key={i}>{L.map((id) => una(carta.get(id)!))}</div>)}</div>))}</div>))}</>
}

// ── Personalizar ──
const ALTO = { fila: 112, ancha: 196 }, /** En el teléfono, la tarjeta entera en pequeño, a la izquierda. */ MINI = { h: 96 }
/** Las tarjetas encogidas, todas del mismo alto: se llevan con el asa o con las flechas, y las demás se apartan. */
function Mesa({ E, piezas, cogida, ancha, donde }: { E: Editor; piezas: Piezas; cogida: Cogida | null; ancha: boolean; donde?: string | undefined }) {
  const { avisar } = usarQuieto(), [ref, { w }] = useAncho<HTMLDivElement>(ancha ? 1100 : 360), cols = w >= 980 ? 3 : w >= 640 ? 2 : 1, H = (cols === 1 ? ALTO.fila : ALTO.ancha) + JUNTA, A = (w + JUNTA) / cols, C = E.cartas, base = C.findIndex((q) => !tarjetaDe(q.id)?.imprescindible), suelo = base < 0 ? C.length : base
  const [lleva, llevar] = useState<{ id: string; i: number } | null>(null), gesto = useRef<{ id: string; pid: number; ox: number; oy: number; cx: number; cy: number; px: number; py: number; va: boolean; suelta: () => void } | null>(null), ficha = useRef<HTMLElement | null>(null), raf = useRef(0), [elegida, elegir] = useState<string | null>(null), [dicho, decir] = useState(''), [ajusta, ajustar] = useState<string | null>(null), [opina, opinar] = useState<string | null>(null)
  const O = lleva ? (() => { const r = C.filter((q) => q.id !== lleva.id); r.splice(lleva.i, 0, C.find((q) => q.id === lleva.id)!); return r })() : C, puesto = new Map(O.map((q, i) => [q.id, i])), sitio = (i: number) => ({ x: (i % cols) * A, y: Math.floor(i / cols) * H })
  const vivo = useRef({ E, C, A, H, cols, suelo, lleva }); vivo.current = { E, C, A, H, cols, suelo, lleva }
  const [listo, sueltas] = useState(false); useEffect(() => { const t = setTimeout(() => sueltas(true), 60); return () => clearTimeout(t) }, []) // al encogerse, cada una aparece en su sitio; solo después se mueven con suavidad

  const sigue = useCallback(() => {
    const g = gesto.current, z = ref.current, v = vivo.current; if (!g || !z || !ficha.current) return
    // Sin salirse por abajo: lo que se sale alarga la página, y correría sin fin.
    const r = z.getBoundingClientRect(), x = g.cx - r.left - g.ox, y = Math.min(g.cy - r.top - g.oy, r.height - v.H + 24); ficha.current.style.translate = `${x}px ${y}px`
    const i = puestoEn(x + v.A / 2, y + v.H / 2, v.A, v.H, v.cols, v.C.length, v.suelo)
    if (v.lleva?.i !== i || v.lleva.id !== g.id) { if (v.lleva && v.lleva.id === g.id) tacto('paso'); llevar({ id: g.id, i }) }
  }, []) // eslint-disable-line
  const agarra = useCallback((id: string, pid: number, x: number, y: number, ya: boolean) => {
    const n = ref.current?.querySelector<HTMLElement>(`[data-ficha="${id}"]`); if (!n || gesto.current) return
    const r = n.getBoundingClientRect(); ficha.current = n
    const rueda = () => { const g = gesto.current; if (!g) return; const k = empuje(g.cy, 64, innerHeight - 76), z = ref.current?.getBoundingClientRect(); if (z && (k < 0 ? z.top < 96 : k > 0 && z.bottom > innerHeight - 100)) { scrollBy(0, k); sigue() } raf.current = requestAnimationFrame(rueda) }
    const empieza = () => { document.documentElement.classList.add('tirando'); sigue(); raf.current = requestAnimationFrame(rueda) }
    const mueve = (e: PointerEvent) => { const g = gesto.current; if (!g) return; if (e.pointerId !== g.pid) return; g.cx = e.clientX; g.cy = e.clientY; if (!g.va) { if (Math.hypot(g.cx - g.px, g.cy - g.py) < 6) return; g.va = true; tacto('largo'); empieza() } sigue() }
    const acaba = (vale: boolean) => { const g = gesto.current, v = vivo.current; if (!g) return; g.suelta(); gesto.current = null; cancelAnimationFrame(raf.current); document.documentElement.classList.remove('tirando'); if (ficha.current) ficha.current.style.translate = ''; llevar(null)
      if (!g.va) return elegir((q) => (q === id ? null : id)); if (vale && v.lleva) { const antes = v.C.findIndex((q) => q.id === id); if (antes !== v.lleva.i) { v.E.mueve(id, v.lleva.i); decir(`${v.E.nombre(id)}, puesto ${v.lleva.i + 1} de ${v.C.length}`) } } }
    const arriba = (e: PointerEvent) => { if (e.pointerId === gesto.current?.pid) acaba(true) }, cancela = (e: PointerEvent) => { if (e.pointerId === gesto.current?.pid) acaba(false) }, esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); acaba(false) } }, /** Un segundo dedo la suelta donde estaba: quería otra cosa. */ otro = (e: PointerEvent) => { if (e.pointerId !== gesto.current?.pid) acaba(false) }
    addEventListener('pointermove', mueve); addEventListener('pointerup', arriba); addEventListener('pointercancel', cancela); addEventListener('keydown', esc, true); addEventListener('pointerdown', otro)
    gesto.current = { id, pid, ox: x - r.left, oy: y - r.top, cx: x, cy: y, px: x, py: y, va: ya, suelta: () => { removeEventListener('pointermove', mueve); removeEventListener('pointerup', arriba); removeEventListener('pointercancel', cancela); removeEventListener('keydown', esc, true); removeEventListener('pointerdown', otro) } }
    if (ya) empieza()
  }, [sigue]) // eslint-disable-line
  useEffect(() => { if (cogida && w > 0) agarra(cogida.id, cogida.pid, cogida.x, cogida.y, C.findIndex((q) => q.id === cogida.id) >= suelo); return () => { gesto.current?.suelta(); gesto.current = null; cancelAnimationFrame(raf.current); document.documentElement.classList.remove('tirando') } }, []) // eslint-disable-line

  const enfoca = (id: string) => requestAnimationFrame(() => { const n = ref.current?.querySelector<HTMLElement>(`[data-ficha="${id}"] .cr-asa`); n?.focus({ preventScroll: true }); n?.closest('[data-ficha]')?.scrollIntoView({ block: 'nearest', behavior: quieto() ? 'auto' : 'smooth' }) })
  const pasa = (id: string, i: number) => { const n = Math.max(suelo, Math.min(C.length - 1, i)), a = C.findIndex((q) => q.id === id); if (n === a) return decir('Ya está en el borde'); E.mueve(id, n); tacto('paso'); decir(`${E.nombre(id)}, puesto ${n + 1} de ${C.length}`); enfoca(id) }
  const quita = (q: Carta) => { const i = C.indexOf(q), sig = C[i + 1] ?? C[i - 1]; E.quitar(q.id); decir(`${E.nombre(q.id)}, quitada`); if (sig && document.activeElement?.closest(`[data-ficha="${q.id}"]`)) enfoca(sig.id) }
  const tecla = (q: Carta, e: KeyboardEvent) => {
    const i = C.indexOf(q), d = { ArrowUp: -cols, ArrowDown: cols, ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (d) { e.preventDefault(); return pasa(q.id, cols === 1 ? i + Math.sign(d) : i + d) }
    if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); return pasa(q.id, e.key === 'Home' ? suelo : C.length - 1) }
    if ((e.key === 'Delete' || e.key === 'Backspace') && q.quitable) { e.preventDefault(); quita(q) }
  }
  const anade = (tipo: string) => {
    // Entra donde se está mirando, no al final de la página.
    const r = ref.current!.getBoundingClientRect(), i = Math.min(C.length, Math.max(suelo, Math.round((innerHeight * 0.4 - r.top) / H) * cols)), id = E.anadir(tipo, i); E.abreGaleria(false); decir(`${E.nombre(id)}, añadida`); tacto('confirma'); if (tarjetaDe(id)?.config) ajustar(id); enfoca(id)
  }
  const nada = !C.some((q) => q.quitable)
  return <>
    <p className="cr-que">{donde && <span>{donde}</span>}{E.rechazo && <b role="alert">{E.rechazo}</b>}</p>
    <p id="cr-ayuda" className="oculto">Flechas para moverla, suprimir para quitarla, control Z para deshacer.</p><span className="oculto" role="status">{dicho}</span>
    <div ref={ref} className="cr-m" data-listo={listo} data-cols={cols} style={{ height: Math.ceil(C.length / cols) * H }}>{C.map((q) => { const p = piezas[q.tarjeta], z = sitio(puesto.get(q.id)!), mia = lleva?.id === q.id, quieta = !!tarjetaDe(q.id)?.imprescindible, t = E.nombre(q.id), graf = q.config, mudo = !p || q.recogida || p.sinMuestra || !!p.sin, dice = p?.sin || (q.recogida ? p?.dato?.() ?? 'Recogida' : null)
      const asa = quieta ? <span className="cr-asa fijo"><Icono n="candado" t={20} /></span> : <button type="button" className="cr-asa" aria-roledescription="tarjeta que se mueve" aria-describedby="cr-ayuda" aria-label={`Mover ${t}, ${puesto.get(q.id)! + 1} de ${C.length}`} onPointerDown={(e: Puntero) => { if (e.button || !e.isPrimary) return; agarra(q.id, e.pointerId, e.clientX, e.clientY, false) }} onClick={(e) => { if (e.detail === 0) elegir(elegida === q.id ? null : q.id) }} onKeyDown={(e) => tecla(q, e)}><Icono n="asa" t={22} /></button>
      const nombre = <span className="cr-tn"><b>{t}</b>{(!q.quitable || (E.oficina && q.fija)) && <small>{!quieta && <Icono n="candado" t={13} />}{quieta ? 'Siempre a la vista' : E.oficina ? 'Fija' : 'La dejó puesta Electsun'}</small>}{q.nueva && <em className="cr-n">Nueva</em>}</span>
      const botones = elegida === q.id && !quieta ? <><BotonIcono n="arriba" nombre={`Subir ${t}`} chico claro disabled={puesto.get(q.id)! <= suelo} onClick={() => pasa(q.id, C.indexOf(q) - 1)} /><BotonIcono n="abajo" nombre={`Bajar ${t}`} chico claro disabled={puesto.get(q.id) === C.length - 1} onClick={() => pasa(q.id, C.indexOf(q) + 1)} /><BotonIcono n="hecho" nombre="Dejarla aquí" chico claro onClick={() => elegir(null)} /></>
            : <>{graf && <BotonIcono n="ajustes" nombre={`Cambiar ${t}`} chico claro onClick={() => ajustar(q.id)} />}{!quieta && <>{E.oficina ? <BotonIcono n="puntos" nombre={`Opciones de ${t}`} chico claro onClick={() => opinar(q.id)} /> : <BotonIcono n={q.recogida ? 'ampliar' : 'menos'} nombre={q.recogida ? `Abrir ${t}` : `Recoger ${t}`} chico claro onClick={() => { E.recoger(q.id, !q.recogida); decir(`${t}, ${q.recogida ? 'abierta' : 'recogida'}`) }} />}{q.quitable && <BotonIcono n="cerrar" nombre={`Quitar ${t}`} chico claro onClick={() => quita(q)} />}</>}</>
      return <article key={q.id} data-ficha={q.id} data-puesto={puesto.get(q.id)} className="cr-t" data-lleva={mia} data-recogida={q.recogida} data-elegida={elegida === q.id} aria-label={t} style={{ width: A - JUNTA, height: H - JUNTA, ...(!mia && { translate: `${z.x}px ${z.y}px` }) }}>
        {cols === 1 ? <>{asa}{mudo ? <span className="cr-i" aria-hidden><Icono n={iconoDe(q.tarjeta)} t={30} /></span> : <Muestra W={w} h={MINI.h}>{() => p.ve({ id: q.id, config: q.config })}</Muestra>}<div className="cr-l">{nombre}{dice && <span className="cr-tr">{dice}</span>}<span>{botones}</span></div></>
          : <><header>{asa}{nombre}{botones}</header>{mudo ? <span className="cr-tr">{dice}</span> : <Muestra W={Math.max(380, (w * (p.w ?? 12)) / 12)} h={H - JUNTA - 56}>{() => p.ve({ id: q.id, config: q.config })}</Muestra>}</>}</article> })}</div>
    {nada && <p className="cr-que">Añade una tarjeta para empezar</p>}
    {!ancha && createPortal(<div className="cr-barra" role="toolbar" aria-label="Personalizar"><BotonIcono n="deshacer" nombre="Deshacer" disabled={!E.puedeAtras} onClick={E.deshacer} /><button type="button" className="bt chico tono" disabled={E.deFabrica} onClick={() => { E.original(); avisar('Como venía', E.deshacer) }}>Original</button><button type="button" className="bt chico tono" disabled={!E.libres.length} onClick={() => E.abreGaleria(true)}><Icono n="mas" t={18} />Añadir</button><button type="button" className="bt chico en-sol" onClick={() => E.editar(false)}>{E.oficina ? 'Ver' : 'Listo'}</button></div>, document.body)}
    {E.oficina && <OpcionesCarta E={E} id={opina} cerrar={() => opinar(null)} ancha={ancha} />}
    {createPortal(<GaleriaHoja E={E} piezas={piezas} ancha={ancha} anadir={anade} />, document.body)}
    {createPortal(<AjustaGrafica config={C.find((q) => q.id === ajusta)?.config ?? null} cerrar={(c) => { if (c && ajusta) E.configurar(ajusta, c); ajustar(null) }} ancha={ancha} pinta={(c) => piezas['grafica']?.ve({ id: 'grafica:muestra', config: c })} />, document.body)}
  </>
}
