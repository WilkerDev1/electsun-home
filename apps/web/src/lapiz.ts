import type { PointerEvent } from 'react'
/**
 * El lápiz de la tableta (S Pen). Chrome en Android lo da como `pointerType: 'pen'`, con presión y con su botón, y avisa cuando está cerca aunque no toque.
 * Nada depende de él: todo se hace igual con el dedo. En la app nativa, lo mismo con `stylusData` de Gesture Handler.
 */
let ultimo = -1e9, apoyado = false; const CERCA = 500, palmas = new Set<number>()
/** El lápiz está cerca o acaba de estarlo: lo que toque la mano no cuenta. */
export const lapizCerca = () => apoyado || performance.now() - ultimo < CERCA
/** Mientras el lápiz está cerca, la palma no toca botones, no dibuja ni mueve la lista. Devuelve cómo quitarlo. */
export function cuidaPalma() {
  const para = (e: Event) => { e.stopPropagation(); e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault() }
  const p = (e: globalThis.PointerEvent) => { if (e.pointerType === 'pen') { ultimo = performance.now(); if (e.type === 'pointerdown') apoyado = true; else if (e.type === 'pointerup' || e.type === 'pointercancel') apoyado = false; return } if (e.pointerType !== 'touch') return; if (e.type === 'pointerdown' && lapizCerca()) palmas.add(e.pointerId); if (palmas.has(e.pointerId)) { para(e); if (e.type === 'pointerup' || e.type === 'pointercancel') setTimeout(() => palmas.delete(e.pointerId), 400) } }
  const clic = (e: MouseEvent) => { const q = e as globalThis.PointerEvent; if (q.pointerType === 'touch' && palmas.has(q.pointerId)) para(e) }, dedo = (e: TouchEvent) => { if (lapizCerca() && [...e.changedTouches].every((t) => (t as Touch & { touchType?: string }).touchType !== 'stylus') && palmas.size) para(e) }
  const T = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'pointerover'] as const; for (const t of T) addEventListener(t, p, { capture: true, passive: false }); addEventListener('click', clic, true); addEventListener('touchstart', dedo, { capture: true, passive: false })
  return () => { apoyado = false; for (const t of T) removeEventListener(t, p, true); removeEventListener('click', clic, true); removeEventListener('touchstart', dedo, true) }
}
/** El botón del lápiz, o su goma: borra el trazo que toca. */
export const conBoton = (e: PointerEvent) => e.pointerType === 'pen' && (e.buttons & 2) + (e.buttons & 32) > 0

// ── Tinta ──
export type Toque = [x: number, y: number, presion: number]
/** Un trazo guardado. El del lápiz sobre una foto va fino; un trazo cerrado con Z es tinta con su presión, y se rellena. */
export type Trazo = string | { d: string; fino: true }
export const dDe = (t: Trazo) => (typeof t === 'string' ? t : t.d)
export const claseDe = (t: Trazo) => (/Z$/.test(dDe(t)) ? 'tinta' : typeof t === 'string' ? undefined : 'fino')
/** Trazo suave a partir de los puntos: curvas por los puntos medios. */
export const suave = (P: Toque[]) => { if (!P.length) return ''; const n = (v: number) => v.toFixed(1); let s = `M${n(P[0]![0])} ${n(P[0]![1])}`; if (P.length < 3) return s + P.slice(1).map((p) => `L${n(p[0])} ${n(p[1])}`).join('') + (P.length === 1 ? 'h.1' : ''); for (let i = 1; i < P.length - 1; i++) { const a = P[i]!, b = P[i + 1]!; s += `Q${n(a[0])} ${n(a[1])} ${n((a[0] + b[0]) / 2)} ${n((a[1] + b[1]) / 2)}` } return s + `L${n(P.at(-1)![0])} ${n(P.at(-1)![1])}` }
/** Tinta con presión: el contorno del trazo, más ancho donde se aprieta. `g`: grueso en el centro de la escala. */
export function tinta(P0: Toque[], g: number) {
  const P = P0.filter((p, i) => !i || Math.hypot(p[0] - P0[i - 1]![0], p[1] - P0[i - 1]![1]) > g * 0.12); if (P.length < 3) return suave(P0)
  // La presión de un lápiz tiembla: se promedia con las de al lado.
  const w = P.map((_, i) => { const L = P.slice(Math.max(0, i - 2), i + 3); return (g * (0.3 + 1.4 * (L.reduce((a, q) => a + q[2], 0) / L.length))) / 2 }), n = (v: number) => v.toFixed(2)
  const lado = (s: 1 | -1) => P.map((p, i) => { const a = P[Math.max(0, i - 1)]!, b = P[Math.min(P.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] - ((b[1] - a[1]) / l) * w[i]! * s, p[1] + ((b[0] - a[0]) / l) * w[i]! * s] as const })
  const curva = (L: (readonly [number, number])[]) => L.slice(1).map((q, i) => { const a = L[i]!; return `Q${n(a[0])} ${n(a[1])} ${n((a[0] + q[0]) / 2)} ${n((a[1] + q[1]) / 2)}` }).join(''), A = lado(1), B = lado(-1).reverse()
  return `M${n(A[0]![0])} ${n(A[0]![1])}${curva(A)}L${n(A.at(-1)![0])} ${n(A.at(-1)![1])}L${n(B[0]![0])} ${n(B[0]![1])}${curva(B)}L${n(B.at(-1)![0])} ${n(B.at(-1)![1])}Z`
}
const puntosDe = (d: string) => { const N = (d.match(/-?\d*\.?\d+/g) ?? []).map(Number), P: [number, number][] = []; for (let i = 0; i + 1 < N.length; i += 2) P.push([N[i]!, N[i + 1]!]); return P }
/** Qué trazo queda debajo de ese punto, el último que se hizo primero. */
export const tocado = (L: Trazo[], x: number, y: number, cerca: number) => { for (let i = L.length - 1; i >= 0; i--) if (puntosDe(absoluto(dDe(L[i]!))).some((p) => Math.hypot(p[0] - x, p[1] - y) < cerca)) return i; return -1 }
/** Solo para medir: las órdenes relativas (las de los trazos de muestra) pasan a absolutas. */
export function absoluto(d: string) { let x = 0, y = 0; return (d.match(/[a-zA-Z][^a-zA-Z]*/g) ?? []).map((s) => { const c = s[0]!, N = (s.slice(1).match(/-?\d*\.?\d+/g) ?? []).map(Number), rel = c === c.toLowerCase(), C = c.toUpperCase(), r: number[] = []; if (C === 'Z') return ''; if (C === 'H') { x = rel ? x + N[0]! : N[0]!; return `L${x} ${y}` } if (C === 'V') { y = rel ? y + N[0]! : N[0]!; return `L${x} ${y}` } const t = { M: 2, L: 2, Q: 4, S: 4, C: 6 }[C] ?? 2; for (let i = 0; i + t <= N.length; i += t) { for (let j = 0; j < t; j += 2) r.push(N[i + j]! + (rel ? x : 0), N[i + j + 1]! + (rel ? y : 0)); x = r.at(-2)!; y = r.at(-1)! } return C + r.join(' ') }).join('') }
/** La caja que ocupan unos trazos. */
export function cajaDe(L: Trazo[]) { const P = L.flatMap((t) => puntosDe(absoluto(dDe(t)))); if (!P.length) return null; const X = P.map((p) => p[0]), Y = P.map((p) => p[1]); return { x: Math.min(...X), y: Math.min(...Y), X: Math.max(...X), Y: Math.max(...Y) } }

