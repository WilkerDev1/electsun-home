import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type PropsWithChildren, type ReactNode } from 'react'
import { quietud } from '../base/animado'
import { alVolverAtras } from './atras'
import { destino, paradasDe, type Paradas } from './paradas'
import { Boton } from './piezas'

type Mano = { x: number; y: number; y0: number; s0: number; asa: boolean; mia: boolean; pasos: [number, number][]; sobra: number }
/** Lo que se desplaza por dentro entre donde se tocó y la hoja: si algo no está arriba del todo, tirar hacia abajo es suyo. */
const arriba = (n: Element | null, hasta: Element) => { for (let e = n; e && e !== hasta; e = e.parentElement) if (e.scrollTop > 0 && e.scrollHeight > e.clientHeight + 1) return false; return true }
/** Lo que ya tiene su propio gesto (una barra, el día, la junta) no mueve la hoja. */
const suyo = (n: Element | null, hasta: Element) => { for (let e = n; e && e !== hasta; e = e.parentElement) if (e.matches('input[type=range], [data-propio]') || getComputedStyle(e).touchAction === 'none') return true; return false }
/** Hasta dónde llega lo que lleva dentro, aunque la caja sea más alta. `zoom` agranda la letra: se mide en píxeles de pantalla. */
function contenido(caja: HTMLElement, c: HTMLElement): number {
  const r = c.getBoundingClientRect(), k = c.offsetHeight ? r.height / c.offsetHeight : 1, z = c.lastElementChild?.getBoundingClientRect()
  return r.top - caja.getBoundingClientRect().top + (z ? z.bottom - r.top + (c.scrollTop + parseFloat(getComputedStyle(c).paddingBottom)) * k : 0)
}

/**
 * Una hoja. En el teléfono sube desde abajo, a media altura si lleva mucho, y se tira de ella con el dedo desde cualquier parte: hacia
 * arriba se abre entera antes de desplazar lo que lleva, y hacia abajo se cierra. También la cierran Escape y el Atrás del teléfono. En
 * pantalla ancha es un panel al lado. La ficha de un equipo no bloquea lo demás, para ver cómo responde la planta; las que llenan la
 * pantalla (`entera`) sí. El gesto es el de `docs/rediseno/prototipo/src/ui/Hoja.tsx`; cuál de estas formas toca lo dice la hoja de
 * estilo, en `--modo`.
 */
