import { quieto } from '../movimiento'
import { abre, acerca, rotula, vecino } from './andar.ts'
import { arma, cajaDeRotulo } from './encima.ts'
import { etiqueta } from './etiquetas.tsx'
import { JUNTOS, TOPE, type Grupo, type Vista } from './grupos.ts'
import type { Avisos, Lienzo, Mando } from './mando.ts'

/**
 * Los gestos y las teclas de la silueta. Dos dedos acercan y mueven, el doble toque acerca donde se tocó. Con ratón: arrastrar, doble clic y Ctrl + rueda.
 * Devuelve cómo soltarlos.
 */
export function dedos(n: HTMLElement, m: Mando, marco: () => Lienzo, { mio, doble }: Avisos): () => void {
  /** Desde el centro de lo libre. El sitio se mira cada vez: con dos dedos, la página puede venir ya moviéndose. */
  const en = (x: number, y: number) => { const r = n.getBoundingClientRect(), q = marco(); return [x - r.left - q.cx, y - r.top - q.cy] as const }
  const salta = (f: number, x: number, y: number, ya?: boolean) => { const q = marco(), [dx, dy] = en(x, y), z = acerca(m.v, f, dx, dy, q.min, q.max); mio(); if (ya) m.pon(z); else m.lleva(z) }
  const enPin = (e: Event) => !!(e.target as Element).closest('.pin')

  // ── Dedos ──
  let coge: { n: number; d: number; k: number; x: number; y: number } | null = null, pasos: [number, number, number][] = [], uno: { x: number; y: number; t: number; quieto: boolean; pin: boolean } | null = null, antes = { x: 0, y: 0, t: -1e4 }
  const lee = (e: TouchEvent) => { const [a, b] = [...e.touches].slice(0, 2).map((t) => en(t.clientX, t.clientY)); return b ? { n: 2, X: (a![0] + b[0]) / 2, Y: (a![1] + b[1]) / 2, d: Math.max(24, Math.hypot(a![0] - b[0], a![1] - b[1])) } : { n: 1, X: a![0], Y: a![1], d: 0 } }
  const toma = (e: TouchEvent) => { pasos = []; const q = lee(e); if (q.n < 2 && !marco().grande) { coge = null; m.cogido = false; return } m.frena(); m.cogido = true; coge = { n: q.n, d: q.d, k: m.v.k, x: m.v.x + q.X / m.v.k, y: m.v.y + q.Y / m.v.k } }
  const baja = (e: TouchEvent) => { const t = e.touches[0]!; uno = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, t: e.timeStamp, quieto: true, pin: enPin(e) } : null; if (e.touches.length === 2 && e.cancelable) e.preventDefault(); toma(e) }
  const anda = (e: TouchEvent) => {
    const t = e.touches[0]!; if (uno && Math.hypot(t.clientX - uno.x, t.clientY - uno.y) > 10) uno.quieto = false
    if (!coge || e.touches.length < coge.n || (coge.n === 1 && uno?.quieto)) return
    if (e.cancelable) e.preventDefault()
    mio(); const q = lee(e), o = marco(), k = coge.n === 2 ? Math.min(o.max, Math.max(o.min, (coge.k * q.d) / coge.d)) : m.v.k
    pasos.push([e.timeStamp, q.X, q.Y]); if (pasos.length > 5) pasos.shift(); m.pon({ x: coge.x - q.X / k, y: coge.y - q.Y / k, k })
  }
  const sube = (e: TouchEvent) => {
    if (e.touches.length) { toma(e); return }
    const a = pasos[0], b = pasos.at(-1), solo = coge?.n === 1, u = uno; coge = uno = null; pasos = []; m.cogido = false
    // Un toque es corto y no se mueve.
    if (u?.quieto && e.type === 'touchend' && e.timeStamp - u.t < 280) {
      if (!u.pin && e.timeStamp - antes.t < 340 && Math.hypot(u.x - antes.x, u.y - antes.y) < 40) { if (e.cancelable) e.preventDefault(); antes.t = -1e4; doble(); salta(2.5, u.x, u.y) } else antes = { x: u.x, y: u.y, t: u.pin ? -1e4 : e.timeStamp }
      return
    }
    // Al soltarlo en marcha sigue un poco.
    if (!solo || !a || !b || b[0] - a[0] < 8 || e.timeStamp - b[0] > 60 || quieto()) return
    const s = 260 / (b[0] - a[0]), dx = (b[1] - a[1]) * s, dy = (b[2] - a[2]) * s; if (Math.hypot(dx, dy) > 24) m.lleva({ x: m.v.x - dx / m.v.k, y: m.v.y - dy / m.v.k, k: m.v.k }, 0.8, [0.16, 1, 0.3, 1])
  }

  // ── Ratón ──
  let raton: { x: number; y: number; v: Vista; mueve: boolean } | null = null, arrastro = false
  const pulsa = (e: PointerEvent) => { if (e.pointerType !== 'mouse' || e.button) return; arrastro = false; raton = { x: e.clientX, y: e.clientY, v: m.v, mueve: false } }
  const arrastra = (e: PointerEvent) => {
    if (!raton || e.pointerType !== 'mouse') return
    const dx = e.clientX - raton.x, dy = e.clientY - raton.y
    if (!raton.mueve) { if (Math.hypot(dx, dy) < 4) return; m.frena(); m.cogido = raton.mueve = arrastro = true; raton.v = m.v; n.setPointerCapture(e.pointerId); n.dataset.lleva = '' }
    mio(); m.pon({ x: raton.v.x - dx / m.v.k, y: raton.v.y - dy / m.v.k, k: m.v.k })
  }
  const deja = (e: PointerEvent) => { if (e.pointerType !== 'mouse') return; if (raton) m.cogido = false; raton = null; delete n.dataset.lleva }
  /** El clic con el que acaba un arrastre no toca nada. */
  const clic = (e: MouseEvent) => { if (arrastro) { arrastro = false; e.stopPropagation(); e.preventDefault() } }
  const clic2 = (e: MouseEvent) => { if (!enPin(e)) { doble(); salta(2.5, e.clientX, e.clientY) } }
  const rueda = (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey && !marco().grande) return; e.preventDefault(); const d = e.deltaY * (e.deltaMode ? 16 : 1); salta(Math.exp(-Math.max(-60, Math.min(60, d)) * 0.01), e.clientX, e.clientY, true) }

  // ── Nombres, grupos y teclado ──
  m.arma = arma; m.etiqueta = etiqueta; m.caja = cajaDeRotulo; m.rotula = (R, q) => rotula(R, q, m.v)
  const enfoca = (id: string) => n.querySelector<SVGGElement>(`.pin[data-id="${id}"]`)?.focus()
  m.abre = (g: Grupo) => {
    const q = marco(), id = q.S[g.de[0]!]!.id, suyo = document.activeElement?.closest('.pin') && document.activeElement.matches(':focus-visible'); q.alVacio?.()
    const z = abre(g, q.S, q.aw, q.ah, JUNTOS, TOPE); if (!z) { q.alJuntos?.(g.de.map((i) => q.S[i]!.id)); return }
    mio(); m.lleva(z); if (suyo) setTimeout(() => enfoca(id), 520)
  }
  const tecla = (e: KeyboardEvent) => {
    const f = { '+': 1.8, '=': 1.8, '-': 1 / 1.8 }[e.key], q = marco(), de = (e.target as Element).closest<SVGGElement>('.pin')?.dataset.id, i = q.G.findIndex((g) => q.S[g.de[0]!]!.id === de); if (e.ctrlKey || e.metaKey || e.altKey) return
    if (f || e.key === '0') { e.preventDefault(); if (f) { mio(); const o = marco(); m.lleva(acerca(m.v, f, 0, 0, o.min, o.max)) } else q.todo(); return }
    if (i < 0) return
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (q.G[i]!.de.length > 1) m.abre!(q.G[i]!); else q.elegir(de!); return }
    if (!e.key.startsWith('Arrow')) return
    e.preventDefault(); const g = q.G[vecino(q.G, i, e.key)]; if (!g) return
    if (Math.abs((g.x - m.v.x) * m.v.k) > q.aw / 2 || Math.abs((g.y - m.v.y) * m.v.k) > q.ah / 2) { mio(); m.lleva({ ...m.v, x: g.x, y: g.y }) }
    // Con algo elegido, la ficha de al lado va siguiendo.
    const id = q.S[g.de[0]!]!.id; if (q.sel && g.de.length === 1) q.elegir(id); setTimeout(() => enfoca(id), 40)
  }

  const O: [string, (e: never) => void, AddEventListenerOptions?][] = [['touchstart', baja, { passive: false }], ['touchmove', anda, { passive: false }], ['touchend', sube, { passive: false }], ['touchcancel', sube], ['pointerdown', pulsa], ['pointermove', arrastra], ['pointerup', deja], ['pointercancel', deja], ['click', clic, { capture: true }], ['dblclick', clic2], ['wheel', rueda, { passive: false }], ['keydown', tecla]]
  for (const [t, f, o] of O) n.addEventListener(t, f as EventListener, o)
  return () => { for (const [t, f, o] of O) n.removeEventListener(t, f as EventListener, o) }
}
