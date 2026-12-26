import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as PE } from 'react'
import { bezier, quietud } from '../base/animado'
import { acerca, corre, DIA, esDia, pellizca, sujeta, type Ventana } from './ventana'

const SALE = bezier(0.2, 0, 0, 1)
/** De un tramo a otro, seguido. Con el movimiento reducido, de una vez. */
function anima(a: Ventana, z: Ventana, pon: (v: Ventana) => void): () => void {
  if (quietud()) { pon(z); return () => {} }
  const t0 = performance.now()
  let id = requestAnimationFrame(function paso(t) { const k = Math.min(1, Math.max(0, (t - t0) / 320)), e = k < 1 ? SALE(k) : 1; pon([a[0] + (z[0] - a[0]) * e, a[1] + (z[1] - a[1]) * e]); id = k < 1 ? requestAnimationFrame(paso) : 0 })
  return () => cancelAnimationFrame(id)
}

interface Zoom { v: Ventana; pon: (v: Ventana) => void; ancho: number; /** Leer una hora; nula, dejar de leer. */ mirar: (h: number | null) => void; mirada: number | null; /** Última hora con algo que leer. */ tope: number }
/**
 * Los gestos de la curva del día, los mismos que en la app (`docs/rediseno/prototipo/src/graficas/useZoom.ts`). Con el dedo: uno lee; dos
 * acercan donde están; acercada, uno la corre de lado y el doble toque vuelve al día entero (manteniendo el dedo quieto se sigue leyendo).
 * Hacia arriba y hacia abajo siempre se desplaza la página. Con ratón: recuadro, doble clic, Ctrl + rueda y rueda de lado. Con teclado: + y −, 0.
 */
