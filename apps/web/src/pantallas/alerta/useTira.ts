/**
 * La mano de la tira: se arrastra desde cualquier sitio, también desde una marca, sigue al dedo y se frena sola.
 * Hacia arriba y hacia abajo siempre se desplaza la página. Nada de esto pasa por React: `pinta` mueve lo que ya está puesto.
 */
import { useEffect, useRef } from 'react'
import { quieto } from '../../movimiento'
import { acercaEn, dentro, desgoma, entre, goma, pellizca, rueda, topes, type Tramo } from './tira.ts'

export interface Tira {
  v: Tramo; /** Lo que mide la tira en pantalla. */ W: number; primero: number; ahora: number
  /** Un cuadro. */ pinta: (v: Tramo) => void; /** Ya está quieta. */ para: (v: Tramo) => void
  toca: (e: MouseEvent) => void; doble: (ms: number) => void
  /** Va hasta ahí sin saltos. */ va: (z: Tramo, ms?: number) => void; /** Se pone ya, en el siguiente cuadro. */ pon: (z: Tramo) => void; frena: () => void
}
/** Más que esto y ya no es un toque. */
const TOQUE = 7
export function useTira(caja: HTMLElement | null, inicial: () => Pick<Tira, 'v' | 'W' | 'primero' | 'ahora'>) {
  const ref = useRef<Tira>(null as unknown as Tira), cuadro = useRef(0)
  if (!ref.current) {
    const s = { ...inicial(), pinta: () => {}, para: () => {}, toca: () => {}, doble: () => {} } as unknown as Tira; ref.current = s
    s.frena = () => { cancelAnimationFrame(cuadro.current); cuadro.current = 0 }
    s.pon = (z) => { s.v = z; cuadro.current ||= requestAnimationFrame(() => { cuadro.current = 0; s.pinta(s.v) }) }
    s.va = (z, ms = 340) => {
      s.frena(); const t = Math.max(1, z[1] - z[0]), fin = dentro(z, topes(s.primero, s.ahora, t)), de = s.v; if (quieto() || !ms) { s.v = fin; s.pinta(fin); s.para(fin); return }
      let t0 = 0; const paso = (t: number) => { t0 ||= t; const k = Math.min(1, (t - t0) / ms), e = 1 - (1 - k) ** 3; s.v = k < 1 ? entre(de, fin, e) : fin; s.pinta(s.v); if (k < 1) cuadro.current = requestAnimationFrame(paso); else { cuadro.current = 0; s.para(s.v) } }
      cuadro.current = requestAnimationFrame(paso)
    }
  }
  useEffect(() => {
    const n = caja, s = ref.current; if (!n) return
    const P = new Map<number, number>(); let mano: { id: number; x: number; y: number; de: number; mia: boolean; pasos: [number, number][] } | null = null, dos: { h: Tramo; ids: [number, number] } | null = null, movio = 0, corria = false, toque = { t: 0, x: 0 }, espera = 0
    const u = (x: number) => (x - n.getBoundingClientRect().left) / s.W, largo = () => s.v[1] - s.v[0]
    /** Sin apoyar en el tope: lo que el dedo lleva de verdad. */ const suelto = () => { const t = largo(), [lo, z] = topes(s.primero, s.ahora, t), hi = z - t, k = t / s.W, a = s.v[0], f = a < lo ? lo : a > hi ? hi : a; return f + desgoma((a - f) / k, s.W) * k }
    const agarra = (id: number, x: number, y: number, t: number, mia: boolean) => { mano = { id, x, y, de: suelto(), mia, pasos: [[t, x]] } }
    const baja = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button) return; if (!P.size) { corria = !!cuadro.current; movio = 0 } s.frena(); P.set(e.pointerId, e.clientX)
      if (P.size === 2) { const [a, b] = [...P] as [[number, number], [number, number]]; mano = null; movio = 99; dos = { ids: [a[0], b[0]], h: [a[1], b[1]].map((x) => s.v[0] + u(x) * largo()) as Tramo }; for (const [id] of P) try { n.setPointerCapture(id) } catch { /* ya no está */ } } else if (P.size === 1) agarra(e.pointerId, e.clientX, e.clientY, e.timeStamp, false)
    }
    const anda = (e: PointerEvent) => {
      if (!P.has(e.pointerId)) return; P.set(e.pointerId, e.clientX)
      if (dos) { const z = pellizca(dos.h, dos.ids.map((id) => u(P.get(id) ?? 0)) as Tramo); s.pon(dentro(z, topes(s.primero, s.ahora, z[1] - z[0]))); return }
      const m = mano; if (!m || m.id !== e.pointerId) return; const dx = e.clientX - m.x, dy = e.clientY - m.y; movio = Math.max(movio, Math.abs(dx), Math.abs(dy))
      // Desde el primer píxel, si va de lado. Hacia arriba o hacia abajo es de la página, y el navegador se lo lleva. El ratón tiembla al hacer clic.
      if (!m.mia) { if (Math.abs(dx) < (e.pointerType === 'mouse' ? 4 : 1) || Math.abs(dy) > Math.abs(dx)) return; m.mia = true; try { n.setPointerCapture(m.id) } catch { /* ya no está */ } n.dataset.lleva = '' }
      m.pasos.push([e.timeStamp, e.clientX]); if (m.pasos.length > 8) m.pasos.shift()
      const t = largo(), k = t / s.W, [lo, z] = topes(s.primero, s.ahora, t), hi = z - t, a = m.de - dx * k, f = a < lo ? lo : a > hi ? hi : a, q = f + goma((a - f) / k, s.W) * k; s.pon([q, q + t])
    }
    /** Sigue con lo que llevaba y se frena; pasado el tope, vuelve. */
    const suelta = (v: number) => {
      s.frena(); const t = largo(), k = t / s.W, base = s.v[0], [lo, z] = topes(s.primero, s.ahora, t), L = (lo - base) / k, R = (z - t - base) / k; let x = 0, antes = 0; if (quieto()) { s.va(s.v, 0); return }
      const paso = (q: number) => { const r = rueda(x, v, L, R, antes ? q - antes : 16); antes = q; x = r.x; v = r.v; const a = base + x * k; s.v = [a, a + t]; s.pinta(s.v); if (r.fin) { cuadro.current = 0; s.para(s.v) } else cuadro.current = requestAnimationFrame(paso) }
      cuadro.current = requestAnimationFrame(paso)
    }
    const sube = (e: PointerEvent) => {
      if (!P.delete(e.pointerId)) return
      if (dos) { if (dos.ids.includes(e.pointerId)) dos = null; const [q] = P; if (q) agarra(q[0], q[1], e.clientY, e.timeStamp, true); else { delete n.dataset.lleva; suelta(0) } return }
      const m = mano; if (!m || m.id !== e.pointerId) return; mano = null; delete n.dataset.lleva; if (!m.mia) { if (corria) suelta(0); return }
      const z = m.pasos.at(-1)!, a = m.pasos.find(([t]) => z[0] - t < 100) ?? z, v = e.type === 'pointerup' && z[0] > a[0] && e.timeStamp - z[0] < 60 ? -(z[1] - a[1]) / (z[0] - a[0]) : 0; suelta(Math.abs(v) < 0.08 ? 0 : Math.max(-7, Math.min(7, v)))
    }
    // Lo que ya es de la tira no lo puede coger la página ni una hoja que la lleve dentro.
    const lleva = (e: TouchEvent) => { if ((mano?.mia || dos) && e.cancelable) e.preventDefault() }
    const clic = (e: MouseEvent) => {
      if (e.detail > 0 && (movio > TOQUE || corria)) { e.preventDefault(); e.stopPropagation(); return }
      if (e.detail > 0 && performance.now() - toque.t < 320 && Math.abs(e.clientX - toque.x) < 36) { toque.t = 0; s.doble(s.v[0] + u(e.clientX) * largo()); return }
      toque = { t: performance.now(), x: e.clientX }; s.toca(e)
    }
    const rodar = (e: WheelEvent) => {
      const t = largo(), quieta = () => { clearTimeout(espera); espera = window.setTimeout(() => s.para(s.v), 160) }
      if (e.ctrlKey) { e.preventDefault(); s.frena(); const z = acercaEn(s.v, Math.exp(-Math.max(-40, Math.min(40, e.deltaY)) * 0.012), s.v[0] + u(e.clientX) * t); s.pon(dentro(z, topes(s.primero, s.ahora, z[1] - z[0]))); quieta(); return }
      const d = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX; if (Math.abs(d) <= Math.abs(e.shiftKey ? 0 : e.deltaY)) return; e.preventDefault(); s.frena(); const a = s.v[0] + (d / s.W) * t; s.pon(dentro([a, a + t], topes(s.primero, s.ahora, t))); quieta()
    }
    n.addEventListener('pointerdown', baja); n.addEventListener('pointermove', anda); n.addEventListener('pointerup', sube); n.addEventListener('pointercancel', sube); n.addEventListener('touchmove', lleva, { passive: false }); n.addEventListener('click', clic); n.addEventListener('wheel', rodar, { passive: false })
    return () => { clearTimeout(espera); s.frena(); n.removeEventListener('pointerdown', baja); n.removeEventListener('pointermove', anda); n.removeEventListener('pointerup', sube); n.removeEventListener('pointercancel', sube); n.removeEventListener('touchmove', lleva); n.removeEventListener('click', clic); n.removeEventListener('wheel', rodar) }
  }, [caja])
  return ref
}
