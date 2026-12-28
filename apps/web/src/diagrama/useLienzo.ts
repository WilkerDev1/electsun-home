import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { quieto } from '../movimiento'

export const FLECHAS: Record<string, readonly [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
export interface Margen { t: number; r: number; b: number; l: number }
/**
 * Lienzo que se arrastra, se acerca con la rueda, el pellizco, el teclado o el doble toque. Mueve el DOM a mano, sin pasar por React;
 * React solo se entera cuando cambia el `nivel` de detalle. En nativo: las mismas cuentas en un gesto de Gesture Handler.
 */
export function useLienzo(W: number, H: number, m: Margen, cortes: [number, number], /** Por debajo de esta escala no se encoge para que quepa a lo alto: se desplaza. */ suelo = 0, /** Con todo a la vista no pasa de esta escala: en una pantalla grande sobra aire, no crecen los equipos. */ techo = Infinity) {
  const caja = useRef<HTMLDivElement>(null), mundo = useRef<HTMLDivElement>(null), visor = useRef<SVGRectElement>(null), e = useRef({ x: 0, y: 0, k: 0.4, min: 0.3, id: 0, tocado: false, quieta: 0 }), [nivel, ponerNivel] = useState(0), [lejos, ponerLejos] = useState(true), /** La escala con todo a la vista: lo que mide un píxel de una marca, en el plano. */ [escala, ponerEscala] = useState(0), /** Cuánto se ha acercado, en saltos de un 15 %: los rótulos se recolocan al pasar de uno a otro, no en cada fotograma. */ [salto, ponerSalto] = useState(0)
  const M = useRef(m), alto = useRef(techo); M.current = m; alto.current = techo
  const pinta = useCallback(() => {
    const s = e.current, n = mundo.current, c = caja.current; if (!n || !c) return
    n.style.transform = `translate3d(${s.x}px, ${s.y}px, 0) scale(${s.k})`; n.style.setProperty('--z', String(1 / s.k))
    n.classList.add('mueve'); clearTimeout(s.quieta); s.quieta = window.setTimeout(() => n.classList.remove('mueve'), 180)
    const f = s.k / s.min; ponerEscala(s.min); ponerNivel(f > cortes[1] ? 2 : f > cortes[0] ? 1 : 0); ponerLejos(f < 1.12); ponerSalto(Math.max(0, Math.floor(Math.log(f) / Math.log(1.15) + 0.02)))
    if (visor.current) { const v = visor.current, a = Math.max(0, -s.x / s.k), b = Math.max(0, -s.y / s.k); v.setAttribute('x', String(a)); v.setAttribute('y', String(b)); v.setAttribute('width', String(Math.min(W, (c.clientWidth - s.x) / s.k) - a)); v.setAttribute('height', String(Math.min(H, (c.clientHeight - s.y) / s.k) - b)) }
  }, [W, H, cortes[0], cortes[1]]) // eslint-disable-line
  const sujeta = (x: number, y: number, k: number) => { const c = caja.current!, q = M.current, w = c.clientWidth, h = c.clientHeight, aw = w - q.l - q.r, ah = h - q.t - q.b, fx = W * k <= aw, fy = H * k <= ah, /** Acercado, lo del borde también puede llegar al centro. */ todo = k <= e.current.min * 1.01, sx = todo ? 0 : Math.max(60, aw * 0.42), sy = todo ? 0 : Math.max(60, ah * 0.46); return { x: fx ? q.l + (aw - W * k) / 2 : Math.min(q.l + sx, Math.max(w - q.r - W * k - sx, x)), y: fy ? q.t + (ah - H * k) / 2 : Math.min(q.t + sy, Math.max(h - q.b - H * k - sy, y)), k } }
  const va = useCallback((x: number, y: number, k: number, suave = true) => {
    if (!caja.current) return
    const s = e.current, z = sujeta(x, y, k); cancelAnimationFrame(s.id); s.id = 0
    if (!suave || quieto()) { Object.assign(s, z); pinta(); return }
    // Muelle sin rebote; la escala va en logaritmo para que acercarse se sienta parejo.
    let v = [0, 0, 0], t0 = performance.now(); const paso = (t: number) => { let dt = Math.min(0.05, (t - t0) / 1000); t0 = t; while (dt > 0) { const h2 = Math.min(dt, 1 / 240), a = [s.x, s.y, Math.log(s.k)], b = [z.x, z.y, Math.log(z.k)]; v = v.map((q, i) => q + (-190 * (a[i]! - b[i]!) - 27.5 * q) * h2); s.x += v[0]! * h2; s.y += v[1]! * h2; s.k = Math.exp(Math.log(s.k) + v[2]! * h2); dt -= h2 } const fin = Math.abs(s.x - z.x) + Math.abs(s.y - z.y) < 0.4 && Math.abs(s.k / z.k - 1) < 0.001; if (fin) Object.assign(s, z); pinta(); s.id = fin ? 0 : requestAnimationFrame(paso) }
    s.id = requestAnimationFrame(paso)
  }, [pinta, W, H]) // eslint-disable-line
  const minimo = () => { const c = caja.current!, q = M.current; const kw = (c.clientWidth - q.l - q.r) / W; return Math.min(alto.current, kw, Math.max(suelo, (c.clientHeight - q.t - q.b) / H)) }
  const encaja = useCallback((suave = true) => { if (!caja.current) return; const s = e.current; s.min = minimo(); s.tocado = false; va(M.current.l, M.current.t, s.min, suave) }, [va]) // eslint-disable-line
  const acerca = useCallback((f: number, cx?: number, cy?: number, suave = true) => { if (!caja.current) return; const s = e.current, c = caja.current, q = M.current, X = cx ?? (c.clientWidth - q.r + q.l) / 2, Y = cy ?? (c.clientHeight - q.b + q.t) / 2, k = Math.min(s.min * 7, Math.max(s.min, s.k * f)); s.tocado = k > s.min * 1.01; va(X - ((X - s.x) / s.k) * k, Y - ((Y - s.y) / s.k) * k, k, suave) }, [va])
  /** Lleva una zona al centro de lo que queda libre. */
  const centra = useCallback((r: { x: number; y: number; w: number; h: number }, aire = 0.62) => { if (!caja.current) return; const s = e.current, c = caja.current, q = M.current, aw = c.clientWidth - q.l - q.r, ah = c.clientHeight - q.t - q.b, k = Math.min(s.min * 5, Math.max(s.min, Math.min((aw * aire) / r.w, (ah * aire) / r.h))); s.tocado = true; va(q.l + aw / 2 - (r.x + r.w / 2) * k, q.t + ah / 2 - (r.y + r.h / 2) * k, k) }, [va])
  useEffect(() => { const c = caja.current!; let primero = true; const o = new ResizeObserver(() => { if (!caja.current) return; const s = e.current; s.min = minimo(); if (primero || !s.tocado) encaja(false); else va(s.x, s.y, Math.max(s.k, s.min), false); primero = false }); o.observe(c); return () => { o.disconnect(); cancelAnimationFrame(e.current.id) } }, [encaja]) // eslint-disable-line
  useEffect(() => { const s = e.current; s.min = minimo(); if (!s.tocado) encaja() }, [m.t, m.r, m.b, m.l, techo]) // eslint-disable-line
  // Gestos
  useEffect(() => {
    const c = caja.current!, D = new Map<number, { x: number; y: number }>(); let movido = 0, ult = { x: 0, y: 0, d: 0 }, vel = { x: 0, y: 0, t: 0 }
    const lee = () => { const p = [...D.values()], x = p.reduce((a, q) => a + q.x, 0) / p.length, y = p.reduce((a, q) => a + q.y, 0) / p.length; return { x, y, d: p.length > 1 ? Math.hypot(p[0]!.x - p[1]!.x, p[0]!.y - p[1]!.y) : 0 } }
    const punto = (v: PointerEvent) => { const r = c.getBoundingClientRect(); return { x: v.clientX - r.left, y: v.clientY - r.top } }
    const baja = (v: PointerEvent) => { if (!D.size) movido = 0; if (v.button || (v.target as Element).closest('.dg-ui, [data-agarra]')) return; D.set(v.pointerId, punto(v)); ult = lee(); vel = { x: 0, y: 0, t: performance.now() }; cancelAnimationFrame(e.current.id) }
    const mueve = (v: PointerEvent) => { if (!D.has(v.pointerId)) return; D.set(v.pointerId, punto(v)); const n = lee(), s = e.current, dx = n.x - ult.x, dy = n.y - ult.y; movido += Math.hypot(dx, dy); if (movido > 5 && !c.hasPointerCapture(v.pointerId)) c.setPointerCapture(v.pointerId); if (movido <= 5 && D.size < 2) return
      const f = D.size > 1 && ult.d > 0 ? n.d / ult.d : 1, k = Math.min(s.min * 7, Math.max(s.min * 0.92, s.k * f)), t = performance.now(); vel = { x: dx / Math.max(1, t - vel.t), y: dy / Math.max(1, t - vel.t), t }; const z = sujeta(n.x - ((n.x - dx - s.x) / s.k) * k, n.y - ((n.y - dy - s.y) / s.k) * k, k); Object.assign(s, z); s.tocado = k > s.min * 1.01; ult = n; pinta() }
    const sube = (v: PointerEvent) => { if (!D.delete(v.pointerId)) return; if (D.size) { ult = lee(); return } const s = e.current; if (s.k < s.min) encaja(); else if (movido > 5 && performance.now() - vel.t < 60) va(s.x + vel.x * 160, s.y + vel.y * 160, s.k) }
    const clic = (v: MouseEvent) => { if (movido > 5) { v.stopPropagation(); v.preventDefault() } }
    const rueda = (v: WheelEvent) => { if ((v.target as Element).closest('.dg-ui')) return; v.preventDefault(); const r = c.getBoundingClientRect(); acerca(Math.exp(-v.deltaY * (v.ctrlKey ? 0.01 : 0.0016)), v.clientX - r.left, v.clientY - r.top, false) }
    const doble = (v: MouseEvent) => { if ((v.target as Element).closest('.dg-ui, button, [role=button]')) return; const r = c.getBoundingClientRect(), s = e.current; s.k > s.min * 2.4 ? encaja() : acerca(2.1, v.clientX - r.left, v.clientY - r.top) }
    c.addEventListener('pointerdown', baja); c.addEventListener('pointermove', mueve); c.addEventListener('pointerup', sube); c.addEventListener('pointercancel', sube); c.addEventListener('click', clic, true); c.addEventListener('wheel', rueda, { passive: false }); c.addEventListener('dblclick', doble)
    return () => { c.removeEventListener('pointerdown', baja); c.removeEventListener('pointermove', mueve); c.removeEventListener('pointerup', sube); c.removeEventListener('pointercancel', sube); c.removeEventListener('click', clic, true); c.removeEventListener('wheel', rueda); c.removeEventListener('dblclick', doble) }
  }, [acerca, encaja, pinta, va]) // eslint-disable-line
  /** Más y menos acercan. Con el foco en un equipo, las flechas van al más cercano en esa dirección; si no, mueven el plano. */
  const tecla = (v: KeyboardEvent) => {
    if (v.key === '+' || v.key === '=') return acerca(1.35)
    if (v.key === '-') return acerca(1 / 1.35)
    if (v.key === '0') return encaja()
    const d = FLECHAS[v.key]; if (!d || (v.target as Element).closest('[role=slider]')) return
    v.preventDefault()
    const yo = (v.target as HTMLElement).closest<HTMLElement>('[data-id]'); if (!yo) return desplaza(-d[0] * 80, -d[1] * 80)
    const centro = (n: Element) => { const r = n.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] as const }, [x0, y0] = centro(yo)
    let mejor: HTMLElement | null = null, menos = 1e9
    for (const n of mundo.current!.querySelectorAll<HTMLElement>('button[data-id]')) {
      if (n === yo) continue
      const [x1, y1] = centro(n), x = x1 - x0, y = y1 - y0, avanza = x * d[0] + y * d[1], coste = avanza + (Math.abs(x * d[1]) + Math.abs(y * d[0])) * 2.2
      if (avanza > 8 && coste < menos) { menos = coste; mejor = n }
    }
    mejor?.focus({ preventScroll: true })
  }
  const desplaza = (dx: number, dy: number) => { const s = e.current; va(s.x + dx, s.y + dy, s.k) }
  return { caja, mundo, visor, nivel, lejos, escala, /** Lo que mide un píxel de rótulo en el plano, a la distancia de ahora. */ z: escala ? 1 / (escala * 1.15 ** salto) : 1, encaja, acerca, centra, tecla }
}
