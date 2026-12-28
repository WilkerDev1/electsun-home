import { animate, AnimatePresence, motion, useIsPresent, useMotionValue, useTransform, type AnimationPlaybackControls } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as PE, type ReactNode, type RefObject } from 'react'
import { muelles } from '../../tokens'
import { quieto } from '../movimiento'
import { alCambiarBordes, bordes } from '../nativo/bordes.ts'
import { tacto } from '../nativo/tacto.ts'
import { loDeEncima, useAtras, type Pieza } from './atras.ts'
import { destino, paradasDe, type Paradas } from './paradas.ts'

/** Cuántas cosas tienen quieta la página: al cerrar una, sigue quieta por las que quedan debajo. */
let quietas = 0
/** Mientras hay algo encima de la página: el foco no se escapa, Escape y el botón Atrás del teléfono cierran, y lo de detrás no se desplaza. */
export function useAtrapa(abierta: boolean, ref: RefObject<HTMLElement | null>, cerrar: () => void, que: Pieza['que'] = 'todo') {
  const cierra = useRef(cerrar), sigue = useIsPresent(); cierra.current = cerrar; useAtras(abierta && sigue, cerrar, { nodo: ref, que })
  useEffect(() => {
    if (!abierta) return
    const antes = document.activeElement as HTMLElement | null, tecla = (e: globalThis.KeyboardEvent) => { /* Con una encima de otra, la tecla es de la de encima. */ const alto = loDeEncima()?.pieza; if (alto && !alto.queda && alto.nodo !== ref) return; if (e.key === 'Escape') { e.stopPropagation(); cierra.current() } if (e.key === 'Tab') { const f = [...(ref.current?.querySelectorAll<HTMLElement>('button, input, textarea, a[href], [tabindex="0"]') ?? [])].filter((x) => x.offsetParent !== null || x instanceof SVGElement); if (!f.length) return; const [a, z] = [f[0]!, f.at(-1)!]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus() } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus() } } }
    document.addEventListener('keydown', tecla, true); quietas++; document.documentElement.style.overflow = 'hidden'; requestAnimationFrame(() => ref.current?.focus({ preventScroll: true }))
    return () => { document.removeEventListener('keydown', tecla, true); if (!--quietas) document.documentElement.style.overflow = ''; antes?.focus?.({ preventScroll: true }) }
  }, [abierta]) // eslint-disable-line -- solo al abrir y al cerrar: si dependiera de `cerrar`, cada redibujo le quitaría el foco a lo que se está usando
}
interface Props {
  abierta: boolean; cerrar: () => void; nombre: string; children: ReactNode; clase?: string
  /** La que vive en una pantalla sin taparla: no lleva velo ni atrapa el foco, y bajada enseña `cabeza` en vez de irse. */
  fija?: { cabeza: ReactNode; asoma: number; /** Hasta dónde sube: lo que hay arriba de la pantalla se queda a la vista. */ techo: number }
  /** Cuánto se ve a media altura (o entera, si no hay media): para centrar lo de detrás en lo que queda libre. */
  alMedir?: (px: number) => void
  /** Las que son para llenar abren enteras; la media altura sigue ahí al bajarlas. */
  entera?: boolean
}
/** Una hoja que sube desde abajo. Se tira de ella desde cualquier parte: a media altura el dedo la abre antes de desplazar lo que lleva, y en lo alto la baja. Si todo cabe, ni crece ni enseña asa. */
export function Hoja(p: Props) { return p.fija ? <Cuerpo {...p} /> : <AnimatePresence>{p.abierta && <Cuerpo key="hoja" {...p} />}</AnimatePresence> }

