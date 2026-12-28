import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { muelles } from '../tokens'

type Muelle = { stiffness: number; damping: number }
const consulta = typeof matchMedia === 'undefined' ? null : matchMedia('(prefers-reduced-motion: reduce)')
let forzado = false
const oyentes = new Set<() => void>()
export const quieto = () => forzado || !!consulta?.matches
export const ponerQuieto = (q: boolean) => { forzado = q; document.documentElement.dataset.quieto = quieto() ? 'si' : 'no'; oyentes.forEach((f) => f()) }
export const useQuieto = () => useSyncExternalStore((f) => { oyentes.add(f); consulta?.addEventListener('change', f); return () => { oyentes.delete(f); consulta?.removeEventListener('change', f) } }, quieto)

/** Un número que persigue su meta con un muelle. Mismas ecuaciones que withSpring de Reanimated. */
export function useMuelle(meta: number, m: Muelle = muelles.espacio.normal, precision = 0.001) {
  const [x, poner] = useState(meta), e = useRef({ x: meta, v: 0, meta, id: 0 })
  useEffect(() => {
    const s = e.current; s.meta = meta
    if (quieto()) { s.x = meta; s.v = 0; poner(meta); return }
    if (s.id) return
    let antes = performance.now()
    const paso = (t: number) => {
      let dt = Math.min(0.064, (t - antes) / 1000); antes = t
      while (dt > 0) { const h = Math.min(dt, 1 / 240); s.v += (-m.stiffness * (s.x - s.meta) - m.damping * s.v) * h; s.x += s.v * h; dt -= h }
      if (Math.abs(s.x - s.meta) < precision && Math.abs(s.v) < precision * 20) { s.x = s.meta; s.v = 0; s.id = 0; poner(s.x); return }
      poner(s.x); s.id = requestAnimationFrame(paso)
    }
    s.id = requestAnimationFrame(paso)
  }, [meta]) // eslint-disable-line
  useEffect(() => () => { cancelAnimationFrame(e.current.id); e.current.id = 0 }, [])
  return x
}

/** Verdadero desde que el elemento entra en la pantalla. Un solo disparo. */
/** Al volver atrás la pantalla ya se conocía: aparece como estaba, sin repetir su entrada. */
export const regreso = { ya: false }
export function useVisto<T extends Element>(margen = '-8% 0px') {
  const ref = useRef<T>(null), [visto, poner] = useState(regreso.ya)
  useEffect(() => {
    const n = ref.current; if (!n || visto) return
    const o = new IntersectionObserver((avisos) => { if (avisos.at(-1)!.isIntersecting) { poner(true); o.disconnect() } }, { rootMargin: margen })
    o.observe(n); return () => o.disconnect()
  }, [visto, margen])
  return [ref, visto || quieto()] as const
}
export function useAncho<T extends Element>(inicial = 360) {
  const ref = useRef<T>(null), [t, poner] = useState({ w: inicial, h: 0 })
  useEffect(() => {
    const n = ref.current; if (!n) return
    const o = new ResizeObserver(([x]) => { const { width, height } = x!.contentRect; if (width < 40) return; poner((a) => (Math.abs(a.w - width) < 0.5 && Math.abs(a.h - height) < 0.5 ? a : { w: width, h: height })) })
    o.observe(n); return () => o.disconnect()
  }, [])
  return [ref, t] as const
}
export const useMedia = (q: string) => useSyncExternalStore((f) => { const m = matchMedia(q); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, () => matchMedia(q).matches, () => false)
