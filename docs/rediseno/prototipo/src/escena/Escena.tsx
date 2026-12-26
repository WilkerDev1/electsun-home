import { useEffect, useRef, useState } from 'react'
import type { EscenaId, Tipo } from '../datos/modelo.ts'
import { fraccionDia, sol } from '../datos/modelo.ts'
import { paqueteDe, respaldo, revelar, type Luz, type Paquete } from './revelador'

export function usePaquete(id: EscenaId) { const [p, poner] = useState<Paquete | null>(null); useEffect(() => { let v = true; paqueteDe(id).then((x) => v && poner(x)); return () => { v = false } }, [id]); return p?.id === id ? p : null }
/** Un lienzo con el edificio a la hora pedida. Mientras llega la luz exacta no hay hueco: se funde al estar lista. */
export function Luces({ className = '', alFallar, ...l }: Luz & { className?: string; alFallar?: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null), turno = useRef(0), [lista, poner] = useState(false), [falla, fallar] = useState(false)
  const clave = `${l.escena}|${l.tipo}|${l.d.toFixed(3)}|${(l.nubes ?? 0).toFixed(2)}|${(l.luces ?? 1).toFixed(2)}|${(l.gris ?? 0).toFixed(2)}|${l.detalle}|${l.ancho}`
  useEffect(() => { const t = ++turno.current; revelar(ref.current!, l, () => t === turno.current).then((ok) => ok && poner(true)).catch(() => { fallar(true); alFallar?.() }) }, [clave]) // eslint-disable-line
  useEffect(() => () => { turno.current++ }, [])
  if (falla && !l.detalle) return <img src={respaldo(l.escena, l.d < -0.02 || l.d > 1.03)} alt="" className={className} style={{ width: '100%', height: '100%' }} />
  return <canvas ref={ref} className={className} style={{ width: '100%', height: '100%', display: 'block', opacity: lista ? 1 : 0, transition: 'opacity 420ms ease-out' }} />
}
/** Vista previa pequeña de un sistema, viva: su hora, sus nubes y, si se fue la luz sin batería, a oscuras. */
export function Vista({ escena, tipo, hora, nubes = 0.1, luces = 1, gris = 0, ancho = 480, className = '', zoom = 1.18 }: { escena: EscenaId; tipo: Tipo; hora: number; nubes?: number; luces?: number; gris?: number; ancho?: number; className?: string; zoom?: number }) {
  const pq = usePaquete(escena), ref = useRef<HTMLDivElement>(null), [cerca, poner] = useState(false)
  useEffect(() => { const o = new IntersectionObserver(([x]) => { if (x!.isIntersecting) { poner(true); o.disconnect() } }, { rootMargin: '300px' }); o.observe(ref.current!); return () => o.disconnect() }, [])
  const c = pq?.caja ?? [0.15, 0.3, 0.9, 0.85], cx = (c[0]! + c[2]!) / 2, cy = (c[1]! + c[3]!) / 2
  return <div ref={ref} className={`vista ${className}`}><div style={{ position: 'absolute', left: `${50 - cx * 100 * zoom}%`, width: `${100 * zoom}%`, top: '52%', aspectRatio: '1500/1250', translate: `0 ${-cy * 100}%` }}>{cerca && <Luces escena={escena} tipo={tipo} d={fraccionDia(hora)} nubes={nubes} luces={luces} gris={gris} ancho={ancho} />}</div></div>
}
export const esNoche = (h: number) => sol(h).altura < -0.6
