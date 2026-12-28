import { createContext, use, useEffect, useMemo, useRef, useState } from 'react'
import { quieto, useQuieto } from '../movimiento'

/** Si lo de dentro puede moverse: está en pantalla, la pestaña se ve y no se pidió reducir el movimiento. */
const Vida = createContext(true)
export function useVida<T extends HTMLElement>() {
  const ref = useRef<T>(null), [ve, poner] = useState(false), q = useQuieto()
  useEffect(() => {
    let dentro = false; const mira = () => poner(dentro && !document.hidden), o = new IntersectionObserver((avisos) => { dentro = avisos.at(-1)!.isIntersecting; mira() }, { rootMargin: '40px' })
    o.observe(ref.current!); document.addEventListener('visibilitychange', mira); return () => { o.disconnect(); document.removeEventListener('visibilitychange', mira) }
  }, [])
  return [ref, ve && !q] as const
}
export const ConVida = Vida.Provider
const viva = () => use(Vida) // eslint-disable-line react/rules-of-hooks

type P = [number, number]
const medidos = new Map<string, { p: P[]; largo: number }>()
/** Puntos a lo largo de un trazo, cada `paso` unidades. Se miden una vez. */
function recorrer(d: string, paso = 9) {
  let r = medidos.get(d)
  if (!r) { const e = document.createElementNS('http://www.w3.org/2000/svg', 'path'); e.setAttribute('d', d); const largo = e.getTotalLength(), n = Math.max(2, Math.min(90, Math.ceil(largo / paso))); r = { largo, p: Array.from({ length: n + 1 }, (_, i) => { const q = e.getPointAtLength((i / n) * largo); return [q.x, q.y] as P }) }; if (medidos.size > 400) medidos.clear(); medidos.set(d, r) }
  return r
}
interface Props { d: string; kw: number | null; color: string; alReves?: boolean; r?: number; cada?: number; largo?: boolean; ancho: number; alto: number }
/**
 * Gotas de energía que corren por un cable. Cada gota es un elemento que solo se traslada, así la mueve el compositor y no se vuelve a pintar nada:
 * en nativo es una vista con `transform` y `withRepeat`. Sin potencia no hay gotas; fuera de pantalla, con la pestaña oculta o con movimiento reducido, se paran.
 * `ancho` y `alto` son los del `viewBox` del cable; las gotas se colocan en porcentaje de su caja.
 */
export function Corriente({ d, kw, color, alReves, r = 7, cada = 92, largo, ancho, alto }: Props) {
  const ref = useRef<HTMLDivElement>(null), v = Math.abs(kw ?? 0), hay = v > 0.05, m = useMemo(() => (typeof document === 'undefined' ? null : recorrer(d)), [d]), n = m ? Math.max(1, Math.round(m.largo / cada)) : 0, vida = viva(), anim = useRef<Animation[]>([])
  // La prisa va por pasos: así un dato que respira no reinicia nada.
  const prisa = Math.round((46 + 46 * Math.log2(1 + v)) / 23) * 23, ritmo = useRef(1); ritmo.current = prisa / 46
  useEffect(() => {
    if (!hay || !m || !vida || !ref.current || quieto()) return
    const p = alReves ? [...m.p].reverse() : m.p, dur = (m.largo / 46) * 1000, caja = ref.current, f = () => p.map(([x, y], i) => { const [a, b] = [p[Math.max(0, i - 1)]!, p[Math.min(p.length - 1, i + 1)]!], t = `translate3d(${((x / ancho) * caja.offsetWidth).toFixed(1)}px, ${((y / alto) * caja.offsetHeight).toFixed(1)}px, 0)`; return { transform: largo ? `${t} rotate(${Math.atan2(b[1] - a[1], b[0] - a[0]).toFixed(2)}rad)` : t, opacity: i === 0 || i === p.length - 1 ? 0 : 1 } })
    const arma = () => { anim.current.forEach((a) => a.cancel()); const k = f(); anim.current = [...caja.children].map((c, i) => { const a = c.animate(k, { duration: dur, iterations: Infinity, delay: (-i / n) * dur }); a.playbackRate = ritmo.current; return a }) }
    arma(); let w = caja.offsetWidth; const o = new ResizeObserver(() => { if (Math.abs(caja.offsetWidth - w) > 2) { w = caja.offsetWidth; arma() } }); o.observe(caja)
    return () => { o.disconnect(); anim.current.forEach((a) => a.cancel()); anim.current = [] }
  }, [d, hay, alReves, n, ancho, alto, largo, m, vida])
  // Otra prisa no vuelve a empezar: con una lectura cada cinco segundos las gotas darían un salto cada vez.
  useEffect(() => { anim.current.forEach((a) => a.updatePlaybackRate(prisa / 46)) }, [prisa])
  return hay && vida ? <div ref={ref} className="corriente" aria-hidden>{Array.from({ length: n }, (_, i) => <i key={i} style={{ width: `${((largo ? r * 3 : r * 2) / ancho) * 100}%`, height: `${((r * 2) / alto) * 100}%`, ['--c' as string]: color }} />)}</div> : null
}