export function Hoja({ titulo, voz, clase = '', entera: llena = false, cabecera, alCerrar, children }: PropsWithChildren<{ titulo: ReactNode; voz?: string; clase?: string; entera?: boolean; cabecera?: ReactNode; alCerrar: () => void }>) {
  const caja = useRef<HTMLDialogElement>(null), cabeza = useRef<HTMLElement>(null), id = useId(), cierra = useRef(alCerrar), [media, partir] = useState(false), [entera, abrir] = useState(false)
  const r = useRef({ P: { alto: 0, media: null, baja: 0 } as Paradas, y: 0, entera: false, sube: false, mide: false, yendose: false, cuadro: 0, mano: null as Mano | null, arrastro: false }), s = r.current
  cierra.current = alCerrar

  const pon = (y: number) => { s.y = y; caja.current!.style.translate = `0 ${y.toFixed(1)}px` }
  const parar = () => { cancelAnimationFrame(s.cuadro); s.cuadro = 0 }
  /** Un muelle hasta `a`, con la velocidad que traía el dedo. */
  const lleva = (a: number, v = 0, fin?: () => void) => {
    parar()
    if (quietud()) { pon(a); fin?.(); return }
    let antes = performance.now()
    const cuadro = (t: number) => {
      let dt = Math.min(0.05, Math.max(0, (t - antes) / 1000)), y = s.y
      antes = t
      for (; dt > 0; dt -= 0.004) { const h = Math.min(dt, 0.004); v += (-380 * (y - a) - 36 * v) * h; y += v * h }
      if ((Math.abs(y - a) < 0.5 && Math.abs(v) < 20) || (fin && y >= a)) { pon(a); s.cuadro = 0; fin?.() } else { pon(y); s.cuadro = requestAnimationFrame(cuadro) }
    }
    s.cuadro = requestAnimationFrame(cuadro)
  }
  const crece = (x: boolean) => { s.entera = x; abrir(x) }
  /** A qué altura se queda. Bajada del todo, se cierra. */
  const ve = (a: number, v = 0) => {
    if (s.yendose) return
    if (a >= s.P.baja) { s.yendose = true; lleva(s.P.baja, v, () => cierra.current()); return }
    const sube = a < 1 && s.P.media !== null
    if (!sube && s.P.media !== null) caja.current!.querySelector(':scope > .cuerpo')?.scrollTo({ top: 0, behavior: quietud() ? 'auto' : 'smooth' })
    crece(sube); lleva(a, v)
  }
  const irse = () => { if (s.yendose) return; medirSitio(); if (getComputedStyle(caja.current!).getPropertyValue('--modo').trim() === 'lado') cierra.current(); else ve(s.P.baja) }
  /** Las que no suben por partes: su altura es la que tienen, y bajarla del todo es sacarla de la pantalla. */
  const medirSitio = () => { if (!s.sube) { const c = caja.current!.getBoundingClientRect(); s.P = { alto: c.height, media: null, baja: innerHeight - c.top + s.y } } }

  useLayoutEffect(() => {
    const e = caja.current!, antes = document.activeElement as HTMLElement | null
    if (llena) e.showModal(); else e.show()
    e.focus({ preventScroll: true })
    return () => { e.close(); if (antes?.isConnected) antes.focus({ preventScroll: true }) }
  }, [llena])
  useEffect(() => (matchMedia('(pointer: coarse)').matches ? alVolverAtras(() => irse()) : undefined), []) // eslint-disable-line react-hooks/exhaustive-deps

  // Si lo que se tocó desaparece o se apaga, el foco se queda en la página: Escape la cierra igual.
  useEffect(() => { const f = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && (!document.activeElement || document.activeElement === document.body)) { e.preventDefault(); irse() } }; document.addEventListener('keydown', f); return () => document.removeEventListener('keydown', f) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Mide lo que lleva. Si cambia, lo que se ve no salta: crece o se encoge desde donde está.
  useLayoutEffect(() => {
    const e = caja.current!, c = e.querySelector<HTMLElement>(':scope > .cuerpo')
    const mide = () => {
      s.sube = !!c && getComputedStyle(e).getPropertyValue('--modo').trim() === 'sube'
      if (!s.sube) { if (s.mide) { s.mide = false; parar(); pon(0); e.style.height = ''; partir(false); crece(false) } return }
      if (s.yendose || !e.open) return
      const n = paradasDe({ pantalla: innerHeight, contenido: contenido(e, c!) }), a = s.P
      if (s.mide && n.alto === a.alto && n.media === a.media) return
      const visto = s.mide ? a.alto - s.y : 0
      s.P = n; e.style.height = `${n.alto}px`; pon(n.alto - visto); partir(n.media !== null)
      if (!s.mide || n.media === null) crece(false)
      s.mide = true
      if (!s.mano) lleva(s.entera ? 0 : n.media ?? 0)
    }
    const o = new ResizeObserver(mide), mira = () => { o.disconnect(); if (c) { o.observe(cabeza.current!); for (const x of c.children) o.observe(x) } mide() }, m = new MutationObserver(mira)
    mira()
    if (c) m.observe(c, { childList: true })
    addEventListener('resize', mide)
    return () => { parar(); o.disconnect(); m.disconnect(); removeEventListener('resize', mide) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const pasa = () => caja.current!.querySelector<HTMLElement>(':scope > .cuerpo')
  const toma = (x: number, y: number, t: number, asa: boolean) => { medirSitio(); s.mano = { x, y, y0: s.y, s0: pasa()?.scrollTop ?? 0, asa, mia: false, pasos: [[t, y]], sobra: 0 } }
  const mueve = (y: number, t: number) => {
    const m = s.mano!, q = m.y0 + y - m.y, c = pasa()
    parar(); m.pasos.push([t, y]); if (m.pasos.length > 6) m.pasos.shift()
    // Lo que sobra al llegar arriba sigue siendo del dedo: desplaza lo que lleva, sin soltar.
    m.sobra = q < 0 && !m.asa && c && c.scrollHeight > c.clientHeight + 1 ? -q : 0
    if (m.sobra) c!.scrollTop = m.s0 + m.sobra
    pon(q >= 0 ? Math.min(q, s.P.baja) : m.sobra ? 0 : -Math.min(26, -q * 0.12))
  }
  const suelta = () => {
    const m = s.mano; s.mano = null
    if (!m?.mia) return
    const [a, b] = [m.pasos[0]!, m.pasos.at(-1)!], v = b[0] > a[0] && performance.now() - b[0] < 90 ? ((b[1] - a[1]) / (b[0] - a[0])) * 1000 : 0
    if (!m.sobra) return ve(destino(s.y, v, s.P), v)
    crece(s.P.media !== null); pon(0)
    const c = pasa()!; if (v < -80 && !quietud()) c.scrollBy({ top: -v * 0.32, behavior: 'smooth' })
  }

  // Con el dedo. `touchmove` sin `passive`: es la única forma de decidir, antes que el navegador, si el gesto mueve la hoja o lo que lleva.
  useEffect(() => {
    const n = caja.current!
    const baja = (e: TouchEvent) => {
      if (e.touches.length > 1) return suelta()
      const t = e.touches[0]!, el = e.target as Element, asa = cabeza.current!.contains(el)
      if (s.yendose || (!asa && suyo(el, n))) { s.mano = null; return }
      parar(); toma(t.clientX, t.clientY, e.timeStamp, asa)
    }
    const anda = (e: TouchEvent) => {
      const m = s.mano
      if (!m) return
      if (e.touches.length > 1) return suelta()
      const t = e.touches[0]!, dx = t.clientX - m.x, dy = t.clientY - m.y
      if (!m.mia) {
        if (Math.abs(dx) + Math.abs(dy) < 3) return
        if (!(Math.abs(dy) >= Math.abs(dx) && (m.asa || s.y > 1 || (dy > 0 && arriba(e.target as Element, n))))) { s.mano = null; return }
        m.mia = true; m.y = t.clientY; m.y0 = s.y; m.s0 = pasa()?.scrollTop ?? 0
      }
      if (e.cancelable) e.preventDefault()
      mueve(t.clientY, e.timeStamp)
    }
    const sube = () => { if (s.mano && !s.mano.mia) { s.mano = null; const a = s.entera ? 0 : s.P.media ?? 0; if (Math.abs(s.y - a) > 1) lleva(a) } else suelta() }
    const rueda = (e: WheelEvent) => { if (e.ctrlKey || e.deltaY <= 0 || s.y < 1 || s.P.media === null || s.entera || !s.sube) return; e.preventDefault(); ve(0) }
    // Llegar con el teclado a algo que queda por debajo la sube.
    const foco = (e: FocusEvent) => { if (e.target !== n && s.P.media !== null && !s.entera && (e.target as Element).getBoundingClientRect().bottom > innerHeight - 8) ve(0) }
    n.addEventListener('touchstart', baja, { passive: true }); n.addEventListener('touchmove', anda, { passive: false }); n.addEventListener('touchend', sube); n.addEventListener('touchcancel', sube); n.addEventListener('wheel', rueda, { passive: false }); n.addEventListener('focusin', foco)
    return () => { n.removeEventListener('touchstart', baja); n.removeEventListener('touchmove', anda); n.removeEventListener('touchend', sube); n.removeEventListener('touchcancel', sube); n.removeEventListener('wheel', rueda); n.removeEventListener('focusin', foco) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Con el ratón, de la cabecera.
  const raton = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => { s.arrastro = false; if (e.pointerType === 'touch' || e.button || s.yendose || (e.target as Element).closest('button:not(.tirador), input, [role=radio]')) return; parar(); toma(e.clientX, e.clientY, e.timeStamp, true) },
    onPointerMove: (e: PointerEvent<HTMLElement>) => { const m = s.mano; if (!m || e.pointerType === 'touch') return; if (!m.mia) { if (Math.abs(e.clientY - m.y) < 4) return; m.mia = s.arrastro = true; e.currentTarget.setPointerCapture(e.pointerId) } mueve(e.clientY, e.timeStamp) },
    onPointerUp: (e: PointerEvent) => { if (e.pointerType !== 'touch') suelta() }, onPointerCancel: (e: PointerEvent) => { if (e.pointerType !== 'touch') suelta() },
  }
  const tecla = (e: KeyboardEvent) => { const d = e.key === 'ArrowUp' ? 0 : e.key === 'ArrowDown' ? (entera ? s.P.media! : s.P.baja) : null; if (d !== null) { e.preventDefault(); ve(d) } }
  return (
    <dialog ref={caja} className={`hoja ${clase}`} data-entera={llena || undefined} data-altura={!media ? undefined : entera ? 'entera' : 'media'} tabIndex={-1} aria-label={voz} aria-labelledby={voz ? undefined : id} onCancel={(e) => { e.preventDefault(); irse() }} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); irse() } }}>
      <header ref={cabeza} {...raton}>{media ? <button type="button" className="tirador" aria-label={entera ? 'Bajar a media altura' : 'Ver entera'} aria-expanded={entera} onClick={() => { if (s.arrastro) s.arrastro = false; else ve(entera ? s.P.media! : 0) }} onKeyDown={tecla} /> : null}<h2 id={id}>{titulo}</h2>{cabecera}<Boton n="cerrar" etiqueta="Cerrar" clase="claro" alTocar={irse} /></header>
      {children}
    </dialog>
  )
}