/** Los mismos trazos, centrados y a la misma proporción, en otra caja: una firma hecha en una tableta alta no sale aplastada en el informe. */
export function ajusta(L: Trazo[], w: number, h: number, aire = 6): Trazo[] {
  const c = cajaDe(L); if (!c) return L; const k = Math.min(1.6, (w - 2 * aire) / Math.max(1, c.X - c.x), (h - 2 * aire) / Math.max(1, c.Y - c.y)), dx = (w - (c.X + c.x) * k) / 2, dy = (h - (c.Y + c.y) * k) / 2
  const pasa = (d: string) => { let i = 0; return absoluto(d).replace(/-?\d*\.?\d+/g, (n) => (+n * k + (i++ % 2 ? dy : dx)).toFixed(2)) + (/Z$/.test(d) ? 'Z' : '') }
  return L.map((t) => (typeof t === 'string' ? pasa(t) : { d: pasa(t.d), fino: true }))
}

// ── La foto y su marco ──
/** Las marcas se guardan en una caja que es la foto: 100 de ancho y, de alto, lo que mida en proporción. */
export const FOTO = { w: 100, h: 75 }
/**
 * Dónde va la foto entera dentro del hueco donde se enseña, para que lo llene sin deformarse. Siempre se escala igual a lo ancho y a lo alto.
 * El recorte sigue a lo marcado: si hay marcas, quedan dentro; si no caben ni así, la foto se encoge hasta que quepan.
 * `tapa`: lo que ocupa abajo un rótulo puesto encima. La foto llega hasta allí, pero lo que importa queda por arriba.
 */
export function encuadra(w: number, h: number, marca: { x: number; y: number; X: number; Y: number } | null, foto = FOTO, tapa = 0) {
  const lleno = Math.max(w / foto.w, h / foto.h), aire = 6, m = marca && { x: Math.max(0, marca.x - aire), y: Math.max(0, marca.y - aire), X: Math.min(foto.w, marca.X + aire), Y: Math.min(foto.h, marca.Y + aire) }
  const k = m ? Math.min(lleno, Math.max(Math.min(w / foto.w, (h - tapa) / foto.h), Math.min(w / (m.X - m.x), (h - tapa) / (m.Y - m.y)))) : lleno, W = foto.w * k, H = foto.h * k
  const eje = (libre: number, total: number, c: number, tapa = 0) => (total <= libre - tapa ? (libre - tapa - total) / 2 : Math.min(0, Math.max(Math.min(0, libre - total), (libre - tapa) / 2 - c * k)))
  return { k, w: W, h: H, x: eje(w, W, m ? (m.x + m.X) / 2 : foto.w / 2), y: eje(h, H, m ? (m.y + m.Y) / 2 : foto.h / 2, tapa) }
}
