import { animate, cubicBezier } from 'motion/react'
import { quieto } from '../movimiento'
import { alCambiarEncima, loDeEncima, type Encima, type Pieza } from '../ui/atras.ts'
import { asoma, type Asoma } from './asoma.ts'
import { alAtras, atras, esApp, type GestoAtras } from './puente.ts'

/**
 * El gesto de atrás de Android, acompañando al dedo. Lo de encima se encoge y se corre; si no hay nada encima, la pantalla se aparta y asoma la de antes.
 * En el inicio no se atiende: sale el sistema, con su animación. Medidas y curva: «Predictive back» de la guía de diseño de Android.
 */
const frena = cubicBezier(0.1, 0.1, 0, 1)
export interface Pose { scale: string; translate: string; origen: string }
/** Cómo queda la pieza con el dedo en `p`. `w` y `h`, lo que mide. */
export function pose(que: Pieza['que'], p: number, borde: GestoAtras['borde'], w: number, h: number): Pose {
  const k = frena(Math.min(1, Math.max(0, p))), n = (v: number) => +v.toFixed(4), hacia = borde === 'izq' ? 1 : -1
  // Una hoja se estrecha 48 px y se acorta 24, apoyada abajo; un lateral se recoge hacia su lado; lo que llena la pantalla baja al 90 % y deja 8 px de margen.
  if (que === 'hoja') return { scale: `${n(1 - (48 / Math.max(48, w)) * k)} ${n(1 - (24 / Math.max(24, h)) * k)}`, translate: `0 ${n(12 * k)}px`, origen: '50% 100%' }
  if (que !== 'todo') { const l = que === 'izq' ? -1 : 1; return { scale: `${n(1 - (24 / Math.max(24, w)) * k)} ${n(1 - (24 / Math.max(24, h)) * k)}`, translate: `${n(l * 24 * k)}px 0`, origen: que === 'izq' ? '0 50%' : '100% 50%' } }
  return { scale: `${n(1 - 0.1 * k)}`, translate: `${n(hacia * Math.max(0, w / 20 - 8) * k)}px 0`, origen: '50% 50%' }
}
const viste = (n: HTMLElement, q: Pose | null) => { n.style.scale = q?.scale ?? ''; n.style.translate = q?.translate ?? ''; n.style.transformOrigin = q?.origen ?? '' }

let inicio = true, vuelve = () => {}, dicho: boolean | null = null, gesto = false
/** Lo que se está viendo: si es el inicio, y cómo se vuelve a la pantalla de antes. */
export function ponPantalla(esInicio: boolean, f: () => void) { inicio = esInicio; vuelve = f; dice() }
/** El paso atrás que viene ahora ya lo ha enseñado el gesto: la pantalla cambia sin otra animación. */
export const porGesto = () => gesto
function dice() { const v = !!loDeEncima() || !inicio; if (v !== dicho) { dicho = v; void atras(v) } }

type Marcha = { q: Encima; n: HTMLElement; w: number; h: number; p: number; borde: GestoAtras['borde'] } | { pantalla: Asoma } | { nada: true }
let va: Marcha | null = null
function empieza(borde: GestoAtras['borde']): Marcha {
  const q = loDeEncima(); if (!q) return quieto() ? { nada: true } : { pantalla: asoma(borde) }
  const n = q.pieza?.nodo.current; if (!n || quieto()) return { nada: true }
  n.style.willChange = 'scale, translate'; if (q.pieza!.que === 'todo') n.dataset.aparta = ''; return { q, n, w: n.offsetWidth, h: n.offsetHeight, p: 0, borde }
}
const suelta = (m: Extract<Marcha, { n: HTMLElement }>) => { animate(m.p, 0, { type: 'spring', stiffness: 380, damping: 34, onUpdate: (p) => { if (va !== m) viste(m.n, pose(m.q.pieza!.que, p, m.borde, m.w, m.h)) }, onComplete: () => { if (va !== m) { viste(m.n, null); m.n.style.willChange = ''; delete m.n.dataset.aparta } } }) }
export function sigue(g: GestoAtras) {
  if (g.fase === 'empieza') { if (va && 'pantalla' in va) va.pantalla.fuera(); va = empieza(g.borde); return }
  if (g.fase === 'avanza') { if (!va) va = empieza(g.borde); if ('pantalla' in va) va.pantalla.lleva(frena(g.p)); else if ('n' in va) { va.p = g.p; viste(va.n, pose(va.q.pieza!.que, g.p, va.borde, va.w, va.h)) } return }
  const m = va; va = null
  if (g.fase === 'cancela') { if (!m) return; if ('pantalla' in m) m.pantalla.cancela(); else if ('n' in m) suelta(m); return }
  // Hecho. Con los tres botones no hubo gesto: se vuelve sin más.
  if (!m || 'nada' in m) { if (loDeEncima()) history.back(); else vuelve(); return }
  if ('pantalla' in m) { void m.pantalla.hecho(() => { gesto = true; try { vuelve() } finally { setTimeout(() => { gesto = false }, 400) } }); return }
  const { q, n } = m, cierra = () => { if (q.puesta && loDeEncima() === q) history.back() }
  if (q.pieza!.que === 'todo') { const f = n.animate({ opacity: 0, translate: `${m.borde === 'izq' ? 96 : -96}px 0` }, { duration: 160, easing: 'cubic-bezier(.3,0,1,1)', fill: 'forwards' }); f.finished.then(cierra, cierra).finally(() => setTimeout(() => { f.cancel(); viste(n, null); delete n.dataset.aparta }, 120)) } else cierra()
  // Si no se fue (se recoge, o preguntó antes de cerrar), vuelve a su sitio.
  if (q.pieza!.queda) suelta(m); else setTimeout(() => { if (q.puesta && n.isConnected && !va) suelta(m) }, 520)
}
export function atiendeAtras() { if (!esApp) return; alCambiarEncima(dice); alAtras(sigue); dice() }
