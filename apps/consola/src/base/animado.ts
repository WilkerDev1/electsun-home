/**
 * El movimiento que usan el cielo y la casa (`src/casa`), y nada más: un valor que se puede mirar, una reacción a los valores que lee y un
 * recorrido suave hasta otro valor. Los nombres son los de Reanimated, de donde venía la casa.
 */
import { useEffect, useRef, useState } from 'react'

type Oye = () => void
let leyendo: Set<Valor<unknown>> | null = null
export type Curva = (t: number) => number
class Paso { readonly a: number; readonly ms: number; readonly curva: Curva; constructor(a: number, ms: number, curva: Curva) { this.a = a; this.ms = ms; this.curva = curva } }

class Valor<T> {
  private v: T
  private cuadro = 0
  readonly oyen = new Set<Oye>()
  constructor(v: T) { this.v = v }
  get value(): T { leyendo?.add(this as Valor<unknown>); return this.v }
  set value(x: T | Paso) {
    this.parar()
    if (!(x instanceof Paso)) { this.poner(x); return }
    const de = Number(this.v), t0 = performance.now()
    if (x.ms <= 0 || !Number.isFinite(de)) { this.poner(x.a as T); return }
    const cuadro = (t: number) => { const k = Math.min(1, Math.max(0, (t - t0) / x.ms)); this.cuadro = k < 1 ? requestAnimationFrame(cuadro) : 0; this.poner((k < 1 ? de + (x.a - de) * x.curva(k) : x.a) as T) }
    this.cuadro = requestAnimationFrame(cuadro)
  }
  parar() { if (this.cuadro) cancelAnimationFrame(this.cuadro); this.cuadro = 0 }
  private poner(x: T) { if (Object.is(x, this.v)) return; this.v = x; for (const f of [...this.oyen]) f() }
}
export type SharedValue<T> = { value: T }

export function useSharedValue<T>(inicial: T): SharedValue<T> {
  const r = useRef<Valor<T>>(null)
  r.current ??= new Valor(inicial)
  useEffect(() => () => r.current?.parar(), [])
  return r.current as SharedValue<T>
}
export const cancelAnimation = (v: SharedValue<unknown>) => (v as Valor<unknown>).parar()
const lineal: Curva = (t) => t
export const withTiming = (a: number, o: { duration?: number; easing?: Curva } = {}): number => new Paso(a, o.duration ?? 300, o.easing ?? lineal) as unknown as number

/** Curva de Bézier de una transición CSS: se busca el punto cuya x es el tiempo. */
export function bezier(x1: number, y1: number, x2: number, y2: number): Curva {
  const en = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3
  return (x) => { let a = 0, b = 1; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (en(x1, x2, m) < x) a = m; else b = m } return en(y1, y2, (a + b) / 2) }
}
export const Easing = { bezier, linear: lineal }

/** Vuelve a mirar cuando cambia alguno de los valores que leyó; varios cambios seguidos cuentan como uno. */
export function useAnimatedReaction<T>(mirar: () => T, reaccionar: (ahora: T, antes: T | null) => void, deps: readonly unknown[] = []): void {
  const f = useRef({ mirar, reaccionar })
  f.current = { mirar, reaccionar }
  useEffect(() => {
    let antes: T | null = null, pendiente = false, vivo = true, oidos = new Set<Valor<unknown>>()
    const dar = () => {
      pendiente = false
      if (!vivo) return
      const previo = leyendo, ahora = (leyendo = new Set())
      let x: T
      try { x = f.current.mirar() } finally { leyendo = previo }
      for (const v of oidos) if (!ahora.has(v)) v.oyen.delete(pedir)
      for (const v of ahora) v.oyen.add(pedir)
      oidos = ahora
      const p = antes
      antes = x
      f.current.reaccionar(x, p)
    }
    const pedir = () => { if (pendiente) return; pendiente = true; queueMicrotask(dar) }
    dar()
    return () => { vivo = false; for (const v of oidos) v.oyen.delete(pedir) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
}

const QUIETO = '(prefers-reduced-motion: reduce)'
export const quietud = () => matchMedia(QUIETO).matches
export function useReducedMotion(): boolean {
  const [si, poner] = useState(quietud)
  useEffect(() => { const m = matchMedia(QUIETO), f = () => poner(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [])
  return si
}