export function useZoom<E extends Element>({ v, pon, ancho, mirar, mirada, tope }: Zoom) {
  const nodo = useRef<E | null>(null), [n, poner] = useState<E | null>(null), ref = useCallback((q: E | null) => { nodo.current = q; poner(q) }, []), [marco, enmarca] = useState<[number, number] | null>(null)
  const guarda = useRef({ v, pon, ancho, mirar, tope, cuadro: 0, sig: null as Ventana | null, para: () => {} }), s = guarda.current
  Object.assign(s, { v: s.sig ?? v, pon, ancho, mirar, tope })
  const u = (x: number) => (x - nodo.current!.getBoundingClientRect().left) / Math.max(1, s.ancho), hora = (x: number) => s.v[0] + Math.min(1, Math.max(0, u(x))) * (s.v[1] - s.v[0]), lee = (x: number) => s.mirar(Math.min(s.tope, hora(x)))
  /** Una vez por fotograma, por muchos toques que lleguen. */
  const da = (z: Ventana) => { s.v = s.sig = z; if (!s.cuadro) s.cuadro = requestAnimationFrame(() => { s.cuadro = 0; const y = s.sig; s.sig = null; if (y) s.pon(y) }) }
  const lleva = (z: Ventana) => { s.para(); s.para = anima(s.v, z, da) }
  /** Doble toque: si está acercada, vuelve; si no, se acerca ahí. */
  const doble = (h: number) => { if (esDia(s.v)) lleva(sujeta([h - 1.5, h + 1.5])); else { lleva(DIA); s.mirar(null) } }

  useEffect(() => {
    if (!n) return
    let uno: { x: number; y: number; t: number; v: Ventana; quieto: boolean; modo: '' | 'lee' | 'corre' | 'no'; pasos: [number, number][] } | null = null, dos: [number, number] | null = null, antes = { t: 0, x: 0 }, espera = 0
    const par = (t: TouchEvent): [number, number] => [t.touches[0]!.clientX, t.touches[1]!.clientX]
    const baja = (e: Event) => {
      const t = e as TouchEvent
      s.para(); clearTimeout(espera)
      if (t.touches.length === 2) { if (t.cancelable) t.preventDefault(); uno = null; const [a, b] = par(t); dos = [hora(a), hora(b)]; s.mirar(null); return }
      if (t.touches.length !== 1) return
      const d = t.touches[0]!
      dos = null; uno = { x: d.clientX, y: d.clientY, t: t.timeStamp, v: s.v, quieto: true, modo: '', pasos: [] }
      if (esDia(s.v)) lee(d.clientX); else espera = window.setTimeout(() => { if (uno && !uno.modo) { uno.modo = 'lee'; lee(uno.x) } }, 260)
    }
    const anda = (e: Event) => {
      const t = e as TouchEvent
      if (dos && t.touches.length === 2) { if (t.cancelable) t.preventDefault(); const [a, b] = par(t); da(pellizca(dos, [u(a), u(b)])); return }
      if (!uno || t.touches.length !== 1) return
      const d = t.touches[0]!, dx = d.clientX - uno.x, dy = d.clientY - uno.y
      if (Math.abs(dx) + Math.abs(dy) >= 5) uno.quieto = false
      if (!uno.modo) { if (uno.quieto) return; clearTimeout(espera); uno.modo = Math.abs(dy) > Math.abs(dx) ? 'no' : esDia(s.v) ? 'lee' : 'corre'; if (uno.modo === 'no') { if (esDia(s.v)) s.mirar(null); return } }
      if (uno.modo === 'no') return
      if (t.cancelable) t.preventDefault()
      if (uno.modo === 'lee') return lee(d.clientX)
      uno.pasos.push([t.timeStamp, d.clientX]); if (uno.pasos.length > 5) uno.pasos.shift()
      da(corre(uno.v, (-dx / s.ancho) * (uno.v[1] - uno.v[0])))
    }
    const sube = (e: Event) => {
      const t = e as TouchEvent
      clearTimeout(espera)
      if (t.touches.length) { uno = null; return }
      const m = uno; uno = null
      if (dos) { dos = null; if (s.v[1] - s.v[0] > 22.5) lleva(DIA); return }
      if (!m) return
      // Un toque es corto y no se mueve, aunque la pantalla haya ido lenta y el de «mantener» ya haya saltado.
      if (m.quieto && t.timeStamp - m.t < 250) {
        if (t.timeStamp - antes.t < 340 && Math.abs(m.x - antes.x) < 36) { antes.t = 0; doble(hora(m.x)) } else { antes = { t: t.timeStamp, x: m.x }; if (esDia(s.v)) s.mirar(null); else lee(m.x) }
        return
      }
      if (m.modo === 'lee' && esDia(s.v)) s.mirar(null)
      if (m.modo === 'corre' && m.pasos.length > 1 && !quietud()) { const [a, b] = [m.pasos[0]!, m.pasos.at(-1)!], w = ((b[1] - a[1]) / Math.max(1, b[0] - a[0])) * 1000; if (Math.abs(w) > 160 && t.timeStamp - b[0] < 60) lleva(corre(s.v, (-(w * 0.18) / s.ancho) * (s.v[1] - s.v[0]))) }
    }
    const rueda = (e: Event) => {
      const w = e as WheelEvent
      if (w.ctrlKey) { w.preventDefault(); s.para(); da(acerca(s.v, Math.exp(-Math.max(-40, Math.min(40, w.deltaY)) * 0.012), hora(w.clientX))) } else if (!esDia(s.v) && Math.abs(w.deltaX) > Math.abs(w.deltaY)) { w.preventDefault(); s.para(); da(corre(s.v, (w.deltaX / s.ancho) * (s.v[1] - s.v[0]))) }
    }
    n.addEventListener('touchstart', baja, { passive: false }); n.addEventListener('touchmove', anda, { passive: false }); n.addEventListener('touchend', sube, { passive: false }); n.addEventListener('touchcancel', sube); n.addEventListener('wheel', rueda, { passive: false })
    return () => { clearTimeout(espera); n.removeEventListener('touchstart', baja); n.removeEventListener('touchmove', anda); n.removeEventListener('touchend', sube); n.removeEventListener('touchcancel', sube); n.removeEventListener('wheel', rueda) }
  }, [n]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { s.para(); cancelAnimationFrame(s.cuadro); s.cuadro = 0 }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Con ratón o lápiz. El dedo va aparte, arriba: así la página sigue desplazándose.
  const raton = {
    onPointerDown: (e: PE) => { if (e.pointerType === 'touch' || e.button) return; s.para(); lee(e.clientX); const h = hora(e.clientX); enmarca([h, h]); e.currentTarget.setPointerCapture(e.pointerId) },
    onPointerMove: (e: PE) => { if (e.pointerType === 'touch') return; lee(e.clientX); if (marco) enmarca([marco[0], hora(e.clientX)]) },
    onPointerUp: (e: PE) => { if (e.pointerType === 'touch' || !marco) return; const a = Math.min(...marco), b = Math.max(...marco); enmarca(null); if (b - a > (s.v[1] - s.v[0]) * 0.04) lleva(sujeta([a, b])) },
    onPointerCancel: () => enmarca(null), onPointerLeave: (e: PE) => { if (e.pointerType !== 'touch' && !marco) s.mirar(null) },
    onDoubleClick: (e: { clientX: number }) => { if (matchMedia('(pointer: fine)').matches) doble(hora(e.clientX)) },
  }
  /** Acerca con + y − sobre la hora que se está leyendo, y vuelve con 0 o Escape. Las flechas leen: son las de la barra. */
  const tecla = (e: KeyboardEvent) => {
    const f = e.key === '+' || e.key === '=' ? 1.6 : e.key === '-' ? 1 / 1.6 : 0, h = Math.min(s.tope, mirada ?? s.v[1])
    if (f && !e.ctrlKey && !e.metaKey) { e.preventDefault(); lleva(acerca(s.v, f, Math.min(s.v[1], Math.max(s.v[0], h)))) } else if (e.key === '0') { e.preventDefault(); lleva(DIA) } else if (e.key === 'Escape' && (mirada !== null || !esDia(s.v))) { e.preventDefault(); e.stopPropagation(); if (mirada !== null) s.mirar(null); else lleva(DIA) }
  }
  /** Si la lectura se sale de lo que se ve, la ventana la sigue. */
  const sigue = (h: number) => { const t = s.v[1] - s.v[0]; if (h < s.v[0] || h > s.v[1]) da(corre(s.v, h < s.v[0] ? h - s.v[0] - t * 0.1 : h - s.v[1] + t * 0.1)) }
  return { ref, marco, raton, tecla, lleva, sigue }
}