type Mano = { x: number; y: number; t: number; y0: number; s0: number; asa: boolean; mia: boolean; pasos: [number, number][]; sobra: number }
/** Lo que se desplaza por dentro entre donde se tocó y la hoja: si algo no está arriba del todo, tirar hacia abajo es suyo. */
const arriba = (n: Element | null, hasta: Element) => { for (let e = n; e && e !== hasta.parentElement; e = e.parentElement) if (e.scrollTop > 0 && e.scrollHeight > e.clientHeight + 1) return false; return true }
/** Lo que ya tiene su propio gesto (un plano, una firma, un asa de ordenar) no mueve la hoja. */
const suyo = (n: Element | null, hasta: Element) => { for (let e = n; e && e !== hasta; e = e.parentElement) if (e.matches('input[type=range], [data-propio]') || getComputedStyle(e).touchAction === 'none') return true; return false }

function Cuerpo({ abierta, cerrar, nombre, children, clase = '', fija, alMedir, entera: deUna = false }: Props) {
  const caja = useRef<HTMLDivElement>(null), pasa = useRef<HTMLDivElement>(null), dentro = useRef<HTMLDivElement>(null), asa = useRef<HTMLDivElement>(null)
  const [P, medir] = useState<Paradas>({ alto: 0, media: null, baja: 0 }), [entera, abrir] = useState(false), y = useMotionValue(4000), r = useRef({ P, entera, mano: null as Mano | null, va: null as AnimationPlaybackControls | null, mide: false, fuera: false }), sigue = useIsPresent(), lleno = !fija || abierta
  r.current.P = P; r.current.entera = entera; const cierra = useRef(cerrar); cierra.current = cerrar
  useAtrapa(!fija && abierta, caja, cerrar, 'hoja'); useAtras(!!fija && abierta, cerrar, { nodo: caja, que: 'hoja', queda: true })
  const lleva = (a: number, v = 0) => { const s = r.current; if (s.fuera) return; s.va?.stop(); if (quieto()) { y.set(a); return } s.va = animate(y, a, { type: 'spring', stiffness: 380, damping: 36, velocity: v }) }
  // Al irse manda la despedida: si se cierra mientras aún subía, el muelle de subir la dejaba puesta y sin poder cerrarse.
  useLayoutEffect(() => { r.current.fuera = !sigue; if (!sigue) r.current.va?.stop() }, [sigue])
  /** A qué altura se queda. Cerrarla es cosa de quien la abrió. */
  const ve = (a: number, v = 0) => { const { P } = r.current; if (a >= P.baja && P.baja > 0) { if (fija) lleva(P.baja, v); cierra.current(); return } const sube = a < 1 && P.media !== null; if (!sube && pasa.current) pasa.current.scrollTo({ top: 0, behavior: quieto() ? 'auto' : 'smooth' }); abrir(sube); lleva(a, v) }
  // Mide lo que lleva. Si cambia, lo que se ve no salta: crece o se encoge desde donde está.
  useLayoutEffect(() => {
    const mide = () => {
      if (!dentro.current || !asa.current) return
      const s = r.current, antes = s.P, n = paradasDe({ pantalla: innerHeight - bordes().teclado, contenido: dentro.current.offsetHeight + asa.current.offsetHeight, asoma: lleno ? fija?.asoma : undefined, techo: fija?.techo })
      if (n.alto === antes.alto && n.media === antes.media && n.baja === antes.baja && s.mide) return
      const visto = s.mide ? antes.alto - y.get() : fija?.asoma ?? 0; s.P = n; medir(n); y.set(n.alto - visto)
      if (!s.mide || n.media === null) { s.entera = !s.mide && deUna && n.media !== null; abrir(s.entera) }
      // La que abre entera sigue entera si lo que lleva crece: si no, el botón que acaba de salir quedaba debajo de la pantalla.
      else if (deUna && antes.media === null) { s.entera = true; abrir(true) } s.mide = true
      if (!s.mano) lleva(s.entera ? 0 : n.media ?? 0)
      alMedir?.(n.alto - (n.media ?? 0))
    }
    r.current.mide = r.current.mide && !!fija; mide()
    const o = new ResizeObserver(mide); o.observe(dentro.current!); o.observe(asa.current!); addEventListener('resize', mide); const suelta = alCambiarBordes(mide)
    return () => { o.disconnect(); suelta(); removeEventListener('resize', mide) }
  }, [lleno]) // eslint-disable-line
  // Con otra cosa dentro, empieza de nuevo a media altura.
  useEffect(() => { if (fija && !abierta) abrir(false) }, [abierta]) // eslint-disable-line
  const toma = (x: number, Y: number, t: number, enAsa: boolean) => { r.current.mano = { x, y: Y, t, y0: y.get(), s0: pasa.current?.scrollTop ?? 0, asa: enAsa, mia: false, pasos: [[t, Y]], sobra: 0 } }
  const mueve = (Y: number, t: number) => { const s = r.current, m = s.mano!, q = m.y0 + Y - m.y, c = pasa.current; s.va?.stop(); m.pasos.push([t, Y]); if (m.pasos.length > 6) m.pasos.shift()
    // Lo que sobra al llegar arriba sigue siendo del dedo: desplaza lo que lleva, sin soltar.
    m.sobra = q < 0 && !m.asa && c && c.scrollHeight > c.clientHeight + 1 ? -q : 0; if (m.sobra) c!.scrollTop = m.s0 + m.sobra
    y.set(q >= 0 ? Math.min(q, s.P.baja) : m.sobra ? 0 : -Math.min(26, -q * 0.12)) }
  const suelta = () => { const s = r.current, m = s.mano; s.mano = null; if (!m?.mia) return false; const [a, b] = [m.pasos[0]!, m.pasos.at(-1)!], v = b[0] > a[0] && performance.now() - b[0] < 90 ? ((b[1] - a[1]) / (b[0] - a[0])) * 1000 : 0, c = pasa.current
    if (m.sobra) { abrir(true); y.set(0); if (c && v < -80 && !quieto()) s.va = animate(c.scrollTop, c.scrollTop - v * 0.32, { type: 'tween', ease: [0.16, 1, 0.3, 1], duration: 0.7, onUpdate: (z) => { c.scrollTop = z } }) } else { const a = destino(y.get(), v, s.P); if (Math.abs(a - m.y0) > 4) tacto('umbral'); ve(a, v) } return true }
  // Con el dedo. `touchmove` sin `passive`: es la única forma de decidir, antes que el navegador, si el gesto mueve la hoja o lo que lleva.
  useEffect(() => {
    const n = caja.current!, s = r.current
    const baja = (e: TouchEvent) => { if (e.touches.length > 1) { suelta(); return } const t = e.touches[0]!, el = e.target as Element, enAsa = !!asa.current?.contains(el); if (!lleno || (!enAsa && suyo(el, n))) { s.mano = null; return } s.va?.stop(); toma(t.clientX, t.clientY, e.timeStamp, enAsa) }
    const anda = (e: TouchEvent) => { const m = s.mano; if (!m) return; if (e.touches.length > 1) { suelta(); return } const t = e.touches[0]!, dx = t.clientX - m.x, dy = t.clientY - m.y
      if (!m.mia) { if (Math.abs(dx) + Math.abs(dy) < 3) return; const mia = Math.abs(dy) >= Math.abs(dx) && (m.asa || y.get() > 1 || (dy > 0 && arriba(e.target as Element, pasa.current!))); if (!mia) { s.mano = null; return } m.mia = true; m.y = t.clientY; m.y0 = y.get(); m.s0 = pasa.current?.scrollTop ?? 0 }
      if (e.cancelable) e.preventDefault(); mueve(t.clientY, e.timeStamp) }
    const sube = () => { if (s.mano && !s.mano.mia) { const { P } = s, a = y.get(); s.mano = null; if (Math.abs(a - (P.media ?? 0)) > 1 && a > 1) lleva(s.entera ? 0 : P.media ?? 0) } else suelta() }
    const rueda = (e: WheelEvent) => { if (e.ctrlKey || e.deltaY <= 0 || y.get() < 1 || s.P.media === null || !lleno) return; e.preventDefault(); if (!s.entera) ve(0) }
    const foco = (e: FocusEvent) => { if (e.target !== n && s.P.media !== null && !s.entera && lleno && (e.target as Element).getBoundingClientRect().bottom > innerHeight - bordes().teclado - 8) ve(0) }
    n.addEventListener('touchstart', baja, { passive: true }); n.addEventListener('touchmove', anda, { passive: false }); n.addEventListener('touchend', sube); n.addEventListener('touchcancel', sube); n.addEventListener('wheel', rueda, { passive: false }); n.addEventListener('focusin', foco)
    return () => { n.removeEventListener('touchstart', baja); n.removeEventListener('touchmove', anda); n.removeEventListener('touchend', sube); n.removeEventListener('touchcancel', sube); n.removeEventListener('wheel', rueda); n.removeEventListener('focusin', foco) }
  }, [lleno]) // eslint-disable-line
  // Con el ratón, del asa.
  const arrastro = useRef(false), raton = { onPointerDown: (e: PE) => { if (e.pointerType === 'touch' || e.button || !lleno) return; arrastro.current = false; r.current.va?.stop(); toma(e.clientX, e.clientY, e.timeStamp, true) }, onPointerMove: (e: PE) => { const m = r.current.mano; if (!m || e.pointerType === 'touch') return; if (!m.mia) { if (Math.abs(e.clientY - m.y) < 4) return; m.mia = arrastro.current = true; e.currentTarget.setPointerCapture(e.pointerId) } mueve(e.clientY, e.timeStamp) }, onPointerUp: (e: PE) => { if (e.pointerType !== 'touch') suelta() }, onPointerCancel: (e: PE) => { if (e.pointerType !== 'touch') suelta() } }
  const alterna = () => { if (arrastro.current) { arrastro.current = false; return } ve(entera ? P.media! : 0) }, tecla = (e: KeyboardEvent) => { const d = e.key === 'ArrowUp' ? 0 : e.key === 'ArrowDown' ? (entera ? P.media! : P.baja) : null; if (d !== null) { e.preventDefault(); ve(d) } }
  // La fila de acción se queda a la vista aunque la hoja esté a media altura: el pie sube lo que la hoja está bajada.
  const pie = useTransform(y, (a) => `${-Math.max(0, Math.min(a, P.media ?? 0))}px`)
  const velo = useTransform(y, (a) => Math.max(0, Math.min(1, (P.alto - a) / Math.max(1, P.alto - (P.media ?? 0))))), sube = P.media !== null
  const hoja = <motion.div ref={caja} role={fija ? undefined : 'dialog'} aria-modal={fija ? undefined : true} aria-label={fija && !abierta ? undefined : nombre} tabIndex={-1} className={`capa-abajo hj ${fija ? 'fija' : ''} ${clase}`} data-altura={!lleno ? 'asoma' : !sube ? 'justa' : entera ? 'entera' : 'media'} style={{ y, height: P.alto || undefined, ['--pie' as string]: pie }} exit={fija ? undefined : quieto() ? { opacity: 0, transition: { duration: 0 } } : { y: P.alto, transition: { type: 'spring', ...muelles.efecto.lento } }}>
    <div ref={asa} className="hj-a" {...raton}>{sube ? <button type="button" className="hj-b" aria-label={entera ? 'Bajar a media altura' : 'Ver entera'} aria-expanded={entera} onClick={alterna} onKeyDown={tecla}><i /></button> : lleno && <span className="hj-s" />}</div>
    <div ref={pasa} className="hj-c" data-corre={!sube || entera}><div ref={dentro} className="hj-d">{fija && !abierta ? fija.cabeza : children}</div></div></motion.div>
  return fija ? hoja : <div className="sobre"><motion.div className="velo" style={{ opacity: velo }} onClick={cerrar} />{hoja}</div>
}
